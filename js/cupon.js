(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  function getActiveSessionUser() {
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

  const activeUser = getActiveSessionUser();
  if (!activeUser) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  const STORAGE_KEY = 'tb_pv_coupons';
  const SIDEBAR_KEY = 'tb_cup_sidebar_collapsed';
  const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  const COUPON_TYPES = {
    uso_imagen_pestanas: {
      label: 'Uso de imagen · 10% OFF en cualquier servicio de pestañas',
      discountType: 'percent_lashes',
      discountPercent: 10,
      reward: '10% OFF en cualquier servicio de pestañas (Uso de imagen)',
    },
  };

  const state = {
    sidebarCollapsed: true,
    coupons: loadCoupons(),
    lastCreatedCoupon: null,
    search: '',
  };

  function loadCoupons() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCoupons() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.coupons));
  }

  function escapeHtml(val) {
    return String(val ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysToDateKey(dateKey, days) {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))
      ? new Date(`${dateKey}T12:00:00`)
      : new Date();
    base.setDate(base.getDate() + Number(days || 0));
    return getLocalDateKey(base);
  }

  function formatReadableDate(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return '—';
    const d = new Date(`${dateKey}T12:00:00`);
    return d.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function generateUnique6CharCode() {
    const existing = new Set(state.coupons.map((c) => String((c && c.code) || '').toUpperCase()));
    let candidate = '';
    let attempts = 0;
    do {
      candidate = '';
      for (let i = 0; i < 6; i += 1) {
        candidate += CODE_ALPHABET.charAt(Math.floor(Math.random() * CODE_ALPHABET.length));
      }
      attempts += 1;
    } while (existing.has(candidate) && attempts < 200);
    return candidate;
  }

  function showToast(message, type = 'info', duration = 3800) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(16px)';
      toast.style.transition = 'all 180ms ease';
      setTimeout(() => toast.remove(), 200);
    }, duration);
  }

  function updateClock() {
    const now = new Date();
    document.getElementById('clock-date').textContent = now.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    document.getElementById('clock-time').textContent = now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function applySidebarState() {
    const shell = document.getElementById('app-shell');
    const saved = sessionStorage.getItem(SIDEBAR_KEY);
    if (saved === '0') state.sidebarCollapsed = false;
    shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    sessionStorage.setItem(SIDEBAR_KEY, state.sidebarCollapsed ? '1' : '0');
    document.getElementById('app-shell').classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function syncExpiryFromIssue() {
    const issueEl = document.getElementById('cup-issue-date');
    const expiryEl = document.getElementById('cup-expiry-date');
    if (!issueEl || !expiryEl) return;
    if (!issueEl.value) issueEl.value = getLocalDateKey(new Date());
    expiryEl.value = addDaysToDateKey(issueEl.value, 90);
  }

  function buildCouponWhatsappShareUrl(coupon) {
    const message =
      `¡Hola ${coupon.clientName}! ✨ Te compartimos tu cupón promocional de Total Beauty · Plataforma Kubo:\n\n` +
      `🎟️ *Código de canje:* ${coupon.code}\n` +
      `🎁 *Beneficio:* ${coupon.reward}\n` +
      `📅 *Fecha de emisión:* ${formatReadableDate(coupon.issueDateKey || coupon.createdDateKey)}\n` +
      `⏳ *Vigencia hasta:* ${formatReadableDate(coupon.expiryDateKey)} (90 días)\n\n` +
      `Presenta este código al pagar tu servicio de pestañas en recepción. 💕`;
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
  }

  function renderGeneratedVoucher(coupon) {
    const container = document.getElementById('cup-result-container');
    if (!container) return;
    if (!coupon) {
      container.innerHTML = `
        <div class="cup-empty-voucher">
          <strong>Aquí aparecerá tu cupón</strong>
          <p>Llena los datos a la izquierda y presiona <strong>Generar Cupón</strong> para crear un código único irrepetible de letras mayúsculas y números.</p>
        </div>
      `;
      return;
    }

    const shareUrl = buildCouponWhatsappShareUrl(coupon);
    container.innerHTML = `
      <div class="cup-voucher">
        <div class="cup-voucher-top">
          <span class="cup-voucher-kicker">Cupón Oficial · Plataforma Kubo</span>
          <span class="badge badge-success">Vigente 90 días</span>
        </div>

        <div class="cup-voucher-code-box">
          <span>Código de canje</span>
          <strong class="tabular">${escapeHtml(coupon.code)}</strong>
        </div>

        <div style="font-size:13px; color:#fae8c2;">
          <strong>Beneficio:</strong> ${escapeHtml(coupon.reward)}
        </div>

        <div class="cup-voucher-details">
          <div>
            <span>Clienta</span>
            <strong>${escapeHtml(coupon.clientName)}</strong>
          </div>
          <div>
            <span>Fecha de emisión</span>
            <strong class="tabular">${escapeHtml(formatReadableDate(coupon.issueDateKey || coupon.createdDateKey))}</strong>
          </div>
          <div>
            <span>Fecha de vigencia</span>
            <strong class="tabular">${escapeHtml(formatReadableDate(coupon.expiryDateKey))}</strong>
          </div>
        </div>

        <div class="cup-voucher-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btn-copy-voucher-code">Copiar Código</button>
          <a href="${escapeHtml(shareUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="text-decoration:none;">
            Compartir por WhatsApp ↗
          </a>
        </div>
      </div>
    `;

    const copyBtn = document.getElementById('btn-copy-voucher-code');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(coupon.code);
          showToast(`Código ${coupon.code} copiado al portapapeles.`, 'success');
        } catch {
          showToast(`Código listo para copiar: ${coupon.code}`, 'info');
        }
      });
    }
  }

  function renderHistory() {
    const todayKey = getLocalDateKey(new Date());
    const q = state.search.trim().toLowerCase();

    const activeCount = state.coupons.filter((c) => c && !c.used && (!c.expiryDateKey || c.expiryDateKey >= todayKey)).length;
    document.getElementById('cup-side-total').textContent = String(state.coupons.length);
    document.getElementById('cup-side-active').textContent = String(activeCount);

    const filtered = state.coupons.filter((c) => {
      if (!q) return true;
      return (
        String(c.code || '').toLowerCase().includes(q) ||
        String(c.clientName || '').toLowerCase().includes(q) ||
        String(c.reward || '').toLowerCase().includes(q)
      );
    });

    document.getElementById('cup-count-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'cupón' : 'cupones'}`;
    const container = document.getElementById('cup-history-container');

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>${state.coupons.length === 0 ? 'Sin cupones registrados' : 'Sin coincidencias'}</h3>
          <p>Los cupones generados aquí se guardan en la nube y pueden aplicarse en el Punto de Venta.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Clienta</th>
            <th>Motivo / Beneficio</th>
            <th>Emisión</th>
            <th>Vigencia</th>
            <th>Estado</th>
            <th class="text-right">Acción</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((c) => {
              const expired = Boolean(c.expiryDateKey && todayKey > c.expiryDateKey && !c.used);
              const statusHtml = c.used
                ? `<span class="badge badge-danger">Canjeado (${escapeHtml(c.usedDateKey || '—')})</span>`
                : expired
                  ? '<span class="badge badge-danger">Vencido</span>'
                  : '<span class="badge badge-success">Vigente</span>';
              return `
                <tr>
                  <td><strong class="tabular">${escapeHtml(c.code)}</strong></td>
                  <td>${escapeHtml(c.clientName || '—')}</td>
                  <td>${escapeHtml(c.reward || 'Cupón promocional')}</td>
                  <td class="tabular">${escapeHtml(c.issueDateKey || c.createdDateKey || '—')}</td>
                  <td class="tabular">${escapeHtml(c.expiryDateKey || 'Sin vencimiento')}</td>
                  <td>${statusHtml}</td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-copy-cup="${escapeHtml(c.code)}">Copiar</button>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function handleGenerateSubmit(e) {
    e.preventDefault();
    state.coupons = loadCoupons();

    const typeKey = document.getElementById('cup-type').value || 'uso_imagen_pestanas';
    const typeCfg = COUPON_TYPES[typeKey] || COUPON_TYPES.uso_imagen_pestanas;
    const clientInput = document.getElementById('cup-client-name');
    const issueInput = document.getElementById('cup-issue-date');

    const clientName = clientInput.value.trim();
    const issueDateKey = issueInput.value || getLocalDateKey(new Date());
    const expiryDateKey = addDaysToDateKey(issueDateKey, 90);

    if (!clientName) {
      showToast('Ingresa el nombre completo de la clienta.', 'error');
      clientInput.focus();
      return;
    }

    const code = generateUnique6CharCode();
    const now = new Date();
    const newCoupon = {
      id: `cup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      code,
      couponType: typeKey,
      discountType: typeCfg.discountType,
      discountPercent: typeCfg.discountPercent,
      reward: typeCfg.reward,
      clientName,
      issueDateKey,
      createdDateKey: issueDateKey,
      expiryDateKey,
      createdAt: now.toISOString(),
      createdBy: activeUser.name || activeUser.username,
      used: false,
      usedAt: null,
      usedDateKey: null,
      usedByName: null,
    };

    state.coupons.unshift(newCoupon);
    state.lastCreatedCoupon = newCoupon;
    saveCoupons();

    clientInput.value = '';
    renderGeneratedVoucher(newCoupon);
    renderHistory();
    showToast(`Cupón ${code} generado para ${clientName}.`, 'success');
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', toggleSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      if (!state.sidebarCollapsed) toggleSidebar();
    });

    document.getElementById('btn-cup-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.getElementById('cup-issue-date').addEventListener('change', syncExpiryFromIssue);
    document.getElementById('form-generate-coupon').addEventListener('submit', handleGenerateSubmit);
    document.getElementById('cup-search').addEventListener('input', (e) => {
      state.search = e.target.value;
      renderHistory();
    });

    document.getElementById('cup-history-container').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-copy-cup]');
      if (!btn) return;
      const code = btn.dataset.copyCup || '';
      try {
        await navigator.clipboard.writeText(code);
        showToast(`Código ${code} copiado.`, 'success');
      } catch {
        showToast(`Código: ${code}`, 'info');
      }
    });

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (ev.key === STORAGE_KEY) {
        state.coupons = loadCoupons();
        renderHistory();
      }
    });
  }

  function hidePageLoader() {
    const loader = document.getElementById('page-loader');
    if (!loader || loader.classList.contains('hidden')) return;
    loader.classList.add('hidden');
    setTimeout(() => {
      loader.style.display = 'none';
    }, 450);
  }

  function setupPageLoader() {
    const minDisplayMs = 650;
    const startAt = Date.now();
    const dismiss = () => {
      const wait = Math.max(0, minDisplayMs - (Date.now() - startAt));
      setTimeout(hidePageLoader, wait);
    };
    if (document.readyState === 'complete') dismiss();
    else {
      window.addEventListener('load', dismiss, { once: true });
      setTimeout(hidePageLoader, 2400);
    }
  }

  function init() {
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    syncExpiryFromIssue();
    bindEvents();
    renderGeneratedVoucher(null);
    renderHistory();
    setupPageLoader();
  }

  init();
})();
