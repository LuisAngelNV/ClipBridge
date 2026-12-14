import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ClipBridgeAPI,
  ClipboardItem,
  SyncStatus,
  ToastNotice,
} from '../shared/types';

const api: ClipBridgeAPI = {
  getState: () => ipcRenderer.invoke('clipbridge:get-state'),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('clipbridge:update-settings', patch),
  copyItemToLocal: (id: string) =>
    ipcRenderer.invoke('clipbridge:copy-local', id),
  sendItemToPeers: (id: string) =>
    ipcRenderer.invoke('clipbridge:send-item', id),
  sendCurrentClipboard: () =>
    ipcRenderer.invoke('clipbridge:send-current'),
  togglePinItem: (id: string) =>
    ipcRenderer.invoke('clipbridge:toggle-pin', id),
  deleteItem: (id: string) =>
    ipcRenderer.invoke('clipbridge:delete-item', id),
  clearHistory: (includePinned = false) =>
    ipcRenderer.invoke('clipbridge:clear-history', includePinned),
  addManualPeer: (hostOrIp: string) =>
    ipcRenderer.invoke('clipbridge:add-manual-peer', hostOrIp),
  removeManualPeer: (hostOrIp: string) =>
    ipcRenderer.invoke('clipbridge:remove-manual-peer', hostOrIp),
  regeneratePin: () =>
    ipcRenderer.invoke('clipbridge:regenerate-pin'),
  getMobileQr: (preferredIp?: string) =>
    ipcRenderer.invoke('clipbridge:get-mobile-qr', preferredIp),
  getItemImage: (id: string) =>
    ipcRenderer.invoke('clipbridge:get-item-image', id),
  hideWindow: () =>
    ipcRenderer.invoke('clipbridge:hide-window'),

  onHistoryUpdated: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, items: ClipboardItem[]) => cb(items);
    ipcRenderer.on('clipbridge:history-updated', listener);
    return () => ipcRenderer.off('clipbridge:history-updated', listener);
  },
  onStatusUpdated: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, status: SyncStatus) => cb(status);
    ipcRenderer.on('clipbridge:status-updated', listener);
    return () => ipcRenderer.off('clipbridge:status-updated', listener);
  },
  onSettingsUpdated: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings) => cb(settings);
    ipcRenderer.on('clipbridge:settings-updated', listener);
    return () => ipcRenderer.off('clipbridge:settings-updated', listener);
  },
  onToast: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, toast: ToastNotice) => cb(toast);
    ipcRenderer.on('clipbridge:toast', listener);
    return () => ipcRenderer.off('clipbridge:toast', listener);
  },
  onOpenMobileQr: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('clipbridge:open-mobile-qr', listener);
    return () => ipcRenderer.off('clipbridge:open-mobile-qr', listener);
  },
};

contextBridge.exposeInMainWorld('clipBridge', api);
