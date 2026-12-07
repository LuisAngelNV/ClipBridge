import { afterEach, describe, expect, it } from 'vitest';
import { computeHash } from '../src/core/crypto';
import { SyncEngine } from '../src/core/syncEngine';
import type { ClipboardItem } from '../src/shared/types';

const engines: SyncEngine[] = [];

afterEach(async () => {
  while (engines.length > 0) {
    const eng = engines.pop();
    if (eng) {
      await eng.stop();
    }
  }
});

function waitForCondition(check: () => boolean, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (check()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for condition'));
      }
    }, 40);
  });
}

describe('SyncEngine', () => {
  it('connects two peers over localhost and exchanges encrypted text and images', async () => {
    const peerA = new SyncEngine({
      deviceId: 'aaaa-win11',
      deviceName: 'Windows-11',
      platform: 'win32',
      pin: '778899',
      port: 0,
      enableMdns: false,
    });
    engines.push(peerA);
    const portA = await peerA.start();

    const peerB = new SyncEngine({
      deviceId: 'bbbb-macm1',
      deviceName: 'MacBook-M1',
      platform: 'darwin',
      pin: '778899',
      port: 0,
      manualPeers: [`127.0.0.1:${portA}`],
      enableMdns: false,
    });
    engines.push(peerB);
    await peerB.start();

    await waitForCondition(
      () =>
        peerA.getPeers().some((p) => p.status === 'connected' && p.deviceName === 'MacBook-M1') &&
        peerB.getPeers().some((p) => p.status === 'connected' && p.deviceName === 'Windows-11')
    );

    const receivedOnMac: ClipboardItem[] = [];
    peerB.on('clipboard-received', (item: ClipboardItem) => {
      receivedOnMac.push(item);
    });

    const textPayload: ClipboardItem = {
      id: 'c1',
      type: 'text',
      text: 'docker logs --tail 50 api',
      hash: computeHash('docker logs --tail 50 api'),
      originDeviceId: 'aaaa-win11',
      originDeviceName: 'Windows-11',
      originPlatform: 'win32',
      createdAt: Date.now(),
      byteSize: 25,
      pinned: false,
      synced: false,
    };

    const res = peerA.sendClipboardItem(textPayload);
    expect(res.ok).toBe(true);
    expect(res.sentTo).toBe(1);
    expect(res.peerNames).toEqual(['MacBook-M1']);

    await waitForCondition(() => receivedOnMac.length === 1);
    expect(receivedOnMac[0].text).toBe('docker logs --tail 50 api');
    expect(receivedOnMac[0].synced).toBe(true);

    // Test image transfer in reverse direction (Mac -> Windows)
    const receivedOnWin: ClipboardItem[] = [];
    peerA.on('clipboard-received', (item: ClipboardItem) => {
      receivedOnWin.push(item);
    });

    const sampleImg =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const imgPayload: ClipboardItem = {
      id: 'c2',
      type: 'image',
      imageDataUrl: sampleImg,
      imageWidth: 1,
      imageHeight: 1,
      hash: computeHash(sampleImg),
      originDeviceId: 'bbbb-macm1',
      originDeviceName: 'MacBook-M1',
      originPlatform: 'darwin',
      createdAt: Date.now(),
      byteSize: 68,
      pinned: false,
      synced: false,
    };

    const imgRes = peerB.sendClipboardItem(imgPayload);
    expect(imgRes.ok).toBe(true);
    await waitForCondition(() => receivedOnWin.length === 1);
    expect(receivedOnWin[0].type).toBe('image');
    expect(receivedOnWin[0].imageDataUrl).toBe(sampleImg);
  });

  it('rejects peers with mismatched PIN and emits auth-error', async () => {
    const peerA = new SyncEngine({
      deviceId: 'aaaa-win11',
      deviceName: 'Windows-11',
      platform: 'win32',
      pin: '111111',
      port: 0,
      enableMdns: false,
    });
    engines.push(peerA);
    const portA = await peerA.start();

    let authErrorMsg = '';
    peerA.on('auth-error', (msg: string) => {
      authErrorMsg = msg;
    });

    const peerB = new SyncEngine({
      deviceId: 'bbbb-macm1',
      deviceName: 'MacBook-M1',
      platform: 'darwin',
      pin: '999999',
      port: 0,
      manualPeers: [`127.0.0.1:${portA}`],
      enableMdns: false,
    });
    engines.push(peerB);
    await peerB.start();

    await waitForCondition(() => authErrorMsg.length > 0);
    expect(authErrorMsg).toContain('PIN');
    expect(peerA.getPeers().filter((p) => p.status === 'connected')).toHaveLength(0);
  });

  it('blocks sending when paused', async () => {
    const peerA = new SyncEngine({
      deviceId: 'aaaa-win11',
      deviceName: 'Windows-11',
      platform: 'win32',
      pin: '445566',
      port: 0,
      enableMdns: false,
    });
    engines.push(peerA);
    await peerA.start();

    peerA.setPaused(true);
    const res = peerA.sendClipboardItem({
      id: 'p1',
      type: 'text',
      text: 'secret-password',
      hash: computeHash('secret-password'),
      originDeviceId: 'aaaa-win11',
      originDeviceName: 'Windows-11',
      originPlatform: 'win32',
      createdAt: Date.now(),
      byteSize: 15,
      pinned: false,
      synced: false,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('pausada');
  });
});
