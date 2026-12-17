(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const SessionMgr = window.TBSessionManager;
  const Ledger = window.TBCashLedger;

  function getActiveUser() {
    try {
      const rawSession = sessionStorage.getItem('tb_active_user');
      if (!rawSession) return null;
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.username) return null;

      const usersRaw = localStorage.getItem('tb_users');
      const users = usersRaw ? JSON.parse(usersRaw) : [];
      if (Array.isArray(users) && users.length > 0) {
        const record = users.find(
          (u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase()
        );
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

  if (SessionMgr && !SessionMgr.hasSectionAccess('resgen', activeUser)) {
    window.location.replace('menu.html?denied=section');
    return;
  }

  const STORAGE_KEYS = {
    sales: 'tb_pv_sales',
    apartados: 'tb_pv_apartados',
    students: 'tb_aca_students',
    egresos: 'tb_egresos',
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

  function roundMoney(val) {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  function formatMoney(val) {
    const num = Number(val) || 0;
    const sign = num < 0 ? '-' : '';
    return `${sign}$${Math.abs(num).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatTime(isoString) {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getRecordDateKey(explicitDateKey, timestampIso) {
    if (explicitDateKey && /^\d{4}-\d{2}-\d{2}$/.test(String(explicitDateKey).trim())) {
      return String(explicitDateKey).trim();
    }
    if (timestampIso) {
      const dt = new Date(timestampIso);
      if (!Number.isNaN(dt.getTime())) return getLocalDateKey(dt);
    }
    return '';
  }

  function formatReadableDay(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return dateKey || '—';
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('es-MX', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function computeMonthBounds(refDate = new Date()) {
    const y = refDate.getFullYear();
    const m = String(refDate.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(y, refDate.getMonth() + 1, 0).getDate();
    return {
      from: `${y}-${m}-01`,
      to: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
    };
  }

  const todayDefault = getLocalDateKey(new Date());
  const monthBounds = computeMonthBounds(new Date());

  const state = {
    sidebarCollapsed: true,
    rangeMode: 'month', // 'today' | '7d' | 'month' | 'all' | 'custom'
    fromDate: monthBounds.from,
    toDate: monthBounds.to,
    selectedDay: todayDefault,
  };

  function ensureDayBucket(daysMap, dateKey) {
    if (!daysMap.has(dateKey)) {
      daysMap.set(dateKey, {
        dateKey,
        directSales: [],
        apartadosInit: [],
        liquidaciones: [],
        directSalon: 0,
        directGross: 0,
        directComm: 0,
        aptSalon: 0,
        aptGross: 0,
        aptComm: 0,
        liqSalon: 0,
        liqGross: 0,
        liqComm: 0,
        academiaTotal: 0,
        egresosTotal: 0,
        totalSalon: 0,
        totalGross: 0,
        totalComm: 0,
      });
    }
    return daysMap.get(dateKey);
  }

  function buildDailyBuckets() {
    const sales = loadJson(STORAGE_KEYS.sales, []);
    const apartados = loadJson(STORAGE_KEYS.apartados, []);
    const students = loadJson(STORAGE_KEYS.students, []);
    const egresos = loadJson(STORAGE_KEYS.egresos, []);
    const daysMap = new Map();

    // 1. Ventas Directas (excluye tickets generados al liquidar un apartado)
    sales.forEach((s) => {
      if (!s || s.fromApartadoFolio) return;
      const dk = getRecordDateKey(s.dateKey, s.timestamp);
      if (!dk) return;
      const bucket = ensureDayBucket(daysMap, dk);
      const gross = roundMoney(Math.max(0, Number(s.totalSale || 0)));
      const salon =
        Ledger && typeof Ledger.getSaleSalonAmount === 'function'
          ? Ledger.getSaleSalonAmount(s)
          : roundMoney(s.totalSalon != null ? Math.min(Number(s.totalSalon), gross) : gross);
      const comm = roundMoney(Math.max(0, gross - salon));

      bucket.directSales.push({
        folio: `TB-${String(s.folio || 0).padStart(4, '0')}`,
        client: s.client || 'Público general',
        method: s.paymentMethod || 'Efectivo',
        services: (s.items || []).map((i) => `${i.qty || 1}× ${i.name}`).join(', ') || 'Servicio',
        gross,
        salon,
        comm,
        ts: s.timestamp || '',
      });
      bucket.directGross = roundMoney(bucket.directGross + gross);
      bucket.directSalon = roundMoney(bucket.directSalon + salon);
      bucket.directComm = roundMoney(bucket.directComm + comm);
    });

    // 2. Apartados del Día (anticipo) & Liquidaciones / Abonos de Apartados (restante para el salón)
    apartados.forEach((apt) => {
      if (!apt) return;
      const breakdown =
        Ledger && typeof Ledger.getApartadoPaymentsSalonBreakdown === 'function'
          ? Ledger.getApartadoPaymentsSalonBreakdown(apt)
          : [];
      const aptFolio = `APT-${String(apt.folio || 0).padStart(4, '0')}`;
      const servicesLabel =
        (apt.items || []).map((i) => i.name).filter(Boolean).join(', ') || 'Servicio apartado';
      const totalSaleApt = roundMoney(Math.max(0, Number(apt.totalSale || 0)));

      let priorSalonUsed = 0;
      breakdown.forEach((entry) => {
        const p = entry.payment;
        if (!p) return;
        const dk = getRecordDateKey(p.dateKey, p.timestamp) || getRecordDateKey(apt.createdDateKey, apt.createdAt);
        if (!dk) return;
        const bucket = ensureDayBucket(daysMap, dk);

        if (entry.isInitialApartado) {
          bucket.apartadosInit.push({
            folio: aptFolio,
            client: apt.client || 'Clienta',
            services: servicesLabel,
            method: p.method || 'Efectivo',
            totalSaleApt,
            salonCap: entry.salonCap,
            gross: entry.grossAmount,
            salon: entry.salonAmount,
            comm: entry.commissionAmount,
            remainingSalonAfter: entry.remainingSalonAfter,
            ts: p.timestamp || apt.createdAt || '',
          });
          bucket.aptGross = roundMoney(bucket.aptGross + entry.grossAmount);
          bucket.aptSalon = roundMoney(bucket.aptSalon + entry.salonAmount);
          bucket.aptComm = roundMoney(bucket.aptComm + entry.commissionAmount);
        } else {
          const aptOriginDate = getRecordDateKey(apt.createdDateKey, apt.createdAt) || '—';
          const isFinal = entry.index === breakdown.length - 1 && apt.status === 'completed';
          bucket.liquidaciones.push({
            folio: aptFolio,
            kindLabel: isFinal ? 'Liquidación' : 'Abono',
            client: apt.client || 'Clienta',
            services: servicesLabel,
            originDate: aptOriginDate,
            method: p.method || 'Efectivo',
            totalSaleApt,
            salonCap: entry.salonCap,
            priorSalonUsed,
            gross: entry.grossAmount,
            salon: entry.salonAmount,
            comm: entry.commissionAmount,
            ts: p.timestamp || '',
          });
          bucket.liqGross = roundMoney(bucket.liqGross + entry.grossAmount);
          bucket.liqSalon = roundMoney(bucket.liqSalon + entry.salonAmount);
          bucket.liqComm = roundMoney(bucket.liqComm + entry.commissionAmount);
        }
        priorSalonUsed = roundMoney(priorSalonUsed + entry.salonAmount);
      });
    });

    // 3. Academia y Egresos (informativos para ese día)
    students.forEach((stu) => {
      (stu && Array.isArray(stu.payments) ? stu.payments : []).forEach((p) => {
        const dk = getRecordDateKey(p && p.dateKey, p && p.timestamp);
        if (!dk) return;
        const bucket = ensureDayBucket(daysMap, dk);
        bucket.academiaTotal = roundMoney(bucket.academiaTotal + (Number(p && p.amount) || 0));
      });
    });

    egresos.forEach((eg) => {
      const dk = getRecordDateKey(eg && eg.dateKey, eg && eg.timestamp);
      if (!dk) return;
      const bucket = ensureDayBucket(daysMap, dk);
      bucket.egresosTotal = roundMoney(bucket.egresosTotal + (Number(eg && eg.amount) || 0));
    });

    daysMap.forEach((bucket) => {
      bucket.totalSalon = roundMoney(bucket.directSalon + bucket.aptSalon + bucket.liqSalon);
      bucket.totalGross = roundMoney(bucket.directGross + bucket.aptGross + bucket.liqGross);
      bucket.totalComm = roundMoney(bucket.directComm + bucket.aptComm + bucket.liqComm);
    });

    return daysMap;
  }

  function applyRangePreset(mode) {
    state.rangeMode = mode;
    const now = new Date();
    const todayKey = getLocalDateKey(now);
    if (mode === 'today') {
      state.fromDate = todayKey;
      state.toDate = todayKey;
      state.selectedDay = todayKey;
    } else if (mode === '7d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      state.fromDate = getLocalDateKey(start);
      state.toDate = todayKey;
    } else if (mode === 'month') {
      const bounds = computeMonthBounds(now);
      state.fromDate = bounds.from;
      state.toDate = bounds.to;
    } else if (mode === 'all') {
      state.fromDate = '';
      state.toDate = '';
    }
    syncFilterInputs();
    renderAll();
  }

  function syncFilterInputs() {
    document.getElementById('resgen-from').value = state.fromDate || '';
    document.getElementById('resgen-to').value = state.toDate || '';
    document.getElementById('resgen-day-pick').value = state.selectedDay || '';
    document.querySelectorAll('[data-resgen-range]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.resgenRange === state.rangeMode);
    });
    const labels = {
      today: `Hoy · ${state.fromDate}`,
      '7d': 'Últimos 7 días',
      month: 'Mes actual',
      all: 'Todo el histórico',
      custom: `${state.fromDate || 'Inicio'} → ${state.toDate || 'Hoy'}`,
    };
    document.getElementById('resgen-period-badge').textContent = labels[state.rangeMode] || 'Periodo';
  }

  function filterDayBuckets(daysMap) {
    const list = [...daysMap.values()].filter((b) => {
      const hasMainMoves = b.directSales.length > 0 || b.apartadosInit.length > 0 || b.liquidaciones.length > 0;
      if (!hasMainMoves) return false;
      if (state.fromDate && b.dateKey < state.fromDate) return false;
      if (state.toDate && b.dateKey > state.toDate) return false;
      return true;
    });
    return list.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }

  function renderSelectedDayDetail(daysMap) {
    const dk = state.selectedDay || getLocalDateKey(new Date());
    const b = daysMap.get(dk) || ensureDayBucket(new Map(), dk);

    document.getElementById('rg-detail-title').textContent = `Detalle Exacto del Día · ${dk} (${formatReadableDay(dk)})`;
    document.getElementById('rg-detail-subtitle').textContent =
      'Cantidades verdaderas recibidas en esta fecha: Ventas directas + Apartados iniciados (tope máx. total salón) + Liquidaciones/abonos (restante salón).';

    document.getElementById('rg-detail-salon-total').textContent = `Total Salón Día: ${formatMoney(b.totalSalon)}`;
    document.getElementById('rg-detail-gross-total').textContent = `Cobrado Bruto: ${formatMoney(b.totalGross)}`;
    document.getElementById('rg-detail-comm-total').textContent = `Comisión: ${formatMoney(b.totalComm)}`;

    document.getElementById('rg-detail-direct-total').textContent = formatMoney(b.directSalon);
    document.getElementById('rg-detail-direct-sub').textContent = `${b.directSales.length} venta(s) · Bruto ${formatMoney(b.directGross)}`;

    document.getElementById('rg-detail-apt-total').textContent = formatMoney(b.aptSalon);
    document.getElementById('rg-detail-apt-sub').textContent = `${b.apartadosInit.length} apartado(s) · Cobrado bruto ${formatMoney(b.aptGross)}`;

    document.getElementById('rg-detail-liq-total').textContent = formatMoney(b.liqSalon);
    document.getElementById('rg-detail-liq-sub').textContent = `${b.liquidaciones.length} pago(s) · Cobrado bruto ${formatMoney(b.liqGross)}`;

    const extraEl = document.getElementById('rg-detail-extra-note');
    if (b.academiaTotal > 0 || b.egresosTotal > 0) {
      extraEl.style.display = 'block';
      extraEl.textContent = `Otros movimientos registrados en ${dk}: Academia +${formatMoney(b.academiaTotal)} · Egresos del salón −${formatMoney(b.egresosTotal)}.`;
    } else {
      extraEl.style.display = 'none';
    }

    // 1. Direct Sales table
    const directEl = document.getElementById('rg-detail-direct-container');
    if (!b.directSales.length) {
      directEl.innerHTML = '<div class="empty-state" style="padding:14px;">Sin ventas directas en este día.</div>';
    } else {
      directEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Clienta</th>
              <th>Servicios</th>
              <th>Método</th>
              <th class="text-right">Cobrado Bruto</th>
              <th class="text-right">Comisión</th>
              <th class="text-right">Para el Salón</th>
            </tr>
          </thead>
          <tbody>
            ${b.directSales
              .map(
                (r) => `
              <tr>
                <td class="tabular"><strong>${escapeHtml(r.folio)}</strong> <span style="font-size:11px;color:var(--muted);">${formatTime(r.ts)}</span></td>
                <td>${escapeHtml(r.client)}</td>
                <td>${escapeHtml(r.services)}</td>
                <td><span class="badge badge-neutral">${escapeHtml(r.method)}</span></td>
                <td class="text-right tabular">${formatMoney(r.gross)}</td>
                <td class="text-right tabular" style="color:var(--text-secondary);">${formatMoney(r.comm)}</td>
                <td class="text-right tabular" style="color:#15803d;"><strong>${formatMoney(r.salon)}</strong></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // 2. Apartados del día table
    const aptEl = document.getElementById('rg-detail-apartados-container');
    if (!b.apartadosInit.length) {
      aptEl.innerHTML = '<div class="empty-state" style="padding:14px;">Sin apartados iniciados en este día.</div>';
    } else {
      aptEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Apartado</th>
              <th>Clienta / Servicio</th>
              <th class="text-right">Total Servicio</th>
              <th class="text-right">Máx. Salón</th>
              <th class="text-right">Apartaron con</th>
              <th class="text-right">Comisión</th>
              <th class="text-right">Salón Hoy (Máx. Salón)</th>
            </tr>
          </thead>
          <tbody>
            ${b.apartadosInit
              .map(
                (r) => `
              <tr>
                <td class="tabular"><strong>${escapeHtml(r.folio)}</strong><div style="font-size:11px;color:var(--muted);">${escapeHtml(r.method)} · ${formatTime(r.ts)}</div></td>
                <td><strong>${escapeHtml(r.client)}</strong><div style="font-size:11.5px;color:var(--text-secondary);">${escapeHtml(r.services)}</div></td>
                <td class="text-right tabular">${formatMoney(r.totalSaleApt)}</td>
                <td class="text-right tabular">${formatMoney(r.salonCap)}</td>
                <td class="text-right tabular"><strong>${formatMoney(r.gross)}</strong></td>
                <td class="text-right tabular" style="color:var(--text-secondary);">${formatMoney(r.comm)}</td>
                <td class="text-right tabular" style="color:#15803d;"><strong>${formatMoney(r.salon)}</strong><div style="font-size:11px;color:var(--muted);">Resta salón: ${formatMoney(r.remainingSalonAfter)}</div></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // 3. Liquidaciones / Abonos table
    const liqEl = document.getElementById('rg-detail-liquidaciones-container');
    if (!b.liquidaciones.length) {
      liqEl.innerHTML = '<div class="empty-state" style="padding:14px;">Sin abonos ni liquidaciones de apartados cobrados en este día.</div>';
    } else {
      liqEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Apartado</th>
              <th>Clienta / Servicio</th>
              <th>Día que Apartó</th>
              <th class="text-right">Máx. Salón (Ya cubierto)</th>
              <th class="text-right">Cobrado Hoy</th>
              <th class="text-right">Comisión</th>
              <th class="text-right">Salón Hoy (Lo Restante)</th>
            </tr>
          </thead>
          <tbody>
            ${b.liquidaciones
              .map(
                (r) => `
              <tr>
                <td class="tabular"><strong>${escapeHtml(r.folio)}</strong> <span class="badge badge-neutral">${escapeHtml(r.kindLabel)}</span></td>
                <td><strong>${escapeHtml(r.client)}</strong><div style="font-size:11.5px;color:var(--text-secondary);">${escapeHtml(r.services)}</div></td>
                <td class="tabular">${escapeHtml(r.originDate)}</td>
                <td class="text-right tabular">${formatMoney(r.salonCap)} <span style="font-size:11px;color:var(--muted);">(${formatMoney(r.priorSalonUsed)})</span></td>
                <td class="text-right tabular"><strong>${formatMoney(r.gross)}</strong></td>
                <td class="text-right tabular" style="color:var(--text-secondary);">${formatMoney(r.comm)}</td>
                <td class="text-right tabular" style="color:#15803d;"><strong>${formatMoney(r.salon)}</strong></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  function renderAll() {
    const daysMap = buildDailyBuckets();
    const filteredDays = filterDayBuckets(daysMap);

    // Ensure selectedDay picks the first available day if selectedDay has no data & user changed range
    if (!daysMap.has(state.selectedDay) && filteredDays.length > 0 && state.rangeMode !== 'today') {
      state.selectedDay = filteredDays[0].dateKey;
      document.getElementById('resgen-day-pick').value = state.selectedDay;
    }

    const sumDirectSalon = roundMoney(filteredDays.reduce((s, d) => s + d.directSalon, 0));
    const sumDirectGross = roundMoney(filteredDays.reduce((s, d) => s + d.directGross, 0));
    const sumDirectCount = filteredDays.reduce((s, d) => s + d.directSales.length, 0);

    const sumAptSalon = roundMoney(filteredDays.reduce((s, d) => s + d.aptSalon, 0));
    const sumAptGross = roundMoney(filteredDays.reduce((s, d) => s + d.aptGross, 0));
    const sumAptCount = filteredDays.reduce((s, d) => s + d.apartadosInit.length, 0);

    const sumLiqSalon = roundMoney(filteredDays.reduce((s, d) => s + d.liqSalon, 0));
    const sumLiqGross = roundMoney(filteredDays.reduce((s, d) => s + d.liqGross, 0));
    const sumLiqCount = filteredDays.reduce((s, d) => s + d.liquidaciones.length, 0);

    const sumTotalSalon = roundMoney(sumDirectSalon + sumAptSalon + sumLiqSalon);
    const sumTotalGross = roundMoney(sumDirectGross + sumAptGross + sumLiqGross);
    const sumTotalComm = roundMoney(Math.max(0, sumTotalGross - sumTotalSalon));

    document.getElementById('rg-kpi-direct').textContent = formatMoney(sumDirectSalon);
    document.getElementById('rg-kpi-direct-sub').textContent = `${sumDirectCount} tickets directos · Bruto ${formatMoney(sumDirectGross)}`;

    document.getElementById('rg-kpi-apartados').textContent = formatMoney(sumAptSalon);
    document.getElementById('rg-kpi-apartados-sub').textContent = `${sumAptCount} apartados · Cobrado bruto ${formatMoney(sumAptGross)}`;

    document.getElementById('rg-kpi-liquidaciones').textContent = formatMoney(sumLiqSalon);
    document.getElementById('rg-kpi-liquidaciones-sub').textContent = `${sumLiqCount} pagos · Cobrado bruto ${formatMoney(sumLiqGross)}`;

    document.getElementById('rg-kpi-total').textContent = formatMoney(sumTotalSalon);
    document.getElementById('rg-kpi-total-sub').textContent = `Cobrado bruto ${formatMoney(sumTotalGross)} · Comisión ${formatMoney(sumTotalComm)}`;

    document.getElementById('rg-side-days').textContent = String(filteredDays.length);
    document.getElementById('rg-side-total').textContent = formatMoney(sumTotalSalon);
    document.getElementById('rg-side-day').textContent = state.selectedDay || '—';
    document.getElementById('resgen-days-badge').textContent = `${filteredDays.length} ${filteredDays.length === 1 ? 'día' : 'días'}`;

    const daysContainer = document.getElementById('resgen-days-container');
    if (!filteredDays.length) {
      daysContainer.innerHTML = '<div class="empty-state">No hay movimientos de ventas directas, apartados o liquidaciones en el rango seleccionado.</div>';
    } else {
      daysContainer.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Día Verdadero</th>
              <th class="text-right">Ventas Directas (Salón)</th>
              <th class="text-right">Apartados del Día (Salón)</th>
              <th class="text-right">Liquidaciones Apartados (Salón)</th>
              <th class="text-right">Total Verdadero Salón</th>
              <th class="text-right">Bruto / Comisión</th>
              <th class="text-right">Detalle</th>
            </tr>
          </thead>
          <tbody>
            ${filteredDays
              .map((d) => {
                const isSelected = d.dateKey === state.selectedDay;
                return `
                <tr style="${isSelected ? 'background: rgba(212,166,74,0.10);' : ''}">
                  <td>
                    <strong class="tabular">${escapeHtml(d.dateKey)}</strong>
                    <div style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(formatReadableDay(d.dateKey))}</div>
                  </td>
                  <td class="text-right tabular">
                    <strong>${formatMoney(d.directSalon)}</strong>
                    <div style="font-size:11px; color:var(--text-muted);">${d.directSales.length} directas · Bruto ${formatMoney(d.directGross)}</div>
                  </td>
                  <td class="text-right tabular">
                    <strong>${formatMoney(d.aptSalon)}</strong>
                    <div style="font-size:11px; color:var(--text-muted);">${d.apartadosInit.length} apartados · Bruto ${formatMoney(d.aptGross)}</div>
                  </td>
                  <td class="text-right tabular">
                    <strong>${formatMoney(d.liqSalon)}</strong>
                    <div style="font-size:11px; color:var(--text-muted);">${d.liquidaciones.length} abonos/liq. · Bruto ${formatMoney(d.liqGross)}</div>
                  </td>
                  <td class="text-right tabular" style="color:#15803d; font-size:0.98rem;">
                    <strong>${formatMoney(d.totalSalon)}</strong>
                  </td>
                  <td class="text-right tabular">
                    <span>${formatMoney(d.totalGross)}</span>
                    <div style="font-size:11px; color:var(--text-secondary);">Com: ${formatMoney(d.totalComm)}</div>
                  </td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-select-day="${escapeHtml(d.dateKey)}">${isSelected ? 'Viendo' : 'Ver Día'}</button>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      `;
    }

    renderSelectedDayDetail(daysMap);
  }

  function updateClock() {
    const now = new Date();
    const dateEl = document.getElementById('clock-date');
    const timeEl = document.getElementById('clock-time');
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('es-MX', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    if (timeEl) {
      timeEl.textContent = now.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
  }

  function setupLoader() {
    const loader = document.getElementById('page-loader');
    if (!loader) return;
    setTimeout(() => loader.classList.add('hidden'), 180);
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      document.getElementById('app-shell').classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      state.sidebarCollapsed = true;
      document.getElementById('app-shell').classList.add('sidebar-collapsed');
    });

    document.getElementById('btn-resgen-logout').addEventListener('click', () => {
      if (SessionMgr && typeof SessionMgr.logoutWithRegisterGuard === 'function') {
        SessionMgr.logoutWithRegisterGuard({ fallbackHref: 'index.html' });
        return;
      }
      sessionStorage.removeItem('tb_active_user');
      window.location.href = 'index.html';
    });

    document.querySelectorAll('[data-resgen-range]').forEach((btn) => {
      btn.addEventListener('click', () => applyRangePreset(btn.dataset.resgenRange));
    });

    document.getElementById('resgen-from').addEventListener('change', (e) => {
      state.rangeMode = 'custom';
      state.fromDate = e.target.value;
      syncFilterInputs();
      renderAll();
    });
    document.getElementById('resgen-to').addEventListener('change', (e) => {
      state.rangeMode = 'custom';
      state.toDate = e.target.value;
      syncFilterInputs();
      renderAll();
    });
    document.getElementById('resgen-day-pick').addEventListener('change', (e) => {
      if (e.target.value) {
        state.selectedDay = e.target.value;
        renderAll();
      }
    });

    document.getElementById('resgen-days-container').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-day]');
      if (btn) {
        state.selectedDay = btn.dataset.selectDay;
        document.getElementById('resgen-day-pick').value = state.selectedDay;
        renderAll();
        const detailEl = document.getElementById('resgen-detail-section');
        if (detailEl && typeof detailEl.scrollIntoView === 'function') {
          detailEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });

    document.querySelectorAll('[data-resgen-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.resgenView;
        document.querySelectorAll('[data-resgen-view]').forEach((b) => b.classList.toggle('active', b === btn));
        const targetEl = document.getElementById(view === 'detalle' ? 'resgen-detail-section' : 'resgen-days-container');
        if (targetEl && typeof targetEl.scrollIntoView === 'function') {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    window.addEventListener('storage', (ev) => {
      if (
        !ev.key ||
        ev.key === STORAGE_KEYS.sales ||
        ev.key === STORAGE_KEYS.apartados ||
        ev.key === STORAGE_KEYS.students ||
        ev.key === STORAGE_KEYS.egresos
      ) {
        renderAll();
      }
    });
  }

  document.getElementById('rg-user-badge').textContent = `${activeUser.name || activeUser.username} · ${activeUser.role}`;
  syncFilterInputs();
  bindEvents();
  renderAll();
  updateClock();
  setInterval(updateClock, 1000);
  setupLoader();
})();
