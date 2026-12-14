import EventEmitter from 'node:events';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import type { Duplex } from 'node:stream';
import { Bonjour, type Browser, type Service } from 'bonjour-service';
import WebSocket, { WebSocketServer } from 'ws';
import type {
  ClipboardItem,
  PeerInfo,
  PlatformType,
  SendResult,
} from '../shared/types';
import { decryptEnvelope, encryptEnvelope } from './crypto';

const SERVICE_TYPE = 'clipbridge';
const CLOSE_AUTH_FAILED = 4001;
const CLOSE_DUPLICATE = 4002;
const MAX_PAYLOAD_BYTES = 32 * 1024 * 1024; // 32 MB ceiling for base64 image envelopes

type WireMessage =
  | {
      kind: 'hello';
      deviceId: string;
      deviceName: string;
      platform: PlatformType;
      port: number;
    }
  | {
      kind: 'clipboard';
      item: ClipboardItem;
    }
  | {
      kind: 'ping';
      ts: number;
    }
  | {
      kind: 'pong';
      ts: number;
    };

interface ActivePeerConnection {
  socket: WebSocket;
  deviceId: string;
  deviceName: string;
  platform: PlatformType;
  address: string;
  port: number;
  source: 'mdns' | 'manual' | 'incoming';
  lastSeen: number;
}

interface KnownTarget {
  key: string;
  address: string;
  port: number;
  source: 'mdns' | 'manual';
  deviceId?: string;
  deviceName: string;
  platform: PlatformType;
  retryTimer?: NodeJS.Timeout;
  retryCount: number;
  connectingSocket?: WebSocket;
}

export type HttpRequestHandler = (req: IncomingMessage, res: ServerResponse) => void;
export type WsUpgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => boolean;

export interface SyncEngineConfig {
  deviceId: string;
  deviceName: string;
  platform?: PlatformType;
  pin: string;
  port: number;
  manualPeers?: string[];
  enableMdns?: boolean;
  httpHandler?: HttpRequestHandler;
  wsUpgradeHandler?: WsUpgradeHandler;
}

export function normalizePlatform(raw: string): PlatformType {
  if (
    raw === 'win32' ||
    raw === 'darwin' ||
    raw === 'linux' ||
    raw === 'android' ||
    raw === 'ios' ||
    raw === 'mobile'
  ) {
    return raw;
  }
  return 'unknown';
}

function scoreLocalAddress(ifaceName: string, address: string): number {
  let score = 0;
  const lower = ifaceName.toLowerCase();

  const isVirtual =
    /vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|loopback|hamachi|zerotier|bridge\d|utun|tun\d|tap\d/.test(
      lower
    );

  // Typical Wi-Fi / LAN subnets first
  if (address.startsWith('192.168.')) score += 100;
  else if (address.startsWith('10.')) score += 80;
  else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) score += 60;
  else if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(address)) score += 35; // Tailscale / CGNAT
  else score += 20;

  if (/wi-?fi|wlan|^en0$|ethernet/.test(lower) && !isVirtual) {
    score += 40;
  }

  if (isVirtual) {
    score -= 90;
  }

  // Deprioritize APIPA 169.254.x.x
  if (address.startsWith('169.254.')) {
    score -= 150;
  }

  return score;
}

