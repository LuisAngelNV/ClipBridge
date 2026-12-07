import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppSettings } from '../shared/types';
import { generatePin } from './crypto';

export const DEFAULT_PORT = 45821;

export function createDefaultSettings(): AppSettings {
  const defaultName =
    os.hostname() || (process.platform === 'darwin' ? 'Mac' : 'Windows');

  return {
    deviceId: crypto.randomUUID(),
    deviceName: defaultName,
    pin: generatePin(6),
    port: DEFAULT_PORT,
    syncMode: 'manual',
    paused: false,
    historyLimit: 10,
    maxImageSizeMB: 10,
    persistHistory: true,
    manualPeers: [],
    sendShortcut: 'CommandOrControl+Alt+C',
    toggleWindowShortcut: 'CommandOrControl+Alt+V',
  };
}

export class SettingsStore {
  private settings: AppSettings;
  private readonly filePath: string;

  constructor(storageDir: string) {
    this.filePath = path.join(storageDir, 'settings.json');
    this.settings = createDefaultSettings();
  }

  public load(): AppSettings {
    if (!fs.existsSync(this.filePath)) {
      this.save();
      return this.get();
    }

    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      const defaults = createDefaultSettings();
      this.settings = {
        ...defaults,
        ...parsed,
        deviceId: parsed.deviceId || defaults.deviceId,
        pin: parsed.pin && parsed.pin.trim() ? parsed.pin.trim() : defaults.pin,
        port: clampInt(parsed.port, 1024, 65535, DEFAULT_PORT),
        historyLimit: clampInt(parsed.historyLimit, 1, 100, 10),
        maxImageSizeMB: clampInt(parsed.maxImageSizeMB, 1, 30, 10),
        manualPeers: Array.isArray(parsed.manualPeers)
          ? parsed.manualPeers.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          : [],
      };
      this.save();
    } catch {
      this.settings = createDefaultSettings();
      this.save();
    }

    return this.get();
  }

  public get(): AppSettings {
    return {
      ...this.settings,
      manualPeers: [...this.settings.manualPeers],
    };
  }

  public update(patch: Partial<AppSettings>): AppSettings {
    const next: AppSettings = {
      ...this.settings,
      ...patch,
    };

    next.deviceId = this.settings.deviceId;
    next.deviceName = (next.deviceName || '').trim() || this.settings.deviceName;
    next.pin = (next.pin || '').trim() || this.settings.pin;
    next.port = clampInt(next.port, 1024, 65535, this.settings.port);
    next.historyLimit = clampInt(next.historyLimit, 1, 100, this.settings.historyLimit);
    next.maxImageSizeMB = clampInt(next.maxImageSizeMB, 1, 30, this.settings.maxImageSizeMB);
    next.manualPeers = Array.from(
      new Set((next.manualPeers || []).map((p) => p.trim()).filter(Boolean))
    );

    this.settings = next;
    this.save();
    return this.get();
  }

  private save(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(this.settings, null, 2), 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? Math.floor(value) : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}
