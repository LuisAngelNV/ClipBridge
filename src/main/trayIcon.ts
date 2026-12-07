import { nativeImage, type NativeImage } from 'electron';

export type TrayIconState = 'connected' | 'idle' | 'paused';

const PALETTE: Record<TrayIconState, { bg: [number, number, number]; fg: [number, number, number] }> = {
  connected: { bg: [16, 185, 129], fg: [255, 255, 255] }, // Emerald
  idle: { bg: [99, 102, 241], fg: [255, 255, 255] },      // Indigo
  paused: { bg: [245, 158, 11], fg: [17, 24, 39] },       // Amber
};

/**
 * Generates a crisp 24x24 tray icon programmatically via raw BGRA bitmap
 * so it works identically on Windows 11 and macOS M1 without external icon assets.
 */
export function createTrayIcon(state: TrayIconState): NativeImage {
  const size = 24;
  const buffer = Buffer.alloc(size * size * 4);
  const { bg, fg } = PALETTE[state];

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    // Electron createFromBitmap expects BGRA on Windows/macOS
    buffer[idx] = b;
    buffer[idx + 1] = g;
    buffer[idx + 2] = r;
    buffer[idx + 3] = a;
  };

  // Rounded square badge background
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const dx = Math.max(0, 5 - x, x - (size - 6));
      const dy = Math.max(0, 5 - y, y - (size - 6));
      if (dx * dx + dy * dy <= 18) {
        setPixel(x, y, bg[0], bg[1], bg[2], 255);
      }
    }
  }

  // Draw minimalist clipboard glyph inside the badge
  // Top clip bar
  for (let y = 4; y <= 6; y++) {
    for (let x = 9; x <= 14; x++) {
      setPixel(x, y, fg[0], fg[1], fg[2], 255);
    }
  }
  // Clipboard outline
  for (let x = 6; x <= 17; x++) {
    setPixel(x, 7, fg[0], fg[1], fg[2], 255);
    setPixel(x, 18, fg[0], fg[1], fg[2], 255);
  }
  for (let y = 7; y <= 18; y++) {
    setPixel(6, y, fg[0], fg[1], fg[2], 255);
    setPixel(7, y, fg[0], fg[1], fg[2], 255);
    setPixel(16, y, fg[0], fg[1], fg[2], 255);
    setPixel(17, y, fg[0], fg[1], fg[2], 255);
  }
  // Two horizontal content lines
  for (let x = 9; x <= 14; x++) {
    setPixel(x, 11, fg[0], fg[1], fg[2], 255);
    setPixel(x, 14, fg[0], fg[1], fg[2], 255);
  }

  return nativeImage.createFromBitmap(buffer, {
    width: size,
    height: size,
    scaleFactor: 1.5,
  });
}