export function getLocalIPv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ address: string; score: number }> = [];
  for (const [ifaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const iface of entries) {
      if (iface.family === 'IPv4' && !iface.internal) {
        candidates.push({
          address: iface.address,
          score: scoreLocalAddress(ifaceName, iface.address),
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return Array.from(new Set(candidates.map((c) => c.address)));
}

export function parsePeerAddress(input: string, defaultPort: number): { host: string; port: number } | null {
  const cleaned = input.trim().replace(/^ws:\/\//i, '').replace(/\/.*$/, '');
  if (!cleaned) return null;
  const lastColon = cleaned.lastIndexOf(':');
  if (lastColon > 0 && cleaned.indexOf(':') === lastColon) {
    const host = cleaned.slice(0, lastColon).trim();
    const port = Number(cleaned.slice(lastColon + 1));
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }
    return { host, port };
  }
  return { host: cleaned, port: defaultPort };
}

export class SyncEngine extends EventEmitter {
  private config: {
    deviceId: string;
    deviceName: string;
    platform: PlatformType;
    pin: string;
    port: number;
    manualPeers: string[];
    enableMdns: boolean;
  };
  private httpHandler?: HttpRequestHandler;
  private wsUpgradeHandler?: WsUpgradeHandler;
  private httpServer: http.Server | null = null;
  private server: WebSocketServer | null = null;
  private bonjour: Bonjour | null = null;
  private publishedService: Service | null = null;
  private browser: Browser | null = null;
  private connections = new Map<string, ActivePeerConnection>();
  private targets = new Map<string, KnownTarget>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private started = false;
  private paused = false;
  private lastError?: string;

  constructor(config: SyncEngineConfig) {
    super();
    this.config = {
      deviceId: config.deviceId,
      deviceName: config.deviceName,
      platform: config.platform ?? normalizePlatform(process.platform),
      pin: config.pin,
      port: config.port,
      manualPeers: config.manualPeers ?? [],
      enableMdns: config.enableMdns ?? true,
    };
    this.httpHandler = config.httpHandler;
    this.wsUpgradeHandler = config.wsUpgradeHandler;
  }

  public setHttpHandlers(
    httpHandler?: HttpRequestHandler,
    wsUpgradeHandler?: WsUpgradeHandler
  ): void {
    this.httpHandler = httpHandler;
    this.wsUpgradeHandler = wsUpgradeHandler;
  }

  public async start(): Promise<number> {
    if (this.started) {
      return this.getListeningPort();
    }
    this.started = true;
    this.lastError = undefined;

    await this.startServer();

    if (this.config.enableMdns) {
      this.startMdns();
    }

    this.syncManualTargets(this.config.manualPeers);
    this.startHeartbeat();
    this.emitStatus();
    return this.getListeningPort();
  }

  public async stop(): Promise<void> {
    this.started = false;

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    for (const target of this.targets.values()) {
      if (target.retryTimer) clearTimeout(target.retryTimer);
      if (target.connectingSocket) {
        try {
          target.connectingSocket.terminate();
        } catch {
          // ignore
        }
      }
    }
    this.targets.clear();

    for (const conn of this.connections.values()) {
      try {
        conn.socket.close(1000, 'Shutting down');
      } catch {
        // ignore
      }
    }
    this.connections.clear();

    this.stopMdns();

    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise<void>((resolve) => {
        srv.close(() => resolve());
      });
    }

    if (this.httpServer) {
      const httpSrv = this.httpServer;
      this.httpServer = null;
      httpSrv.closeAllConnections?.();
      await new Promise<void>((resolve) => {
        httpSrv.close(() => resolve());
      });
    }

    this.emitStatus();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.emitStatus();
  }

  public async updateConfig(patch: Partial<SyncEngineConfig>): Promise<void> {
    const portChanged = patch.port !== undefined && patch.port !== this.config.port;
    const pinChanged = patch.pin !== undefined && patch.pin !== this.config.pin;
    const nameChanged = patch.deviceName !== undefined && patch.deviceName !== this.config.deviceName;

    this.config = {
      ...this.config,
      ...patch,
      manualPeers: patch.manualPeers ?? this.config.manualPeers,
    };

    if (!this.started) return;

    if (portChanged) {
      await this.stop();
      await this.start();
      return;
    }

    if (pinChanged) {
      this.lastError = undefined;
      for (const conn of this.connections.values()) {
        try {
          conn.socket.close(1000, 'PIN changed');
        } catch {
          // ignore
        }
      }
      this.connections.clear();
      for (const target of this.targets.values()) {
        target.retryCount = 0;
        this.connectToTarget(target);
      }
    } else if (nameChanged) {
      for (const conn of this.connections.values()) {
        this.sendWireMessage(conn.socket, {
          kind: 'hello',
          deviceId: this.config.deviceId,
          deviceName: this.config.deviceName,
          platform: this.config.platform,
          port: this.getListeningPort(),
        });
      }
      if (this.config.enableMdns) {
        this.stopMdns();
        this.startMdns();
      }
    }

    if (patch.manualPeers !== undefined) {
      this.syncManualTargets(this.config.manualPeers);
    }

    this.emitStatus();
  }

  public getListeningPort(): number {
    const addr = this.httpServer?.address() ?? this.server?.address();
    if (addr && typeof addr === 'object') {
      return addr.port;
    }
    return this.config.port;
  }

  public getPeers(): PeerInfo[] {
    const peers: PeerInfo[] = [];
    const connectedIds = new Set<string>();
    const connectedAddresses = new Set<string>();

    for (const conn of this.connections.values()) {
      connectedIds.add(conn.deviceId);
      connectedAddresses.add(`${conn.address}:${conn.port}`);
      peers.push({
        id: conn.deviceId,
        deviceId: conn.deviceId,
        deviceName: conn.deviceName,
        platform: conn.platform,
        address: conn.address,
        port: conn.port,
        status: 'connected',
        source: conn.source,
        lastSeen: conn.lastSeen,
      });
    }

    for (const target of this.targets.values()) {
      if (target.deviceId && connectedIds.has(target.deviceId)) continue;
      if (connectedAddresses.has(`${target.address}:${target.port}`)) continue;

      peers.push({
        id: target.key,
        deviceId: target.deviceId,
        deviceName: target.deviceName,
        platform: target.platform,
        address: target.address,
        port: target.port,
        status: target.connectingSocket ? 'connecting' : target.source === 'mdns' ? 'discovered' : 'disconnected',
        source: target.source,
        lastSeen: Date.now(),
      });
    }

    return peers;
  }

  public getLastError(): string | undefined {
    return this.lastError;
  }

  public sendClipboardItem(item: ClipboardItem): SendResult {
    if (this.paused) {
      return {
        ok: false,
        sentTo: 0,
        peerNames: [],
        reason: 'La sincronización está pausada.',
      };
    }

    const peerNames: string[] = [];
    for (const conn of this.connections.values()) {
      if (conn.socket.readyState === WebSocket.OPEN) {
        const sent = this.sendWireMessage(conn.socket, {
          kind: 'clipboard',
          item: { ...item, synced: true },
        });
        if (sent) {
          peerNames.push(conn.deviceName);
        }
      }
    }

    if (peerNames.length === 0) {
      return {
        ok: false,
        sentTo: 0,
        peerNames: [],
        reason: 'No hay equipos conectados en este momento.',
      };
    }

    return {
      ok: true,
      sentTo: peerNames.length,
      peerNames,
      item: { ...item, synced: true },
    };
  }

  private startServer(): Promise<void> {
    return new Promise((resolve, reject) => {
      const httpServer = http.createServer((req, res) => {
        if (this.httpHandler) {
          this.httpHandler(req, res);
          return;
        }
        res.writeHead(426, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('ClipBridge WebSocket endpoint');
      });

      const wss = new WebSocketServer({
        noServer: true,
        maxPayload: MAX_PAYLOAD_BYTES,
      });

      const onError = (err: Error) => {
        this.lastError = `No se pudo abrir el puerto ${this.config.port}: ${err.message}`;
        this.emitStatus();
        reject(err);
      };

      httpServer.once('error', onError);
      httpServer.once('listening', () => {
        httpServer.off('error', onError);
        this.httpServer = httpServer;
        this.server = wss;

        httpServer.on('error', (err) => {
          this.lastError = err.message;
          this.emitStatus();
        });

        httpServer.on('upgrade', (req, socket, head) => {
          if (this.wsUpgradeHandler && this.wsUpgradeHandler(req, socket, head)) {
            return;
          }
          wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit('connection', ws, req);
          });
        });

        wss.on('error', (err) => {
          this.lastError = err.message;
          this.emitStatus();
        });

        wss.on('connection', (socket, req) => {
          const remoteIp = cleanIp(req.socket.remoteAddress || 'unknown');
          this.attachSocketHandlers(socket, {
            address: remoteIp,
            port: req.socket.remotePort || this.config.port,
            source: 'incoming',
          });
        });

        resolve();
      });

      httpServer.listen(this.config.port, '0.0.0.0');
    });
  }

  private startMdns(): void {
    try {
      this.bonjour = new Bonjour();
      const listeningPort = this.getListeningPort();
      this.publishedService = this.bonjour.publish({
        name: `ClipBridge-${this.config.deviceId.slice(0, 8)}`,
        type: SERVICE_TYPE,
        port: listeningPort,
        txt: {
          id: this.config.deviceId,
          name: this.config.deviceName,
          platform: this.config.platform,
        },
      });

      this.browser = this.bonjour.find({ type: SERVICE_TYPE }, (service) => {
        this.handleMdnsServiceUp(service);
      });

      this.browser.on('down', (service: Service) => {
        const txt = (service.txt || {}) as Record<string, string>;
        if (!txt.id) return;
        const key = `mdns:${txt.id}`;
        const existing = this.targets.get(key);
        if (existing) {
          if (existing.retryTimer) clearTimeout(existing.retryTimer);
          this.targets.delete(key);
          this.emitStatus();
        }
      });
    } catch (err) {
      this.lastError = `mDNS no disponible (puedes usar IP manual): ${(err as Error).message}`;
      this.emitStatus();
    }
  }

  private stopMdns(): void {
    try {
      this.browser?.stop();
    } catch {
      // ignore
    }
    this.browser = null;

    try {
      this.publishedService?.stop?.();
    } catch {
      // ignore
    }
    this.publishedService = null;

    try {
      this.bonjour?.destroy();
    } catch {
      // ignore
    }
    this.bonjour = null;
  }

  private handleMdnsServiceUp(service: Service): void {
    const txt = (service.txt || {}) as Record<string, string>;
    const remoteId = txt.id;
    if (!remoteId || remoteId === this.config.deviceId) return;

    const ipv4 = (service.addresses || []).find((addr) => /^\d+\.\d+\.\d+\.\d+$/.test(addr));
    const address = ipv4 || service.referer?.address || service.host;
    if (!address) return;

    const key = `mdns:${remoteId}`;
    const existing = this.targets.get(key);
    const target: KnownTarget = existing ?? {
      key,
      address,
      port: service.port,
      source: 'mdns',
      deviceId: remoteId,
      deviceName: txt.name || service.name || address,
      platform: normalizePlatform(txt.platform || 'unknown'),
      retryCount: 0,
    };

    target.address = address;
    target.port = service.port;
    target.deviceName = txt.name || target.deviceName;
    target.platform = normalizePlatform(txt.platform || target.platform);
    this.targets.set(key, target);
    this.emitStatus();

    // Deterministic tie-breaker: only the smaller deviceId dials via mDNS so we avoid double sockets.
    // Still dial if not connected after a short delay as a fallback if one side's firewall blocks incoming.
    if (this.config.deviceId < remoteId) {
      this.connectToTarget(target);
    } else if (!this.connections.has(remoteId)) {
      this.scheduleTargetRetry(target, 2500);
    }
  }

  private syncManualTargets(peers: string[]): void {
    const desiredKeys = new Set<string>();
    for (const raw of peers) {
      const parsed = parsePeerAddress(raw, this.config.port);
      if (!parsed) continue;
      const key = `manual:${parsed.host}:${parsed.port}`;
      desiredKeys.add(key);

      if (!this.targets.has(key)) {
        const target: KnownTarget = {
          key,
          address: parsed.host,
          port: parsed.port,
          source: 'manual',
          deviceName: `${parsed.host}:${parsed.port}`,
          platform: 'unknown',
          retryCount: 0,
        };
        this.targets.set(key, target);
        this.connectToTarget(target);
      }
    }

    for (const [key, target] of this.targets.entries()) {
      if (target.source === 'manual' && !desiredKeys.has(key)) {
        if (target.retryTimer) clearTimeout(target.retryTimer);
        if (target.connectingSocket) {
          try {
            target.connectingSocket.terminate();
          } catch {
            // ignore
          }
        }
        if (target.deviceId) {
          const active = this.connections.get(target.deviceId);
          if (active && active.source === 'manual') {
            active.socket.close(1000, 'Peer removed');
          }
        }
        this.targets.delete(key);
      }
    }
  }

  private connectToTarget(target: KnownTarget): void {
    if (!this.started) return;
    if (target.deviceId && this.connections.has(target.deviceId)) return;
    if (target.connectingSocket) return;
    if (target.retryTimer) {
      clearTimeout(target.retryTimer);
      target.retryTimer = undefined;
    }

    const url = `ws://${target.address}:${target.port}`;
    const socket = new WebSocket(url, {
      handshakeTimeout: 5000,
      maxPayload: MAX_PAYLOAD_BYTES,
    });
    target.connectingSocket = socket;
    this.emitStatus();

    socket.once('open', () => {
      target.connectingSocket = undefined;
      target.retryCount = 0;
      this.attachSocketHandlers(socket, {
        address: target.address,
        port: target.port,
        source: target.source,
        target,
      });
    });

    socket.once('error', () => {
      // handled in close
    });

    socket.once('close', () => {
      if (target.connectingSocket === socket) {
        target.connectingSocket = undefined;
      }
      if (this.started && this.targets.has(target.key)) {
        if (!target.deviceId || !this.connections.has(target.deviceId)) {
          this.scheduleTargetRetry(target);
        }
      }
      this.emitStatus();
    });
  }

  private scheduleTargetRetry(target: KnownTarget, overrideDelayMs?: number): void {
    if (!this.started || !this.targets.has(target.key)) return;
    if (target.retryTimer) clearTimeout(target.retryTimer);
    const delay = overrideDelayMs ?? Math.min(10000, 1500 * Math.pow(1.6, target.retryCount));
    target.retryCount = Math.min(target.retryCount + 1, 8);
    target.retryTimer = setTimeout(() => {
      target.retryTimer = undefined;
      this.connectToTarget(target);
    }, delay);
  }

  private attachSocketHandlers(
    socket: WebSocket,
    meta: {
      address: string;
      port: number;
      source: 'mdns' | 'manual' | 'incoming';
      target?: KnownTarget;
    }
  ): void {
    let authenticatedDeviceId: string | null = null;

    this.sendWireMessage(socket, {
      kind: 'hello',
      deviceId: this.config.deviceId,
      deviceName: this.config.deviceName,
      platform: this.config.platform,
      port: this.getListeningPort(),
    });

    socket.on('message', (raw) => {
      let envelope: unknown;
      try {
        envelope = JSON.parse(raw.toString('utf8'));
      } catch {
        socket.close(CLOSE_AUTH_FAILED, 'Invalid JSON');
        return;
      }

      let message: WireMessage;
      try {
        message = decryptEnvelope<WireMessage>(envelope, this.config.pin);
      } catch {
        this.lastError = `Fallo de autenticación con ${meta.address}: verifica que el PIN sea igual en ambos equipos.`;
        this.emit('auth-error', this.lastError);
        this.emitStatus();
        socket.close(CLOSE_AUTH_FAILED, 'PIN mismatch');
        return;
      }

      this.lastError = undefined;

      if (message.kind === 'hello') {
        if (message.deviceId === this.config.deviceId) {
          socket.close(CLOSE_DUPLICATE, 'Self connection');
          return;
        }

        const existing = this.connections.get(message.deviceId);
        if (existing && existing.socket !== socket) {
          // Keep the connection where the smaller deviceId initiated (or close the older broken one)
          if (existing.socket.readyState === WebSocket.OPEN) {
            socket.close(CLOSE_DUPLICATE, 'Duplicate peer connection');
            return;
          }
        }

        authenticatedDeviceId = message.deviceId;
        if (meta.target) {
          meta.target.deviceId = message.deviceId;
          meta.target.deviceName = message.deviceName;
          meta.target.platform = message.platform;
        }

        this.connections.set(message.deviceId, {
          socket,
          deviceId: message.deviceId,
          deviceName: message.deviceName,
          platform: message.platform,
          address: meta.address,
          port: message.port || meta.port,
          source: meta.source,
          lastSeen: Date.now(),
        });
        this.emitStatus();
        return;
      }

      if (!authenticatedDeviceId) {
        socket.close(CLOSE_AUTH_FAILED, 'Hello required');
        return;
      }

      const active = this.connections.get(authenticatedDeviceId);
      if (active) {
        active.lastSeen = Date.now();
      }

      if (message.kind === 'ping') {
        this.sendWireMessage(socket, { kind: 'pong', ts: message.ts });
        return;
      }

      if (message.kind === 'pong') {
        return;
      }

      if (message.kind === 'clipboard') {
        if (this.paused) return;
        this.emit('clipboard-received', {
          ...message.item,
          synced: true,
        } satisfies ClipboardItem);
      }
    });

    socket.on('close', (code) => {
      if (authenticatedDeviceId) {
        const current = this.connections.get(authenticatedDeviceId);
        if (current && current.socket === socket) {
          this.connections.delete(authenticatedDeviceId);
        }
      }
      if (meta.target && this.started && code !== CLOSE_DUPLICATE && this.targets.has(meta.target.key)) {
        this.scheduleTargetRetry(meta.target, code === CLOSE_AUTH_FAILED ? 6000 : undefined);
      }
      this.emitStatus();
    });

    socket.on('error', () => {
      // handled by close
    });
  }

  private sendWireMessage(socket: WebSocket, message: WireMessage): boolean {
    if (socket.readyState !== WebSocket.OPEN) return false;
    try {
      const envelope = encryptEnvelope(message, this.config.pin);
      socket.send(JSON.stringify(envelope));
      return true;
    } catch {
      return false;
    }
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();
      for (const conn of this.connections.values()) {
        if (now - conn.lastSeen > 45000) {
          conn.socket.terminate();
          continue;
        }
        this.sendWireMessage(conn.socket, { kind: 'ping', ts: now });
      }
    }, 15000);
    this.heartbeatTimer.unref?.();
  }

  private emitStatus(): void {
    this.emit('status-changed', this.getPeers());
  }
}

function cleanIp(raw: string): string {
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}
