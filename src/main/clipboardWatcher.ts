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
  private running = false;
  private lastSeenHash: string | null = null;
  private suppressedHash: string | null = null;
  private lastClipboardSignature: string | null = null;
  private suppressedSignature: string | null = null;
  private readonly pollIntervalMs: number;
  private readonly getDeviceMeta: ClipboardWatcherOptions['getDeviceMeta'];

  constructor(options: ClipboardWatcherOptions) {
    super();
    this.pollIntervalMs = options.pollIntervalMs ?? 700;
    this.getDeviceMeta = options.getDeviceMeta;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;

    // Seed initial signature without expensive PNG/JPEG re-encoding so startup is instant
    this.lastClipboardSignature = this.readFastClipboardSignature();
    this.scheduleNextPoll();
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNextPoll(): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.running) return;
      try {
        this.pollOnce();
      } finally {
        this.scheduleNextPoll();
      }
    }, this.pollIntervalMs);
  }

  /**
   * Cheap change-detection fingerprint for the current system clipboard.
   * Avoids calling image.toPNG() / image.toJPEG() on every poll tick, which
   * otherwise saturates the main thread on macOS when a large photo is in NSPasteboard.
   */
  private readFastClipboardSignature(): string | null {
    const formats = clipboard.availableFormats();
    const hasImageFormat = formats.some((fmt) => fmt.toLowerCase().startsWith('image/'));

    if (hasImageFormat) {
      // Prefer raw encoded pasteboard buffers (zero pixel decode / zero re-encode)
      for (const fmt of ['public.png', 'image/png', 'PNG', 'public.jpeg', 'image/jpeg']) {
        try {
          const buf = clipboard.readBuffer(fmt);
          if (buf && buf.length > 0) {
            return `imgbuf:${fmt}:${buf.length}:${computeHash(buf)}`;
          }
        } catch {
          // Format not available on this OS
        }
      }

      const image = clipboard.readImage();
      if (!image.isEmpty()) {
        const size = image.getSize();
        const bitmap = image.toBitmap();
        return `imgbmp:${size.width}x${size.height}:${bitmap.length}:${computeHash(bitmap)}`;
      }
    }

    const text = clipboard.readText();
    if (text && text.length > 0) {
      return `txt:${text.length}:${computeHash(text)}`;
    }

    return null;
  }

  public readCurrent(): ClipboardSnapshotResult {
    const meta = this.getDeviceMeta();
    const formats = clipboard.availableFormats();
    const hasImageFormat = formats.some((fmt) => fmt.toLowerCase().startsWith('image/'));

    if (hasImageFormat) {
      const image = clipboard.readImage();
      if (!image.isEmpty()) {
        const size = image.getSize();
        const pixelCount = size.width * size.height;
        let buffer: Buffer;
        let mime: string;

        // Large photos / full-screen Retina screenshots (> 2.5 MP) encode much faster
        // and smaller directly as high-quality JPEG instead of running slow libpng first.
        if (pixelCount > 2_500_000) {
          buffer = image.toJPEG(88);
          mime = 'image/jpeg';
        } else {
          buffer = image.toPNG();
          mime = 'image/png';

          // Compress heavy PNGs (> 2 MB) to high-quality JPEG if smaller
          if (buffer.length > 2 * 1024 * 1024) {
            const jpegBuffer = image.toJPEG(85);
            if (jpegBuffer.length > 0 && jpegBuffer.length < buffer.length) {
              buffer = jpegBuffer;
              mime = 'image/jpeg';
            }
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
      // Record the exact post-write OS pasteboard signature so macOS color-space / TIFF
      // normalization never triggers a duplicate local-copy loop or re-encoding freeze.
      const writtenSig = this.readFastClipboardSignature();
      this.lastClipboardSignature = writtenSig;
      this.suppressedSignature = writtenSig;
      return true;
    }

    if (item.type === 'text' && typeof item.text === 'string') {
      clipboard.writeText(item.text);
      const writtenSig = `txt:${item.text.length}:${computeHash(item.text)}`;
      this.lastClipboardSignature = writtenSig;
      this.suppressedSignature = writtenSig;
      return true;
    }

    return false;
  }

  private pollOnce(): void {
    const signature = this.readFastClipboardSignature();
    if (!signature) return;

    if (signature === this.lastClipboardSignature) {
      return;
    }
    this.lastClipboardSignature = signature;

    if (signature === this.suppressedSignature) {
      this.suppressedSignature = null;
      return;
    }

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
