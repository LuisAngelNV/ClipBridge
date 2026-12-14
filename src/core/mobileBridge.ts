import crypto from 'node:crypto';
import EventEmitter from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import WebSocket, { WebSocketServer } from 'ws';
import type { ClipboardItem, PeerInfo, PlatformType } from '../shared/types';
import { computeHash, deriveMobileToken, verifyMobileToken } from './crypto';
import { parseDataUrl } from './historyStore';
import { MOBILE_ICON_SVG, renderMobileManifest, renderMobileWebPage } from './mobileWebPage';
import { normalizePlatform } from './syncEngine';

const MAX_BODY_BYTES = 34 * 1024 * 1024; // Covers base64 overhead up to ~25 MB images
const CLOSE_AUTH_FAILED = 4001;

export interface MobileHistoryItem {
  id: string;
  type: ClipboardItem['type'];
  text?: string;
  imageWidth?: number;
  imageHeight?: number;
  hash: string;
  originDeviceId: string;
  originDeviceName: string;
  originPlatform: PlatformType;
  createdAt: number;
  byteSize: number;
  pinned: boolean;
  synced: boolean;
}

export interface MobileBridgeConfig {
  getSettings: () => {
    deviceName: string;
    pin: string;
    paused: boolean;
    maxImageSizeMB: number;
    port: number;
  };
  getHistory: () => ClipboardItem[];
  getHistoryItemById: (id: string) => ClipboardItem | undefined;
  onReceiveItem: (item: ClipboardItem) => {
    saved: ClipboardItem;
    relayedTo: string[];
  };
}

interface MobileWsClient {
  socket: WebSocket;
  deviceId: string;
  deviceName: string;
  platform: PlatformType;
  address: string;
  lastSeen: number;
}

export function toMobileHistoryItem(item: ClipboardItem): MobileHistoryItem {
  return {
    id: item.id,
    type: item.type,
    text: item.text,
    imageWidth: item.imageWidth,
    imageHeight: item.imageHeight,
    hash: item.hash,
    originDeviceId: item.originDeviceId,
    originDeviceName: item.originDeviceName,
    originPlatform: item.originPlatform,
    createdAt: item.createdAt,
    byteSize: item.byteSize,
    pinned: item.pinned,
    synced: item.synced,
  };
}

