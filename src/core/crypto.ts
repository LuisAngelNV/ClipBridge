import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_SALT = 'clipbridge-v1-lan-e2e-salt';
const IV_BYTES = 12;

export interface EncryptedEnvelope {
  v: 1;
  iv: string;
  tag: string;
  data: string;
}

const keyCache = new Map<string, Buffer>();

export function computeHash(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function deriveKey(pin: string): Buffer {
  const normalized = pin.trim();
  if (!normalized) {
    throw new Error('PIN must not be empty');
  }
  const cached = keyCache.get(normalized);
  if (cached) {
    return cached;
  }
  const key = crypto.scryptSync(normalized, KEY_SALT, 32);
  if (keyCache.size > 16) {
    keyCache.clear();
  }
  keyCache.set(normalized, key);
  return key;
}

export function encryptEnvelope(payload: unknown, pin: string): EncryptedEnvelope {
  const key = deriveKey(pin);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  };
}

export function decryptEnvelope<T>(envelope: unknown, pin: string): T {
  if (!isEncryptedEnvelope(envelope)) {
    throw new Error('Invalid encrypted envelope format');
  }

  const key = deriveKey(pin);
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const data = Buffer.from(envelope.data, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  try {
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    throw new Error('Decryption failed: wrong PIN or corrupted payload');
  }
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.v === 1 &&
    typeof candidate.iv === 'string' &&
    typeof candidate.tag === 'string' &&
    typeof candidate.data === 'string'
  );
}

export function generatePin(length = 6): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += crypto.randomInt(0, 10).toString();
  }
  return result;
}

export function deriveMobileToken(pin: string): string {
  const key = deriveKey(pin);
  return crypto
    .createHmac('sha256', key)
    .update('clipbridge-mobile-session-v1')
    .digest('hex')
    .slice(0, 24);
}

export function verifyMobileToken(candidate: string | null | undefined, pin: string): boolean {
  if (!candidate || typeof candidate !== 'string') return false;
  const expected = deriveMobileToken(pin);
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
