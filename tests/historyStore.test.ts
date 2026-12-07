import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeHash } from '../src/core/crypto';
import { HistoryStore } from '../src/core/historyStore';
import type { ClipboardItem } from '../src/shared/types';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipbridge-hist-'));
  tempDirs.push(dir);
  return dir;
}

function makeTextItem(index: number, overrides: Partial<ClipboardItem> = {}): ClipboardItem {
  const text = overrides.text ?? `item-text-${index}`;
  return {
    id: `id-${index}`,
    type: 'text',
    text,
    hash: computeHash(text),
    originDeviceId: 'dev-win',
    originDeviceName: 'Windows-11',
    originPlatform: 'win32',
    createdAt: 1000 + index,
    byteSize: Buffer.byteLength(text, 'utf8'),
    pinned: false,
    synced: false,
    ...overrides,
  };
}

// 1x1 transparent PNG
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('HistoryStore', () => {
  it('enforces the 10-item limit and keeps newest entries', () => {
    const store = new HistoryStore({ maxItems: 10, persist: false });
    for (let i = 1; i <= 13; i++) {
      store.add(makeTextItem(i));
    }

    const items = store.getAll();
    expect(items).toHaveLength(10);
    expect(items[0].text).toBe('item-text-13');
    expect(items[9].text).toBe('item-text-4');
  });

  it('deduplicates by hash and moves existing entry to top while preserving pin', () => {
    const store = new HistoryStore({ maxItems: 10, persist: false });
    const first = store.add(makeTextItem(1));
    store.togglePin(first.id);
    store.add(makeTextItem(2));
    store.add(makeTextItem(3));

    store.add(makeTextItem(1, { createdAt: 9999, synced: true }));

    const items = store.getAll();
    expect(items).toHaveLength(3);
    expect(items[0].text).toBe('item-text-1');
    expect(items[0].pinned).toBe(true);
    expect(items[0].synced).toBe(true);
  });

  it('preserves pinned items when rotating past limit', () => {
    const store = new HistoryStore({ maxItems: 4, persist: false });
    const oldest = store.add(makeTextItem(1));
    store.togglePin(oldest.id);

    store.add(makeTextItem(2));
    store.add(makeTextItem(3));
    store.add(makeTextItem(4));
    store.add(makeTextItem(5));

    const texts = store.getAll().map((i) => i.text);
    expect(texts).toHaveLength(4);
    expect(texts).toContain('item-text-1');
    expect(texts).toContain('item-text-5');
    expect(texts).not.toContain('item-text-2');
  });

  it('persists text and images to disk and cleans up evicted images', () => {
    const dir = createTempDir();
    const store = new HistoryStore({ storageDir: dir, maxItems: 2, persist: true });

    const imgBuf = Buffer.from(SAMPLE_PNG_BASE64, 'base64');
    const imgDataUrl = `data:image/png;base64,${SAMPLE_PNG_BASE64}`;

    store.add({
      id: 'img-1',
      type: 'image',
      imageDataUrl: imgDataUrl,
      imageWidth: 1,
      imageHeight: 1,
      hash: computeHash(imgBuf),
      originDeviceId: 'dev-mac',
      originDeviceName: 'Mac-M1',
      originPlatform: 'darwin',
      createdAt: 100,
      byteSize: imgBuf.length,
      pinned: false,
      synced: true,
    });
    store.add(makeTextItem(1));

    // Reload from disk in a brand new HistoryStore instance
    const reloaded = new HistoryStore({ storageDir: dir, maxItems: 2, persist: true });
    const loadedItems = reloaded.load();
    expect(loadedItems).toHaveLength(2);
    expect(loadedItems[1].type).toBe('image');
    expect(loadedItems[1].imageDataUrl).toBe(imgDataUrl);

    const imagesDir = path.join(dir, 'images');
    expect(fs.readdirSync(imagesDir)).toHaveLength(1);

    // Add 2 more text items so the image is evicted from the 2-item limit
    reloaded.add(makeTextItem(2));
    reloaded.add(makeTextItem(3));
    expect(fs.readdirSync(imagesDir)).toHaveLength(0);
  });
});
