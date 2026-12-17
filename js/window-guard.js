(() => {
  'use strict';

  const LOCK_KEY = 'tb_active_window_lock';
  const PING_KEY = 'tb_active_window_ping';
  const PONG_KEY = 'tb_active_window_pong';
  const CHANNEL_NAME = 'tb_single_window_channel';
  const HEARTBEAT_MS = 1000;
  const LOCK_TTL_MS = 3800;

  const PAGE_LABELS = {
    'index.html': 'Inicio de Sesión',
    'menu.html': 'Menú Principal',
    'pv.html': 'Punto de Venta',
    'ad.html': 'Panel de Administración',
    'checador.html': 'Checador de Asistencia',
    'academia.html': 'Academia · Plataforma Kubo',
    'egresos.html': 'Egresos · Plataforma Kubo',
    'resdia.html': 'Resumen del Día · Plataforma Kubo',
    'dasboard.html': 'Dashboard · Plataforma Kubo',
    'retoque.html': 'Seguimiento de Retoques · Plataforma Kubo',
    'manual.html': 'Manual de Usuario · Plataforma Kubo',
    'cupon.html': 'Generador de Cupones · Plataforma Kubo',
    'depositos.html': 'Registrar Depósito · Plataforma Kubo',
    'auditoria.html': 'Auditoría de Caja · Plataforma Kubo',
    'prod.html': 'Productos (POS Independiente) · Plataforma Kubo',
    'cotizacion.html': 'Cotizaciones · Plataforma Kubo',
  };

  function getCurrentPageFile() {
    const raw = (window.location.pathname || '').split('/').pop() || 'index.html';
    return raw.toLowerCase();
  }

  function getPageLabel(pageFile) {
    return PAGE_LABELS[pageFile] || pageFile || 'Plataforma Kubo';
  }

  function readLock() {
    try {
      const raw = localStorage.getItem(LOCK_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeLock(data) {
    try {
      localStorage.setItem(LOCK_KEY, JSON.stringify(data));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function isLockFresh(lock, now = Date.now()) {
    if (!lock || !lock.instanceId || lock.closing) return false;
    return now - Number(lock.ts || 0) <= LOCK_TTL_MS;
  }

  const instanceId = `win_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const createdAt = Date.now();
  const currentPage = getCurrentPageFile();
  const currentLabel = getPageLabel(currentPage);

  let channel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
    }
  } catch (_) {
    channel = null;
  }

  function broadcast(payload) {
    if (!channel) return;
    try {
      channel.postMessage(payload);
    } catch (_) {
      // Ignore channel failures
    }
  }

  let isOwner = false;
  let heartbeatTimer = null;
  let blockedWatchTimer = null;

  function claimLock() {
    isOwner = true;
    window.__TB_WINDOW_BLOCKED = false;
    writeLock({
      instanceId,
      createdAt,
      page: currentPage,
      label: currentLabel,
      ts: Date.now(),
      closing: false,
    });
  }

  function releaseLock() {
    if (!isOwner || window.__TB_WINDOW_BLOCKED) return;
    const current = readLock();
    if (current && current.instanceId === instanceId) {
      try {
        localStorage.removeItem(LOCK_KEY);
      } catch (_) {
        writeLock({
          instanceId,
          createdAt,
          page: currentPage,
          label: currentLabel,
          ts: Date.now(),
          closing: true,
        });
      }
    }
    broadcast({ type: 'RELEASED', instanceId });
    isOwner = false;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      if (!isOwner || window.__TB_WINDOW_BLOCKED) return;
      const current = readLock();
      // If an older tab asserted ownership while we raced, yield to it
      if (current && current.instanceId !== instanceId && isLockFresh(current)) {
        if (Number(current.createdAt || 0) <= createdAt) {
          enterBlockedMode(current);
          return;
        }
      }
      writeLock({
        instanceId,
        createdAt,
        page: currentPage,
        label: currentLabel,
        ts: Date.now(),
        closing: false,
      });
    }, HEARTBEAT_MS);
  }

  function sendPong(nonce) {
    const payload = {
      type: 'PONG',
      nonce: nonce || '',
      ownerInstanceId: instanceId,
      createdAt,
      page: currentPage,
      label: currentLabel,
      ts: Date.now(),
    };
    broadcast(payload);
    try {
      localStorage.setItem(PONG_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore
    }
  }

  function sendPing(targetInstanceId) {
    const nonce = `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const payload = {
      type: 'PING',
      nonce,
      fromInstanceId: instanceId,
      targetInstanceId: targetInstanceId || '',
      ts: Date.now(),
    };
    broadcast(payload);
    try {
      localStorage.setItem(PING_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore
    }
    return nonce;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function mountBlockedOverlay(activeLock) {
    const injectOverlay = () => {
      if (!document.body) return;

      const loader = document.getElementById('page-loader');
      if (loader) {
        loader.style.display = 'none';
      }

      let styleEl = document.getElementById('tb-window-guard-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'tb-window-guard-style';
        styleEl.textContent = `
          #tb-window-block-overlay {
            position: fixed;
            inset: 0;
            z-index: 999999;
            background:
              radial-gradient(circle at 22% 20%, rgba(212, 166, 86, 0.14) 0%, transparent 48%),
              radial-gradient(circle at 80% 80%, rgba(184, 134, 75, 0.12) 0%, transparent 50%),
              linear-gradient(145deg, #070609 0%, #120e17 55%, #08060b 100%);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            font-family: 'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif;
            color: #f7f3eb;
          }
          .tb-wg-card {
            width: 520px;
            max-width: 94vw;
            background: rgba(20, 16, 25, 0.96);
            border: 1.5px solid rgba(212, 166, 86, 0.42);
            border-radius: 22px;
            padding: 32px 30px;
            box-shadow: 0 28px 70px rgba(0, 0, 0, 0.78), 0 0 40px rgba(212, 166, 86, 0.08);
            text-align: center;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 14px;
          }
          .tb-wg-logo {
            width: 96px;
            height: 96px;
            object-fit: contain;
            filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.55));
          }
          .tb-wg-badge {
            padding: 5px 12px;
            border-radius: 999px;
            background: rgba(212, 166, 86, 0.14);
            border: 1px solid rgba(244, 217, 155, 0.35);
            color: #f4d99b;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.16em;
            text-transform: uppercase;
          }
          .tb-wg-title {
            font-family: 'Cormorant Garamond', Georgia, serif;
            font-size: 30px;
            font-weight: 700;
            line-height: 1.1;
            color: #ffffff;
          }
          .tb-wg-desc {
            font-size: 13px;
            line-height: 1.55;
            color: #cec4b6;
          }
          .tb-wg-desc strong {
            color: #f4d99b;
          }
          .tb-wg-status {
            width: 100%;
            padding: 10px 14px;
            border-radius: 10px;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(212, 166, 86, 0.22);
            font-size: 11.5px;
            color: #e4bc7d;
          }
          .tb-wg-actions {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
            justify-content: center;
            margin-top: 6px;
          }
          .tb-wg-btn-primary {
            padding: 10px 18px;
            border-radius: 10px;
            border: none;
            background: linear-gradient(135deg, #f4d99b 0%, #c99742 100%);
            color: #140f17;
            font-size: 12.5px;
            font-weight: 700;
            cursor: pointer;
          }
          .tb-wg-btn-secondary {
            padding: 10px 18px;
            border-radius: 10px;
            border: 1px solid rgba(212, 166, 86, 0.35);
            background: rgba(255, 255, 255, 0.06);
            color: #f7f3eb;
            font-size: 12.5px;
            font-weight: 600;
            cursor: pointer;
          }
          .tb-wg-note {
            font-size: 11px;
            color: #8f8578;
          }
        `;
        document.head.appendChild(styleEl);
      }

      let overlay = document.getElementById('tb-window-block-overlay');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'tb-window-block-overlay';
        overlay.setAttribute('role', 'alertdialog');
        overlay.setAttribute('aria-modal', 'true');
        document.body.appendChild(overlay);
      }

      const activePage = escapeHtml((activeLock && activeLock.page) || 'otra pestaña');
      const activeLabel = escapeHtml((activeLock && activeLock.label) || getPageLabel(activePage));

      overlay.innerHTML = `
        <div class="tb-wg-card">
          <img src="imagenes/logo.png" alt="Plataforma Kubo" class="tb-wg-logo" onerror="this.style.display='none'" />
          <span class="tb-wg-badge">Plataforma Kubo · Ventana Única</span>
          <h1 class="tb-wg-title">Ya hay una ventana abierta</h1>
          <p class="tb-wg-desc">
            Actualmente está abierta la página <strong>${activeLabel}</strong> (<strong>${activePage}</strong>).<br />
            No se permite tener más de una ventana o pestaña abierta al mismo tiempo en Plataforma Kubo.
          </p>
          <div class="tb-wg-status" id="tb-wg-status-text">
            Cierra la otra ventana o regresa a ella para continuar operando.
          </div>
          <div class="tb-wg-actions">
            <button type="button" class="tb-wg-btn-primary" id="tb-wg-retry-btn">Volver a verificar</button>
            <button type="button" class="tb-wg-btn-secondary" id="tb-wg-close-btn">Cerrar esta pestaña</button>
          </div>
          <p class="tb-wg-note" id="tb-wg-close-note">Si el navegador no permite cerrar la pestaña automáticamente, ciérrala manualmente (Ctrl + W).</p>
        </div>
      `;

      document.getElementById('tb-wg-retry-btn').addEventListener('click', () => {
        const latest = readLock();
        if (!isLockFresh(latest) || latest.instanceId === instanceId) {
          window.location.reload();
        } else {
          sendPing(latest.instanceId);
          const st = document.getElementById('tb-wg-status-text');
          if (st) {
            st.textContent = `La ventana "${latest.label || latest.page}" sigue activa. Ciérrala primero para entrar aquí.`;
          }
        }
      });

      document.getElementById('tb-wg-close-btn').addEventListener('click', () => {
        window.close();
        const note = document.getElementById('tb-wg-close-note');
        if (note) {
          note.textContent = 'Si la pestaña sigue abierta, ciérrala con Ctrl + W o desde la X de la pestaña.';
        }
      });
    };

    if (document.body) {
      injectOverlay();
    } else {
      document.addEventListener('DOMContentLoaded', injectOverlay, { once: true });
    }
  }

  function enterBlockedMode(activeLock) {
    isOwner = false;
    window.__TB_WINDOW_BLOCKED = true;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }

    const initialTs = Number((activeLock && activeLock.ts) || 0);
    let confirmedAlive = false;

    const markConfirmedAlive = (pageInfo) => {
      confirmedAlive = true;
      const st = document.getElementById('tb-wg-status-text');
      if (st && pageInfo) {
        st.textContent = `Ventana activa confirmada en ${pageInfo.label || pageInfo.page}. Ciérrala primero para usar esta pestaña.`;
      }
    };

    mountBlockedOverlay(activeLock);
    const nonce = sendPing(activeLock && activeLock.instanceId);

    const scheduleUnlockCheck = () => {
      setTimeout(() => {
        const latest = readLock();
        if (!latest || latest.closing || !isLockFresh(latest)) {
          window.location.reload();
        }
      }, 350);
    };

    const handleLiveSignal = (payload) => {
      if (!payload) return;
      if (payload.type === 'PONG' && payload.ownerInstanceId !== instanceId) {
        if (!nonce || !payload.nonce || payload.nonce === nonce) {
          markConfirmedAlive(payload);
        }
      }
      if (payload.type === 'RELEASED') {
        scheduleUnlockCheck();
      }
    };

    if (channel) {
      channel.addEventListener('message', (ev) => handleLiveSignal(ev.data));
    }

    window.addEventListener('storage', (ev) => {
      if (ev.key === PONG_KEY && ev.newValue) {
        try {
          handleLiveSignal(JSON.parse(ev.newValue));
        } catch (_) {}
      }
      if (ev.key === LOCK_KEY && !ev.newValue) {
        scheduleUnlockCheck();
      }
    });

    // If the prior window crashed without firing pagehide, detect frozen ts and unlock automatically
    setTimeout(() => {
      if (confirmedAlive) return;
      const latest = readLock();
      if (!latest || latest.closing || !isLockFresh(latest)) {
        window.location.reload();
        return;
      }
      // Heartbeat updates every 1000ms; if ts did not advance after 1750ms, old tab is dead
      if (Number(latest.ts || 0) <= initialTs) {
        try {
          localStorage.removeItem(LOCK_KEY);
        } catch (_) {}
        window.location.reload();
      }
    }, 1750);

    if (blockedWatchTimer) clearInterval(blockedWatchTimer);
    blockedWatchTimer = setInterval(() => {
      const latest = readLock();
      if (!latest || latest.closing || !isLockFresh(latest)) {
        window.location.reload();
      }
    }, 1200);
  }

  // Listen for pings/races when we own the lock
  function attachOwnerListeners() {
    const onMessage = (payload) => {
      if (!payload || !isOwner || window.__TB_WINDOW_BLOCKED) return;
      if (payload.type === 'PING' && payload.fromInstanceId !== instanceId) {
        sendPong(payload.nonce);
      }
    };

    if (channel) {
      channel.addEventListener('message', (ev) => onMessage(ev.data));
    }

    window.addEventListener('storage', (ev) => {
      if (!isOwner || window.__TB_WINDOW_BLOCKED) return;
      if (ev.key === PING_KEY && ev.newValue) {
        try {
          onMessage(JSON.parse(ev.newValue));
        } catch (_) {}
      }
      if (ev.key === LOCK_KEY && ev.newValue) {
        try {
          const other = JSON.parse(ev.newValue);
          if (other && other.instanceId !== instanceId && !other.closing) {
            // Older tab keeps ownership and forces younger tab to block via PONG + lock refresh
            if (Number(other.createdAt || 0) < createdAt) {
              enterBlockedMode(other);
            } else {
              writeLock({
                instanceId,
                createdAt,
                page: currentPage,
                label: currentLabel,
                ts: Date.now(),
                closing: false,
              });
              sendPong('');
            }
          }
        } catch (_) {}
      }
    });

    window.addEventListener('pagehide', releaseLock);
    window.addEventListener('beforeunload', releaseLock);
    window.addEventListener('unload', releaseLock);

    window.addEventListener('pageshow', (ev) => {
      if (!ev.persisted) return;
      const current = readLock();
      if (current && current.instanceId !== instanceId && isLockFresh(current)) {
        enterBlockedMode(current);
      } else {
        claimLock();
        startHeartbeat();
      }
    });
  }

  // Synchronous initial check before any page script executes
  const existingLock = readLock();
  if (existingLock && existingLock.instanceId !== instanceId && isLockFresh(existingLock)) {
    enterBlockedMode(existingLock);
  } else {
    claimLock();
    startHeartbeat();
    attachOwnerListeners();
  }
})();
