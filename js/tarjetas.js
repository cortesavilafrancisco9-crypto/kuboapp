(() => {
  'use strict';

  const DENOM_THEMES = [
    { amount: 200, name: 'Rosa Cuarzo', tag: 'GLOW', motif: 'petals', start: '#ff75b5', mid: '#d9387a', end: '#7e1042', accent: '#ffe7f2', glow: '#ffb3d6' },
    { amount: 300, name: 'Champagne Perla', tag: 'PEARL', motif: 'bubbles', start: '#e6be7a', mid: '#b98234', end: '#5c380f', accent: '#fff7e1', glow: '#fde4ad' },
    { amount: 500, name: 'Esmeralda Velvet', tag: 'BOTÁNICA', motif: 'botanical', start: '#22c58b', mid: '#05875c', end: '#033828', accent: '#d1fae5', glow: '#6ee7b7' },
    { amount: 800, name: 'Zafiro Aurora', tag: 'AURORA', motif: 'waves', start: '#38bdf8', mid: '#2563eb', end: '#0f1f5c', accent: '#e0f2fe', glow: '#7dd3fc' },
    { amount: 1000, name: 'Amatista Cristal', tag: 'CRISTAL', motif: 'facets', start: '#c084fc', mid: '#7c3aed', end: '#2e1065', accent: '#f3e8ff', glow: '#d8b4fe' },
    { amount: 1200, name: 'Coral Atardecer', tag: 'SUNSET', motif: 'sunburst', start: '#ff8a7a', mid: '#e11d48', end: '#78102f', accent: '#ffe4e6', glow: '#fda4af' },
    { amount: 1400, name: 'Turquesa Marina', tag: 'OCEAN', motif: 'ripples', start: '#2dd4bf', mid: '#0d9488', end: '#063837', accent: '#ccfbf1', glow: '#5eead4' },
    { amount: 1600, name: 'Rubí Terciopelo', tag: 'ROYAL', motif: 'velvet', start: '#fb7185', mid: '#be123c', end: '#4a0418', accent: '#ffe4e6', glow: '#fda4af' },
    { amount: 1900, name: 'Galaxia Platino', tag: 'PLATINO', motif: 'constellation', start: '#818cf8', mid: '#3730a3', end: '#110f36', accent: '#e0e7ff', glow: '#c7d2fe' },
    { amount: 2000, name: 'Negro Diamante Oro', tag: 'BLACK VIP', motif: 'diamond', start: '#3d2c42', mid: '#1a1220', end: '#07050a', accent: '#f8db8b', glow: '#f5c451' },
  ];

  const state = {
    unlockedCard: null,
    revealFullCode: false,
    failedAttempts: 0,
    lockedUntil: 0,
  };

  function roundMoney(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  function formatMoney(v) {
    const n = Number(v) || 0;
    const sign = n < 0 ? '-' : '';
    return `${sign}$${Math.abs(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const ADMIN_TEST_THEME = { amount: 0, name: 'Prueba Admin', tag: 'TEST $0', motif: 'constellation', start: '#475569', mid: '#1e293b', end: '#090d16', accent: '#fde047', glow: '#94a3b8' };

  function getThemeByAmount(amount) {
    if (Number(amount) === 0) return ADMIN_TEST_THEME;
    return DENOM_THEMES.find((t) => Number(t.amount) === Number(amount)) || DENOM_THEMES[2];
  }

  function getThemeGradient(theme) {
    const t = theme || DENOM_THEMES[2];
    return `linear-gradient(135deg, ${t.start} 0%, ${t.mid || t.start} 48%, ${t.end} 100%)`;
  }

  function format12Code(code) {
    const clean = String(code || '').replace(/\D/g, '');
    return clean.length === 12 ? `${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8, 12)}` : clean;
  }

  function formatMaskedCode(code) {
    const clean = String(code || '').replace(/\D/g, '');
    return clean.length === 12 ? `•••• •••• ${clean.slice(-4)}` : '•••• •••• ••••';
  }

  function getCardMotifSvg(theme) {
    const t = theme || DENOM_THEMES[2];
    const motif = t.motif || 'botanical';
    const acc = t.accent || '#ffffff';
    const glow = t.glow || acc;
    let body = '';
    if (motif === 'petals') {
      body = `
        <path d="M410,12 C340,60 355,155 445,190 C465,120 458,52 410,12 Z" fill="${acc}" fill-opacity="0.22"/>
        <path d="M475,75 C395,95 375,180 445,250 C495,195 510,130 475,75 Z" fill="${glow}" fill-opacity="0.18"/>
        <path d="M55,215 C95,165 160,185 170,255 C120,275 75,260 55,215 Z" fill="${acc}" fill-opacity="0.15"/>
        <path d="M355,48 L360,60 L372,65 L360,70 L355,82 L350,70 L338,65 L350,60 Z" fill="#fff" fill-opacity="0.72"/>
        <circle cx="95" cy="68" r="34" fill="${glow}" fill-opacity="0.14"/>`;
    } else if (motif === 'bubbles') {
      body = `
        <circle cx="430" cy="70" r="68" fill="none" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.34"/>
        <circle cx="430" cy="70" r="46" fill="${acc}" fill-opacity="0.14"/>
        <circle cx="350" cy="195" r="38" fill="${glow}" fill-opacity="0.16"/>
        <circle cx="88" cy="220" r="54" fill="none" stroke="${acc}" stroke-width="1.4" stroke-opacity="0.28"/>
        <circle cx="385" cy="135" r="10" fill="#fff" fill-opacity="0.38"/>`;
    } else if (motif === 'botanical') {
      body = `
        <path d="M375,295 C382,190 432,125 496,80" fill="none" stroke="${acc}" stroke-width="2" stroke-opacity="0.38"/>
        <path d="M405,215 C360,192 350,152 385,132 C412,155 415,185 405,215 Z" fill="${acc}" fill-opacity="0.22"/>
        <path d="M425,172 C465,148 485,168 475,204 C448,205 430,192 425,172 Z" fill="${glow}" fill-opacity="0.24"/>`;
    } else if (motif === 'waves') {
      body = `
        <path d="M-20,210 C110,125 225,260 360,160 C425,112 475,130 520,105 L520,310 L-20,310 Z" fill="${acc}" fill-opacity="0.16"/>
        <path d="M-20,245 C135,170 250,285 390,195 C445,160 485,172 520,155" fill="none" stroke="${glow}" stroke-width="2.2" stroke-opacity="0.46"/>`;
    } else if (motif === 'facets') {
      body = `
        <polygon points="325,0 500,0 500,150 405,110" fill="${acc}" fill-opacity="0.18"/>
        <polygon points="405,110 500,150 435,285 335,195" fill="${glow}" fill-opacity="0.16"/>
        <polygon points="365,55 385,78 365,101 345,78" fill="none" stroke="#fff" stroke-width="1.5" stroke-opacity="0.48"/>`;
    } else if (motif === 'sunburst') {
      body = `
        <circle cx="442" cy="54" r="145" fill="${glow}" fill-opacity="0.18"/>
        <circle cx="442" cy="54" r="95" fill="none" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.36"/>`;
    } else if (motif === 'ripples') {
      body = `
        <circle cx="425" cy="145" r="42" fill="none" stroke="${acc}" stroke-width="1.6" stroke-opacity="0.38"/>
        <circle cx="425" cy="145" r="82" fill="none" stroke="${acc}" stroke-width="1.4" stroke-opacity="0.28"/>
        <circle cx="425" cy="145" r="126" fill="none" stroke="${glow}" stroke-width="1.2" stroke-opacity="0.22"/>`;
    } else if (motif === 'velvet') {
      body = `
        <path d="M-30,240 C130,115 310,165 520,25 L520,95 C315,215 140,165 -30,295 Z" fill="${acc}" fill-opacity="0.16"/>
        <path d="M405,36 L411,50 L425,56 L411,62 L405,76 L399,62 L385,56 L399,50 Z" fill="#fff" fill-opacity="0.65"/>`;
    } else if (motif === 'constellation') {
      body = `
        <polyline points="285,95 345,58 408,82 448,42" fill="none" stroke="${glow}" stroke-width="1.4" stroke-opacity="0.5"/>
        <circle cx="285" cy="95" r="3.5" fill="#fff" fill-opacity="0.88"/>
        <circle cx="345" cy="58" r="4.5" fill="${acc}" fill-opacity="0.95"/>
        <circle cx="448" cy="42" r="5" fill="#fff" fill-opacity="0.94"/>`;
    } else {
      body = `
        <polygon points="392,36 445,76 392,148 339,76" fill="${acc}" fill-opacity="0.16" stroke="${acc}" stroke-width="1.6" stroke-opacity="0.58"/>
        <polyline points="339,76 445,76" stroke="${acc}" stroke-width="1.3" stroke-opacity="0.52"/>`;
    }
    return `<svg viewBox="0 0 500 300" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  }

  function getFirestoreDb() {
    if (!window.firebase || !window.TB_FIREBASE_CONFIG) return null;
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(window.TB_FIREBASE_CONFIG);
      }
      return firebase.firestore();
    } catch {
      return null;
    }
  }

  function matchCardRecord(c, last4, pin) {
    if (!c) return false;
    const codeDigits = String(c.code || '').replace(/\D/g, '');
    const cardLast4 = String(c.last4 || codeDigits.slice(-4)).replace(/\D/g, '');
    const cardPin = String(c.accessPin || '').replace(/\D/g, '');
    return cardLast4 === last4 && cardPin === pin;
  }

  async function lookupCardSecurely(last4, pin) {
    if (last4.length !== 4 || pin.length !== 4 || last4 === pin) return null;

    const db = getFirestoreDb();
    if (db) {
      try {
        const itemsRef = db.collection('kubo_collections').doc('tb_gift_cards').collection('items');
        const unwrapCard = (d) => {
          const raw = d.data();
          return raw && raw.payload && typeof raw.payload === 'object' ? raw.payload : raw;
        };
        const wrappedSnap = await itemsRef.where('payload.last4', '==', last4).where('payload.accessPin', '==', pin).limit(1).get();
        if (wrappedSnap && !wrappedSnap.empty) {
          return unwrapCard(wrappedSnap.docs[0]);
        }
        const directSnap = await itemsRef.where('last4', '==', last4).where('accessPin', '==', pin).limit(1).get();
        if (directSnap && !directSnap.empty) {
          return unwrapCard(directSnap.docs[0]);
        }
        const fallbackSnap = await itemsRef.where('payload.accessPin', '==', pin).limit(5).get();
        if (fallbackSnap && !fallbackSnap.empty) {
          for (const d of fallbackSnap.docs) {
            const row = unwrapCard(d);
            if (matchCardRecord(row, last4, pin)) return row;
          }
        }
      } catch {
        // Fallback below when offline or rule-limited
      }
    }

    try {
      const localRaw = localStorage.getItem('tb_gift_cards');
      const localList = localRaw ? JSON.parse(localRaw) : [];
      if (Array.isArray(localList)) {
        return localList.find((c) => matchCardRecord(c, last4, pin)) || null;
      }
    } catch {
      // Ignore storage failures
    }
    return null;
  }

  function showAuthError(msg) {
    const box = document.getElementById('portal-auth-error');
    if (!box) return;
    box.hidden = !msg;
    box.textContent = msg || '';
  }

  function renderUnlockedCard(card) {
    state.unlockedCard = card;
    const authView = document.getElementById('portal-auth-view');
    const cardView = document.getElementById('portal-card-view');
    if (authView) authView.hidden = true;
    if (cardView) cardView.hidden = false;

    const theme = getThemeByAmount(card.denomination);
    const bal = roundMoney(card.balance);
    const initial = roundMoney(card.initialBalance || card.denomination);
    const used = roundMoney(Math.max(0, initial - bal));

    const surface = document.getElementById('portal-card-surface');
    if (surface) surface.style.background = getThemeGradient(theme);
    const art = document.getElementById('portal-card-art');
    if (art) art.innerHTML = getCardMotifSvg(theme);

    document.getElementById('portal-theme-name').textContent = `Edición ${theme.name}`;
    const balEl = document.getElementById('portal-balance');
    balEl.textContent = formatMoney(bal);
    balEl.style.color = theme.accent;

    const tagEl = document.getElementById('portal-tag');
    tagEl.textContent = theme.tag || theme.name;
    tagEl.style.color = theme.accent;

    const statusEl = document.getElementById('portal-status-pill');
    const isTestCard = Boolean(card.isTest || Number(card.denomination) === 0);
    statusEl.textContent = isTestCard ? 'Tarjeta de Prueba ($0)' : (bal > 0 ? 'Activa con saldo' : 'Saldo agotado');

    document.getElementById('portal-holder').textContent = card.recipientName || card.buyerName || 'Clienta Total Beauty';
    const noteEl = document.getElementById('portal-note');
    if (noteEl) {
      noteEl.hidden = !card.note;
      noteEl.textContent = card.note ? `“${card.note}”` : '';
      noteEl.style.color = theme.accent;
    }

    syncCodeVisibility();

    document.getElementById('portal-summary-line').textContent =
      `Inicial: ${formatMoney(initial)} · Utilizado: ${formatMoney(used)}`;

    const listEl = document.getElementById('portal-movements-list');
    const moves = Array.isArray(card.movements) ? card.movements : [];
    if (!moves.length) {
      listEl.innerHTML = '<div style="font-size:13px; color:#77687d;">Sin movimientos registrados aún.</div>';
    } else {
      listEl.innerHTML = moves.map((m) => {
        const isIssue = m.type === 'issue';
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; border-radius:12px; background:#faf7f9; border:1px solid #ede4ea;">
            <div>
              <strong style="font-size:13px; display:block;">${escapeHtml(m.reference || (isIssue ? 'Emisión' : 'Consumo'))}</strong>
              <span style="font-size:11.5px; color:#77687d;">${escapeHtml(formatDateTime(m.timestamp))}</span>
            </div>
            <div style="text-align:right;">
              <strong class="tabular" style="font-size:14px; color:${isIssue ? '#15803d' : '#b91c1c'}; display:block;">
                ${isIssue ? '+' : '-'}${formatMoney(m.amount)}
              </strong>
              <span class="tabular" style="font-size:11px; color:#6b5c71;">Saldo: ${formatMoney(m.balanceAfter)}</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  function syncCodeVisibility() {
    if (!state.unlockedCard) return;
    const shown = state.revealFullCode
      ? format12Code(state.unlockedCard.code)
      : formatMaskedCode(state.unlockedCard.code);
    document.getElementById('portal-card-digits').textContent = shown;
    document.getElementById('portal-full-code-text').textContent = shown;
    document.getElementById('btn-portal-toggle-code').textContent = state.revealFullCode
      ? 'Ocultar código'
      : 'Mostrar 12 dígitos';
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function loadImageSafe(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function downloadUnlockedCardPng() {
    const card = state.unlockedCard;
    if (!card) return;
    const theme = getThemeByAmount(card.denomination);
    const assets = window.TB_ASSETS || {};
    let logoImg = await loadImageSafe('../imagenes/logo.png');
    if (!logoImg && assets.logo) logoImg = await loadImageSafe(assets.logo);

    const w = 1080;
    const h = 640;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, theme.start);
    grad.addColorStop(0.48, theme.mid || theme.start);
    grad.addColorStop(1, theme.end);
    drawRoundedRect(ctx, 0, 0, w, h, 42);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.36)';
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, 20, 20, w - 40, h - 40, 30);
    ctx.stroke();

    if (logoImg) {
      drawRoundedRect(ctx, 54, 50, 86, 86, 22);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      const r = Math.min(62 / logoImg.width, 62 / logoImg.height);
      const dw = logoImg.width * r;
      const dh = logoImg.height * r;
      ctx.drawImage(logoImg, 54 + (86 - dw) / 2, 50 + (86 - dh) / 2, dw, dh);
    }

    const titleX = logoImg ? 160 : 56;
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.accent;
    ctx.font = '800 18px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('TOTAL BEAUTY · REGALO DIGITAL', titleX, 82);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(`Edición ${theme.name}`, titleX, 130);

    drawRoundedRect(ctx, w - 322, 48, 268, 98, 24);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.38)';
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 14px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('SALDO DISPONIBLE', w - 78, 80);
    ctx.fillStyle = theme.accent;
    ctx.font = '800 44px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(formatMoney(card.balance), w - 78, 128);

    drawRoundedRect(ctx, 54, 246, w - 108, 148, 26);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.42)';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px "Plus Jakarta Sans", "Segoe UI", monospace';
    ctx.fillText(formatMaskedCode(card.code), w / 2, 338);

    ctx.textAlign = 'left';
    const holder = card.recipientName || card.buyerName || 'Clienta Total Beauty';
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '700 15px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('TITULAR', 56, 448);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(holder.slice(0, 34), 56, 488);

    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accent;
    ctx.font = '800 19px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('totalbeautysalon.com.mx/tarjetas', w - 56, 590);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tarjeta-total-beauty-${String(card.code || '').slice(-4)}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  async function handleGoogleWalletClick() {
    const card = state.unlockedCard;
    if (!card) return;
    const endpoint = String(window.TB_WALLET_ENDPOINT || '').trim();
    if (endpoint) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardId: card.id,
            last4: String(card.code || '').slice(-4),
            accessPin: card.accessPin || '',
          }),
        });
        const data = await res.json();
        if (data && data.saveUrl && String(data.saveUrl).startsWith('https://pay.google.com/gp/v/save/')) {
          window.open(data.saveUrl, '_blank', 'noopener');
          return;
        }
      } catch {
        // Show fallback instructions below
      }
    }
    const modal = document.getElementById('modal-wallet-info');
    if (modal) modal.classList.add('open');
  }

  function bindEvents() {
    const last4Input = document.getElementById('portal-last4');
    const pinInput = document.getElementById('portal-pin');

    [last4Input, pinInput].forEach((inp) => {
      if (!inp) return;
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/\D/g, '').slice(0, 4);
      });
    });

    const params = new URLSearchParams(window.location.search);
    const cParam = String(params.get('c') || '').replace(/\D/g, '').slice(-4);
    if (cParam.length === 4 && last4Input) {
      last4Input.value = cParam;
    }

    document.getElementById('form-portal-unlock').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (Date.now() < state.lockedUntil) {
        const waitSec = Math.ceil((state.lockedUntil - Date.now()) / 1000);
        showAuthError(`Demasiados intentos incorrectos. Espera ${waitSec} segundos antes de intentar de nuevo.`);
        return;
      }

      const last4 = (last4Input ? last4Input.value : '').replace(/\D/g, '');
      const pin = (pinInput ? pinInput.value : '').replace(/\D/g, '');

      if (last4.length !== 4) {
        showAuthError('Ingresa exactamente los últimos 4 dígitos de tu tarjeta.');
        if (last4Input) last4Input.focus();
        return;
      }
      if (pin.length !== 4) {
        showAuthError('Ingresa tu clave de acceso de 4 dígitos.');
        if (pinInput) pinInput.focus();
        return;
      }
      if (last4 === pin) {
        showAuthError('Los últimos 4 dígitos y la clave de acceso no coinciden con ninguna tarjeta válida.');
        return;
      }

      showAuthError('');
      const btn = document.getElementById('btn-portal-unlock');
      if (btn) btn.disabled = true;
      try {
        const card = await lookupCardSecurely(last4, pin);
        if (!card) {
          state.failedAttempts += 1;
          if (state.failedAttempts >= 5) {
            state.lockedUntil = Date.now() + 30000;
            state.failedAttempts = 0;
            showAuthError('Datos incorrectos. Por seguridad, espera 30 segundos antes de volver a intentar.');
          } else {
            showAuthError('No se encontró una tarjeta con esa combinación de últimos 4 dígitos y clave de acceso.');
          }
          return;
        }
        state.failedAttempts = 0;
        state.revealFullCode = false;
        renderUnlockedCard(card);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('btn-portal-toggle-code').addEventListener('click', () => {
      state.revealFullCode = !state.revealFullCode;
      syncCodeVisibility();
    });

    document.getElementById('btn-portal-copy-code').addEventListener('click', async () => {
      if (!state.unlockedCard) return;
      const codeText = String(state.unlockedCard.code || '');
      try {
        await navigator.clipboard.writeText(codeText);
        document.getElementById('btn-portal-copy-code').textContent = '¡Copiado!';
        setTimeout(() => {
          const b = document.getElementById('btn-portal-copy-code');
          if (b) b.textContent = 'Copiar';
        }, 1800);
      } catch {
        // Clipboard unsupported
      }
    });

    document.getElementById('btn-portal-download').addEventListener('click', downloadUnlockedCardPng);

    document.getElementById('btn-portal-logout').addEventListener('click', () => {
      state.unlockedCard = null;
      state.revealFullCode = false;
      document.getElementById('portal-card-view').hidden = true;
      document.getElementById('portal-auth-view').hidden = false;
      if (pinInput) pinInput.value = '';
      showAuthError('');
    });
  }

  bindEvents();
})();
