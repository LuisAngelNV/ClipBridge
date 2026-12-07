import crypto from 'node:crypto';
import EventEmitter from 'node:events';
import { clipboard, nativeImage } from 'electron';
import { computeHash } from '../core/crypto';
import { parseDataUrl } from '../core/historyStore';
import { normalizePlatform } from '../core/syncEngine';
import type { ClipboardItem } from '../shared/types';

export interface ClipboardSnapshotResult {
  item?: ClipboardItem;
  tooLarge?: boolean;
  byteSize?: number;
}

export interface ClipboardWatcherOptions {
  pollIntervalMs?: number;
  getDeviceMeta: () => {
    deviceId: string;
    deviceName: string;
    maxImageSizeMB: number;
  };
}

export class ClipboardWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private lastSeenHash: string | null = null;
  private suppressedHash: string | null = null;
  private readonly pollIntervalMs: number;
  private readonly getDeviceMeta: ClipboardWatcherOptions['getDeviceMeta'];

  constructor(options: ClipboardWatcherOptions) {
    super();
    this.pollIntervalMs = options.pollIntervalMs ?? 450;
    this.getDeviceMeta = options.getDeviceMeta;
  }

  public start(): void {
    if (this.timer) return;
    // Seed initial hash so existing clipboard on startup is not treated as a brand new copy
    const initial = this.readCurrent();
    if (initial.item) {
      this.lastSeenHash = initial.item.hash;
    }

    this.timer = setInterval(() => {
      this.pollOnce();
    }, this.pollIntervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public readCurrent(): ClipboardSnapshotResult {
    const meta = this.getDeviceMeta();
    const formats = clipboard.availableFormats();
    const hasImageFormat = formats.some((fmt) => fmt.toLowerCase().startsWith('image/'));

    if (hasImageFormat) {
      const image = clipboard.readImage();
      if (!image.isEmpty()) {
        const size = image.getSize();
        let buffer = image.toPNG();
        let mime = 'image/png';

        // Compress heavy Retina screenshots (> 2 MB) to high-quality JPEG if smaller
        if (buffer.length > 2 * 1024 * 1024) {
          const jpegBuffer = image.toJPEG(85);
          if (jpegBuffer.length > 0 && jpegBuffer.length < buffer.length) {
            buffer = jpegBuffer;
            mime = 'image/jpeg';
          }
        }

        const maxBytes = meta.maxImageSizeMB * 1024 * 1024;
        if (buffer.length > maxBytes) {
          return {
            tooLarge: true,
            byteSize: buffer.length,
          };
        }

        const hash = computeHash(buffer);
        const item: ClipboardItem = {
          id: crypto.randomUUID(),
          type: 'image',
          imageDataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
          imageWidth: size.width,
          imageHeight: size.height,
          hash,
          originDeviceId: meta.deviceId,
          originDeviceName: meta.deviceName,
          originPlatform: normalizePlatform(process.platform),
          createdAt: Date.now(),
          byteSize: buffer.length,
          pinned: false,
          synced: false,
        };
        return { item };
      }
    }

    const text = clipboard.readText();
    if (text && text.length > 0) {
      const hash = computeHash(text);
      const item: ClipboardItem = {
        id: crypto.randomUUID(),
        type: 'text',
        text,
        hash,
        originDeviceId: meta.deviceId,
        originDeviceName: meta.deviceName,
        originPlatform: normalizePlatform(process.platform),
        createdAt: Date.now(),
        byteSize: Buffer.byteLength(text, 'utf8'),
        pinned: false,
        synced: false,
      };
      return { item };
    }

    return {};
  }

  public applyItemToLocalClipboard(item: ClipboardItem): boolean {
    this.suppressedHash = item.hash;
    this.lastSeenHash = item.hash;

    if (item.type === 'image' && item.imageDataUrl) {
      const parsed = parseDataUrl(item.imageDataUrl);
      if (!parsed) return false;
      const img = nativeImage.createFromBuffer(parsed.buffer);
      if (img.isEmpty()) return false;
      clipboard.writeImage(img);
      return true;
    }

    if (item.type === 'text' && typeof item.text === 'string') {
      clipboard.writeText(item.text);
      return true;
    }

    return false;
  }

  private pollOnce(): void {
    const result = this.readCurrent();
    if (result.tooLarge) {
      const tooLargeKey = `too-large:${result.byteSize}`;
      if (this.lastSeenHash !== tooLargeKey) {
        this.lastSeenHash = tooLargeKey;
        this.emit('image-too-large', result.byteSize ?? 0);
      }
      return;
    }

    const item = result.item;
    if (!item) return;

    if (item.hash === this.lastSeenHash) {
      return;
    }
    this.lastSeenHash = item.hash;

    if (item.hash === this.suppressedHash) {
      this.suppressedHash = null;
      return;
    }

    this.emit('local-copy', item);
  }
}
