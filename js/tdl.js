(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const SessionMgr = window.TBSessionManager;
  const GiftCards = window.TBGiftCards;

  function getActiveUser() {
    try {
      const rawSession = sessionStorage.getItem('tb_active_user');
      if (!rawSession) return null;
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.username) return null;

      const usersRaw = localStorage.getItem('tb_users');
      const users = usersRaw ? JSON.parse(usersRaw) : [];
      if (Array.isArray(users) && users.length > 0) {
        const record = users.find((u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase());
        if (!record || !record.active) return null;
        return {
          id: record.id,
          username: record.username,
          name: record.name || record.username,
          role: record.role || 'Usuario',
        };
      }
      return parsed;
    } catch {
      return null;
    }
  }

  const activeUser = getActiveUser();
  if (!activeUser) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  if (SessionMgr && !SessionMgr.hasSectionAccess('tdl', activeUser)) {
    window.location.replace('menu.html?denied=section');
    return;
  }

  const DENOM_THEMES = (GiftCards && GiftCards.THEMES) || [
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
    activeTab: 'vender',
    selectedAmount: 500,
    cards: GiftCards ? GiftCards.readAll() : [],
    searchQuery: '',
    sidebarCollapsed: true,
    activeShareCard: null,
    activeShareBlob: null,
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

  function getLocalDateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeWhatsappNumber(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    return digits.length === 10 ? `52${digits}` : digits;
  }

  function isAdminUser() {
    return String((activeUser && activeUser.role) || '').trim().toLowerCase() === 'administrador';
  }

  const ADMIN_TEST_THEME = (GiftCards && GiftCards.ADMIN_TEST_THEME) || {
    amount: 0,
    name: 'Prueba Admin',
    tag: 'TEST $0',
    motif: 'constellation',
    start: '#475569',
    mid: '#1e293b',
    end: '#090d16',
    accent: '#fde047',
    glow: '#94a3b8',
    isAdminTest: true,
  };

  function getAvailableDenomThemes() {
    return isAdminUser() ? [ADMIN_TEST_THEME, ...DENOM_THEMES] : DENOM_THEMES;
  }

  function getThemeByAmount(amount) {
    if (Number(amount) === 0) return ADMIN_TEST_THEME;
    return DENOM_THEMES.find((t) => Number(t.amount) === Number(amount)) || DENOM_THEMES[2];
  }

  function generateUnique12DigitCode() {
    const existing = new Set((state.cards || []).map((c) => String(c.code || '').replace(/\D/g, '')));
    for (let attempt = 0; attempt < 250; attempt += 1) {
      let code = '';
      for (let i = 0; i < 12; i += 1) {
        const minDigit = i === 0 ? 1 : 0;
        code += String(minDigit + Math.floor(Math.random() * (10 - minDigit)));
      }
      if (!existing.has(code)) return code;
    }
    return String(Date.now()).padStart(12, '7').slice(-12);
  }

  function format12Code(code) {
    if (GiftCards && typeof GiftCards.formatCode === 'function') {
      return GiftCards.formatCode(code);
    }
    const clean = String(code || '').replace(/\D/g, '');
    return clean.length === 12 ? `${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8, 12)}` : clean;
  }

  function formatMasked12Code(code) {
    if (GiftCards && typeof GiftCards.formatMaskedCode === 'function') {
      return GiftCards.formatMaskedCode(code);
    }
    const clean = String(code || '').replace(/\D/g, '');
    return clean.length === 12 ? `•••• •••• ${clean.slice(-4)}` : '•••• •••• ••••';
  }

  function generateUnique4DigitPin(last4) {
    if (GiftCards && typeof GiftCards.generateAccessPin === 'function') {
      return GiftCards.generateAccessPin(last4, state.cards);
    }
    const cleanLast4 = String(last4 || '').replace(/\D/g, '').slice(-4);
    const usedPins = new Set((state.cards || []).map((c) => String((c && c.accessPin) || '').replace(/\D/g, '')));
    for (let i = 0; i < 500; i += 1) {
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      if (pin !== cleanLast4 && !usedPins.has(pin)) return pin;
    }
    return cleanLast4 === '8492' ? '3719' : '8492';
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3400);
  }

  function reloadCards() {
    state.cards = GiftCards ? GiftCards.readAll() : [];
  }

  function saveCards() {
    if (GiftCards) GiftCards.saveAll(state.cards);
    else localStorage.setItem('tb_gift_cards', JSON.stringify(state.cards));
  }

  // =========================================================================
  // RENDERING
  // =========================================================================

  function getThemeGradient(theme) {
    const t = theme || getThemeByAmount(500);
    return `linear-gradient(135deg, ${t.start} 0%, ${t.mid || t.start} 48%, ${t.end} 100%)`;
  }

  function getCardMotifSvg(theme) {
    const t = theme || getThemeByAmount(500);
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
        <circle cx="152" cy="175" r="14" fill="#fff" fill-opacity="0.22"/>
        <circle cx="385" cy="135" r="10" fill="#fff" fill-opacity="0.38"/>
        <path d="M0,250 Q240,165 500,225 L500,300 L0,300 Z" fill="${acc}" fill-opacity="0.1"/>`;
    } else if (motif === 'botanical') {
      body = `
        <path d="M375,295 C382,190 432,125 496,80" fill="none" stroke="${acc}" stroke-width="2" stroke-opacity="0.38"/>
        <path d="M405,215 C360,192 350,152 385,132 C412,155 415,185 405,215 Z" fill="${acc}" fill-opacity="0.22"/>
        <path d="M425,172 C465,148 485,168 475,204 C448,205 430,192 425,172 Z" fill="${glow}" fill-opacity="0.24"/>
        <path d="M-15,90 Q140,25 270,130 T510,95" fill="none" stroke="${acc}" stroke-width="1.6" stroke-opacity="0.22"/>`;
    } else if (motif === 'waves') {
      body = `
        <path d="M-20,210 C110,125 225,260 360,160 C425,112 475,130 520,105 L520,310 L-20,310 Z" fill="${acc}" fill-opacity="0.16"/>
        <path d="M-20,245 C135,170 250,285 390,195 C445,160 485,172 520,155" fill="none" stroke="${glow}" stroke-width="2.2" stroke-opacity="0.46"/>
        <circle cx="378" cy="58" r="2.6" fill="#fff" fill-opacity="0.88"/>
        <circle cx="415" cy="92" r="2" fill="#fff" fill-opacity="0.72"/>
        <circle cx="332" cy="84" r="1.8" fill="#fff" fill-opacity="0.75"/>`;
    } else if (motif === 'facets') {
      body = `
        <polygon points="325,0 500,0 500,150 405,110" fill="${acc}" fill-opacity="0.18"/>
        <polygon points="405,110 500,150 435,285 335,195" fill="${glow}" fill-opacity="0.16"/>
        <polygon points="0,180 125,215 70,300 0,300" fill="${acc}" fill-opacity="0.16"/>
        <polyline points="290,0 405,110 335,195 450,300" fill="none" stroke="#fff" stroke-width="1.4" stroke-opacity="0.34"/>
        <polygon points="365,55 385,78 365,101 345,78" fill="none" stroke="#fff" stroke-width="1.5" stroke-opacity="0.48"/>`;
    } else if (motif === 'sunburst') {
      body = `
        <circle cx="442" cy="54" r="145" fill="${glow}" fill-opacity="0.18"/>
        <circle cx="442" cy="54" r="95" fill="none" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.36"/>
        <circle cx="442" cy="54" r="52" fill="${acc}" fill-opacity="0.22"/>
        <path d="M442,54 L260,0 M442,54 L240,120 M442,54 L310,250 M442,54 L415,280" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.24"/>
        <path d="M0,255 Q175,180 350,245 T500,220 L500,300 L0,300 Z" fill="#fff" fill-opacity="0.1"/>`;
    } else if (motif === 'ripples') {
      body = `
        <circle cx="425" cy="145" r="42" fill="none" stroke="${acc}" stroke-width="1.6" stroke-opacity="0.38"/>
        <circle cx="425" cy="145" r="82" fill="none" stroke="${acc}" stroke-width="1.4" stroke-opacity="0.28"/>
        <circle cx="425" cy="145" r="126" fill="none" stroke="${glow}" stroke-width="1.2" stroke-opacity="0.22"/>
        <circle cx="425" cy="145" r="172" fill="none" stroke="#fff" stroke-width="1" stroke-opacity="0.14"/>
        <circle cx="65" cy="52" r="24" fill="${acc}" fill-opacity="0.16"/>
        <circle cx="425" cy="145" r="12" fill="#fff" fill-opacity="0.36"/>`;
    } else if (motif === 'velvet') {
      body = `
        <path d="M-30,240 C130,115 310,165 520,25 L520,95 C315,215 140,165 -30,295 Z" fill="${acc}" fill-opacity="0.16"/>
        <path d="M120,300 C255,195 375,215 510,130" fill="none" stroke="${glow}" stroke-width="2" stroke-opacity="0.4"/>
        <path d="M405,36 L411,50 L425,56 L411,62 L405,76 L399,62 L385,56 L399,50 Z" fill="#fff" fill-opacity="0.65"/>
        <path d="M90,210 L94,220 L104,224 L94,228 L90,238 L86,228 L76,224 L86,220 Z" fill="${acc}" fill-opacity="0.58"/>`;
    } else if (motif === 'constellation') {
      body = `
        <ellipse cx="380" cy="150" rx="160" ry="72" transform="rotate(-18 380 150)" fill="none" stroke="${acc}" stroke-width="1.3" stroke-opacity="0.32"/>
        <polyline points="285,95 345,58 408,82 448,42" fill="none" stroke="${glow}" stroke-width="1.4" stroke-opacity="0.5"/>
        <circle cx="285" cy="95" r="3.5" fill="#fff" fill-opacity="0.88"/>
        <circle cx="345" cy="58" r="4.5" fill="${acc}" fill-opacity="0.95"/>
        <circle cx="408" cy="82" r="3.2" fill="#fff" fill-opacity="0.82"/>
        <circle cx="448" cy="42" r="5" fill="#fff" fill-opacity="0.94"/>
        <circle cx="72" cy="235" r="2.5" fill="#fff" fill-opacity="0.65"/>
        <circle cx="122" cy="212" r="2" fill="#fff" fill-opacity="0.55"/>`;
    } else {
      // 'diamond' VIP Black & Gold
      body = `
        <polygon points="392,36 445,76 392,148 339,76" fill="${acc}" fill-opacity="0.16" stroke="${acc}" stroke-width="1.6" stroke-opacity="0.58"/>
        <polyline points="339,76 445,76" stroke="${acc}" stroke-width="1.3" stroke-opacity="0.52"/>
        <polyline points="365,36 392,76 419,36" fill="none" stroke="${acc}" stroke-width="1.2" stroke-opacity="0.48"/>
        <polyline points="365,76 392,148 419,76" fill="none" stroke="${acc}" stroke-width="1.2" stroke-opacity="0.42"/>
        <path d="M0,250 L250,0 M30,300 L330,0 M160,300 L460,0" stroke="${acc}" stroke-width="1" stroke-opacity="0.14"/>
        <path d="M0,185 Q240,130 500,210" fill="none" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.28"/>`;
    }
    return `<svg viewBox="0 0 500 300" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  }

  function renderDenominationTiles() {
    const grid = document.getElementById('gc-denom-grid');
    if (!grid) return;
    grid.innerHTML = getAvailableDenomThemes().map((t) => {
      const selected = Number(t.amount) === Number(state.selectedAmount);
      return `
        <button
          type="button"
          class="tdl-denom-tile ${selected ? 'selected' : ''} ${t.isAdminTest ? 'is-admin-test' : ''}"
          data-select-denom="${t.amount}"
          style="background: ${getThemeGradient(t)};"
        >
          <span class="tdl-tile-art" aria-hidden="true">${getCardMotifSvg(t)}</span>
          <span class="tdl-tile-tag">${escapeHtml(t.tag || 'VIP')}</span>
          <strong class="tabular">$${t.amount.toLocaleString('es-MX')}</strong>
          <span class="tdl-tile-name">${escapeHtml(t.name)}</span>
        </button>
      `;
    }).join('');
  }

  function renderLivePreview(forcedCard = null) {
    const amt = forcedCard ? Number(forcedCard.denomination) : Number(state.selectedAmount);
    const theme = getThemeByAmount(amt);

    const cardEl = document.getElementById('gc-live-preview');
    const artEl = document.getElementById('gc-preview-art');
    const colorBadge = document.getElementById('gc-selected-color-label');
    const themeNameEl = document.getElementById('gc-preview-theme-name');
    const tagEl = document.getElementById('gc-preview-tag');
    const amountEl = document.getElementById('gc-preview-amount');
    const codeEl = document.getElementById('gc-preview-code');
    const recipientEl = document.getElementById('gc-preview-recipient');
    const noteEl = document.getElementById('gc-preview-note');

    if (cardEl) {
      cardEl.style.background = getThemeGradient(theme);
      cardEl.setAttribute('data-motif', theme.motif || 'botanical');
    }
    if (artEl) {
      artEl.innerHTML = getCardMotifSvg(theme);
    }
    if (colorBadge) {
      colorBadge.textContent = `${theme.name} · ${formatMoney(amt)}`;
    }
    if (themeNameEl) {
      themeNameEl.textContent = `Edición ${theme.name}`;
    }
    if (tagEl) {
      tagEl.textContent = theme.tag || theme.name;
      tagEl.style.color = theme.accent;
    }
    if (amountEl) {
      amountEl.textContent = formatMoney(forcedCard ? forcedCard.balance : amt);
      amountEl.style.color = theme.accent;
    }
    if (codeEl) {
      codeEl.textContent = forcedCard ? formatMasked12Code(forcedCard.code) : '•••• •••• ••••';
    }
    const pinEl = document.getElementById('gc-preview-pin');
    if (pinEl) {
      pinEl.textContent = forcedCard && forcedCard.accessPin ? `Clave: ${forcedCard.accessPin}` : 'Clave: ••••';
      pinEl.style.color = theme.accent;
    }
    if (recipientEl) {
      const recInput = document.getElementById('gc-recipient-name');
      const buyerInput = document.getElementById('gc-buyer-name');
      const label = forcedCard
        ? (forcedCard.recipientName || forcedCard.buyerName || 'Clienta Total Beauty')
        : ((recInput && recInput.value.trim()) || (buyerInput && buyerInput.value.trim()) || 'Clienta Total Beauty');
      recipientEl.textContent = label;
    }
    if (noteEl) {
      const noteInput = document.getElementById('gc-note');
      const noteVal = forcedCard ? (forcedCard.note || '') : (noteInput ? noteInput.value.trim() : '');
      noteEl.hidden = !noteVal;
      noteEl.textContent = noteVal ? `“${noteVal}”` : '';
      noteEl.style.color = theme.accent;
    }
  }

  function renderSidebarAndKpis() {
    const realCards = state.cards.filter((c) => !c.isTest && Number(c.denomination) > 0);
    const activeCards = realCards.filter((c) => Number(c.balance || 0) > 0);
    const totalCirculating = roundMoney(realCards.reduce((sum, c) => sum + Math.max(0, Number(c.balance || 0)), 0));
    const totalSold = roundMoney(realCards.reduce((sum, c) => sum + Number(c.initialBalance || c.denomination || 0), 0));
    const totalRedeemed = roundMoney(Math.max(0, totalSold - totalCirculating));

    const sideAct = document.getElementById('tdl-side-active');
    const sideBal = document.getElementById('tdl-side-balance');
    if (sideAct) sideAct.textContent = String(activeCards.length);
    if (sideBal) sideBal.textContent = formatMoney(totalCirculating);

    const kCount = document.getElementById('gc-kpi-count');
    const kSold = document.getElementById('gc-kpi-sold');
    const kBal = document.getElementById('gc-kpi-balance');
    const kRed = document.getElementById('gc-kpi-redeemed');
    if (kCount) kCount.textContent = String(realCards.length);
    if (kSold) kSold.textContent = formatMoney(totalSold);
    if (kBal) kBal.textContent = formatMoney(totalCirculating);
    if (kRed) kRed.textContent = formatMoney(totalRedeemed);
  }

  function renderHistoryTable() {
    const container = document.getElementById('gc-history-container');
    const badge = document.getElementById('gc-hist-badge');
    if (!container) return;

    const q = state.searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const filtered = state.cards.filter((c) => {
      if (!q) return true;
      const codeStr = String(c.code || '');
      const buyer = String(c.buyerName || '').toLowerCase();
      const recip = String(c.recipientName || '').toLowerCase();
      const wa = String(c.whatsapp || '');
      return (
        (qDigits && codeStr.includes(qDigits)) ||
        codeStr.includes(q) ||
        buyer.includes(q) ||
        recip.includes(q) ||
        wa.includes(q)
      );
    });

    if (badge) badge.textContent = `${filtered.length} ${filtered.length === 1 ? 'tarjeta' : 'tarjetas'}`;

    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">No hay tarjetas digitales registradas con ese filtro.</div>';
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Código (12 dígitos)</th>
            <th>Color / Edición</th>
            <th>Compró / Para</th>
            <th>WhatsApp</th>
            <th>Inicial</th>
            <th>Saldo Actual</th>
            <th>Estado</th>
            <th style="text-align:right;">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((c) => {
            const theme = getThemeByAmount(c.denomination);
            const bal = roundMoney(c.balance);
            const isTest = Boolean(c.isTest || Number(c.denomination) === 0);
            const active = bal > 0;
            const statusClass = isTest ? 'badge-warning' : (active ? 'badge-success' : 'badge-neutral');
            const statusLabel = isTest ? 'Prueba $0' : (active ? 'Activa' : 'Agotada');
            return `
              <tr>
                <td class="tabular">${escapeHtml(formatDateTime(c.createdAt))}</td>
                <td class="tabular">
                  <strong style="letter-spacing:0.06em;">${escapeHtml(format12Code(c.code))}</strong>
                  ${c.accessPin ? `<div style="font-size:0.74rem; color:var(--text-muted);">Clave acceso: <strong>${escapeHtml(c.accessPin)}</strong></div>` : ''}
                </td>
                <td>
                  <span class="badge" style="background:linear-gradient(135deg,${theme.start},${theme.end}); color:#fff;">
                    ${escapeHtml(theme.name)}
                  </span>
                </td>
                <td>
                  <strong>${escapeHtml(c.buyerName || '—')}</strong>
                  ${c.recipientName ? `<div style="font-size:0.74rem; color:var(--text-muted);">Para: ${escapeHtml(c.recipientName)}</div>` : ''}
                </td>
                <td class="tabular">${escapeHtml(c.whatsapp || '—')}</td>
                <td class="tabular">${formatMoney(c.initialBalance != null ? c.initialBalance : c.denomination)}</td>
                <td class="tabular" style="color:${isTest ? '#b45309' : (active ? '#15803d' : 'var(--text-muted)')};"><strong>${formatMoney(bal)}</strong></td>
                <td><span class="badge ${statusClass}">${statusLabel}</span></td>
                <td style="text-align:right; white-space:nowrap;">
                  <button type="button" class="btn-edit-ghost" data-lookup-card="${escapeHtml(c.code)}">Saldo</button>
                  <button type="button" class="btn-edit-ghost" data-share-card="${escapeHtml(c.id)}">WhatsApp</button>
                  ${isAdminUser() ? `<button type="button" class="tdl-btn-danger-ghost" data-delete-card="${escapeHtml(c.id)}">Eliminar</button>` : ''}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function renderLookupResult(codeRaw) {
    const target = document.getElementById('gc-lookup-result');
    if (!target) return;
    const clean = String(codeRaw || '').replace(/\D/g, '');
    if (!clean) {
      target.innerHTML = '<div class="empty-state" style="padding:24px;">Ingresa el código de 12 dígitos para ver el saldo disponible.</div>';
      return;
    }
    if (clean.length !== 12) {
      target.innerHTML = '<div class="empty-state" style="padding:24px; color:var(--danger);">El código debe tener exactamente 12 dígitos numéricos.</div>';
      return;
    }

    const card = state.cards.find((c) => String(c.code || '').replace(/\D/g, '') === clean);
    if (!card) {
      target.innerHTML = `<div class="empty-state" style="padding:24px; color:var(--danger);">No se encontró ninguna Tarjeta Digital con el código <strong>${escapeHtml(format12Code(clean))}</strong>.</div>`;
      return;
    }

    const theme = getThemeByAmount(card.denomination);
    const bal = roundMoney(card.balance);
    const initial = roundMoney(card.initialBalance || card.denomination);
    const used = roundMoney(Math.max(0, initial - bal));
    const moves = Array.isArray(card.movements) ? card.movements : [];

    target.innerHTML = `
      <div class="tdl-balance-card" style="background:${getThemeGradient(theme)};">
        <div class="tdl-card-art" aria-hidden="true">${getCardMotifSvg(theme)}</div>
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:12px;">
          <div>
            <span style="font-size:11px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; opacity:0.88;">Tarjeta Digital Total Beauty · ${escapeHtml(theme.name)}</span>
            <h3 class="tabular" style="margin:4px 0 0; font-size:24px; letter-spacing:0.12em;">${escapeHtml(format12Code(card.code))}</h3>
            ${card.accessPin ? `<div style="margin-top:4px; font-size:12px; opacity:0.9;">Portal: <strong>•••• •••• ${escapeHtml(String(card.code || '').slice(-4))}</strong> · Clave: <strong>${escapeHtml(card.accessPin)}</strong></div>` : ''}
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <span class="badge" style="background:rgba(255,255,255,0.22); color:#fff;">${card.isTest || Number(card.denomination) === 0 ? 'Prueba Admin ($0)' : (bal > 0 ? 'Activa con saldo' : 'Saldo agotado')}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-share-card="${escapeHtml(card.id)}">Ver / Enviar WhatsApp</button>
          </div>
        </div>
        <div class="tdl-balance-grid">
          <div class="tdl-balance-stat">
            <span>Saldo Disponible Actual</span>
            <strong class="tabular" style="color:${theme.accent};">${formatMoney(bal)}</strong>
          </div>
          <div class="tdl-balance-stat">
            <span>Monto Inicial</span>
            <strong class="tabular">${formatMoney(initial)}</strong>
          </div>
          <div class="tdl-balance-stat">
            <span>Consumido en Salón</span>
            <strong class="tabular">${formatMoney(used)}</strong>
          </div>
          <div class="tdl-balance-stat">
            <span>Titular / Para</span>
            <strong>${escapeHtml(card.recipientName || card.buyerName || '—')}</strong>
          </div>
        </div>
      </div>

      <h4 style="margin:0 0 10px;">Movimientos de esta Tarjeta</h4>
      ${
        moves.length
          ? `
            <table class="data-table">
              <thead>
                <tr>
                  <th>Fecha / Hora</th>
                  <th>Movimiento</th>
                  <th>Detalle / Referencia</th>
                  <th>Monto</th>
                  <th>Saldo Resultante</th>
                  <th>Usuario</th>
                </tr>
              </thead>
              <tbody>
                ${moves.map((m) => {
                  const isIssue = m.type === 'issue';
                  return `
                    <tr>
                      <td class="tabular">${escapeHtml(formatDateTime(m.timestamp))}</td>
                      <td><span class="badge ${isIssue ? 'badge-success' : 'badge-warning'}">${isIssue ? 'Emisión' : 'Consumo'}</span></td>
                      <td>${escapeHtml(m.reference || m.note || '—')}</td>
                      <td class="tabular" style="color:${isIssue ? '#15803d' : 'var(--danger)'};">
                        <strong>${isIssue ? '+' : '-'}${formatMoney(m.amount)}</strong>
                      </td>
                      <td class="tabular"><strong>${formatMoney(m.balanceAfter)}</strong></td>
                      <td>${escapeHtml(m.byName || '—')}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          `
          : '<div class="empty-state">Sin movimientos detallados.</div>'
      }
    `;
  }

  function renderAll() {
    renderDenominationTiles();
    renderLivePreview();
    renderSidebarAndKpis();
    renderHistoryTable();
  }

  // =========================================================================
  // CANVAS CARD GENERATOR + WHATSAPP SHARE
  // =========================================================================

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

  function drawSparkleStar(ctx, cx, cy, outerR, innerR, color, alpha) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    ctx.quadraticCurveTo(cx, cy - innerR, cx + outerR, cy);
    ctx.quadraticCurveTo(cx + innerR, cy, cx, cy + outerR);
    ctx.quadraticCurveTo(cx, cy + innerR, cx - outerR, cy);
    ctx.quadraticCurveTo(cx - innerR, cy, cx, cy - outerR);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCanvasMotif(ctx, w, h, theme) {
    const motif = theme.motif || 'botanical';
    const acc = theme.accent || '#ffffff';
    const glow = theme.glow || acc;

    // Soft radial ambient glow behind artwork
    const aura = ctx.createRadialGradient(w * 0.82, h * 0.2, 20, w * 0.82, h * 0.2, 420);
    aura.addColorStop(0, 'rgba(255,255,255,0.26)');
    aura.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    if (motif === 'petals') {
      ctx.fillStyle = acc;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.moveTo(w - 190, 20);
      ctx.quadraticCurveTo(w - 340, 120, w - 120, 390);
      ctx.quadraticCurveTo(w - 65, 220, w - 190, 20);
      ctx.fill();

      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.moveTo(w - 40, 145);
      ctx.quadraticCurveTo(w - 220, 210, w - 90, 490);
      ctx.quadraticCurveTo(w - 15, 360, w - 40, 145);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(110, h - 190);
      ctx.quadraticCurveTo(220, h - 255, 290, h - 90);
      ctx.quadraticCurveTo(175, h - 70, 110, h - 190);
      ctx.fill();

      drawSparkleStar(ctx, w - 295, 130, 22, 4, '#ffffff', 0.72);
      drawSparkleStar(ctx, w - 95, 210, 14, 3, acc, 0.78);
    } else if (motif === 'bubbles') {
      [
        { x: w - 150, y: 150, r: 120, fill: false, a: 0.34 },
        { x: w - 150, y: 150, r: 80, fill: true, a: 0.16 },
        { x: w - 310, y: 400, r: 75, fill: true, a: 0.15 },
        { x: 185, y: h - 110, r: 95, fill: false, a: 0.25 },
        { x: w - 210, y: 295, r: 22, fill: true, a: 0.32 },
        { x: 310, y: 430, r: 16, fill: true, a: 0.28 },
      ].forEach((b) => {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        if (b.fill) {
          ctx.fillStyle = acc;
          ctx.globalAlpha = b.a;
          ctx.fill();
        } else {
          ctx.strokeStyle = acc;
          ctx.globalAlpha = b.a;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      });
    } else if (motif === 'botanical') {
      ctx.strokeStyle = acc;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.38;
      ctx.beginPath();
      ctx.moveTo(w - 280, h - 10);
      ctx.quadraticCurveTo(w - 210, h - 290, w - 20, 150);
      ctx.stroke();

      const drawLeaf = (lx, ly, tx, ty, cx1, cy1, cx2, cy2, col, al) => {
        ctx.fillStyle = col;
        ctx.globalAlpha = al;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(cx1, cy1, tx, ty);
        ctx.quadraticCurveTo(cx2, cy2, lx, ly);
        ctx.fill();
      };
      drawLeaf(w - 215, h - 220, w - 305, h - 380, w - 315, h - 260, w - 210, h - 340, acc, 0.24);
      drawLeaf(w - 175, h - 295, w - 45, h - 325, w - 120, h - 375, w - 65, h - 275, glow, 0.26);
      drawLeaf(w - 125, 250, w - 195, 110, w - 215, 185, w - 125, 150, acc, 0.22);
    } else if (motif === 'waves') {
      ctx.fillStyle = acc;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.moveTo(0, h - 190);
      ctx.quadraticCurveTo(w * 0.3, h - 360, w * 0.62, h - 210);
      ctx.quadraticCurveTo(w * 0.85, h - 110, w, h - 270);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = glow;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, h - 120);
      ctx.quadraticCurveTo(w * 0.35, h - 270, w * 0.68, h - 150);
      ctx.quadraticCurveTo(w * 0.88, h - 85, w, h - 180);
      ctx.stroke();

      drawSparkleStar(ctx, w - 240, 120, 16, 3, '#ffffff', 0.85);
      drawSparkleStar(ctx, w - 165, 175, 11, 2.5, acc, 0.72);
    } else if (motif === 'facets') {
      const poly = (pts, col, al, strokeOnly) => {
        ctx.beginPath();
        pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
        ctx.closePath();
        if (strokeOnly) {
          ctx.strokeStyle = col;
          ctx.globalAlpha = al;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        } else {
          ctx.fillStyle = col;
          ctx.globalAlpha = al;
          ctx.fill();
        }
      };
      poly([[w - 380, 0], [w, 0], [w, 300], [w - 195, 220]], acc, 0.18, false);
      poly([[w - 195, 220], [w, 300], [w - 120, h], [w - 340, 410]], glow, 0.16, false);
      poly([[0, 380], [260, 450], [140, h], [0, h]], acc, 0.15, false);
      poly([[w - 280, 110], [w - 230, 165], [w - 280, 220], [w - 330, 165]], '#ffffff', 0.45, true);
    } else if (motif === 'sunburst') {
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(w - 125, 115, 270, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = acc;
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w - 125, 115, 185, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 0.22;
      [[w - 520, 0], [w - 560, 260], [w - 410, 520], [w - 190, 590]].forEach((pt) => {
        ctx.beginPath();
        ctx.moveTo(w - 125, 115);
        ctx.lineTo(pt[0], pt[1]);
        ctx.stroke();
      });
    } else if (motif === 'ripples') {
      [85, 160, 240, 325].forEach((r, idx) => {
        ctx.beginPath();
        ctx.arc(w - 165, h * 0.48, r, 0, Math.PI * 2);
        ctx.strokeStyle = idx % 2 === 0 ? acc : glow;
        ctx.globalAlpha = 0.36 - idx * 0.06;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.arc(w - 165, h * 0.48, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.34;
      ctx.fill();
    } else if (motif === 'velvet') {
      ctx.fillStyle = acc;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.moveTo(0, h - 140);
      ctx.quadraticCurveTo(w * 0.45, h - 380, w, 55);
      ctx.lineTo(w, 195);
      ctx.quadraticCurveTo(w * 0.48, h - 220, 0, h - 10);
      ctx.closePath();
      ctx.fill();
      drawSparkleStar(ctx, w - 210, 118, 24, 5, '#ffffff', 0.72);
      drawSparkleStar(ctx, 185, h - 170, 15, 3.5, acc, 0.6);
    } else if (motif === 'constellation') {
      ctx.strokeStyle = glow;
      ctx.globalAlpha = 0.46;
      ctx.lineWidth = 2.2;
      const pts = [[w - 430, 185], [w - 305, 110], [w - 175, 155], [w - 95, 78]];
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.stroke();
      pts.forEach((p, idx) => {
        ctx.beginPath();
        ctx.arc(p[0], p[1], idx === 3 ? 8 : 5.5, 0, Math.PI * 2);
        ctx.fillStyle = idx === 1 ? acc : '#ffffff';
        ctx.globalAlpha = 0.9;
        ctx.fill();
      });
      drawSparkleStar(ctx, 170, h - 145, 14, 3, acc, 0.7);
    } else {
      // 'diamond' VIP Black & Gold
      ctx.strokeStyle = acc;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 2;
      [0, 95, 190, 285].forEach((offset) => {
        ctx.beginPath();
        ctx.moveTo(offset, h);
        ctx.lineTo(offset + 440, 0);
        ctx.stroke();
      });

      ctx.fillStyle = acc;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.moveTo(w - 225, 72);
      ctx.lineTo(w - 125, 150);
      ctx.lineTo(w - 225, 290);
      ctx.lineTo(w - 325, 150);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = acc;
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w - 325, 150);
      ctx.lineTo(w - 125, 150);
      ctx.moveTo(w - 275, 72);
      ctx.lineTo(w - 225, 150);
      ctx.lineTo(w - 175, 72);
      ctx.stroke();
    }
    ctx.restore();
  }

  async function renderGiftCardToBlob(card) {
    const theme = getThemeByAmount(card.denomination);
    const assets = window.TB_ASSETS || {};
    let logoImg = window.location.protocol === 'file:' && assets.logo ? await loadImageSafe(assets.logo) : await loadImageSafe('imagenes/logo.png');
    if (!logoImg && assets.logo) logoImg = await loadImageSafe(assets.logo);

    const w = 1080;
    const h = 640;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Outer 3-stop luxury gradient card
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, theme.start);
    grad.addColorStop(0.48, theme.mid || theme.start);
    grad.addColorStop(1, theme.end);
    drawRoundedRect(ctx, 0, 0, w, h, 42);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    drawRoundedRect(ctx, 0, 0, w, h, 42);
    ctx.clip();

    // Unique motif illustration per denomination
    drawCanvasMotif(ctx, w, h, theme);

    // Subtle diagonal light sheen
    const sheen = ctx.createLinearGradient(0, 0, w * 0.75, h * 0.75);
    sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);

    // Double metallic foil hairline border
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, 20, 20, w - 40, h - 40, 30);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, 28, 28, w - 56, h - 56, 24);
    ctx.stroke();
    ctx.restore();

    // Brand Logo medallion & Header
    if (logoImg) {
      drawRoundedRect(ctx, 54, 50, 86, 86, 22);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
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

    // Amount pill top-right
    drawRoundedRect(ctx, w - 322, 48, 268, 98, 24);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.38)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.44)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 14px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('SALDO DE REGALO', w - 78, 80);
    ctx.fillStyle = theme.accent;
    ctx.font = '800 44px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(formatMoney(card.balance != null ? card.balance : card.denomination), w - 78, 128);

    // Edition badge + 4-digit access key pill (no physical chip)
    const tagText = String(theme.tag || theme.name).toUpperCase();
    drawRoundedRect(ctx, 56, 178, 176, 40, 20);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.36)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.accent;
    ctx.font = '800 15px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(tagText, 144, 204);

    // Masked 12-digit code (8 dots + last 4 digits only) + Clave de acceso box (NO label "Código Único de 12 Dígitos")
    const maskedDigits = formatMasked12Code(card.code);
    const pinStr = String(card.accessPin || card.pin || '----');

    drawRoundedRect(ctx, 54, 246, w - 108, 148, 26);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px "Plus Jakarta Sans", "Segoe UI", monospace';
    ctx.fillText(maskedDigits, 88, 338);

    // Access PIN pill inside right side of glass plate
    drawRoundedRect(ctx, w - 338, 274, 250, 92, 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 13px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('CLAVE DE ACCESO', w - 213, 304);

    ctx.fillStyle = theme.accent;
    ctx.font = '800 38px "Plus Jakarta Sans", "Segoe UI", monospace';
    ctx.fillText(pinStr, w - 213, 348);

    // Recipient & Note
    ctx.textAlign = 'left';
    const holder = card.recipientName || card.buyerName || 'Clienta Total Beauty';
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '700 15px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('PARA / TITULAR', 56, 448);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(holder.slice(0, 34), 56, 488);

    if (card.note) {
      ctx.fillStyle = theme.accent;
      ctx.font = 'italic 600 20px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(`“${String(card.note).slice(0, 56)}”`, 56, 528);
    }

    // Bottom portal web address pill
    drawRoundedRect(ctx, 54, 558, w - 108, 52, 16);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.36)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 16px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('Consulta tu saldo y tarjeta completa en:', 78, 590);

    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accent;
    ctx.font = '800 19px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('totalbeautysalon.com.mx/tarjetas', w - 78, 590);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo renderizar la tarjeta'));
      }, 'image/png');
    });
  }

  async function copyBlobToClipboard(blob) {
    if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }

  function buildGiftCardWhatsappUrl(card) {
    const phone = normalizeWhatsappNumber(card.whatsapp);
    const recipient = card.recipientName || card.buyerName || 'ti';
    const last4 = String(card.code || '').replace(/\D/g, '').slice(-4);
    const pin = card.accessPin || '----';
    const text = [
      'Felicidades ya tienes tu tarjeta total beauty, compartela con quien quieras para que disfrute de su saldo en total beauty...',
      '',
      `✨ Para: ${recipient}`,
      `💳 Monto / Saldo: ${formatMoney(card.balance != null ? card.balance : card.denomination)} MXN`,
      `🔢 Tarjeta: •••• •••• *${last4}*`,
      `🔑 Clave de acceso: *${pin}*`,
      card.note ? `💌 Nota: ${card.note}` : '',
      '',
      '🌐 Entra a ver tu tarjeta y saldo aquí:',
      'https://totalbeautysalon.com.mx/tarjetas',
    ].filter(Boolean).join('\n');

    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  async function openShareModalForCard(card) {
    if (!card) return;
    state.activeShareCard = card;
    state.activeShareBlob = null;

    document.getElementById('gc-share-meta').textContent =
      `Código ${format12Code(card.code)} · ${formatMoney(card.balance != null ? card.balance : card.denomination)} · ${card.buyerName}`;
    const imgEl = document.getElementById('gc-rendered-img');
    const statusEl = document.getElementById('gc-copy-status');
    if (statusEl) {
      statusEl.className = 'receipt-status-pill';
      statusEl.textContent = 'Generando imagen de tarjeta digital...';
    }
    setModalOpen('modal-gc-share', true);

    try {
      const blob = await renderGiftCardToBlob(card);
      state.activeShareBlob = blob;
      if (imgEl) {
        const url = URL.createObjectURL(blob);
        imgEl.onload = () => setTimeout(() => URL.revokeObjectURL(url), 1000);
        imgEl.src = url;
      }
      const copied = await copyBlobToClipboard(blob);
      if (statusEl) {
        statusEl.className = copied ? 'receipt-status-pill' : 'receipt-status-pill warning';
        statusEl.textContent = copied
          ? '✓ Imagen copiada al portapapeles. Presiona "Enviar por WhatsApp" y pega (Ctrl+V) la tarjeta.'
          : 'Tarjeta lista. Usa "Copiar Imagen" o "Descargar PNG" y presiona "Enviar por WhatsApp".';
      }
    } catch {
      if (statusEl) {
        statusEl.className = 'receipt-status-pill warning';
        statusEl.textContent = 'No se pudo generar la imagen automática.';
      }
    }
  }

  function setModalOpen(id, isOpen) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('open', Boolean(isOpen));
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.nav-btn[data-tab], .tdl-quick-tabs .segmented-btn[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
  }

  // =========================================================================
  // EVENTS
  // =========================================================================

  function bindEvents() {
    const shell = document.getElementById('app-shell');
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      state.sidebarCollapsed = !state.sidebarCollapsed;
      shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      state.sidebarCollapsed = true;
      shell.classList.add('sidebar-collapsed');
    });

    document.getElementById('btn-tdl-logout').addEventListener('click', () => {
      if (SessionMgr) SessionMgr.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.querySelectorAll('.nav-btn[data-tab], .tdl-quick-tabs .segmented-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('gc-denom-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-denom]');
      if (!btn) return;
      const parsed = Number(btn.dataset.selectDenom);
      if (parsed === 0 && !isAdminUser()) return;
      state.selectedAmount = Number.isFinite(parsed) ? parsed : 500;
      renderDenominationTiles();
      renderLivePreview();
    });

    ['gc-buyer-name', 'gc-recipient-name', 'gc-note'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', () => renderLivePreview());
    });

    document.getElementById('form-sell-giftcard').addEventListener('submit', async (e) => {
      e.preventDefault();
      const buyerInput = document.getElementById('gc-buyer-name');
      const recipientInput = document.getElementById('gc-recipient-name');
      const waInput = document.getElementById('gc-whatsapp');
      const methodSelect = document.getElementById('gc-payment-method');
      const noteInput = document.getElementById('gc-note');

      const buyerName = buyerInput.value.trim();
      const recipientName = recipientInput.value.trim();
      const rawWa = waInput.value.trim();
      const normalizedWa = normalizeWhatsappNumber(rawWa);
      const paymentMethod = methodSelect.value || 'Efectivo';
      const note = noteInput.value.trim();
      const rawDenom = Number(state.selectedAmount);
      const denom = Number.isFinite(rawDenom) ? rawDenom : 500;
      if (denom === 0 && !isAdminUser()) {
        showToast('Solo el Administrador puede emitir tarjetas de prueba de $0.', 'error');
        return;
      }

      if (!buyerName) {
        showToast('Ingresa el nombre de quien compra la tarjeta.', 'error');
        buyerInput.focus();
        return;
      }
      if (!normalizedWa) {
        showToast('Ingresa un número de WhatsApp válido (mínimo 10 dígitos).', 'error');
        waInput.focus();
        return;
      }

      const code = generateUnique12DigitCode();
      const last4 = code.slice(-4);
      const accessPin = generateUnique4DigitPin(last4);
      const now = new Date();
      const dateKey = getLocalDateKey(now);
      const theme = getThemeByAmount(denom);

      const newCard = {
        id: `gc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        code,
        last4,
        accessPin,
        denomination: denom,
        isTest: denom === 0,
        colorName: theme.name,
        initialBalance: denom,
        balance: denom,
        buyerName,
        recipientName,
        whatsapp: rawWa,
        paymentMethod: denom === 0 ? 'Prueba ($0)' : paymentMethod,
        note,
        status: denom === 0 ? 'test' : 'active',
        createdAt: now.toISOString(),
        dateKey,
        soldByUsername: activeUser.username,
        soldByName: activeUser.name || activeUser.username,
        movements: [
          {
            id: `gcmv_${Date.now().toString(36)}`,
            type: 'issue',
            amount: denom,
            balanceBefore: 0,
            balanceAfter: denom,
            dateKey,
            timestamp: now.toISOString(),
            reference: `Emisión Tarjeta ${formatMoney(denom)} (${paymentMethod})`,
            byUsername: activeUser.username,
            byName: activeUser.name || activeUser.username,
          },
        ],
      };

      state.cards.unshift(newCard);
      saveCards();
      if (window.TBFirebaseSync && typeof window.TBFirebaseSync.flushNow === 'function') {
        window.TBFirebaseSync.flushNow();
      }

      buyerInput.value = '';
      recipientInput.value = '';
      waInput.value = '';
      noteInput.value = '';

      renderAll();
      renderLivePreview(newCard);
      showToast(`Tarjeta Digital de ${formatMoney(denom)} emitida (${format12Code(code)}).`, 'success');
      await openShareModalForCard(newCard);
    });

    document.getElementById('form-lookup-giftcard').addEventListener('submit', (e) => {
      e.preventDefault();
      reloadCards();
      renderLookupResult(document.getElementById('gc-lookup-code').value);
    });

    document.getElementById('gc-history-search').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderHistoryTable();
    });

    const deleteGiftCardCompletely = (cardId) => {
      if (!isAdminUser()) {
        showToast('Solo el Administrador puede eliminar tarjetas del historial.', 'error');
        return;
      }
      const target = state.cards.find((c) => String(c.id) === String(cardId));
      if (!target) return;

      const label = target.isTest || Number(target.denomination) === 0
        ? `¿Eliminar la tarjeta de prueba (${format12Code(target.code)}) y borrar todos sus movimientos y transacciones registradas?`
        : `¿Eliminar la tarjeta ${format12Code(target.code)} (${formatMoney(target.balance)} de saldo) del historial y limpiar sus movimientos asociados?`;
      if (typeof window.confirm === 'function' && !window.confirm(label)) {
        return;
      }

      const targetCode = String(target.code || '').replace(/\D/g, '');
      state.cards = state.cards.filter((c) => String(c.id) !== String(cardId));
      saveCards();

      // Remove any test/associated transaction records so zero trace remains
      if (targetCode) {
        try {
          const salesRaw = localStorage.getItem('tb_pv_sales');
          if (salesRaw) {
            const sales = JSON.parse(salesRaw);
            if (Array.isArray(sales)) {
              const cleanedSales = sales.filter((s) => String((s && s.giftCardCode) || '').replace(/\D/g, '') !== targetCode);
              if (cleanedSales.length !== sales.length) {
                localStorage.setItem('tb_pv_sales', JSON.stringify(cleanedSales));
              }
            }
          }
          const ledgerRaw = localStorage.getItem('tb_cash_ledger');
          if (ledgerRaw) {
            const ledger = JSON.parse(ledgerRaw);
            if (Array.isArray(ledger)) {
              const cleanedLedger = ledger.filter((m) => String((m && m.giftCardCode) || '').replace(/\D/g, '') !== targetCode);
              if (cleanedLedger.length !== ledger.length) {
                localStorage.setItem('tb_cash_ledger', JSON.stringify(cleanedLedger));
              }
            }
          }
          const aptRaw = localStorage.getItem('tb_pv_apartados');
          if (aptRaw) {
            const apts = JSON.parse(aptRaw);
            if (Array.isArray(apts)) {
              let changedApt = false;
              const cleanedApts = apts.map((a) => {
                if (!a || !Array.isArray(a.payments)) return a;
                const nextPayments = a.payments.filter((p) => String((p && p.giftCardCode) || '').replace(/\D/g, '') !== targetCode);
                if (nextPayments.length !== a.payments.length) {
                  changedApt = true;
                  return { ...a, payments: nextPayments };
                }
                return a;
              });
              if (changedApt) {
                localStorage.setItem('tb_pv_apartados', JSON.stringify(cleanedApts));
              }
            }
          }
        } catch {
          // Ignore secondary cleanup parse errors
        }
      }

      if (window.TBFirebaseSync && typeof window.TBFirebaseSync.flushNow === 'function') {
        window.TBFirebaseSync.flushNow();
      }
      if (state.activeShareCard && String(state.activeShareCard.id) === String(cardId)) {
        state.activeShareCard = null;
        setModalOpen('modal-gc-share', false);
      }

      renderAll();
      if (state.activeTab === 'consultar') {
        renderLookupResult(document.getElementById('gc-lookup-code').value);
      }
      showToast('Tarjeta y sus movimientos eliminados por completo.', 'success');
    };

    const handleCardActionClick = (e) => {
      const delBtn = e.target.closest('[data-delete-card]');
      if (delBtn) {
        deleteGiftCardCompletely(delBtn.dataset.deleteCard);
        return;
      }
      const shareBtn = e.target.closest('[data-share-card]');
      if (shareBtn) {
        const card = state.cards.find((c) => String(c.id) === String(shareBtn.dataset.shareCard));
        if (card) openShareModalForCard(card);
        return;
      }
      const lookupBtn = e.target.closest('[data-lookup-card]');
      if (lookupBtn) {
        const code = lookupBtn.dataset.lookupCard || '';
        document.getElementById('gc-lookup-code').value = format12Code(code);
        switchTab('consultar');
        renderLookupResult(code);
      }
    };

    document.getElementById('gc-history-container').addEventListener('click', handleCardActionClick);
    document.getElementById('gc-lookup-result').addEventListener('click', handleCardActionClick);

    document.getElementById('btn-close-gc-share').addEventListener('click', () => setModalOpen('modal-gc-share', false));
    document.getElementById('modal-gc-share').addEventListener('click', (e) => {
      if (e.target.id === 'modal-gc-share') setModalOpen('modal-gc-share', false);
    });

    document.getElementById('btn-gc-copy').addEventListener('click', async () => {
      if (!state.activeShareCard) return;
      const blob = state.activeShareBlob || (await renderGiftCardToBlob(state.activeShareCard));
      const ok = await copyBlobToClipboard(blob);
      const statusEl = document.getElementById('gc-copy-status');
      if (ok) {
        if (statusEl) {
          statusEl.className = 'receipt-status-pill';
          statusEl.textContent = '✓ Imagen copiada. Pégala con Ctrl+V al abrir WhatsApp.';
        }
        showToast('Imagen de la tarjeta copiada al portapapeles.', 'success');
      } else {
        showToast('Usa "Descargar PNG" para adjuntarla manualmente en WhatsApp.', 'error');
      }
    });

    document.getElementById('btn-gc-download').addEventListener('click', async () => {
      if (!state.activeShareCard) return;
      const blob = state.activeShareBlob || (await renderGiftCardToBlob(state.activeShareCard));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tarjeta-regalo-total-beauty-${state.activeShareCard.denomination}-${String(state.activeShareCard.code).slice(-4)}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    document.getElementById('btn-gc-whatsapp').addEventListener('click', async () => {
      if (!state.activeShareCard) return;
      const blob = state.activeShareBlob || (await renderGiftCardToBlob(state.activeShareCard));
      await copyBlobToClipboard(blob);
      const waUrl = buildGiftCardWhatsappUrl(state.activeShareCard);
      window.open(waUrl, '_blank', 'noopener');
    });

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key || ev.key === 'tb_gift_cards') {
        reloadCards();
        renderAll();
        if (state.activeTab === 'consultar') {
          const val = document.getElementById('gc-lookup-code').value;
          if (val) renderLookupResult(val);
        }
      }
    });
  }

  function startClock() {
    const update = () => {
      const now = new Date();
      document.getElementById('clock-date').textContent = now.toLocaleDateString('es-MX', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      document.getElementById('clock-time').textContent = now.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    };
    update();
    setInterval(update, 1000);
  }

  function init() {
    const badge = document.getElementById('tdl-user-badge');
    if (badge) badge.textContent = `${activeUser.name} · ${activeUser.role}`;
    bindEvents();
    startClock();
    renderAll();

    const loader = document.getElementById('page-loader');
    if (loader) {
      setTimeout(() => {
        loader.classList.add('hidden');
        setTimeout(() => loader.remove(), 350);
      }, 220);
    }
  }

  init();
})();
