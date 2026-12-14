import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clipboard,
  Copy,
  Image as ImageIcon,
  Laptop,
  Lock,
  Monitor,
  Pause,
  Pin,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Settings,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ClipboardItem,
  MobileQrInfo,
  SyncStatus,
  ToastNotice,
} from '../shared/types';

type TabView = 'history' | 'settings';
type FilterKind = 'all' | 'text' | 'image';

const isMacUI = navigator.userAgent.includes('Mac');

function formatShortcut(accelerator: string): string {
  return accelerator
    .replace('CommandOrControl', isMacUI ? 'Cmd' : 'Ctrl')
    .replace('Alt', isMacUI ? 'Option' : 'Alt');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return 'ahora';
  if (diffSec < 60) return `hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `hace ${diffHr} h`;
  return new Date(timestamp).toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [history, setHistory] = useState<ClipboardItem[]>([]);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [tab, setTab] = useState<TabView>('history');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [lightboxItem, setLightboxItem] = useState<ClipboardItem | null>(null);
  const [lightboxFullImage, setLightboxFullImage] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrInfo, setQrInfo] = useState<MobileQrInfo | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [selectedQrIp, setSelectedQrIp] = useState<string>('');

  // Settings form drafts
  const [deviceNameDraft, setDeviceNameDraft] = useState('');
  const [pinDraft, setPinDraft] = useState('');
  const [manualPeerDraft, setManualPeerDraft] = useState('');
  const [sendShortcutDraft, setSendShortcutDraft] = useState('');
  const [toggleShortcutDraft, setToggleShortcutDraft] = useState('');

  const addLocalToast = (level: ToastNotice['level'], message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-2), { id, level, message, timestamp: Date.now() }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  };

  useEffect(() => {
    let mounted = true;

    window.clipBridge.getState().then((initial) => {
      if (!mounted) return;
      setSettings(initial.settings);
      setHistory(initial.history);
      setStatus(initial.status);
      setDeviceNameDraft(initial.settings.deviceName);
      setPinDraft(initial.settings.pin);
      setSendShortcutDraft(initial.settings.sendShortcut);
      setToggleShortcutDraft(initial.settings.toggleWindowShortcut);
    });

    const unsubHistory = window.clipBridge.onHistoryUpdated((items) => {
      setHistory(items);
    });
    const unsubStatus = window.clipBridge.onStatusUpdated((nextStatus) => {
      setStatus(nextStatus);
    });
    const unsubSettings = window.clipBridge.onSettingsUpdated((nextSettings) => {
      setSettings(nextSettings);
      setDeviceNameDraft(nextSettings.deviceName);
      setPinDraft(nextSettings.pin);
      setSendShortcutDraft(nextSettings.sendShortcut);
      setToggleShortcutDraft(nextSettings.toggleWindowShortcut);
    });
    const unsubToast = window.clipBridge.onToast((toast) => {
      setToasts((prev) => [...prev.slice(-2), toast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 3600);
    });
    const unsubOpenQr = window.clipBridge.onOpenMobileQr(() => {
      setQrModalOpen(true);
    });

    return () => {
      mounted = false;
      unsubHistory();
      unsubStatus();
      unsubSettings();
      unsubToast();
      unsubOpenQr();
    };
  }, []);

  useEffect(() => {
    if (!qrModalOpen) return;
    let active = true;
    setQrLoading(true);
    window.clipBridge
      .getMobileQr(selectedQrIp || undefined)
      .then((info) => {
        if (!active) return;
        setQrInfo(info);
        if (info && !selectedQrIp) {
          setSelectedQrIp(info.ip);
        }
      })
      .finally(() => {
        if (active) setQrLoading(false);
      });
    return () => {
      active = false;
    };
  }, [qrModalOpen, selectedQrIp, settings?.pin, status?.port]);

  useEffect(() => {
    if (!lightboxItem) {
      setLightboxFullImage(null);
      return;
    }
    let active = true;
    setLightboxFullImage(null);
    window.clipBridge.getItemImage(lightboxItem.id).then((fullDataUrl) => {
      if (active && fullDataUrl) {
        setLightboxFullImage(fullDataUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [lightboxItem?.id]);

  const filteredHistory = useMemo(() => {
    if (filter === 'all') return history;
    return history.filter((item) => item.type === filter);
  }, [history, filter]);

  const connectedPeers = useMemo(
    () => (status?.peers ?? []).filter((p) => p.status === 'connected'),
    [status]
  );

  const connectedMobilePeers = useMemo(
    () => connectedPeers.filter((p) => p.source === 'mobile'),
    [connectedPeers]
  );

  if (!settings || !status) {
    return (
      <div className="app-shell">
        <div className="empty-state">
          <p>Cargando ClipBridge...</p>
        </div>
      </div>
    );
  }

  const connectionLabel = settings.paused
    ? 'Sincronización pausada'
    : connectedPeers.length > 0
      ? `Conectado a ${connectedPeers.map((p) => p.deviceName).join(', ')}`
      : 'Esperando equipo en red local...';

  const statusDotClass = settings.paused
    ? 'paused'
    : connectedPeers.length > 0
      ? 'connected'
      : 'idle';

  const handleCopyLocal = async (id: string) => {
    const res = await window.clipBridge.copyItemToLocal(id);
    if (res.ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    }
  };

  const handleSendItem = async (id: string) => {
    await window.clipBridge.sendItemToPeers(id);
  };

  const handleSendCurrent = async () => {
    await window.clipBridge.sendCurrentClipboard();
  };

  const handleTogglePause = async () => {
    await window.clipBridge.updateSettings({ paused: !settings.paused });
  };

  const handleSaveIdentityAndPin = async () => {
    const trimmedPin = pinDraft.trim();
    if (trimmedPin.length < 4) {
      addLocalToast('warning', 'Usa un PIN de al menos 4 caracteres.');
      return;
    }
    await window.clipBridge.updateSettings({
      deviceName: deviceNameDraft.trim() || settings.deviceName,
      pin: trimmedPin,
    });
    addLocalToast('success', 'Nombre y PIN actualizados.');
  };

  const handleSaveShortcuts = async () => {
    await window.clipBridge.updateSettings({
      sendShortcut: sendShortcutDraft.trim() || settings.sendShortcut,
      toggleWindowShortcut: toggleShortcutDraft.trim() || settings.toggleWindowShortcut,
    });
    addLocalToast('success', 'Atajos actualizados.');
  };

  const handleAddManualPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualPeerDraft.trim();
    if (!cleaned) return;
    await window.clipBridge.addManualPeer(cleaned);
    setManualPeerDraft('');
    addLocalToast('info', `Intentando conectar con ${cleaned}...`);
  };

  const handleCopyAddress = async (addr: string) => {
    try {
      await navigator.clipboard.writeText(addr);
      addLocalToast('success', `Copiado: ${addr}`);
    } catch {
      addLocalToast('info', addr);
    }
  };

  return (
    <div className="app-shell">
      <header className="header">
        <div className="brand">
          <div className="brand-icon">
            <Clipboard size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">ClipBridge</div>
            <div className="status-line" title={connectionLabel}>
              <span className={`dot ${statusDotClass}`} />
              <span>{connectionLabel}</span>
            </div>
          </div>
        </div>

        <div className="header-actions">
          <button
            className={`icon-btn ${qrModalOpen ? 'active' : connectedMobilePeers.length > 0 ? 'mobile-connected-btn' : ''}`}
            onClick={() => setQrModalOpen(true)}
            title="Conectar celular (Android / iPhone) por QR"
          >
            <QrCode size={15} />
          </button>

          <button
            className={`icon-btn ${settings.paused ? 'paused-btn' : ''}`}
            onClick={handleTogglePause}
            title={settings.paused ? 'Reanudar sincronización' : 'Pausar sincronización'}
          >
            {settings.paused ? <Play size={14} /> : <Pause size={14} />}
          </button>

          <button
            className={`icon-btn ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab(tab === 'history' ? 'settings' : 'history')}
            title={tab === 'history' ? 'Conexión y ajustes' : 'Volver al historial'}
          >
            {tab === 'history' ? <Settings size={15} /> : <ArrowLeft size={15} />}
          </button>
        </div>
      </header>

      {status.lastError && (
        <div className="error-banner">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>{status.lastError}</span>
        </div>
      )}

      {tab === 'history' ? (
        <>
          <div className="action-bar">
            <button className="send-now-btn" onClick={handleSendCurrent}>
              <span className="send-now-left">
                <Send size={15} />
                <span>Enviar portapapeles actual</span>
              </span>
              <span className="kbd-pill">{formatShortcut(settings.sendShortcut)}</span>
            </button>

            <div className="filter-row">
              <div className="filter-pills">
                <button
                  className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
                  onClick={() => setFilter('all')}
                >
                  Todos ({history.length})
                </button>
                <button
                  className={`filter-pill ${filter === 'text' ? 'active' : ''}`}
                  onClick={() => setFilter('text')}
                >
                  Texto
                </button>
                <button
                  className={`filter-pill ${filter === 'image' ? 'active' : ''}`}
                  onClick={() => setFilter('image')}
                >
                  Imágenes
                </button>
              </div>

              <div className="filter-meta">
                <span>
                  {settings.syncMode === 'manual' ? 'Manual' : 'Auto'} · máx {settings.historyLimit}
                </span>
                {history.length > 0 && (
                  <button
                    className="text-link-btn"
                    onClick={() => window.clipBridge.clearHistory(false)}
                    title="Limpiar historial (conserva elementos fijados)"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </div>

          <main className="content-scroll">
            {filteredHistory.length === 0 ? (
              <div className="empty-state">
                <Clipboard size={34} strokeWidth={1.5} />
                <h3>Sin elementos en el historial</h3>
                <p>
                  Copia texto, comandos o capturas de pantalla. Se guardarán los últimos{' '}
                  {settings.historyLimit} elementos y podrás enviarlos al otro equipo con{' '}
                  <strong>{formatShortcut(settings.sendShortcut)}</strong> o desde cada tarjeta.
                </p>
              </div>
            ) : (
              filteredHistory.map((item) => {
                const isExpanded = Boolean(expandedIds[item.id]);
                const isLongText =
                  item.type === 'text' &&
                  ((item.text?.length ?? 0) > 220 || (item.text?.split('\n').length ?? 0) > 4);
                const isMacOrigin = item.originPlatform === 'darwin';
                const isMobileOrigin =
                  item.originPlatform === 'android' ||
                  item.originPlatform === 'ios' ||
                  item.originPlatform === 'mobile';

                return (
                  <article
                    key={item.id}
                    className={`clip-card ${item.pinned ? 'pinned' : ''}`}
                  >
                    <div className="clip-meta">
                      <div className="clip-badges">
                        <span
                          className={`badge ${
                            isMobileOrigin ? 'mobile' : isMacOrigin ? 'mac' : 'win'
                          }`}
                        >
                          {isMobileOrigin ? (
                            <Smartphone size={11} />
                          ) : isMacOrigin ? (
                            <Laptop size={11} />
                          ) : (
                            <Monitor size={11} />
                          )}
                          {item.originDeviceName}
                        </span>
                        {item.synced && (
                          <span className="badge synced">
                            <Wifi size={10} />
                            Sincronizado
                          </span>
                        )}
                        {item.pinned && (
                          <span className="badge pin-badge">
                            <Pin size={10} />
                            Fijado
                          </span>
                        )}
                      </div>
                      <span className="clip-time">{formatRelativeTime(item.createdAt)}</span>
                    </div>

                    {item.type === 'text' ? (
                      <>
                        <div className={`clip-text-box ${isExpanded ? 'expanded' : ''}`}>
                          {item.text}
                        </div>
                        {isLongText && (
                          <button
                            className="expand-btn"
                            onClick={() =>
                              setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                            }
                          >
                            {isExpanded ? 'Mostrar menos' : 'Ver texto completo'}
                          </button>
                        )}
                      </>
                    ) : (
                      <div
                        className="clip-image-wrap"
                        onClick={() => setLightboxItem(item)}
                        title="Clic para ampliar imagen"
                      >
                        <img
                          src={item.imageDataUrl}
                          alt="Captura en historial"
                          className="clip-image-thumb"
                          loading="lazy"
                          decoding="async"
                        />
                        <div className="clip-image-info">
                          <span>
                            <ImageIcon size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                            {item.imageWidth && item.imageHeight
                              ? `${item.imageWidth}×${item.imageHeight} px`
                              : 'Imagen'}
                          </span>
                          <span>{formatBytes(item.byteSize)}</span>
                        </div>
                      </div>
                    )}

                    <div className="clip-actions">
                      <div className="clip-actions-primary">
                        <button
                          className={`btn-sm ${copiedId === item.id ? 'copied' : ''}`}
                          onClick={() => handleCopyLocal(item.id)}
                        >
                          {copiedId === item.id ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === item.id ? 'Copiado' : 'Copiar aquí'}
                        </button>

                        <button
                          className="btn-sm primary"
                          onClick={() => handleSendItem(item.id)}
                          title="Enviar este elemento al otro equipo"
                        >
                          <Send size={12} />
                          Enviar
                        </button>
                      </div>

                      <div className="clip-actions-secondary">
                        <button
                          className={`btn-icon-sm ${item.pinned ? 'pinned-active' : ''}`}
                          onClick={() => window.clipBridge.togglePinItem(item.id)}
                          title={item.pinned ? 'Quitar fijado' : 'Fijar para que no se borre'}
                        >
                          <Pin size={14} />
                        </button>
                        <button
                          className="btn-icon-sm danger"
                          onClick={() => window.clipBridge.deleteItem(item.id)}
                          title="Eliminar del historial"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </main>
        </>
      ) : (
        <main className="content-scroll">
          {/* Pairing & Network Section */}
          <section className="settings-section">
            <div className="section-title">
              <Lock size={14} />
              <span>Emparejamiento en Red Local (Cifrado AES-256)</span>
            </div>

            <div className="field">
              <label>Dirección de este equipo (para conexión manual si hace falta)</label>
              {status.localIps.length > 0 ? (
                status.localIps.map((ip) => {
                  const full = `${ip}:${status.port}`;
                  return (
                    <div key={ip} className="info-box">
                      <span>{full}</span>
                      <button className="btn-sm" onClick={() => handleCopyAddress(full)}>
                        <Copy size={12} /> Copiar
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="info-box">
                  <span>Sin IP LAN detectada (puerto {status.port})</span>
                </div>
              )}
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Nombre de este equipo</label>
                <input
                  className="text-input"
                  value={deviceNameDraft}
                  onChange={(e) => setDeviceNameDraft(e.target.value)}
                  placeholder="Ej. Windows 11 o Mac M1"
                />
              </div>

              <div className="field">
                <label>PIN compartido (igual en ambos)</label>
                <div className="input-row">
                  <input
                    className="text-input mono-input"
                    value={pinDraft}
                    onChange={(e) => setPinDraft(e.target.value)}
                    maxLength={16}
                  />
                  <button
                    className="icon-btn"
                    onClick={() => window.clipBridge.regeneratePin()}
                    title="Generar nuevo PIN"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn-sm primary" onClick={handleSaveIdentityAndPin}>
                <Check size={13} /> Guardar nombre y PIN
              </button>
              <button className="btn-sm" onClick={() => setQrModalOpen(true)}>
                <QrCode size={13} /> Conectar celular (QR)
              </button>
            </div>
          </section>

          {/* Discovered & Manual Peers */}
          <section className="settings-section">
            <div className="section-title">
              <Wifi size={14} />
              <span>Equipos detectados y conexión manual</span>
            </div>

            <div className="peer-list">
              {status.peers.length === 0 ? (
                <p className="field-hint">
                  Aún no se detectan otros equipos con ClipBridge en el Wi-Fi. Abre la app en tu
                  otro equipo con el mismo PIN o agrega su IP abajo.
                </p>
              ) : (
                status.peers.map((peer) => (
                  <div key={peer.id} className="peer-row">
                    <div className="peer-info">
                      <span className="peer-name">
                        <span
                          className={`dot ${
                            peer.status === 'connected'
                              ? 'connected'
                              : peer.status === 'connecting'
                                ? 'paused'
                                : 'idle'
                          }`}
                        />
                        {peer.deviceName}
                      </span>
                      <span className="peer-sub">
                        {peer.address}:{peer.port} ·{' '}
                        {peer.source === 'mobile'
                          ? 'Móvil QR'
                          : peer.status === 'connected'
                            ? 'Conectado'
                            : peer.status}
                      </span>
                    </div>
                    {peer.source === 'manual' && (
                      <button
                        className="btn-icon-sm danger"
                        onClick={() =>
                          window.clipBridge.removeManualPeer(`${peer.address}:${peer.port}`)
                        }
                        title="Quitar IP manual"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <form className="field" onSubmit={handleAddManualPeer}>
              <label>Agregar equipo por IP manual (LAN o Tailscale)</label>
              <div className="input-row">
                <input
                  className="text-input"
                  value={manualPeerDraft}
                  onChange={(e) => setManualPeerDraft(e.target.value)}
                  placeholder="Ej. 192.168.1.45 o 192.168.1.45:45821"
                />
                <button className="btn-sm primary" type="submit">
                  <Plus size={14} /> Agregar
                </button>
              </div>
              {settings.manualPeers.length > 0 && (
                <div className="clip-badges" style={{ marginTop: 4 }}>
                  {settings.manualPeers.map((mp) => (
                    <span key={mp} className="badge">
                      {mp}
                      <button
                        type="button"
                        onClick={() => window.clipBridge.removeManualPeer(mp)}
                        style={{ marginLeft: 4, display: 'inline-flex' }}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </form>
          </section>

          {/* Behavior & Shortcuts */}
          <section className="settings-section">
            <div className="section-title">
              <Settings size={14} />
              <span>Comportamiento y atajos</span>
            </div>

            <div className="field">
              <label>Modo de sincronización</label>
              <select
                className="select-input"
                value={settings.syncMode}
                onChange={(e) =>
                  window.clipBridge.updateSettings({
                    syncMode: e.target.value as 'manual' | 'auto',
                  })
                }
              >
                <option value="manual">Manual por atajo o botón (Recomendado)</option>
                <option value="auto">Automático al copiar (todo lo que copies)</option>
              </select>
              <span className="field-hint">
                En modo Manual, todo lo que copias se guarda localmente en tu historial de{' '}
                {settings.historyLimit} ítems, pero solo se envía al otro equipo cuando presionas el
                atajo o el botón Enviar.
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 12 }}>Conservar historial al cerrar</div>
                <div className="field-hint">
                  Guarda los últimos {settings.historyLimit} elementos localmente para retomar al día
                  siguiente.
                </div>
              </div>
              <button
                className={`switch ${settings.persistHistory ? 'on' : ''}`}
                onClick={() =>
                  window.clipBridge.updateSettings({ persistHistory: !settings.persistHistory })
                }
                aria-label="Alternar persistencia del historial"
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Límite del historial</label>
                <input
                  type="number"
                  min={5}
                  max={50}
                  className="text-input"
                  value={settings.historyLimit}
                  onChange={(e) =>
                    window.clipBridge.updateSettings({
                      historyLimit: Number(e.target.value) || 10,
                    })
                  }
                />
              </div>

              <div className="field">
                <label>Tamaño máx. imagen (MB)</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  className="text-input"
                  value={settings.maxImageSizeMB}
                  onChange={(e) =>
                    window.clipBridge.updateSettings({
                      maxImageSizeMB: Number(e.target.value) || 10,
                    })
                  }
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>
                  Atajo enviar {!status.shortcutsRegistered.send ? '(conflicto)' : ''}
                </label>
                <input
                  className="text-input"
                  value={sendShortcutDraft}
                  onChange={(e) => setSendShortcutDraft(e.target.value)}
                />
              </div>
              <div className="field">
                <label>
                  Atajo abrir ventana {!status.shortcutsRegistered.toggle ? '(conflicto)' : ''}
                </label>
                <input
                  className="text-input"
                  value={toggleShortcutDraft}
                  onChange={(e) => setToggleShortcutDraft(e.target.value)}
                />
              </div>
            </div>

            <button className="btn-sm" style={{ alignSelf: 'flex-start' }} onClick={handleSaveShortcuts}>
              <Check size={13} /> Aplicar atajos
            </button>
          </section>
        </main>
      )}

      <footer className="footer-hint">
        <span>Abrir/ocultar: {formatShortcut(settings.toggleWindowShortcut)}</span>
        <span>PIN: {settings.pin}</span>
      </footer>

      {toasts.length > 0 && (
        <div className="toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.level}`}>
              {t.message}
            </div>
          ))}
        </div>
      )}

      {qrModalOpen && (
        <div className="modal-backdrop" onClick={() => setQrModalOpen(false)}>
          <div className="qr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="qr-modal-header">
              <div className="section-title">
                <Smartphone size={15} />
                <span>Conectar celular (Android / iPhone)</span>
              </div>
              <button
                className="btn-icon-sm"
                onClick={() => setQrModalOpen(false)}
                title="Cerrar"
              >
                <X size={15} />
              </button>
            </div>

            <p className="qr-modal-desc">
              Escanea el código con la cámara de tu celular en el <strong>mismo Wi-Fi</strong> para
              enviar fotos e imágenes directo al portapapeles de este equipo (y de tus equipos
              conectados).
            </p>

            {qrLoading && !qrInfo ? (
              <div className="qr-placeholder">Generando código QR...</div>
            ) : qrInfo ? (
              <>
                <div className="qr-box">
                  <img src={qrInfo.qrDataUrl} alt="Código QR para conectar celular" />
                </div>

                {qrInfo.availableIps.length > 1 && (
                  <div className="field">
                    <label>Red / IP de este equipo (elige tu Wi-Fi si no carga)</label>
                    <select
                      className="select-input"
                      value={qrInfo.ip}
                      onChange={(e) => setSelectedQrIp(e.target.value)}
                    >
                      {qrInfo.availableIps.map((ip) => (
                        <option key={ip} value={ip}>
                          {ip}:{qrInfo.port}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="info-box">
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {qrInfo.displayUrl}
                  </span>
                  <button
                    className="btn-sm"
                    onClick={() => handleCopyAddress(qrInfo.displayUrl)}
                  >
                    <Copy size={12} /> Copiar
                  </button>
                </div>

                <div className="qr-footer-meta">
                  <span>PIN: <strong>{settings.pin}</strong></span>
                  {connectedMobilePeers.length > 0 ? (
                    <span className="qr-connected-pill">
                      <span className="dot connected" />
                      {connectedMobilePeers.map((p) => p.deviceName).join(', ')} conectado
                    </span>
                  ) : (
                    <span>Sin apps que instalar · 100% LAN</span>
                  )}
                </div>
              </>
            ) : (
              <div className="qr-placeholder">
                No se detectó una dirección IP de red local. Verifica tu conexión Wi-Fi o Ethernet.
              </div>
            )}
          </div>
        </div>
      )}

      {lightboxItem && (lightboxFullImage || lightboxItem.imageDataUrl) && (
        <div className="lightbox" onClick={() => setLightboxItem(null)}>
          <img
            src={lightboxFullImage || lightboxItem.imageDataUrl}
            alt="Vista previa completa"
            decoding="async"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <button
              className="btn-sm"
              onClick={() => handleCopyLocal(lightboxItem.id)}
            >
              <Copy size={13} /> Copiar aquí
            </button>
            <button
              className="btn-sm primary"
              onClick={() => handleSendItem(lightboxItem.id)}
            >
              <Send size={13} /> Enviar al otro equipo
            </button>
            <button className="btn-sm" onClick={() => setLightboxItem(null)}>
              <X size={13} /> Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