function cleanIp(raw: string): string {
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function detectPlatformFromUserAgent(ua: string | undefined): PlatformType {
  if (!ua) return 'mobile';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'mobile';
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readRequestBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

export class MobileBridge extends EventEmitter {
  private readonly cfg: MobileBridgeConfig;
  private readonly wss: WebSocketServer;
  private readonly clients = new Map<string, MobileWsClient>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(cfg: MobileBridgeConfig) {
    super();
    this.cfg = cfg;
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 1024 * 1024,
    });

    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();
      for (const [id, client] of this.clients.entries()) {
        if (now - client.lastSeen > 50000) {
          client.socket.terminate();
          this.clients.delete(id);
          this.emit('clients-changed');
          continue;
        }
        if (client.socket.readyState === WebSocket.OPEN) {
          try {
            client.socket.send(JSON.stringify({ kind: 'ping', ts: now }));
          } catch {
            // ignore
          }
        }
      }
    }, 20000);
    this.heartbeatTimer.unref?.();
  }

  public stop(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients.values()) {
      try {
        client.socket.close(1000, 'Shutting down');
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    this.wss.close();
  }

  public getConnectedPeers(): PeerInfo[] {
    const port = this.cfg.getSettings().port;
    const peers: PeerInfo[] = [];
    for (const client of this.clients.values()) {
      peers.push({
        id: `mobile:${client.deviceId}`,
        deviceId: client.deviceId,
        deviceName: client.deviceName,
        platform: client.platform,
        address: client.address,
        port,
        status: 'connected',
        source: 'mobile',
        lastSeen: client.lastSeen,
      });
    }
    return peers;
  }

  public broadcastHistory(items: ClipboardItem[]): void {
    if (this.clients.size === 0) return;
    const payload = JSON.stringify({
      kind: 'history',
      items: items.map(toMobileHistoryItem),
    });
    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        try {
          client.socket.send(payload);
        } catch {
          // ignore
        }
      }
    }
  }

  public broadcastStatus(): void {
    if (this.clients.size === 0) return;
    const settings = this.cfg.getSettings();
    const payload = JSON.stringify({
      kind: 'status',
      hostDeviceName: settings.deviceName,
      paused: settings.paused,
      maxImageSizeMB: settings.maxImageSizeMB,
    });
    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        try {
          client.socket.send(payload);
        } catch {
          // ignore
        }
      }
    }
  }

  public disconnectAllForPinChange(): void {
    if (this.clients.size === 0) return;
    for (const client of this.clients.values()) {
      try {
        client.socket.close(CLOSE_AUTH_FAILED, 'PIN changed');
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    this.emit('clients-changed');
  }

  public handleHttpRequest = (req: IncomingMessage, res: ServerResponse): void => {
    void this.routeHttp(req, res).catch(() => {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'Error interno del servidor.' });
      }
    });
  };

  public handleWsUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    const parsed = this.parseUrl(req);
    if (parsed.pathname !== '/mobile/ws') {
      return false;
    }

    const pin = this.cfg.getSettings().pin;
    const token = parsed.searchParams.get('t');
    if (!verifyMobileToken(token, pin)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return true;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      const deviceId =
        (parsed.searchParams.get('deviceId') || '').trim().slice(0, 64) ||
        `mob-${crypto.randomUUID().slice(0, 8)}`;
      const rawPlatform = (parsed.searchParams.get('platform') || '').trim();
      const platform =
        rawPlatform === 'android' || rawPlatform === 'ios' || rawPlatform === 'mobile'
          ? rawPlatform
          : detectPlatformFromUserAgent(req.headers['user-agent']);
      const fallbackName =
        platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android' : 'Celular';
      const deviceName =
        (parsed.searchParams.get('deviceName') || '').trim().slice(0, 32) || fallbackName;
      const address = cleanIp(req.socket.remoteAddress || 'unknown');

      // Replace previous socket for the same mobile deviceId
      const previous = this.clients.get(deviceId);
      if (previous && previous.socket !== ws) {
        try {
          previous.socket.close(1000, 'Replaced by new tab');
        } catch {
          // ignore
        }
      }

      const client: MobileWsClient = {
        socket: ws,
        deviceId,
        deviceName,
        platform,
        address,
        lastSeen: Date.now(),
      };
      this.clients.set(deviceId, client);
      this.emit('clients-changed');

      // Immediately push current status + history
      const settings = this.cfg.getSettings();
      try {
        ws.send(
          JSON.stringify({
            kind: 'status',
            hostDeviceName: settings.deviceName,
            paused: settings.paused,
            maxImageSizeMB: settings.maxImageSizeMB,
          })
        );
        ws.send(
          JSON.stringify({
            kind: 'history',
            items: this.cfg.getHistory().map(toMobileHistoryItem),
          })
        );
      } catch {
        // ignore
      }

      ws.on('message', (raw) => {
        client.lastSeen = Date.now();
        try {
          const msg = JSON.parse(raw.toString('utf8')) as {
            kind?: string;
            deviceName?: string;
          };
          if (msg.kind === 'rename' && typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
            client.deviceName = msg.deviceName.trim().slice(0, 32);
            this.emit('clients-changed');
          }
        } catch {
          // ignore malformed control messages
        }
      });

      ws.on('close', () => {
        const current = this.clients.get(deviceId);
        if (current && current.socket === ws) {
          this.clients.delete(deviceId);
          this.emit('clients-changed');
        }
      });

      ws.on('error', () => {
        // handled on close
      });
    });

    return true;
  };

  private parseUrl(req: IncomingMessage): URL {
    return new URL(req.url || '/', 'http://127.0.0.1');
  }

  private isAuthorized(req: IncomingMessage, url: URL): boolean {
    const pin = this.cfg.getSettings().pin;

    // 1. Bearer token header
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      const candidate = authHeader.slice(7).trim();
      if (verifyMobileToken(candidate, pin)) return true;
    }

    // 2. Query ?t=<token>
    const queryToken = url.searchParams.get('t');
    if (queryToken && verifyMobileToken(queryToken, pin)) {
      return true;
    }

    // 3. Direct PIN header (convenient for iOS Shortcuts / curl)
    const pinHeader = req.headers['x-clipbridge-pin'];
    if (typeof pinHeader === 'string' && this.verifyRawPin(pinHeader, pin)) {
      return true;
    }

    return false;
  }

  private verifyRawPin(candidate: string, actualPin: string): boolean {
    const a = Buffer.from(candidate.trim(), 'utf8');
    const b = Buffer.from(actualPin.trim(), 'utf8');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  private async routeHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method || 'GET').toUpperCase();
    const url = this.parseUrl(req);
    const pathname = url.pathname;

    if (method === 'GET' && (pathname === '/' || pathname === '/m')) {
      const html = renderMobileWebPage(this.cfg.getSettings().deviceName);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return;
    }

    if (method === 'GET' && pathname === '/manifest.webmanifest') {
      res.writeHead(200, {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(renderMobileManifest(this.cfg.getSettings().deviceName));
      return;
    }

    if (method === 'GET' && pathname === '/icon.svg') {
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
      });
      res.end(MOBILE_ICON_SVG);
      return;
    }

    if (method === 'POST' && pathname === '/api/mobile/auth') {
      let bodyBuf: Buffer;
      try {
        bodyBuf = await readRequestBody(req, 4096);
      } catch {
        sendJson(res, 400, { ok: false, error: 'Solicitud inválida.' });
        return;
      }

      let parsedBody: { pin?: string };
      try {
        parsedBody = JSON.parse(bodyBuf.toString('utf8')) as { pin?: string };
      } catch {
        sendJson(res, 400, { ok: false, error: 'JSON inválido.' });
        return;
      }

      const currentPin = this.cfg.getSettings().pin;
      if (typeof parsedBody.pin !== 'string' || !this.verifyRawPin(parsedBody.pin, currentPin)) {
        sendJson(res, 401, { ok: false, error: 'PIN incorrecto.' });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        token: deriveMobileToken(currentPin),
      });
      return;
    }

    // All endpoints below require authorization
    if (!this.isAuthorized(req, url)) {
      sendJson(res, 401, { ok: false, error: 'No autorizado. Escanea el QR o ingresa el PIN.' });
      return;
    }

    if (method === 'GET' && pathname === '/api/mobile/state') {
      const settings = this.cfg.getSettings();
      sendJson(res, 200, {
        ok: true,
        hostDeviceName: settings.deviceName,
        hostPlatform: normalizePlatform(process.platform),
        paused: settings.paused,
        maxImageSizeMB: settings.maxImageSizeMB,
        items: this.cfg.getHistory().map(toMobileHistoryItem),
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/mobile/latest') {
      const latest = this.cfg.getHistory()[0];
      if (!latest) {
        sendJson(res, 404, { ok: false, error: 'El historial está vacío.' });
        return;
      }
      if (url.searchParams.get('format') === 'json') {
        sendJson(res, 200, { ok: true, item: toMobileHistoryItem(latest) });
        return;
      }
      if (latest.type === 'image' && latest.imageDataUrl) {
        const parsedImg = parseDataUrl(latest.imageDataUrl);
        if (parsedImg) {
          res.writeHead(200, {
            'Content-Type': parsedImg.mime,
            'Content-Length': parsedImg.buffer.length,
            'Cache-Control': 'no-store',
          });
          res.end(parsedImg.buffer);
          return;
        }
      }
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(latest.text || '');
      return;
    }

    if (method === 'GET' && pathname.startsWith('/api/mobile/image/')) {
      const id = decodeURIComponent(pathname.slice('/api/mobile/image/'.length));
      const item = this.cfg.getHistoryItemById(id);
      if (!item || item.type !== 'image' || !item.imageDataUrl) {
        sendJson(res, 404, { ok: false, error: 'Imagen no encontrada.' });
        return;
      }
      const parsedImg = parseDataUrl(item.imageDataUrl);
      if (!parsedImg) {
        sendJson(res, 500, { ok: false, error: 'Imagen corrupta.' });
        return;
      }
      const ext = parsedImg.mime === 'image/png' ? 'png' : 'jpg';
      const asDownload = url.searchParams.get('download') === '1';
      res.writeHead(200, {
        'Content-Type': parsedImg.mime,
        'Content-Length': parsedImg.buffer.length,
        'Content-Disposition': `${asDownload ? 'attachment' : 'inline'}; filename="clipbridge-${item.id.slice(0, 8)}.${ext}"`,
        'Cache-Control': 'private, max-age=3600',
      });
      res.end(parsedImg.buffer);
      return;
    }

    if (method === 'POST' && pathname === '/api/mobile/send') {
      const settings = this.cfg.getSettings();
      if (settings.paused) {
        sendJson(res, 409, {
          ok: false,
          error: `La sincronización está pausada en ${settings.deviceName}.`,
        });
        return;
      }

      const maxBytes = settings.maxImageSizeMB * 1024 * 1024;
      let bodyBuf: Buffer;
      try {
        bodyBuf = await readRequestBody(req, Math.min(MAX_BODY_BYTES, Math.ceil(maxBytes * 1.45) + 65536));
      } catch (err) {
        const msg =
          (err as Error).message === 'PAYLOAD_TOO_LARGE'
            ? `La imagen supera el límite configurado (${settings.maxImageSizeMB} MB).`
            : 'Error al recibir los datos.';
        sendJson(res, 413, { ok: false, error: msg });
        return;
      }

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      const uaPlatform = detectPlatformFromUserAgent(req.headers['user-agent']);
      const defaultMobileName =
        uaPlatform === 'ios' ? 'iPhone' : uaPlatform === 'android' ? 'Android' : 'Celular';

      let item: ClipboardItem;

      if (contentType.startsWith('image/')) {
        // Direct raw binary upload (e.g., Apple Shortcuts)
        if (bodyBuf.length === 0) {
          sendJson(res, 400, { ok: false, error: 'Imagen vacía.' });
          return;
        }
        if (bodyBuf.length > maxBytes) {
          sendJson(res, 413, {
            ok: false,
            error: `La imagen supera el límite configurado (${settings.maxImageSizeMB} MB).`,
          });
          return;
        }
        const mime = contentType.split(';')[0].trim();
        const headerName = String(req.headers['x-clipbridge-device'] || '').trim().slice(0, 32);
        item = {
          id: crypto.randomUUID(),
          type: 'image',
          imageDataUrl: `data:${mime};base64,${bodyBuf.toString('base64')}`,
          hash: computeHash(bodyBuf),
          originDeviceId: `mobile-${uaPlatform}`,
          originDeviceName: headerName || defaultMobileName,
          originPlatform: uaPlatform,
          createdAt: Date.now(),
          byteSize: bodyBuf.length,
          pinned: false,
          synced: true,
        };
      } else if (contentType.startsWith('text/plain')) {
        const text = bodyBuf.toString('utf8');
        if (!text.trim()) {
          sendJson(res, 400, { ok: false, error: 'El texto está vacío.' });
          return;
        }
        const headerName = String(req.headers['x-clipbridge-device'] || '').trim().slice(0, 32);
        item = {
          id: crypto.randomUUID(),
          type: 'text',
          text,
          hash: computeHash(text),
          originDeviceId: `mobile-${uaPlatform}`,
          originDeviceName: headerName || defaultMobileName,
          originPlatform: uaPlatform,
          createdAt: Date.now(),
          byteSize: Buffer.byteLength(text, 'utf8'),
          pinned: false,
          synced: true,
        };
      } else {
        // Standard JSON payload from Mobile Web Companion
        let payload: {
          type?: string;
          text?: string;
          imageDataUrl?: string;
          imageWidth?: number;
          imageHeight?: number;
          deviceId?: string;
          deviceName?: string;
          platform?: string;
        };
        try {
          payload = JSON.parse(bodyBuf.toString('utf8'));
        } catch {
          sendJson(res, 400, { ok: false, error: 'JSON inválido.' });
          return;
        }

        const originPlatform =
          payload.platform === 'android' || payload.platform === 'ios' || payload.platform === 'mobile'
            ? payload.platform
            : uaPlatform;
        const originDeviceName =
          (payload.deviceName || '').trim().slice(0, 32) || defaultMobileName;
        const originDeviceId =
          (payload.deviceId || '').trim().slice(0, 64) || `mobile-${originPlatform}`;

        if (payload.type === 'image' && typeof payload.imageDataUrl === 'string') {
          const parsedImg = parseDataUrl(payload.imageDataUrl);
          if (!parsedImg || parsedImg.buffer.length === 0) {
            sendJson(res, 400, { ok: false, error: 'Formato de imagen inválido.' });
            return;
          }
          if (parsedImg.buffer.length > maxBytes) {
            sendJson(res, 413, {
              ok: false,
              error: `La imagen supera el límite configurado (${settings.maxImageSizeMB} MB).`,
            });
            return;
          }
          item = {
            id: crypto.randomUUID(),
            type: 'image',
            imageDataUrl: payload.imageDataUrl,
            imageWidth: typeof payload.imageWidth === 'number' ? payload.imageWidth : undefined,
            imageHeight: typeof payload.imageHeight === 'number' ? payload.imageHeight : undefined,
            hash: computeHash(parsedImg.buffer),
            originDeviceId,
            originDeviceName,
            originPlatform,
            createdAt: Date.now(),
            byteSize: parsedImg.buffer.length,
            pinned: false,
            synced: true,
          };
        } else if (payload.type === 'text' && typeof payload.text === 'string' && payload.text.length > 0) {
          item = {
            id: crypto.randomUUID(),
            type: 'text',
            text: payload.text,
            hash: computeHash(payload.text),
            originDeviceId,
            originDeviceName,
            originPlatform,
            createdAt: Date.now(),
            byteSize: Buffer.byteLength(payload.text, 'utf8'),
            pinned: false,
            synced: true,
          };
        } else {
          sendJson(res, 400, { ok: false, error: 'Contenido no soportado o vacío.' });
          return;
        }
      }

      const result = this.cfg.onReceiveItem(item);
      sendJson(res, 200, {
        ok: true,
        item: toMobileHistoryItem(result.saved),
        relayedTo: result.relayedTo,
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Ruta no encontrada.' });
  }
}
