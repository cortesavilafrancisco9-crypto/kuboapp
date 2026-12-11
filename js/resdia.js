(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/D7GqlDjXeNiKCQwI9ZwJA5';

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

  const activeUser = getActiveSessionUser();
  if (!activeUser) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  const STORAGE_KEYS = {
    sales: 'tb_pv_sales',
    apartados: 'tb_pv_apartados',
    students: 'tb_aca_students',
    egresos: 'tb_egresos',
    cashHistory: 'tb_pv_cash_history',
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatMoney(val) {
    return (Number(val) || 0).toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatTime(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  const state = {
    sidebarCollapsed: true,
    dateKey: getLocalDateKey(new Date()),
    movFilter: 'all', // 'all' | 'in' | 'out'
    captureBlob: null,
  };

  function showToast(message, type = 'info', duration = 3800) {
    const container = document.getElementById('toast-container');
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
  }

  function applySidebarState() {
    const shell = document.getElementById('app-shell');
    if (shell) shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    applySidebarState();
  }

  function closeSidebar() {
    if (state.sidebarCollapsed) return;
    state.sidebarCollapsed = true;
    applySidebarState();
  }

  function computeDaySnapshot(dk) {
    const sales = loadJson(STORAGE_KEYS.sales, []);
    const apartados = loadJson(STORAGE_KEYS.apartados, []);
    const students = loadJson(STORAGE_KEYS.students, []);
    const egresos = loadJson(STORAGE_KEYS.egresos, []);
    const cashHistory = loadJson(STORAGE_KEYS.cashHistory, []);

    const daySales = sales.filter((s) => s.dateKey === dk);
    const dayEgresos = egresos.filter((e) => e.dateKey === dk);

    let posTotal = 0;
    let aptTotal = 0;
    let acaTotal = 0;

    const methods = { Efectivo: 0, Tarjeta: 0, Transferencia: 0, Aplazo: 0, 'Tarjeta Digital de Regalo': 0 };
    const addMethod = (method, amt) => {
      const val = Number(amt || 0);
      if (val <= 0) return;
      if (methods[method] !== undefined) methods[method] += val;
      else methods.Efectivo += val;
    };

    const movements = [];

    const Ledger = window.TBCashLedger;
    const getSaleSalon = (s) => (Ledger && Ledger.getSaleSalonAmount ? Ledger.getSaleSalonAmount(s) : Number(s.totalSalon != null ? s.totalSalon : s.totalSale || 0));
    const getAptSalon = (a, p) => (Ledger && Ledger.getApartadoPaymentSalonAmount ? Ledger.getApartadoPaymentSalonAmount(a, p) : Number(p.amount || 0));

    daySales.forEach((s) => {
      if (s.fromApartadoFolio) return;
      const amt = getSaleSalon(s);
      const paidAmt = Number(s.totalSale || 0);
      const splitNote = Math.abs(paidAmt - amt) >= 0.01 ? ` · Cobrado ${formatMoney(paidAmt)}` : '';
      posTotal += amt;
      addMethod(s.paymentMethod || 'Efectivo', amt);
      movements.push({
        type: 'in',
        area: 'POS (Salón)',
        method: s.paymentMethod || 'Efectivo',
        desc: `Ticket #${String(s.folio || 0).padStart(4, '0')} · ${(s.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ') || 'Cupón'}${splitNote}`,
        actor: s.client || 'Clienta',
        amount: amt,
        ts: s.timestamp,
      });
    });

    apartados.forEach((a) => {
      (a.payments || [])
        .filter((p) => p.dateKey === dk)
        .forEach((p) => {
          const amt = getAptSalon(a, p);
          const paidAmt = Number(p.amount || 0);
          const splitNote = Math.abs(paidAmt - amt) >= 0.01 ? ` · Ingresado ${formatMoney(paidAmt)} (Salón: ${formatMoney(amt)})` : '';
          aptTotal += amt;
          addMethod(p.method || 'Efectivo', amt);
          movements.push({
            type: 'in',
            area: 'Apartado (Salón)',
            method: p.method || 'Efectivo',
            desc: `Apartado APT-${String(a.folio || 0).padStart(4, '0')}${splitNote}`,
            actor: a.client || 'Clienta',
            amount: amt,
            ts: p.timestamp,
          });
        });
    });

    students.forEach((st) => {
      (st.payments || [])
        .filter((p) => p.dateKey === dk)
        .forEach((p) => {
          const amt = Number(p.amount || 0);
          acaTotal += amt;
          addMethod(p.method || 'Efectivo', amt);
          movements.push({
            type: 'in',
            area: 'Academia',
            method: p.method || 'Efectivo',
            desc: `${st.courseName || 'Curso'} · ${p.concept || 'Pago'}`,
            actor: `${st.name || 'Alumna'} (${st.matricula || ''})`,
            amount: amt,
            ts: p.timestamp,
          });
        });
    });

    let totalExpenses = 0;
    dayEgresos.forEach((e) => {
      const amt = Number(e.amount || 0);
      totalExpenses += amt;
      movements.push({
        type: 'out',
        area: 'Egreso',
        method: 'Efectivo',
        desc: e.reason || 'Gasto registrado',
        actor: e.registeredByName || e.registeredByUsername || 'Usuario',
        amount: amt,
        ts: e.timestamp,
      });
    });

    movements.sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0));

    const totalIncome = posTotal + aptTotal + acaTotal;
    const netRemaining = totalIncome - totalExpenses;
    const efectivoNeto = methods.Efectivo - totalExpenses;
    const lastClosed = cashHistory.find((c) => c.closedDateKey === dk) || null;

    return {
      dateKey: dk,
      posTotal,
      aptTotal,
      acaTotal,
      totalIncome,
      totalExpenses,
      expensesCount: dayEgresos.length,
      netRemaining,
      methods,
      efectivoNeto,
      movements,
      lastClosed,
      dayEgresos,
    };
  }

  let latestSnapshot = null;

  function renderResumenDia() {
    const dk = state.dateKey || getLocalDateKey(new Date());
    const snap = computeDaySnapshot(dk);
    latestSnapshot = snap;

    const now = new Date();
    const dateFmt = now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeFmt = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    document.getElementById('resdia-date-input').value = dk;
    document.getElementById('resdia-date-badge').textContent = dk === getLocalDateKey(now) ? `Hoy (${dk})` : dk;
    document.getElementById('resdia-session-user').textContent = `${activeUser.name}`;
    document.getElementById('resdia-now-stamp').textContent = `${dateFmt} · ${timeFmt}`;

    document.getElementById('resdia-kpi-income').textContent = formatMoney(snap.totalIncome);
    document.getElementById('resdia-kpi-income-sub').textContent = `POS ${formatMoney(snap.posTotal)} · Apt ${formatMoney(snap.aptTotal)} · Acad ${formatMoney(snap.acaTotal)}`;
    document.getElementById('resdia-kpi-expenses').textContent = formatMoney(snap.totalExpenses);
    document.getElementById('resdia-kpi-expenses-sub').textContent = `${snap.expensesCount} ${snap.expensesCount === 1 ? 'egreso registrado' : 'egresos registrados'}`;
    document.getElementById('resdia-kpi-net').textContent = formatMoney(snap.netRemaining);
    document.getElementById('resdia-kpi-cash-note').textContent =
      snap.totalExpenses > 0
        ? `Efectivo neto tras egresos: ${formatMoney(snap.efectivoNeto)}`
        : 'Sin egresos descontados';

    document.getElementById('resdia-method-cash').textContent = formatMoney(snap.efectivoNeto);
    document.getElementById('resdia-method-transfer').textContent = formatMoney(snap.methods.Transferencia);
    document.getElementById('resdia-method-card').textContent = formatMoney(snap.methods.Tarjeta);
    document.getElementById('resdia-method-aplazo').textContent = formatMoney(snap.methods.Aplazo);
    const gcEl = document.getElementById('resdia-method-giftcard');
    if (gcEl) gcEl.textContent = formatMoney(snap.methods['Tarjeta Digital de Regalo'] || 0);

    document.getElementById('resdia-side-income').textContent = formatMoney(snap.totalIncome);
    document.getElementById('resdia-side-expenses').textContent = formatMoney(snap.totalExpenses);
    document.getElementById('resdia-side-net').textContent = formatMoney(snap.netRemaining);

    document.querySelectorAll('[data-mov-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.movFilter === state.movFilter);
    });

    const filteredMovs =
      state.movFilter === 'all'
        ? snap.movements
        : snap.movements.filter((m) => m.type === state.movFilter);

    document.getElementById('resdia-movements-badge').textContent = `${filteredMovs.length} ${filteredMovs.length === 1 ? 'movimiento' : 'movimientos'}`;
    document.getElementById('resdia-foot-income').textContent = formatMoney(snap.totalIncome);
    document.getElementById('resdia-foot-expenses').textContent = formatMoney(snap.totalExpenses);
    document.getElementById('resdia-foot-net').textContent = formatMoney(snap.netRemaining);

    const container = document.getElementById('resdia-movements-container');
    if (filteredMovs.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin movimientos en esta fecha</h3>
          <p>Los ingresos de POS, Apartados y Academia, junto con los Egresos del día ${escapeHtml(dk)}, aparecerán aquí.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Hora</th>
            <th>Tipo</th>
            <th>Área / Método</th>
            <th>Descripción / Motivo</th>
            <th>Clienta / Responsable</th>
            <th class="text-right">Monto</th>
          </tr>
        </thead>
        <tbody>
          ${filteredMovs
            .map((m) => {
              const isOut = m.type === 'out';
              return `
                <tr>
                  <td class="tabular">${formatTime(m.ts)}</td>
                  <td>
                    <span class="badge ${isOut ? 'badge-danger' : 'badge-success'}">
                      ${isOut ? 'Egreso' : 'Ingreso'}
                    </span>
                  </td>
                  <td>
                    <span class="badge badge-neutral">${escapeHtml(m.area)} · ${escapeHtml(m.method)}</span>
                  </td>
                  <td>${escapeHtml(m.desc)}</td>
                  <td><strong>${escapeHtml(m.actor)}</strong></td>
                  <td class="text-right tabular" style="color:${isOut ? 'var(--danger)' : 'var(--success)'};">
                    <strong>${isOut ? '-' : '+'}${formatMoney(m.amount)}</strong>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function loadLogoImage(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function drawRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  async function buildResdiaCaptureBlob(snap) {
    if (!snap) return null;
    const assets = window.TB_ASSETS || {};
    const logoSrc = window.location.protocol === 'file:' && assets.logo ? assets.logo : 'imagenes/logo.png';
    const logoImg = (await loadLogoImage(logoSrc)) || (assets.logo ? await loadLogoImage(assets.logo) : null);

    const now = new Date();
    const dateFmt = now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeFmt = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const shownMovs = snap.movements.slice(0, 12);

    const scale = 2;
    const w = 640;
    const movListH = shownMovs.length > 0 ? 44 + shownMovs.length * 26 : 48;
    const h = 490 + movListH;

    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, 0, 0, w, h, 16);
    ctx.fill();

    // Hero Header
    const heroGrad = ctx.createLinearGradient(0, 0, w, 78);
    heroGrad.addColorStop(0, '#161219');
    heroGrad.addColorStop(1, '#251d2a');
    ctx.fillStyle = heroGrad;
    ctx.fillRect(0, 0, w, 78);
    ctx.fillStyle = '#b8864b';
    ctx.fillRect(0, 76, w, 3);

    if (logoImg) {
      const r = Math.min(46 / logoImg.width, 46 / logoImg.height);
      const dw = logoImg.width * r;
      const dh = logoImg.height * r;
      ctx.drawImage(logoImg, 20 + (46 - dw) / 2, 16 + (46 - dh) / 2, dw, dh);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4bc7d';
    ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('PLATAFORMA KUBO · RESUMEN DEL DÍA COMPLETO', 78, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(`Corte y Balance · ${snap.dateKey}`, 78, 56);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f4d99b';
    ctx.font = '700 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`${dateFmt} · ${timeFmt}`, w - 20, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.84)';
    ctx.font = '600 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`Sesión: ${activeUser.name} (${activeUser.username})`, w - 20, 54);

    // 3 Top Summary Boxes
    const boxW = (w - 64) / 3;
    const boxes = [
      { label: 'INGRESOS DEL DÍA', val: formatMoney(snap.totalIncome), sub: `POS ${formatMoney(snap.posTotal)}`, bg: '#faf7f2', border: '#e5ddd0', valCol: '#1a161d', subCol: '#6b6270', lblCol: '#7b7180' },
      { label: 'EGRESOS DEL DÍA', val: formatMoney(snap.totalExpenses), sub: `${snap.expensesCount} gastos`, bg: '#fef5f6', border: '#f2cfd3', valCol: '#b83b4a', subCol: '#8a4a52', lblCol: '#8a4a52' },
      { label: 'RESTANTE NETO', val: formatMoney(snap.netRemaining), sub: 'Ingresos − Gastos', bg: '#17131a', border: '#b8864b', valCol: '#f4d99b', subCol: 'rgba(255,255,255,0.72)', lblCol: '#e4bc7d' },
    ];

    boxes.forEach((b, i) => {
      const bx = 20 + i * (boxW + 12);
      drawRoundedRect(ctx, bx, 96, boxW, 82, 12);
      ctx.fillStyle = b.bg;
      ctx.fill();
      ctx.strokeStyle = b.border;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = b.lblCol;
      ctx.font = '700 9.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(b.label, bx + 12, 117);

      ctx.fillStyle = b.valCol;
      ctx.font = '800 18px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(b.val, bx + 12, 144);

      ctx.fillStyle = b.subCol;
      ctx.font = '600 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(b.sub, bx + 12, 165);
    });

    //  Payment Methods Breakdown
    const methodRows = [
      { label: 'Efectivo Neto', val: formatMoney(snap.efectivoNeto) },
      { label: 'Transferencias', val: formatMoney(snap.methods.Transferencia) },
      { label: 'Pagos con Tarjeta', val: formatMoney(snap.methods.Tarjeta) },
      { label: 'Aplazo', val: formatMoney(snap.methods.Aplazo) },
      { label: 'Tarjeta Digital', val: formatMoney(snap.methods['Tarjeta Digital de Regalo'] || 0) },
    ];

    let my = 194;
    methodRows.forEach((mr) => {
      drawRoundedRect(ctx, 20, my, w - 40, 36, 8);
      ctx.fillStyle = '#fcfaf6';
      ctx.fill();
      ctx.strokeStyle = '#e6dac8';
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#2d2631';
      ctx.font = '600 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(mr.label, 34, my + 22);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#161219';
      ctx.font = '800 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(mr.val, w - 34, my + 23);
      my += 44;
    });

    // Movements section
    my += 6;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6d6473';
    ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`MOVIMIENTOS DEL DÍA (${snap.movements.length})`, 20, my + 12);

    let ly = my + 24;
    if (shownMovs.length === 0) {
      ctx.fillStyle = '#8c8291';
      ctx.font = '500 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText('Sin movimientos registrados.', 20, ly + 12);
    } else {
      shownMovs.forEach((m) => {
        const isOut = m.type === 'out';
        ctx.textAlign = 'left';
        ctx.fillStyle = isOut ? '#b83b4a' : '#247a53';
        ctx.font = '700 10.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText(isOut ? 'EGRESO' : `ING · ${m.area}`, 20, ly + 14);

        ctx.fillStyle = '#2a232e';
        ctx.font = '500 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText(`${String(m.desc).slice(0, 42)} (${String(m.actor).slice(0, 14)})`, 105, ly + 14);

        ctx.textAlign = 'right';
        ctx.fillStyle = isOut ? '#b83b4a' : '#247a53';
        ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText(`${isOut ? '-' : '+'}${formatMoney(m.amount)}`, w - 20, ly + 14);
        ly += 26;
      });
    }

    // Bottom bar
    drawRoundedRect(ctx, 20, h - 50, w - 40, 36, 9);
    ctx.fillStyle = '#17131a';
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`Total Ingresos ${formatMoney(snap.totalIncome)} − Egresos ${formatMoney(snap.totalExpenses)}`, 34, h - 28);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f4d99b';
    ctx.font = '800 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`Restante: ${formatMoney(snap.netRemaining)}`, w - 34, h - 27);

    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  async function copyBlobToClipboard(blob) {
    if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'denied' };
    }
  }

  async function triggerAutoCierreDialog() {
    const snap = latestSnapshot || computeDaySnapshot(state.dateKey);
    document.getElementById('modal-cierre-income').textContent = formatMoney(snap.totalIncome);
    document.getElementById('modal-cierre-expenses').textContent = formatMoney(snap.totalExpenses);
    document.getElementById('modal-cierre-net').textContent = formatMoney(snap.netRemaining);

    const statusEl = document.getElementById('resdia-modal-clip-status');
    statusEl.className = 'receipt-status-pill';
    statusEl.textContent = 'Generando captura automática del Resumen del Día...';

    document.getElementById('resdia-cierre-modal').classList.add('open');

    try {
      const blob = await buildResdiaCaptureBlob(snap);
      state.captureBlob = blob;
      const res = await copyBlobToClipboard(blob);
      if (res.ok) {
        statusEl.className = 'receipt-status-pill';
        statusEl.textContent = '✓ Captura automática lista. Pega en el grupo con Ctrl + V.';
      } else {
        statusEl.className = 'receipt-status-pill warning';
        statusEl.textContent = 'Al presionar "Listo" se copiará la captura y se abrirá el grupo de WhatsApp.';
      }
    } catch {
      statusEl.className = 'receipt-status-pill warning';
      statusEl.textContent = 'Usa "Descargar PNG" o presiona "Listo" para ir al grupo.';
    }
  }

  function closeCierreModal() {
    document.getElementById('resdia-cierre-modal').classList.remove('open');
  }

  async function handleCaptureAndCopyManual() {
    const snap = latestSnapshot || computeDaySnapshot(state.dateKey);
    const blob = await buildResdiaCaptureBlob(snap);
    state.captureBlob = blob;
    const res = await copyBlobToClipboard(blob);
    if (res.ok) {
      showToast('Captura del resumen copiada. Abriendo grupo de WhatsApp (pega con Ctrl+V).', 'success', 4500);
      window.open(WHATSAPP_GROUP_URL, '_blank', 'noopener,noreferrer');
    } else {
      showToast('El navegador bloqueó el portapapeles automático. Usa "Descargar PNG".', 'error', 4500);
    }
  }

  async function handleDownloadPng() {
    const snap = latestSnapshot || computeDaySnapshot(state.dateKey);
    const blob = state.captureBlob || (await buildResdiaCaptureBlob(snap));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resumen-dia-${snap.dateKey}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Resumen del Día descargado en PNG.', 'success');
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);
    document.addEventListener('click', (e) => {
      if (state.sidebarCollapsed) return;
      if (!e.target.closest('#sidebar') && !e.target.closest('#btn-toggle-sidebar')) closeSidebar();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSidebar();
        closeCierreModal();
      }
    });

    document.getElementById('btn-resdia-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.getElementById('resdia-date-input').addEventListener('change', (e) => {
      if (e.target.value) {
        state.dateKey = e.target.value;
        state.captureBlob = null;
        if (window.TBPageState) window.TBPageState.saveDraft('resdia_ui', { dateKey: state.dateKey, movFilter: state.movFilter });
        renderResumenDia();
      }
    });

    document.getElementById('btn-resdia-today').addEventListener('click', () => {
      state.dateKey = getLocalDateKey(new Date());
      state.captureBlob = null;
      if (window.TBPageState) window.TBPageState.saveDraft('resdia_ui', { dateKey: state.dateKey, movFilter: state.movFilter });
      renderResumenDia();
    });

    document.querySelectorAll('[data-mov-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.movFilter = btn.dataset.movFilter || 'all';
        if (window.TBPageState) window.TBPageState.saveDraft('resdia_ui', { dateKey: state.dateKey, movFilter: state.movFilter });
        renderResumenDia();
      });
    });

    document.getElementById('btn-resdia-capture').addEventListener('click', handleCaptureAndCopyManual);
    document.getElementById('btn-resdia-download').addEventListener('click', handleDownloadPng);

    // Cuadro de diálogo tras cierre de caja
    document.getElementById('btn-resdia-modal-close').addEventListener('click', closeCierreModal);
    document.getElementById('btn-resdia-modal-download').addEventListener('click', handleDownloadPng);

    document.getElementById('btn-resdia-listo').addEventListener('click', async () => {
      const snap = latestSnapshot || computeDaySnapshot(state.dateKey);
      const blob = state.captureBlob || (await buildResdiaCaptureBlob(snap));
      if (blob) {
        const res = await copyBlobToClipboard(blob);
        if (res.ok) {
          showToast('Captura copiada. Solo presiona Ctrl + V en el grupo de WhatsApp.', 'success', 4500);
        }
      }
      closeCierreModal();
      window.open(WHATSAPP_GROUP_URL, '_blank', 'noopener,noreferrer');
    });

    window.addEventListener('storage', (ev) => {
      if (Object.values(STORAGE_KEYS).includes(ev.key)) {
        state.captureBlob = null;
        renderResumenDia();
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
    const minDisplayMs = 800;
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
    const params = new URLSearchParams(window.location.search);
    const hasCierreTrigger = params.get('cierre') === '1' || Boolean(sessionStorage.getItem('tb_resdia_cierre_trigger'));
    if (hasCierreTrigger) {
      sessionStorage.removeItem('tb_resdia_cierre_trigger');
      state.dateKey = getLocalDateKey(new Date());
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', 'resdia.html');
      }
    } else if (window.TBPageState) {
      const draft = window.TBPageState.loadDraft('resdia_ui', null);
      if (draft) {
        if (draft.dateKey) state.dateKey = draft.dateKey;
        if (draft.movFilter) state.movFilter = draft.movFilter;
      }
    }

    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    renderResumenDia();
    if (!hasCierreTrigger && window.TBPageState) {
      setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    }
    setupPageLoader();

    if (hasCierreTrigger) {
      setTimeout(() => {
        triggerAutoCierreDialog();
      }, 350);
    }
  }

  init();
})();
