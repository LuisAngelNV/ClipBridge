import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '../build/icon.png');

const SIZE = 512;
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);

function setPixel(x, y, r, g, b, a) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  const rowStart = y * (SIZE * 4 + 1);
  const idx = rowStart + 1 + x * 4;
  // Alpha blend over existing pixel
  const dstA = raw[idx + 3] / 255;
  const srcA = a / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  raw[idx] = Math.round((r * srcA + raw[idx] * dstA * (1 - srcA)) / outA);
  raw[idx + 1] = Math.round((g * srcA + raw[idx + 1] * dstA * (1 - srcA)) / outA);
  raw[idx + 2] = Math.round((b * srcA + raw[idx + 2] * dstA * (1 - srcA)) / outA);
  raw[idx + 3] = Math.round(outA * 255);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, radius) {
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

// 1. Rounded square background with Indigo -> Emerald diagonal gradient
const pad = 28;
const bgSize = SIZE - pad * 2;
const bgRadius = 110;

for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0; // PNG filter type 0
  for (let x = 0; x < SIZE; x++) {
    if (insideRoundedRect(x, y, pad, pad, bgSize, bgSize, bgRadius)) {
      const t = (x + y) / (SIZE * 2);
      const r = Math.round(79 * (1 - t) + 16 * t);
      const g = Math.round(70 * (1 - t) + 185 * t);
      const b = Math.round(229 * (1 - t) + 129 * t);
      setPixel(x, y, r, g, b, 255);
    }
  }
}

// 2. White clipboard body (outlined rounded rect)
for (let y = 126; y <= 408; y++) {
  for (let x = 136; x <= 376; x++) {
    const inOuter = insideRoundedRect(x, y, 136, 126, 240, 282, 34);
    const inInner = insideRoundedRect(x, y, 166, 156, 180, 222, 18);
    if (inOuter && !inInner) {
      setPixel(x, y, 255, 255, 255, 255);
    }
  }
}

// 3. Top clipboard clasp
for (let y = 94; y <= 162; y++) {
  for (let x = 196; x <= 316; x++) {
    if (insideRoundedRect(x, y, 196, 94, 120, 68, 22)) {
      setPixel(x, y, 255, 255, 255, 255);
    }
  }
}
// Inner pill cutout inside clasp
for (let y = 114; y <= 142; y++) {
  for (let x = 224; x <= 288; x++) {
    if (insideRoundedRect(x, y, 224, 114, 64, 28, 12)) {
      const t = (x + y) / (SIZE * 2);
      const r = Math.round(79 * (1 - t) + 16 * t);
      const g = Math.round(70 * (1 - t) + 185 * t);
      const b = Math.round(229 * (1 - t) + 129 * t);
      setPixel(x, y, r, g, b, 255);
    }
  }
}

// 4. Three horizontal content lines (representing clipboard history + sync)
const lines = [
  { y: 210, x1: 196, x2: 316 },
  { y: 264, x1: 196, x2: 316 },
  { y: 318, x1: 196, x2: 274 },
];
for (const line of lines) {
  for (let y = line.y; y <= line.y + 24; y++) {
    for (let x = line.x1; x <= line.x2; x++) {
      if (insideRoundedRect(x, y, line.x1, line.y, line.x2 - line.x1, 24, 12)) {
        setPixel(x, y, 255, 255, 255, 235);
      }
    }
  }
}

// Encode PNG chunks
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const compressed = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  makeChunk('IHDR', ihdr),
  makeChunk('IDAT', compressed),
  makeChunk('IEND', Buffer.alloc(0)),
]);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes)`);
