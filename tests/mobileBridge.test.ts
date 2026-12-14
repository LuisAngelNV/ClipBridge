import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { deriveMobileToken, verifyMobileToken } from '../src/core/crypto';
import { HistoryStore } from '../src/core/historyStore';
import { MobileBridge } from '../src/core/mobileBridge';
import { SyncEngine } from '../src/core/syncEngine';
import type { ClipboardItem } from '../src/shared/types';

const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const SAMPLE_PNG_DATA_URL = `data:image/png;base64,${SAMPLE_PNG_BASE64}`;

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) {
      await fn();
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
    }, 30);
  });
}

describe('MobileBridge', () => {
  it('derives deterministic PIN-bound mobile tokens and verifies them', () => {
    const tok1 = deriveMobileToken('654321');
    const tok2 = deriveMobileToken('654321');
    const tokOther = deriveMobileToken('123456');

    expect(tok1).toBe(tok2);
    expect(tok1).not.toBe(tokOther);
    expect(verifyMobileToken(tok1, '654321')).toBe(true);
    expect(verifyMobileToken(tok1, '123456')).toBe(false);
    expect(verifyMobileToken('', '654321')).toBe(false);
  });

  it('serves mobile UI, authenticates by PIN/token, receives images/text, and syncs live over WS while sharing port with desktop SyncEngine', async () => {
    let pin = '884422';
    let paused = false;
    const history = new HistoryStore({ maxItems: 10, persist: false });
    const receivedItems: ClipboardItem[] = [];

    let syncEngine: SyncEngine;
    const mobileBridge = new MobileBridge({
      getSettings: () => ({
        deviceName: 'Windows-11-Test',
        pin,
        paused,
        maxImageSizeMB: 5,
        port: syncEngine ? syncEngine.getListeningPort() : 0,
      }),
      getHistory: () => history.getAll(),
      getHistoryItemById: (id) => history.getById(id),
      onReceiveItem: (item) => {
        const saved = history.add(item);
        receivedItems.push(saved);
        mobileBridge.broadcastHistory(history.getAll());
        return { saved, relayedTo: [] };
      },
    });
    cleanups.push(() => mobileBridge.stop());

    syncEngine = new SyncEngine({
      deviceId: 'win-host-1',
      deviceName: 'Windows-11-Test',
      platform: 'win32',
      pin,
      port: 0,
      enableMdns: false,
      httpHandler: mobileBridge.handleHttpRequest,
      wsUpgradeHandler: mobileBridge.handleWsUpgrade,
    });
    cleanups.push(() => syncEngine.stop());

    const port = await syncEngine.start();
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Mobile HTML page loads without auth (PIN/token checked by API/WS)
    const htmlRes = await fetch(`${baseUrl}/m`);
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toContain('ClipBridge');
    expect(html).toContain('Windows-11-Test');

    // 2. Unauthenticated state request is rejected
    const unauthRes = await fetch(`${baseUrl}/api/mobile/state`);
    expect(unauthRes.status).toBe(401);

    // 3. Wrong PIN auth fails; right PIN auth returns valid token
    const badPinRes = await fetch(`${baseUrl}/api/mobile/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '000000' }),
    });
    expect(badPinRes.status).toBe(401);

    const okPinRes = await fetch(`${baseUrl}/api/mobile/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    expect(okPinRes.status).toBe(200);
    const { token } = (await okPinRes.json()) as { ok: boolean; token: string };
    expect(token).toBe(deriveMobileToken(pin));

    // 4. Connect mobile WebSocket and verify peer registration
    const wsMessages: Array<{ kind: string; items?: unknown[] }> = [];
    const ws = new WebSocket(
      `ws://127.0.0.1:${port}/mobile/ws?t=${encodeURIComponent(token)}&deviceId=iphone-1&deviceName=iPhone%20de%20Luis&platform=ios`
    );
    cleanups.push(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    });

    ws.on('message', (raw) => {
      wsMessages.push(JSON.parse(raw.toString('utf8')));
    });

    await waitForCondition(() => mobileBridge.getConnectedPeers().length === 1);
    expect(mobileBridge.getConnectedPeers()[0].deviceName).toBe('iPhone de Luis');
    expect(mobileBridge.getConnectedPeers()[0].platform).toBe('ios');
    expect(mobileBridge.getConnectedPeers()[0].source).toBe('mobile');

    // 5. Upload an image from mobile via JSON
    const sendImgRes = await fetch(`${baseUrl}/api/mobile/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'image',
        imageDataUrl: SAMPLE_PNG_DATA_URL,
        imageWidth: 1,
        imageHeight: 1,
        deviceId: 'iphone-1',
        deviceName: 'iPhone de Luis',
        platform: 'ios',
      }),
    });
    expect(sendImgRes.status).toBe(200);
    const sendImgBody = (await sendImgRes.json()) as {
      ok: boolean;
      item: { id: string; type: string; originPlatform: string };
    };
    expect(sendImgBody.ok).toBe(true);
    expect(sendImgBody.item.type).toBe('image');
    expect(sendImgBody.item.originPlatform).toBe('ios');
    expect(receivedItems).toHaveLength(1);

    // 6. Download the stored image back over HTTP
    const imgDownloadRes = await fetch(
      `${baseUrl}/api/mobile/image/${sendImgBody.item.id}?t=${encodeURIComponent(token)}&download=1`
    );
    expect(imgDownloadRes.status).toBe(200);
    expect(imgDownloadRes.headers.get('content-type')).toBe('image/png');
    expect(imgDownloadRes.headers.get('content-disposition')).toContain('attachment');
    const downloadedBuf = Buffer.from(await imgDownloadRes.arrayBuffer());
    expect(downloadedBuf.equals(Buffer.from(SAMPLE_PNG_BASE64, 'base64'))).toBe(true);

    // 7. Raw binary image upload using X-ClipBridge-Pin (Apple Shortcuts style)
    const rawUploadRes = await fetch(`${baseUrl}/api/mobile/send`, {
      method: 'POST',
      headers: {
        'X-ClipBridge-Pin': pin,
        'Content-Type': 'image/png',
        'X-ClipBridge-Device': 'iPhone Atajo',
      },
      body: Buffer.from(SAMPLE_PNG_BASE64, 'base64'),
    });
    expect(rawUploadRes.status).toBe(200);

    // 8. Verify live WS received updated history broadcast
    await waitForCondition(() =>
      wsMessages.some((m) => m.kind === 'history' && Array.isArray(m.items) && m.items.length >= 1)
    );

    // 9. Verify desktop SyncEngine peer can STILL connect on the exact same port!
    const macPeer = new SyncEngine({
      deviceId: 'mac-m1-peer',
      deviceName: 'MacBook-M1',
      platform: 'darwin',
      pin,
      port: 0,
      manualPeers: [`127.0.0.1:${port}`],
      enableMdns: false,
    });
    cleanups.push(() => macPeer.stop());
    await macPeer.start();

    await waitForCondition(() =>
      syncEngine.getPeers().some((p) => p.status === 'connected' && p.deviceName === 'MacBook-M1')
    );

    // 10. Verify paused blocks mobile send
    paused = true;
    const pausedRes = await fetch(`${baseUrl}/api/mobile/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type: 'text', text: 'blocked' }),
    });
    expect(pausedRes.status).toBe(409);

    // 11. Verify PIN change disconnects existing mobile WS
    let closedCode = 0;
    ws.once('close', (code) => {
      closedCode = code;
    });
    pin = '999888';
    mobileBridge.disconnectAllForPinChange();
    await waitForCondition(() => closedCode === 4001);
    expect(mobileBridge.getConnectedPeers()).toHaveLength(0);
  });
});
