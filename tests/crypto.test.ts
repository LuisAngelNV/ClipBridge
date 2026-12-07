import { describe, expect, it } from 'vitest';
import {
  computeHash,
  decryptEnvelope,
  encryptEnvelope,
  generatePin,
} from '../src/core/crypto';

describe('crypto', () => {
  it('encrypts and decrypts payloads with matching PIN', () => {
    const payload = {
      kind: 'clipboard',
      text: 'docker compose up -d 🚀 ñáéíóú',
      size: 42,
    };

    const envelope = encryptEnvelope(payload, '123456');
    expect(envelope.v).toBe(1);
    expect(envelope.data).not.toContain('docker');

    const decoded = decryptEnvelope<typeof payload>(envelope, '123456');
    expect(decoded).toEqual(payload);
  });

  it('rejects decryption with wrong PIN', () => {
    const envelope = encryptEnvelope({ secret: 'token-abc' }, '111111');
    expect(() => decryptEnvelope(envelope, '222222')).toThrow(/Decryption failed/);
  });

  it('rejects tampered ciphertext', () => {
    const envelope = encryptEnvelope({ msg: 'hello' }, '654321');
    const tampered = {
      ...envelope,
      data: Buffer.from('corrupted-payload').toString('base64'),
    };
    expect(() => decryptEnvelope(tampered, '654321')).toThrow(/Decryption failed/);
  });

  it('computes deterministic SHA-256 hashes and valid PINs', () => {
    expect(computeHash('abc')).toBe(computeHash(Buffer.from('abc')));
    expect(computeHash('abc')).not.toBe(computeHash('abcd'));

    const pin = generatePin(6);
    expect(pin).toMatch(/^\d{6}$/);
  });
});
