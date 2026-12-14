import crypto from 'node:crypto';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  Tray,
} from 'electron';
import QRCode from 'qrcode';
import { deriveMobileToken, generatePin } from '../core/crypto';
import { HistoryStore, parseDataUrl } from '../core/historyStore';
import { MobileBridge } from '../core/mobileBridge';
import { SettingsStore } from '../core/settingsStore';
import { getLocalIPv4Addresses, SyncEngine } from '../core/syncEngine';
import type {
  AppSettings,
  ClipboardItem,
  MobileQrInfo,
  SendResult,
  SyncStatus,
  ToastNotice,
} from '../shared/types';
import { ClipboardWatcher } from './clipboardWatcher';
import { createTrayIcon } from './trayIcon';

const isDev = process.argv.includes('--dev');

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let settingsStore: SettingsStore;
let historyStore: HistoryStore;
let syncEngine: SyncEngine;
let mobileBridge: MobileBridge;
let watcher: ClipboardWatcher;
let isQuitting = false;
let shortcutsRegistered = { send: false, toggle: false };
const rendererThumbCache = new Map<string, string>();

function getRendererThumbnail(item: ClipboardItem): string | undefined {
  if (item.type !== 'image' || !item.imageDataUrl) return item.imageDataUrl;
  const cached = rendererThumbCache.get(item.hash);
  if (cached) return cached;

  // Small images (< 90 KB) don't need thumbnail downscaling
  if (item.byteSize > 0 && item.byteSize < 90 * 1024) {
    rendererThumbCache.set(item.hash, item.imageDataUrl);
    return item.imageDataUrl;
  }

  try {
    const parsed = parseDataUrl(item.imageDataUrl);
    if (!parsed) return item.imageDataUrl;
    const img = nativeImage.createFromBuffer(parsed.buffer);
    if (img.isEmpty()) return item.imageDataUrl;
    const size = img.getSize();
    const resized =
      size.width > 520 || size.height > 520
        ? size.width >= size.height
          ? img.resize({ width: 520, quality: 'good' })
          : img.resize({ height: 520, quality: 'good' })
        : img;
    const thumbBuf = resized.toJPEG(74);
    if (thumbBuf.length === 0) return item.imageDataUrl;
    const thumbUrl = `data:image/jpeg;base64,${thumbBuf.toString('base64')}`;
    if (rendererThumbCache.size > 60) {
      const oldestKey = rendererThumbCache.keys().next().value;
      if (oldestKey) rendererThumbCache.delete(oldestKey);
    }
    rendererThumbCache.set(item.hash, thumbUrl);
    return thumbUrl;
  } catch {
    return item.imageDataUrl;
  }
}

