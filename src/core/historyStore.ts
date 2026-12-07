import fs from 'node:fs';
import path from 'node:path';
import type { ClipboardItem } from '../shared/types';

interface StoredHistoryEntry extends Omit<ClipboardItem, 'imageDataUrl'> {
  imageFile?: string;
  imageMime?: string;
}

interface StoredHistoryFile {
  version: 1;
  items: StoredHistoryEntry[];
}

export interface HistoryStoreOptions {
  storageDir?: string;
  maxItems?: number;
  persist?: boolean;
}

export class HistoryStore {
  private items: ClipboardItem[] = [];
  private maxItems: number;
  private persist: boolean;
  private readonly storageDir?: string;
  private readonly historyFilePath?: string;
  private readonly imagesDir?: string;

  constructor(options: HistoryStoreOptions = {}) {
    this.maxItems = Math.max(1, options.maxItems ?? 10);
    this.persist = Boolean(options.persist && options.storageDir);
    this.storageDir = options.storageDir;
    if (options.storageDir) {
      this.historyFilePath = path.join(options.storageDir, 'history.json');
      this.imagesDir = path.join(options.storageDir, 'images');
    }
  }

  public load(): ClipboardItem[] {
    if (!this.persist || !this.historyFilePath) {
      return this.getAll();
    }
    if (!fs.existsSync(this.historyFilePath)) {
      return this.getAll();
    }

    try {
      const raw = fs.readFileSync(this.historyFilePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredHistoryFile;
      if (!parsed || !Array.isArray(parsed.items)) {
        return this.getAll();
      }

      const loaded: ClipboardItem[] = [];
      for (const entry of parsed.items) {
        if (entry.type === 'image') {
          if (!entry.imageFile || !this.imagesDir) continue;
          const imgPath = path.join(this.imagesDir, entry.imageFile);
          if (!fs.existsSync(imgPath)) continue;
          const buf = fs.readFileSync(imgPath);
          const mime = entry.imageMime || 'image/png';
          loaded.push({
            id: entry.id,
            type: 'image',
            imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
            imageWidth: entry.imageWidth,
            imageHeight: entry.imageHeight,
            hash: entry.hash,
            originDeviceId: entry.originDeviceId,
            originDeviceName: entry.originDeviceName,
            originPlatform: entry.originPlatform,
            createdAt: entry.createdAt,
            byteSize: entry.byteSize,
            pinned: Boolean(entry.pinned),
            synced: Boolean(entry.synced),
          });
        } else if (entry.type === 'text' && typeof entry.text === 'string') {
          loaded.push({
            id: entry.id,
            type: 'text',
            text: entry.text,
            hash: entry.hash,
            originDeviceId: entry.originDeviceId,
            originDeviceName: entry.originDeviceName,
            originPlatform: entry.originPlatform,
            createdAt: entry.createdAt,
            byteSize: entry.byteSize,
            pinned: Boolean(entry.pinned),
            synced: Boolean(entry.synced),
          });
        }
      }

      this.items = loaded;
      this.enforceLimit();
      return this.getAll();
    } catch {
      this.items = [];
      return this.getAll();
    }
  }

  public getAll(): ClipboardItem[] {
    return this.items.map((item) => ({ ...item }));
  }

  public getById(id: string): ClipboardItem | undefined {
    const found = this.items.find((item) => item.id === id);
    return found ? { ...found } : undefined;
  }

  public add(item: ClipboardItem): ClipboardItem {
    const existingIndex = this.items.findIndex((entry) => entry.hash === item.hash);
    if (existingIndex !== -1) {
      const existing = this.items[existingIndex];
      const updated: ClipboardItem = {
        ...item,
        id: existing.id,
        pinned: existing.pinned || item.pinned,
        synced: existing.synced || item.synced,
      };
      this.items.splice(existingIndex, 1);
      this.items.unshift(updated);
      this.enforceLimit();
      this.saveToDisk();
      return { ...updated };
    }

    const copy = { ...item };
    this.items.unshift(copy);
    this.enforceLimit();
    this.saveToDisk();
    return { ...copy };
  }

  public markSynced(id: string): ClipboardItem | undefined {
    const target = this.items.find((entry) => entry.id === id);
    if (!target) return undefined;
    target.synced = true;
    this.saveToDisk();
    return { ...target };
  }

  public togglePin(id: string): ClipboardItem[] {
    const target = this.items.find((entry) => entry.id === id);
    if (target) {
      target.pinned = !target.pinned;
      this.enforceLimit();
      this.saveToDisk();
    }
    return this.getAll();
  }

  public remove(id: string): ClipboardItem[] {
    this.items = this.items.filter((entry) => entry.id !== id);
    this.saveToDisk();
    return this.getAll();
  }

  public clear(includePinned = false): ClipboardItem[] {
    this.items = includePinned ? [] : this.items.filter((entry) => entry.pinned);
    this.saveToDisk();
    return this.getAll();
  }

  public setLimit(maxItems: number): ClipboardItem[] {
    this.maxItems = Math.max(1, Math.min(100, Math.floor(maxItems)));
    this.enforceLimit();
    this.saveToDisk();
    return this.getAll();
  }

  public setPersist(persist: boolean): void {
    this.persist = Boolean(persist && this.storageDir);
    if (this.persist) {
      this.saveToDisk();
    } else {
      this.purgeDiskFiles();
    }
  }

  private enforceLimit(): void {
    // Evict oldest unpinned items first so pinned items survive rotation.
    while (this.items.length > this.maxItems) {
      let evictIndex = -1;
      for (let i = this.items.length - 1; i >= 0; i--) {
        if (!this.items[i].pinned) {
          evictIndex = i;
          break;
        }
      }
      if (evictIndex === -1) {
        // Every item is pinned: stop evicting pinned entries.
        break;
      }
      this.items.splice(evictIndex, 1);
    }
  }

  private saveToDisk(): void {
    if (!this.persist || !this.storageDir || !this.historyFilePath || !this.imagesDir) {
      return;
    }

    fs.mkdirSync(this.storageDir, { recursive: true });
    fs.mkdirSync(this.imagesDir, { recursive: true });

    const activeImageFiles = new Set<string>();
    const serializedItems: StoredHistoryEntry[] = [];

    for (const item of this.items) {
      if (item.type === 'image' && item.imageDataUrl) {
        const parsed = parseDataUrl(item.imageDataUrl);
        if (!parsed) continue;
        const ext = parsed.mime === 'image/jpeg' ? 'jpg' : 'png';
        const fileName = `${item.hash.slice(0, 24)}.${ext}`;
        const filePath = path.join(this.imagesDir, fileName);
        if (!fs.existsSync(filePath)) {
          fs.writeFileSync(filePath, parsed.buffer);
        }
        activeImageFiles.add(fileName);

        const { imageDataUrl: _omitted, ...rest } = item;
        serializedItems.push({
          ...rest,
          imageFile: fileName,
          imageMime: parsed.mime,
        });
      } else {
        const { imageDataUrl: _omitted, ...rest } = item;
        serializedItems.push(rest);
      }
    }

    const payload: StoredHistoryFile = {
      version: 1,
      items: serializedItems,
    };

    const tempPath = `${this.historyFilePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tempPath, this.historyFilePath);

    // Garbage-collect evicted image files
    if (fs.existsSync(this.imagesDir)) {
      for (const file of fs.readdirSync(this.imagesDir)) {
        if (!activeImageFiles.has(file)) {
          try {
            fs.unlinkSync(path.join(this.imagesDir, file));
          } catch {
            // ignore cleanup race
          }
        }
      }
    }
  }

  private purgeDiskFiles(): void {
    if (this.historyFilePath && fs.existsSync(this.historyFilePath)) {
      try {
        fs.unlinkSync(this.historyFilePath);
      } catch {
        // ignore
      }
    }
    if (this.imagesDir && fs.existsSync(this.imagesDir)) {
      try {
        fs.rmSync(this.imagesDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}

export function parseDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return {
    mime: match[1],
    buffer: Buffer.from(match[2], 'base64'),
  };
}
