export type PlatformType = 'win32' | 'darwin' | 'linux' | 'android' | 'ios' | 'mobile' | 'unknown';

export type SyncMode = 'manual' | 'auto';

export type ClipboardItemType = 'text' | 'image';

export interface ClipboardItem {
  id: string;
  type: ClipboardItemType;
  text?: string;
  imageDataUrl?: string;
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

export interface AppSettings {
  deviceId: string;
  deviceName: string;
  pin: string;
  port: number;
  syncMode: SyncMode;
  paused: boolean;
  historyLimit: number;
  maxImageSizeMB: number;
  persistHistory: boolean;
  manualPeers: string[];
  sendShortcut: string;
  toggleWindowShortcut: string;
}

export interface PeerInfo {
  id: string;
  deviceId?: string;
  deviceName: string;
  platform: PlatformType;
  address: string;
  port: number;
  status: 'connected' | 'discovered' | 'connecting' | 'disconnected';
  source: 'mdns' | 'manual' | 'incoming' | 'mobile';
  lastSeen: number;
}

export interface MobileQrInfo {
  url: string;
  displayUrl: string;
  ip: string;
  port: number;
  qrDataUrl: string;
  availableIps: string[];
}

export interface SyncStatus {
  localIps: string[];
  port: number;
  peers: PeerInfo[];
  connectedCount: number;
  shortcutsRegistered: {
    send: boolean;
    toggle: boolean;
  };
  lastError?: string;
}

export interface SendResult {
  ok: boolean;
  sentTo: number;
  peerNames: string[];
  reason?: string;
  item?: ClipboardItem;
}

export interface ToastNotice {
  id: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  timestamp: number;
}

export interface ClipBridgeAPI {
  getState: () => Promise<{
    settings: AppSettings;
    history: ClipboardItem[];
    status: SyncStatus;
  }>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  copyItemToLocal: (id: string) => Promise<{ ok: boolean }>;
  sendItemToPeers: (id: string) => Promise<SendResult>;
  sendCurrentClipboard: () => Promise<SendResult>;
  togglePinItem: (id: string) => Promise<ClipboardItem[]>;
  deleteItem: (id: string) => Promise<ClipboardItem[]>;
  clearHistory: (includePinned?: boolean) => Promise<ClipboardItem[]>;
  addManualPeer: (hostOrIp: string) => Promise<AppSettings>;
  removeManualPeer: (hostOrIp: string) => Promise<AppSettings>;
  regeneratePin: () => Promise<AppSettings>;
  getMobileQr: (preferredIp?: string) => Promise<MobileQrInfo | null>;
  getItemImage: (id: string) => Promise<string | null>;
  hideWindow: () => Promise<void>;
  onHistoryUpdated: (cb: (items: ClipboardItem[]) => void) => () => void;
  onStatusUpdated: (cb: (status: SyncStatus) => void) => () => void;
  onSettingsUpdated: (cb: (settings: AppSettings) => void) => () => void;
  onToast: (cb: (toast: ToastNotice) => void) => () => void;
  onOpenMobileQr: (cb: () => void) => () => void;
}
