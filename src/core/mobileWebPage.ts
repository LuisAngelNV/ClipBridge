export const MOBILE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <rect x="34" y="30" width="60" height="72" rx="10" fill="none" stroke="#ffffff" stroke-width="8"/>
  <rect x="48" y="20" width="32" height="16" rx="6" fill="#ffffff"/>
  <path d="M48 64h32M48 80h22" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
</svg>`;

export function renderMobileManifest(hostName: string): string {
  return JSON.stringify(
    {
      name: `ClipBridge · ${hostName}`,
      short_name: 'ClipBridge',
      start_url: '/m',
      display: 'standalone',
      background_color: '#0b1120',
      theme_color: '#0b1120',
      icons: [
        {
          src: '/icon.svg',
          sizes: 'any',
          type: 'image/svg+xml',
          purpose: 'any maskable',
        },
      ],
    },
    null,
    2
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMobileWebPage(hostDeviceName: string): string {
  const safeHost = escapeHtml(hostDeviceName);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#0b1120" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="ClipBridge" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <title>ClipBridge · ${safeHost}</title>
  <style>
    :root {
      --bg: #0b1120;
      --surface: #131c31;
      --surface-alt: #0f172a;
      --surface-hover: #1a2642;
      --border: #23304d;
      --border-strong: #33456b;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --dim: #64748b;
      --accent: #6366f1;
      --accent-hover: #4f46e5;
      --accent-soft: rgba(99, 102, 241, 0.18);
      --emerald: #10b981;
      --emerald-soft: rgba(16, 185, 129, 0.16);
      --amber: #f59e0b;
      --amber-soft: rgba(245, 158, 11, 0.16);
      --rose: #f43f5e;
      --rose-soft: rgba(244, 63, 94, 0.16);
      --radius: 14px;
      --radius-sm: 10px;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
    html, body {
      min-height: 100%;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
      font-size: 15px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    body {
      padding-bottom: max(28px, env(safe-area-inset-bottom));
    }
    button, input, textarea {
      font: inherit;
      color: inherit;
    }
    button { cursor: pointer; border: none; background: transparent; }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: max(12px, env(safe-area-inset-top)) 16px 12px;
      background: rgba(19, 28, 49, 0.94);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .brand-icon {
      width: 36px; height: 36px; border-radius: 10px;
      background: linear-gradient(135deg, #6366f1, #10b981);
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0;
    }
    .brand-title { font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
    .status-line {
      display: flex; align-items: center; gap: 6px;
      font-size: 12px; color: var(--muted);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: var(--dim); }
    .dot.ok { background: var(--emerald); box-shadow: 0 0 8px rgba(16, 185, 129, 0.7); }
    .dot.warn { background: var(--amber); }
    .dot.err { background: var(--rose); }

    .device-pill {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 10px; border-radius: 999px;
      background: var(--surface-alt); border: 1px solid var(--border);
      font-size: 12px; font-weight: 600; color: var(--muted);
      max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    .container {
      max-width: 600px;
      margin: 0 auto;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .card-title {
      font-size: 14px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .card-sub {
      font-size: 12px;
      color: var(--muted);
    }

    .photo-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .photo-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 18px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid rgba(99, 102, 241, 0.45);
      background: linear-gradient(180deg, rgba(99, 102, 241, 0.22), rgba(99, 102, 241, 0.1));
      color: #eef2ff;
      font-weight: 600;
      font-size: 14px;
      transition: transform 0.08s ease, background 0.15s ease;
    }
    .photo-btn.secondary {
      border-color: rgba(16, 185, 129, 0.45);
      background: linear-gradient(180deg, rgba(16, 185, 129, 0.2), rgba(16, 185, 129, 0.08));
      color: #d1fae5;
    }
    .photo-btn:active { transform: scale(0.97); }
    .photo-btn small { font-size: 11px; font-weight: 400; opacity: 0.8; }

    .opt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      background: var(--surface-alt);
      border: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
    }
    .opt-toggle {
      display: inline-flex;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 2px;
      gap: 2px;
    }
    .opt-toggle button {
      padding: 4px 9px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
    }
    .opt-toggle button.active {
      background: var(--accent);
      color: #fff;
    }

    .upload-banner {
      display: none;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--accent-soft);
      border: 1px solid rgba(99, 102, 241, 0.45);
      color: #e0e7ff;
      font-size: 13px;
      font-weight: 500;
    }
    .upload-banner.show { display: flex; }
    .spinner {
      width: 16px; height: 16px;
      border: 2px solid rgba(255,255,255,0.25);
      border-top-color: #fff;
      border-radius: 50%;
      animation: spin 0.75s linear infinite;
      flex-shrink: 0;
    }
    @keyframes spin { to { transform: rotate(360deg); } }

    .text-compose {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .textarea {
      width: 100%;
      min-height: 70px;
      max-height: 180px;
      resize: vertical;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
      font-size: 14px;
      outline: none;
    }
    .textarea:focus { border-color: var(--accent); }
    .compose-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 9px 14px;
      border-radius: var(--radius-sm);
      font-size: 13px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
    }
    .btn:active { transform: scale(0.98); }
    .btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .btn.copied {
      background: var(--emerald-soft);
      border-color: rgba(16, 185, 129, 0.5);
      color: #6ee7b7;
    }

    .history-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 0 2px;
    }
    .history-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .filter-pills {
      display: inline-flex;
      gap: 4px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 3px;
    }
    .filter-pill {
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }
    .filter-pill.active {
      background: var(--accent-soft);
      color: #c7d2fe;
    }

    .history-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .clip-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .clip-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: var(--muted);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--surface-alt);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .badge.win { color: #93c5fd; border-color: rgba(59, 130, 246, 0.4); background: rgba(59, 130, 246, 0.1); }
    .badge.mac { color: #cbd5e1; border-color: #475569; }
    .badge.mob { color: #a7f3d0; border-color: rgba(16, 185, 129, 0.45); background: var(--emerald-soft); }

    .clip-img-wrap {
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .clip-img {
      width: 100%;
      max-height: 260px;
      object-fit: contain;
      border-radius: 7px;
      background: repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%) 50% / 14px 14px;
    }
    .clip-img-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: var(--muted);
      padding: 0 2px;
    }
    .clip-text {
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      color: #e2e8f0;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 150px;
      overflow-y: auto;
    }
    .clip-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .empty {
      text-align: center;
      padding: 28px 16px;
      color: var(--muted);
      font-size: 13px;
      background: var(--surface);
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
    }

    .paused-banner {
      display: none;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--amber-soft);
      border: 1px solid rgba(245, 158, 11, 0.45);
      color: #fde68a;
      font-size: 13px;
    }
    .paused-banner.show { display: block; }

    /* PIN Auth overlay */
    .overlay {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgba(2, 6, 23, 0.92);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .overlay.show { display: flex; }
    .auth-card {
      width: 100%;
      max-width: 360px;
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 16px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .pin-input {
      width: 100%;
      padding: 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-strong);
      background: var(--surface-alt);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 18px;
      letter-spacing: 0.14em;
      text-align: center;
      outline: none;
    }
    .pin-input:focus { border-color: var(--accent); }
    .auth-err { color: #fda4af; font-size: 12.5px; min-height: 18px; }

    /* Lightbox */
    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: rgba(2, 6, 23, 0.95);
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 16px;
      gap: 12px;
    }
    .lightbox.show { display: flex; }
    .lightbox img {
      max-width: 100%;
      max-height: 74vh;
      object-fit: contain;
      border-radius: 10px;
      border: 1px solid var(--border-strong);
    }
    .lightbox-tip { font-size: 12px; color: var(--muted); text-align: center; }
    .lightbox-bar { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }

    .toast {
      position: fixed;
      left: 16px;
      right: 16px;
      bottom: max(18px, env(safe-area-inset-bottom));
      z-index: 70;
      max-width: 560px;
      margin: 0 auto;
      padding: 11px 14px;
      border-radius: var(--radius-sm);
      font-size: 13px;
      font-weight: 600;
      background: #1e293b;
      border: 1px solid var(--border-strong);
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.5);
      transform: translateY(120%);
      opacity: 0;
      transition: transform 0.2s ease, opacity 0.2s ease;
      pointer-events: none;
    }
    .toast.show { transform: translateY(0); opacity: 1; }
    .toast.ok { background: #064e3b; border-color: rgba(16, 185, 129, 0.55); color: #d1fae5; }
    .toast.warn { background: #78350f; border-color: rgba(245, 158, 11, 0.55); color: #fef3c7; }
    .toast.err { background: #881337; border-color: rgba(244, 63, 94, 0.55); color: #ffe4e6; }

    .hidden-input { display: none; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <div class="brand-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
        </svg>
      </div>
      <div style="min-width:0">
        <div class="brand-title">ClipBridge</div>
        <div class="status-line">
          <span id="statusDot" class="dot"></span>
          <span id="statusText">Conectando a ${safeHost}...</span>
        </div>
      </div>
    </div>
    <button id="deviceNameBtn" class="device-pill" title="Cambiar nombre de este celular">📱 Celular</button>
  </header>

  <main class="container">
    <div id="pausedBanner" class="paused-banner">
      La sincronización está pausada en ${safeHost}. Reanúdala en tu equipo para enviar o recibir.
    </div>

    <!-- Primary Image Transfer Card -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">📸 Enviar imágenes al portapapeles</div>
          <div class="card-sub">Llegan listas para pegar (Ctrl+V / Cmd+V) en tu PC y Mac</div>
        </div>
      </div>

      <div class="photo-grid">
        <button id="galleryBtn" class="photo-btn" type="button">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <polyline points="21 15 16 10 5 21"/>
          </svg>
          <span>Elegir fotos</span>
          <small>Galería (1 o varias)</small>
        </button>

        <button id="cameraBtn" class="photo-btn secondary" type="button">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
            <circle cx="12" cy="13" r="4"/>
          </svg>
          <span>Tomar foto</span>
          <small>Cámara directa</small>
        </button>
      </div>

      <input id="galleryInput" class="hidden-input" type="file" accept="image/*" multiple />
      <input id="cameraInput" class="hidden-input" type="file" accept="image/*" capture="environment" />

      <div class="opt-row">
        <span>Calidad de subida</span>
        <div class="opt-toggle">
          <button id="qualOpt" type="button" class="active">Rápida (HD)</button>
          <button id="qualOrig" type="button">Original</button>
        </div>
      </div>

      <div id="uploadBanner" class="upload-banner">
        <span class="spinner"></span>
        <span id="uploadText">Preparando imagen...</span>
      </div>
    </section>

    <!-- Quick Text Sender -->
    <section class="card">
      <div class="card-title">📝 Enviar texto o enlace</div>
      <div class="text-compose">
        <textarea id="textInput" class="textarea" placeholder="Pega o escribe texto, código o un enlace para enviarlo a tu PC/Mac..."></textarea>
        <div class="compose-actions">
          <button id="sendTextBtn" class="btn primary" type="button">Enviar texto</button>
        </div>
      </div>
    </section>

    <!-- Shared History -->
    <div class="history-header">
      <span class="history-title">Historial compartido</span>
      <div class="filter-pills">
        <button class="filter-pill active" data-filter="all" type="button">Todos</button>
        <button class="filter-pill" data-filter="image" type="button">Imágenes</button>
        <button class="filter-pill" data-filter="text" type="button">Texto</button>
      </div>
    </div>

    <div id="historyList" class="history-list">
      <div class="empty">Cargando historial...</div>
    </div>
  </main>

  <!-- PIN Login Overlay -->
  <div id="authOverlay" class="overlay">
    <form id="authForm" class="auth-card">
      <div class="card-title">🔒 Conectar a ClipBridge</div>
      <p class="card-sub">Ingresa el PIN que aparece en ClipBridge de tu PC/Mac o vuelve a escanear el código QR.</p>
      <input id="pinInput" class="pin-input" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="PIN (ej. 123456)" maxlength="16" required />
      <div id="authErr" class="auth-err"></div>
      <button class="btn primary" type="submit">Conectar</button>
    </form>
  </div>

  <!-- Image Lightbox -->
  <div id="lightbox" class="lightbox">
    <img id="lightboxImg" src="" alt="Vista previa" />
    <div class="lightbox-tip">En iPhone puedes mantener presionada la imagen para "Guardar en Fotos" o "Copiar".</div>
    <div class="lightbox-bar">
      <a id="lightboxDownload" class="btn primary" href="#" download>Descargar</a>
      <button id="lightboxClose" class="btn" type="button">Cerrar</button>
    </div>
  </div>

  <div id="toast" class="toast"></div>

  <script>
    (function () {
      const STORAGE_TOKEN = 'clipbridge_mobile_token';
      const STORAGE_ID = 'clipbridge_mobile_device_id';
      const STORAGE_NAME = 'clipbridge_mobile_device_name';
      const STORAGE_OPT = 'clipbridge_mobile_optimize';

      const ua = navigator.userAgent || '';
      const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isAndroid = /Android/i.test(ua);
      const detectedPlatform = isIOS ? 'ios' : isAndroid ? 'android' : 'mobile';

      let deviceId = localStorage.getItem(STORAGE_ID);
      if (!deviceId) {
        deviceId = 'mob-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
        localStorage.setItem(STORAGE_ID, deviceId);
      }

      let deviceName = localStorage.getItem(STORAGE_NAME) || (isIOS ? 'iPhone' : isAndroid ? 'Android' : 'Celular');
      let optimizeImages = localStorage.getItem(STORAGE_OPT) !== '0';
      let token = '';
      let hostDeviceName = ${JSON.stringify(hostDeviceName)};
      let maxImageSizeMB = 10;
      let isPaused = false;
      let historyItems = [];
      let activeFilter = 'all';
      let ws = null;
      let reconnectTimer = null;
      let toastTimer = null;

      // Read ?t= token from QR URL and clean address bar
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('t');
      if (urlToken) {
        token = urlToken.trim();
        localStorage.setItem(STORAGE_TOKEN, token);
        try {
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch {}
      } else {
        token = localStorage.getItem(STORAGE_TOKEN) || '';
      }

      const els = {
        statusDot: document.getElementById('statusDot'),
        statusText: document.getElementById('statusText'),
        deviceNameBtn: document.getElementById('deviceNameBtn'),
        pausedBanner: document.getElementById('pausedBanner'),
        galleryBtn: document.getElementById('galleryBtn'),
        cameraBtn: document.getElementById('cameraBtn'),
        galleryInput: document.getElementById('galleryInput'),
        cameraInput: document.getElementById('cameraInput'),
        qualOpt: document.getElementById('qualOpt'),
        qualOrig: document.getElementById('qualOrig'),
        uploadBanner: document.getElementById('uploadBanner'),
        uploadText: document.getElementById('uploadText'),
        textInput: document.getElementById('textInput'),
        sendTextBtn: document.getElementById('sendTextBtn'),
        historyList: document.getElementById('historyList'),
        authOverlay: document.getElementById('authOverlay'),
        authForm: document.getElementById('authForm'),
        pinInput: document.getElementById('pinInput'),
        authErr: document.getElementById('authErr'),
        lightbox: document.getElementById('lightbox'),
        lightboxImg: document.getElementById('lightboxImg'),
        lightboxDownload: document.getElementById('lightboxDownload'),
        lightboxClose: document.getElementById('lightboxClose'),
        toast: document.getElementById('toast'),
      };

      function refreshDevicePill() {
        els.deviceNameBtn.textContent = '📱 ' + deviceName;
      }
      refreshDevicePill();

      function refreshQualityToggle() {
        els.qualOpt.classList.toggle('active', optimizeImages);
        els.qualOrig.classList.toggle('active', !optimizeImages);
      }
      refreshQualityToggle();

      function showToast(msg, level) {
        els.toast.textContent = msg;
        els.toast.className = 'toast show ' + (level || '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          els.toast.classList.remove('show');
        }, 3200);
      }

      function setStatus(state, text) {
        els.statusDot.className = 'dot ' + state;
        els.statusText.textContent = text;
      }

      function setPausedUI(paused) {
        isPaused = Boolean(paused);
        els.pausedBanner.classList.toggle('show', isPaused);
      }

      function showAuth(message) {
        els.authErr.textContent = message || '';
        els.authOverlay.classList.add('show');
        setTimeout(() => els.pinInput.focus(), 100);
      }

      function hideAuth() {
        els.authOverlay.classList.remove('show');
        els.authErr.textContent = '';
      }

      function formatBytes(bytes) {
        if (!bytes) return '0 B';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
      }

      function formatTime(ts) {
        const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
        if (diff < 10) return 'ahora';
        if (diff < 60) return 'hace ' + diff + 's';
        const min = Math.floor(diff / 60);
        if (min < 60) return 'hace ' + min + ' min';
        const hr = Math.floor(min / 60);
        if (hr < 24) return 'hace ' + hr + ' h';
        return new Date(ts).toLocaleDateString();
      }

      function authHeaders(extra) {
        return Object.assign({ Authorization: 'Bearer ' + token }, extra || {});
      }

      function imageSrcFor(item, asDownload) {
        const q = '?t=' + encodeURIComponent(token) + (asDownload ? '&download=1' : '');
        return '/api/mobile/image/' + encodeURIComponent(item.id) + q;
      }

      function copyTextReliable(text) {
        if (navigator.clipboard && window.isSecureContext) {
          return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
        }
        return Promise.resolve(fallbackCopy(text));
      }

      function fallbackCopy(text) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.top = '-9999px';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          ta.setSelectionRange(0, text.length);
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          return ok;
        } catch {
          return false;
        }
      }

      function renderHistory() {
        const list = activeFilter === 'all'
          ? historyItems
          : historyItems.filter((item) => item.type === activeFilter);

        els.historyList.innerHTML = '';

        if (list.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = activeFilter === 'image'
            ? 'Aún no hay imágenes en el historial. Sube una foto arriba o haz una captura en tu PC/Mac.'
            : 'Sin elementos en el historial todavía.';
          els.historyList.appendChild(empty);
          return;
        }

        for (const item of list) {
          const card = document.createElement('article');
          card.className = 'clip-card';

          const meta = document.createElement('div');
          meta.className = 'clip-meta';

          const badge = document.createElement('span');
          const p = item.originPlatform;
          const badgeClass = p === 'darwin' ? 'mac' : p === 'win32' ? 'win' : (p === 'android' || p === 'ios' || p === 'mobile') ? 'mob' : '';
          const icon = p === 'android' || p === 'ios' || p === 'mobile' ? '📱 ' : p === 'darwin' ? '💻 ' : '🖥️ ';
          badge.className = 'badge ' + badgeClass;
          badge.textContent = icon + (item.originDeviceName || 'Equipo');

          const time = document.createElement('span');
          time.textContent = formatTime(item.createdAt);

          meta.appendChild(badge);
          meta.appendChild(time);
          card.appendChild(meta);

          if (item.type === 'image') {
            const wrap = document.createElement('div');
            wrap.className = 'clip-img-wrap';

            const img = document.createElement('img');
            img.className = 'clip-img';
            img.loading = 'lazy';
            img.src = imageSrcFor(item, false);
            img.alt = 'Imagen compartida';
            img.addEventListener('click', () => openLightbox(item));

            const info = document.createElement('div');
            info.className = 'clip-img-meta';
            const dims = document.createElement('span');
            dims.textContent = (item.imageWidth && item.imageHeight) ? (item.imageWidth + '×' + item.imageHeight + ' px') : 'Imagen';
            const size = document.createElement('span');
            size.textContent = formatBytes(item.byteSize);
            info.appendChild(dims);
            info.appendChild(size);

            wrap.appendChild(img);
            wrap.appendChild(info);
            card.appendChild(wrap);

            const actions = document.createElement('div');
            actions.className = 'clip-actions';

            const zoomBtn = document.createElement('button');
            zoomBtn.className = 'btn';
            zoomBtn.type = 'button';
            zoomBtn.textContent = 'Ver grande';
            zoomBtn.addEventListener('click', () => openLightbox(item));

            const dl = document.createElement('a');
            dl.className = 'btn primary';
            dl.href = imageSrcFor(item, true);
            dl.download = 'clipbridge-' + item.id.slice(0, 8) + '.jpg';
            dl.textContent = 'Descargar';

            actions.appendChild(zoomBtn);
            actions.appendChild(dl);
            card.appendChild(actions);
          } else {
            const textBox = document.createElement('div');
            textBox.className = 'clip-text';
            textBox.textContent = item.text || '';
            card.appendChild(textBox);

            const actions = document.createElement('div');
            actions.className = 'clip-actions';

            const copyBtn = document.createElement('button');
            copyBtn.className = 'btn primary';
            copyBtn.type = 'button';
            copyBtn.textContent = 'Copiar texto';
            copyBtn.addEventListener('click', async () => {
              const ok = await copyTextReliable(item.text || '');
              if (ok) {
                copyBtn.classList.add('copied');
                copyBtn.textContent = '✓ Copiado';
                setTimeout(() => {
                  copyBtn.classList.remove('copied');
                  copyBtn.textContent = 'Copiar texto';
                }, 1500);
              } else {
                showToast('Mantén presionado el texto para copiarlo.', 'warn');
              }
            });

            actions.appendChild(copyBtn);
            card.appendChild(actions);
          }

          els.historyList.appendChild(card);
        }
      }

      function openLightbox(item) {
        els.lightboxImg.src = imageSrcFor(item, false);
        els.lightboxDownload.href = imageSrcFor(item, true);
        els.lightboxDownload.download = 'clipbridge-' + item.id.slice(0, 8) + '.jpg';
        els.lightbox.classList.add('show');
      }

      els.lightboxClose.addEventListener('click', () => els.lightbox.classList.remove('show'));
      els.lightbox.addEventListener('click', (e) => {
        if (e.target === els.lightbox) els.lightbox.classList.remove('show');
      });

      async function fetchState() {
        if (!token) {
          setStatus('warn', 'Requiere PIN');
          showAuth('');
          return false;
        }
        try {
          const res = await fetch('/api/mobile/state', { headers: authHeaders() });
          if (res.status === 401) {
            setStatus('err', 'PIN inválido o actualizado');
            showAuth('El PIN cambió o es incorrecto. Ingrésalo para reconectar.');
            return false;
          }
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.json();
          hostDeviceName = data.hostDeviceName || hostDeviceName;
          maxImageSizeMB = data.maxImageSizeMB || 10;
          setPausedUI(data.paused);
          historyItems = Array.isArray(data.items) ? data.items : [];
          renderHistory();
          hideAuth();
          return true;
        } catch {
          setStatus('err', 'Sin conexión con ' + hostDeviceName);
          return false;
        }
      }

      function connectWs() {
        if (!token) return;
        if (ws) {
          try { ws.close(); } catch {}
          ws = null;
        }
        clearTimeout(reconnectTimer);

        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const qs = new URLSearchParams({
          t: token,
          deviceId: deviceId,
          deviceName: deviceName,
          platform: detectedPlatform,
        });
        ws = new WebSocket(proto + '//' + window.location.host + '/mobile/ws?' + qs.toString());

        ws.addEventListener('open', () => {
          setStatus('ok', 'Conectado a ' + hostDeviceName);
        });

        ws.addEventListener('message', (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.kind === 'history' && Array.isArray(msg.items)) {
              historyItems = msg.items;
              renderHistory();
            } else if (msg.kind === 'status') {
              if (msg.hostDeviceName) hostDeviceName = msg.hostDeviceName;
              if (msg.maxImageSizeMB) maxImageSizeMB = msg.maxImageSizeMB;
              setPausedUI(msg.paused);
              setStatus(isPaused ? 'warn' : 'ok', (isPaused ? 'Pausado · ' : 'Conectado a ') + hostDeviceName);
            } else if (msg.kind === 'ping') {
              ws.send(JSON.stringify({ kind: 'pong', ts: msg.ts }));
            }
          } catch {}
        });

        ws.addEventListener('close', (ev) => {
          ws = null;
          if (ev.code === 4001) {
            setStatus('err', 'PIN actualizado');
            showAuth('El PIN cambió en tu equipo. Ingresa el nuevo PIN o escanea el QR.');
            return;
          }
          setStatus('warn', 'Reconectando con ' + hostDeviceName + '...');
          reconnectTimer = setTimeout(() => {
            fetchState().then((ok) => { if (ok) connectWs(); });
          }, 2500);
        });
      }

      function loadImageFromFile(file) {
        return new Promise((resolve, reject) => {
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('No se pudo leer la imagen.'));
          };
          img.src = url;
        });
      }

      function readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Error al leer archivo.'));
          reader.readAsDataURL(file);
        });
      }

      function estimateDataUrlBytes(dataUrl) {
        const idx = dataUrl.indexOf(',');
        if (idx === -1) return 0;
        return Math.floor((dataUrl.length - idx - 1) * 0.75);
      }

      async function prepareImagePayload(file) {
        const maxBytes = maxImageSizeMB * 1024 * 1024;
        const isSupportedRaw = file.type === 'image/png' || file.type === 'image/jpeg';

        // Keep original PNG/JPEG untouched when user selected Original and it fits
        if (!optimizeImages && isSupportedRaw && file.size <= maxBytes) {
          const dataUrl = await readFileAsDataUrl(file);
          let width = 0;
          let height = 0;
          try {
            const img = await loadImageFromFile(file);
            width = img.naturalWidth;
            height = img.naturalHeight;
          } catch {}
          return { dataUrl, width, height, byteSize: file.size };
        }

        const img = await loadImageFromFile(file);
        let targetW = img.naturalWidth;
        let targetH = img.naturalHeight;
        const maxSide = optimizeImages ? 2048 : 4096;

        if (targetW > maxSide || targetH > maxSide) {
          const scale = maxSide / Math.max(targetW, targetH);
          targetW = Math.max(1, Math.round(targetW * scale));
          targetH = Math.max(1, Math.round(targetH * scale));
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        // Keep PNG for small screenshots if already PNG and under 1.5 MB
        const preferPng = file.type === 'image/png' && file.size < 1.5 * 1024 * 1024 && !optimizeImages;

        let quality = 0.86;
        let dataUrl = '';
        let attempt = 0;

        while (attempt < 5) {
          canvas.width = targetW;
          canvas.height = targetH;
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          dataUrl = preferPng
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', quality);

          const bytes = estimateDataUrlBytes(dataUrl);
          if (bytes <= maxBytes) {
            return { dataUrl, width: targetW, height: targetH, byteSize: bytes };
          }

          // Reduce quality / dimensions if still above maxBytes
          quality = Math.max(0.55, quality - 0.12);
          targetW = Math.max(400, Math.round(targetW * 0.78));
          targetH = Math.max(400, Math.round(targetH * 0.78));
          attempt++;
        }

        throw new Error('La imagen supera el límite de ' + maxImageSizeMB + ' MB.');
      }

      async function sendImageFiles(filesList) {
        const files = Array.from(filesList || []).filter((f) => f && f.type.startsWith('image/'));
        if (files.length === 0) return;

        els.uploadBanner.classList.add('show');
        let sentCount = 0;
        let lastSummary = '';

        try {
          for (let i = 0; i < files.length; i++) {
            const file = files[i];
            els.uploadText.textContent = files.length > 1
              ? 'Enviando foto ' + (i + 1) + ' de ' + files.length + '...'
              : 'Optimizando y enviando imagen...';

            const prepared = await prepareImagePayload(file);
            const res = await fetch('/api/mobile/send', {
              method: 'POST',
              headers: authHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({
                type: 'image',
                imageDataUrl: prepared.dataUrl,
                imageWidth: prepared.width,
                imageHeight: prepared.height,
                deviceId: deviceId,
                deviceName: deviceName,
                platform: detectedPlatform,
              }),
            });

            if (res.status === 401) {
              showAuth('Sesión expirada. Ingresa el PIN.');
              return;
            }
            const body = await res.json();
            if (!res.ok || !body.ok) {
              throw new Error(body.error || 'No se pudo enviar la imagen.');
            }
            sentCount++;
            lastSummary = formatBytes(prepared.byteSize);
          }

          if (sentCount > 0) {
            showToast(
              sentCount === 1
                ? 'Imagen enviada (' + lastSummary + ') — lista para pegar'
                : sentCount + ' imágenes enviadas al historial',
              'ok'
            );
          }
        } catch (err) {
          showToast(err.message || 'Error al enviar imagen.', 'err');
        } finally {
          els.uploadBanner.classList.remove('show');
          els.galleryInput.value = '';
          els.cameraInput.value = '';
        }
      }

      async function sendText() {
        const text = els.textInput.value;
        if (!text || !text.trim()) {
          showToast('Escribe o pega algún texto primero.', 'warn');
          return;
        }
        els.sendTextBtn.disabled = true;
        try {
          const res = await fetch('/api/mobile/send', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              type: 'text',
              text: text,
              deviceId: deviceId,
              deviceName: deviceName,
              platform: detectedPlatform,
            }),
          });
          if (res.status === 401) {
            showAuth('Sesión expirada. Ingresa el PIN.');
            return;
          }
          const body = await res.json();
          if (!res.ok || !body.ok) {
            throw new Error(body.error || 'No se pudo enviar el texto.');
          }
          els.textInput.value = '';
          showToast('Texto enviado — listo para pegar', 'ok');
        } catch (err) {
          showToast(err.message || 'Error al enviar texto.', 'err');
        } finally {
          els.sendTextBtn.disabled = false;
        }
      }

      // Wire events
      els.galleryBtn.addEventListener('click', () => els.galleryInput.click());
      els.cameraBtn.addEventListener('click', () => els.cameraInput.click());
      els.galleryInput.addEventListener('change', (e) => sendImageFiles(e.target.files));
      els.cameraInput.addEventListener('change', (e) => sendImageFiles(e.target.files));

      els.qualOpt.addEventListener('click', () => {
        optimizeImages = true;
        localStorage.setItem(STORAGE_OPT, '1');
        refreshQualityToggle();
      });
      els.qualOrig.addEventListener('click', () => {
        optimizeImages = false;
        localStorage.setItem(STORAGE_OPT, '0');
        refreshQualityToggle();
      });

      els.sendTextBtn.addEventListener('click', sendText);

      els.deviceNameBtn.addEventListener('click', () => {
        const next = window.prompt('Nombre de este dispositivo móvil:', deviceName);
        if (next && next.trim()) {
          deviceName = next.trim().slice(0, 32);
          localStorage.setItem(STORAGE_NAME, deviceName);
          refreshDevicePill();
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ kind: 'rename', deviceName: deviceName }));
          }
        }
      });

      document.querySelectorAll('.filter-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeFilter = btn.getAttribute('data-filter') || 'all';
          document.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          renderHistory();
        });
      });

      // Allow pasting images directly on desktop/tablet browsers
      window.addEventListener('paste', (e) => {
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        const imageFiles = [];
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith('image/')) {
            const f = items[i].getAsFile();
            if (f) imageFiles.push(f);
          }
        }
        if (imageFiles.length > 0) {
          e.preventDefault();
          sendImageFiles(imageFiles);
        }
      });

      els.authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pin = els.pinInput.value.trim();
        if (!pin) return;
        els.authErr.textContent = '';
        try {
          const res = await fetch('/api/mobile/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok || !data.token) {
            els.authErr.textContent = data.error || 'PIN incorrecto.';
            return;
          }
          token = data.token;
          localStorage.setItem(STORAGE_TOKEN, token);
          els.pinInput.value = '';
          const ok = await fetchState();
          if (ok) connectWs();
        } catch {
          els.authErr.textContent = 'No se pudo conectar con el equipo.';
        }
      });

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && token) {
          fetchState().then((ok) => {
            if (ok && (!ws || ws.readyState !== WebSocket.OPEN)) {
              connectWs();
            }
          });
        }
      });

      // Bootstrap
      fetchState().then((ok) => {
        if (ok) connectWs();
      });
    })();
  </script>
</body>
</html>`;
}