function buildRendererHistory(items: ClipboardItem[]): ClipboardItem[] {
  return items.map((item) =>
    item.type === 'image' ? { ...item, imageDataUrl: getRendererThumbnail(item) } : item
  );
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

function buildSyncStatus(): SyncStatus {
  const desktopPeers = syncEngine ? syncEngine.getPeers() : [];
  const mobilePeers = mobileBridge ? mobileBridge.getConnectedPeers() : [];
  const peers = [...desktopPeers, ...mobilePeers];
  const connectedCount = peers.filter((p) => p.status === 'connected').length;
  return {
    localIps: getLocalIPv4Addresses(),
    port: syncEngine ? syncEngine.getListeningPort() : settingsStore.get().port,
    peers,
    connectedCount,
    shortcutsRegistered: { ...shortcutsRegistered },
    lastError: syncEngine?.getLastError(),
  };
}

function pushToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function pushHistory(): void {
  const items = historyStore.getAll();
  pushToRenderer('clipbridge:history-updated', buildRendererHistory(items));
  mobileBridge?.broadcastHistory(items);
}

function pushStatus(): void {
  const status = buildSyncStatus();
  pushToRenderer('clipbridge:status-updated', status);
  refreshTray();
}

function pushSettings(): void {
  pushToRenderer('clipbridge:settings-updated', settingsStore.get());
  refreshTray();
}

function emitToast(
  level: ToastNotice['level'],
  message: string,
  showOsNotification = false
): void {
  const toast: ToastNotice = {
    id: crypto.randomUUID(),
    level,
    message,
    timestamp: Date.now(),
  };
  pushToRenderer('clipbridge:toast', toast);

  if (showOsNotification && Notification.isSupported()) {
    const n = new Notification({
      title: 'ClipBridge',
      body: message,
      silent: true,
    });
    n.show();
  }
}

function formatShortcutDisplay(accelerator: string): string {
  const isMac = process.platform === 'darwin';
  return accelerator
    .replace('CommandOrControl', isMac ? 'Cmd' : 'Ctrl')
    .replace('Alt', isMac ? 'Option' : 'Alt');
}

function registerShortcuts(): void {
  globalShortcut.unregisterAll();
  const settings = settingsStore.get();

  try {
    shortcutsRegistered.send = globalShortcut.register(settings.sendShortcut, () => {
      const result = handleSendCurrentClipboard();
      if (result.ok) {
        emitToast(
          'success',
          `Enviado a ${result.peerNames.join(', ')}`,
          !mainWindow?.isVisible()
        );
      } else {
        emitToast(
          'warning',
          result.reason || 'No se pudo enviar el portapapeles.',
          !mainWindow?.isVisible()
        );
      }
    });
  } catch {
    shortcutsRegistered.send = false;
  }

  try {
    shortcutsRegistered.toggle = globalShortcut.register(settings.toggleWindowShortcut, () => {
      toggleMainWindow();
    });
  } catch {
    shortcutsRegistered.toggle = false;
  }

  pushStatus();
}

function dispatchItemToAllPeers(item: ClipboardItem): SendResult {
  const settings = settingsStore.get();
  if (settings.paused) {
    return {
      ok: false,
      sentTo: 0,
      peerNames: [],
      reason: 'La sincronización está pausada.',
    };
  }

  const desktopRes = syncEngine.sendClipboardItem(item);
  const mobilePeers = mobileBridge ? mobileBridge.getConnectedPeers() : [];
  const mobileNames = mobilePeers.map((p) => p.deviceName);
  const allPeerNames = [...desktopRes.peerNames, ...mobileNames];

  if (allPeerNames.length === 0) {
    return desktopRes;
  }

  return {
    ok: true,
    sentTo: allPeerNames.length,
    peerNames: allPeerNames,
    item: { ...item, synced: true },
  };
}

function handleSendCurrentClipboard(): SendResult {
  const snapshot = watcher.readCurrent();
  if (snapshot.tooLarge) {
    const mb = ((snapshot.byteSize ?? 0) / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      sentTo: 0,
      peerNames: [],
      reason: `La imagen pesa ${mb} MB y supera el límite configurado (${settingsStore.get().maxImageSizeMB} MB).`,
    };
  }

  if (!snapshot.item) {
    return {
      ok: false,
      sentTo: 0,
      peerNames: [],
      reason: 'El portapapeles está vacío o contiene un formato no soportado.',
    };
  }

  const saved = historyStore.add(snapshot.item);
  const result = dispatchItemToAllPeers(saved);
  if (result.ok) {
    historyStore.markSynced(saved.id);
  }
  pushHistory();
  return result;
}

function handleSendItemById(id: string): SendResult {
  const item = historyStore.getById(id);
  if (!item) {
    return {
      ok: false,
      sentTo: 0,
      peerNames: [],
      reason: 'Elemento no encontrado en el historial.',
    };
  }

  const result = dispatchItemToAllPeers(item);
  if (result.ok) {
    historyStore.markSynced(item.id);
    pushHistory();
  }
  return result;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 460,
    height: 680,
    minWidth: 390,
    minHeight: 520,
    title: 'ClipBridge',
    backgroundColor: '#0f172a',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function toggleMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showMainWindow();
  }
}

function refreshTray(): void {
  if (!tray) return;
  const settings = settingsStore.get();
  const status = buildSyncStatus();

  const iconState = settings.paused
    ? 'paused'
    : status.connectedCount > 0
      ? 'connected'
      : 'idle';

  tray.setImage(createTrayIcon(iconState));

  const statusLabel = settings.paused
    ? 'Pausado'
    : status.connectedCount > 0
      ? `Conectado (${status.connectedCount} equipo${status.connectedCount > 1 ? 's' : ''})`
      : 'Esperando equipo en red local...';

  tray.setToolTip(`ClipBridge — ${statusLabel}`);

  const contextMenu = Menu.buildFromTemplate([
    { label: `ClipBridge (${statusLabel})`, enabled: false },
    { type: 'separator' },
    {
      label: `Abrir historial (${formatShortcutDisplay(settings.toggleWindowShortcut)})`,
      click: () => showMainWindow(),
    },
    {
      label: 'Conectar celular por QR...',
      click: () => {
        showMainWindow();
        pushToRenderer('clipbridge:open-mobile-qr', true);
      },
    },
    {
      label: `Enviar portapapeles ahora (${formatShortcutDisplay(settings.sendShortcut)})`,
      click: () => {
        const res = handleSendCurrentClipboard();
        emitToast(
          res.ok ? 'success' : 'warning',
          res.ok ? `Enviado a ${res.peerNames.join(', ')}` : (res.reason || 'Error al enviar'),
          true
        );
      },
    },
    { type: 'separator' },
    {
      label: settings.paused ? 'Reanudar sincronización' : 'Pausar sincronización',
      click: () => {
        const updated = settingsStore.update({ paused: !settings.paused });
        syncEngine.setPaused(updated.paused);
        mobileBridge?.broadcastStatus();
        pushSettings();
      },
    },
    {
      label:
        settings.syncMode === 'manual'
          ? 'Cambiar a modo Automático'
          : 'Cambiar a modo Manual (atajo)',
      click: () => {
        settingsStore.update({
          syncMode: settings.syncMode === 'manual' ? 'auto' : 'manual',
        });
        pushSettings();
      },
    },
    { type: 'separator' },
    {
      label: 'Salir de ClipBridge',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray(): void {
  tray = new Tray(createTrayIcon('idle'));
  tray.on('click', () => {
    toggleMainWindow();
  });
  refreshTray();
}

function registerIpcHandlers(): void {
  ipcMain.handle('clipbridge:get-state', () => ({
    settings: settingsStore.get(),
    history: buildRendererHistory(historyStore.getAll()),
    status: buildSyncStatus(),
  }));

  ipcMain.handle('clipbridge:update-settings', async (_event, patch: Partial<AppSettings>) => {
    const prev = settingsStore.get();
    const updated = settingsStore.update(patch);

    if (patch.historyLimit !== undefined && patch.historyLimit !== prev.historyLimit) {
      historyStore.setLimit(updated.historyLimit);
      pushHistory();
    }
    if (patch.persistHistory !== undefined && patch.persistHistory !== prev.persistHistory) {
      historyStore.setPersist(updated.persistHistory);
    }
    if (patch.paused !== undefined) {
      syncEngine.setPaused(updated.paused);
    }
    if (
      patch.pin !== undefined ||
      patch.port !== undefined ||
      patch.deviceName !== undefined ||
      patch.manualPeers !== undefined
    ) {
      await syncEngine.updateConfig({
        pin: updated.pin,
        port: updated.port,
        deviceName: updated.deviceName,
        manualPeers: updated.manualPeers,
      });
    }
    if (patch.pin !== undefined && patch.pin !== prev.pin) {
      mobileBridge?.disconnectAllForPinChange();
    } else if (
      patch.paused !== undefined ||
      patch.deviceName !== undefined ||
      patch.maxImageSizeMB !== undefined
    ) {
      mobileBridge?.broadcastStatus();
    }
    if (
      patch.sendShortcut !== undefined ||
      patch.toggleWindowShortcut !== undefined
    ) {
      registerShortcuts();
    }

    pushSettings();
    pushStatus();
    return updated;
  });

  ipcMain.handle('clipbridge:copy-local', (_event, id: string) => {
    const item = historyStore.getById(id);
    if (!item) return { ok: false };
    const ok = watcher.applyItemToLocalClipboard(item);
    return { ok };
  });

  ipcMain.handle('clipbridge:send-item', (_event, id: string) => {
    const res = handleSendItemById(id);
    if (res.ok) {
      emitToast('success', `Enviado a ${res.peerNames.join(', ')}`);
    } else {
      emitToast('warning', res.reason || 'No se pudo enviar el elemento.');
    }
    return res;
  });

  ipcMain.handle('clipbridge:send-current', () => {
    const res = handleSendCurrentClipboard();
    if (res.ok) {
      emitToast('success', `Portapapeles enviado a ${res.peerNames.join(', ')}`);
    } else {
      emitToast('warning', res.reason || 'No se pudo enviar el portapapeles.');
    }
    return res;
  });

  ipcMain.handle('clipbridge:toggle-pin', (_event, id: string) => {
    const items = historyStore.togglePin(id);
    pushHistory();
    return buildRendererHistory(items);
  });

  ipcMain.handle('clipbridge:delete-item', (_event, id: string) => {
    const items = historyStore.remove(id);
    pushHistory();
    return buildRendererHistory(items);
  });

  ipcMain.handle('clipbridge:clear-history', (_event, includePinned = false) => {
    const items = historyStore.clear(includePinned);
    pushHistory();
    return buildRendererHistory(items);
  });

  ipcMain.handle('clipbridge:add-manual-peer', async (_event, hostOrIp: string) => {
    const cleaned = hostOrIp.trim();
    const current = settingsStore.get();
    if (!cleaned) return current;
    const updated = settingsStore.update({
      manualPeers: [...current.manualPeers, cleaned],
    });
    await syncEngine.updateConfig({ manualPeers: updated.manualPeers });
    pushSettings();
    pushStatus();
    return updated;
  });

  ipcMain.handle('clipbridge:remove-manual-peer', async (_event, hostOrIp: string) => {
    const current = settingsStore.get();
    const updated = settingsStore.update({
      manualPeers: current.manualPeers.filter((p) => p !== hostOrIp),
    });
    await syncEngine.updateConfig({ manualPeers: updated.manualPeers });
    pushSettings();
    pushStatus();
    return updated;
  });

  ipcMain.handle('clipbridge:regenerate-pin', async () => {
    const updated = settingsStore.update({ pin: generatePin(6) });
    await syncEngine.updateConfig({ pin: updated.pin });
    mobileBridge?.disconnectAllForPinChange();
    pushSettings();
    pushStatus();
    return updated;
  });

  ipcMain.handle(
    'clipbridge:get-mobile-qr',
    async (_event, preferredIp?: string): Promise<MobileQrInfo | null> => {
      const availableIps = getLocalIPv4Addresses();
      if (availableIps.length === 0) return null;

      const selectedIp =
        preferredIp && availableIps.includes(preferredIp) ? preferredIp : availableIps[0];
      const settings = settingsStore.get();
      const port = syncEngine ? syncEngine.getListeningPort() : settings.port;
      const token = deriveMobileToken(settings.pin);
      const url = `http://${selectedIp}:${port}/m?t=${token}`;
      const displayUrl = `http://${selectedIp}:${port}/m`;

      const qrDataUrl = await QRCode.toDataURL(url, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });

      return {
        url,
        displayUrl,
        ip: selectedIp,
        port,
        qrDataUrl,
        availableIps,
      };
    }
  );

  ipcMain.handle('clipbridge:get-item-image', (_event, id: string): string | null => {
    const item = historyStore.getById(id);
    return item?.type === 'image' ? (item.imageDataUrl ?? null) : null;
  });

  ipcMain.handle('clipbridge:hide-window', () => {
    mainWindow?.hide();
  });
}

async function bootstrap(): Promise<void> {
  const storageDir = path.join(app.getPath('userData'), 'clipbridge-data');

  settingsStore = new SettingsStore(storageDir);
  const settings = settingsStore.load();

  historyStore = new HistoryStore({
    storageDir,
    maxItems: settings.historyLimit,
    persist: settings.persistHistory,
  });
  historyStore.load();

  mobileBridge = new MobileBridge({
    getSettings: () => {
      const s = settingsStore.get();
      return {
        deviceName: s.deviceName,
        pin: s.pin,
        paused: s.paused,
        maxImageSizeMB: s.maxImageSizeMB,
        port: syncEngine ? syncEngine.getListeningPort() : s.port,
      };
    },
    getHistory: () => historyStore.getAll(),
    getHistoryItemById: (id) => historyStore.getById(id),
    onReceiveItem: (incomingItem) => {
      let enriched = incomingItem;
      if (
        incomingItem.type === 'image' &&
        incomingItem.imageDataUrl &&
        (!incomingItem.imageWidth || !incomingItem.imageHeight)
      ) {
        const parsed = parseDataUrl(incomingItem.imageDataUrl);
        if (parsed) {
          const img = nativeImage.createFromBuffer(parsed.buffer);
          if (!img.isEmpty()) {
            const size = img.getSize();
            enriched = {
              ...incomingItem,
              imageWidth: size.width,
              imageHeight: size.height,
            };
          }
        }
      }

      const saved = historyStore.add({ ...enriched, synced: true });
      watcher.applyItemToLocalClipboard(saved);

      // Relay mobile item automatically to connected desktop peers (e.g. Mac M1 / Windows 11)
      const relay = syncEngine.sendClipboardItem(saved);
      pushHistory();

      const kindLabel = saved.type === 'image' ? 'Imagen' : 'Texto';
      const relaySuffix =
        relay.ok && relay.peerNames.length > 0
          ? ` (+ ${relay.peerNames.join(', ')})`
          : '';
      emitToast(
        'success',
        `${kindLabel} recibido de ${saved.originDeviceName}${relaySuffix} — listo para pegar`,
        !mainWindow?.isVisible()
      );

      return { saved, relayedTo: relay.peerNames };
    },
  });

  mobileBridge.on('clients-changed', () => {
    pushStatus();
  });

  syncEngine = new SyncEngine({
    deviceId: settings.deviceId,
    deviceName: settings.deviceName,
    pin: settings.pin,
    port: settings.port,
    manualPeers: settings.manualPeers,
    enableMdns: true,
    httpHandler: mobileBridge.handleHttpRequest,
    wsUpgradeHandler: mobileBridge.handleWsUpgrade,
  });
  syncEngine.setPaused(settings.paused);

  syncEngine.on('status-changed', () => {
    pushStatus();
  });

  syncEngine.on('auth-error', (message: string) => {
    emitToast('error', message, !mainWindow?.isVisible());
    pushStatus();
  });

  syncEngine.on('clipboard-received', (item: ClipboardItem) => {
    if (settingsStore.get().paused) return;
    const stored = historyStore.add({ ...item, synced: true });
    watcher.applyItemToLocalClipboard(stored);
    pushHistory();

    const kindLabel = stored.type === 'image' ? 'Imagen' : 'Texto';
    emitToast(
      'info',
      `${kindLabel} recibido de ${stored.originDeviceName} — listo para pegar`,
      !mainWindow?.isVisible()
    );
  });

  watcher = new ClipboardWatcher({
    pollIntervalMs: 700,
    getDeviceMeta: () => {
      const s = settingsStore.get();
      return {
        deviceId: s.deviceId,
        deviceName: s.deviceName,
        maxImageSizeMB: s.maxImageSizeMB,
      };
    },
  });

  watcher.on('local-copy', (item: ClipboardItem) => {
    const saved = historyStore.add(item);
    pushHistory();

    const currentSettings = settingsStore.get();
    if (currentSettings.syncMode === 'auto' && !currentSettings.paused) {
      const res = dispatchItemToAllPeers(saved);
      if (res.ok) {
        historyStore.markSynced(saved.id);
        pushHistory();
      }
    }
  });

  watcher.on('image-too-large', (byteSize: number) => {
    const mb = (byteSize / (1024 * 1024)).toFixed(1);
    emitToast(
      'warning',
      `Imagen copiada (${mb} MB) supera el límite de ${settingsStore.get().maxImageSizeMB} MB.`
    );
  });

  registerIpcHandlers();
  createWindow();
  createTray();
  registerShortcuts();

  try {
    await syncEngine.start();
  } catch (err) {
    emitToast('error', `Error al iniciar servidor LAN: ${(err as Error).message}`);
  }

  watcher.start();
  pushStatus();
}

app.whenReady().then(() => {
  void bootstrap();

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  watcher?.stop();
  mobileBridge?.stop();
  void syncEngine?.stop();
});

app.on('window-all-closed', () => {
  // Keep running in System Tray / Menu Bar until user chooses Quit
});
