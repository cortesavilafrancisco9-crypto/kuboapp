(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  function enforceSessionAuth() {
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
        return { username: record.username, name: record.name || record.username, role: record.role };
      }
      return parsed;
    } catch {
      return null;
    }
  }

  const activeUser = enforceSessionAuth();
  if (!activeUser) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  const STORAGE_KEYS = {
    users: 'tb_users',
    stations: 'tb_pv_stations',
    services: 'tb_pv_services',
    sales: 'tb_pv_sales',
    apartados: 'tb_pv_apartados',
    coupons: 'tb_pv_coupons',
    courses: 'tb_aca_courses',
    leads: 'tb_aca_leads',
    students: 'tb_aca_students',
    logs: 'tb_checador_logs',
    egresos: 'tb_egresos',
    sidebarCollapsed: 'tb_dash_sidebar_collapsed',
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) || (parsed && typeof parsed === 'object') ? parsed : fallback;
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

  function formatDuration(minutes) {
    const mins = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  function formatTime(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function getWeekBounds(dateKey) {
    const [y, m, d] = String(dateKey || getLocalDateKey()).split('-').map(Number);
    const ref = new Date(y, (m || 1) - 1, d || 1);
    const day = ref.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = new Date(ref);
    start.setDate(ref.getDate() + diffToMon);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return { start, end, startKey: getLocalDateKey(start), endKey: getLocalDateKey(end) };
  }

  function getLocalMonthKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  function formatShortDate(date) {
    return date.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
  }

  function getPeriodSaleSalonAmount(sale) {
    if (window.TBCashLedger && typeof window.TBCashLedger.getSaleSalonAmount === 'function') {
      return window.TBCashLedger.getSaleSalonAmount(sale);
    }
    if (!sale) return 0;
    const saleVal = Number(sale.totalSale || 0);
    const hasSalon = sale.totalSalon !== undefined && sale.totalSalon !== null && Number.isFinite(Number(sale.totalSalon));
    if (!hasSalon) return Math.round(Math.max(0, saleVal) * 100) / 100;
    return Math.round(Math.max(0, Math.min(Number(sale.totalSalon), saleVal)) * 100) / 100;
  }

  const state = {
    activeTab: 'resumen',
    rangeMode: 'today',
    dateRef: getLocalDateKey(),
    periodMode: 'week',
    periodWeekRef: getLocalDateKey(),
    periodMonthRef: getLocalMonthKey(),
    periodYearRef: new Date().getFullYear(),
    sidebarCollapsed: localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) !== 'false',
    data: {},
  };

  function reloadData() {
    state.data = {
      users: loadJson(STORAGE_KEYS.users, []),
      stations: loadJson(STORAGE_KEYS.stations, []),
      services: loadJson(STORAGE_KEYS.services, []),
      sales: loadJson(STORAGE_KEYS.sales, []),
      apartados: loadJson(STORAGE_KEYS.apartados, []),
      coupons: loadJson(STORAGE_KEYS.coupons, []),
      courses: loadJson(STORAGE_KEYS.courses, []),
      leads: loadJson(STORAGE_KEYS.leads, []),
      students: loadJson(STORAGE_KEYS.students, []),
      logs: loadJson(STORAGE_KEYS.logs, []),
      egresos: loadJson(STORAGE_KEYS.egresos, []),
    };
  }

  function isDateInRange(dateKey) {
    if (!dateKey) return false;
    if (state.rangeMode === 'all') return true;
    if (state.rangeMode === 'today') return dateKey === state.dateRef;
    if (state.rangeMode === 'week') {
      const { startKey, endKey } = getWeekBounds(state.dateRef);
      return dateKey >= startKey && dateKey <= endKey;
    }
    if (state.rangeMode === 'month') {
      return String(dateKey).slice(0, 7) === String(state.dateRef).slice(0, 7);
    }
    return true;
  }

  function getRangeDescription() {
    if (state.rangeMode === 'today') return `Fecha seleccionada: ${state.dateRef}`;
    if (state.rangeMode === 'week') {
      const { startKey, endKey } = getWeekBounds(state.dateRef);
      return `Semana Lun–Dom: ${startKey} al ${endKey}`;
    }
    if (state.rangeMode === 'month') return `Mes: ${state.dateRef.slice(0, 7)}`;
    return 'Historial completo acumulado en Plataforma Kubo';
  }

  function showToast(message, type = 'info', duration = 3500) {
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
    document.getElementById('dash-clock-date').textContent = now.toLocaleDateString('es-MX', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    document.getElementById('dash-clock-time').textContent = now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function applySidebarState() {
    const shell = document.getElementById('app-shell');
    if (!shell) return;
    shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function closeSidebar() {
    if (!state.sidebarCollapsed) {
      state.sidebarCollapsed = true;
      localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, 'true');
      applySidebarState();
    }
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, String(state.sidebarCollapsed));
    applySidebarState();
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabId}`);
    });
    if (window.TBPageState) {
      window.TBPageState.saveDraft('dash_ui', {
        activeTab: state.activeTab,
        rangeMode: state.rangeMode,
        dateRef: state.dateRef,
      });
    }
  }

  function collectApartadoPaymentsInRange() {
    const Ledger = window.TBCashLedger;
    const results = [];
    state.data.apartados.forEach((apt) => {
      (apt.payments || []).forEach((p) => {
        if (isDateInRange(p.dateKey)) {
          const salonAmount = Ledger && Ledger.getApartadoPaymentSalonAmount
            ? Ledger.getApartadoPaymentSalonAmount(apt, p)
            : Number(p.amount || 0);
          results.push({ ...p, salonAmount, client: apt.client, folio: apt.folio });
        }
      });
    });
    return results;
  }

  function collectAcademiaPaymentsInRange() {
    const results = [];
    state.data.students.forEach((stu) => {
      (stu.payments || []).forEach((p) => {
        if (isDateInRange(p.dateKey)) {
          results.push({ ...p, studentName: stu.name, matricula: stu.matricula, courseName: stu.courseName });
        }
      });
    });
    return results;
  }

  function collectDiscountEntries(filteredSales) {
    const list = [];
    filteredSales.forEach((sale) => {
      (sale.items || []).forEach((item) => {
        const discountAmt = Number(item.discountAmount || 0);
        const orig = Number(item.originalSalePrice ?? item.salePrice);
        const finalPrice = Number(item.salePrice);
        if (discountAmt > 0 || (item.discountReason && finalPrice < orig)) {
          const perUnit = discountAmt > 0 ? discountAmt : Math.max(0, orig - finalPrice);
          list.push({
            folio: sale.folio,
            dateKey: sale.dateKey,
            client: sale.client,
            serviceName: item.name,
            qty: Number(item.qty || 1),
            originalPrice: orig,
            finalPrice,
            totalDiscount: perUnit * Number(item.qty || 1),
            reason: item.discountReason || 'Sin motivo especificado',
          });
        }
      });
    });
    return list;
  }

  function renderSidebarStats() {
    document.getElementById('dash-side-sales').textContent = String(state.data.sales.length);
    document.getElementById('dash-side-apartados').textContent = String(state.data.apartados.length);
    document.getElementById('dash-side-students').textContent = String(state.data.students.length);
    document.getElementById('dash-side-staff').textContent = String(state.data.users.length);
  }

  function renderProgressBars(containerId, rows, fillClass = '') {
    const container = document.getElementById(containerId);
    const maxVal = Math.max(...rows.map((r) => r.amount), 1);

    if (rows.every((r) => r.amount === 0)) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 16px;">
          <p>Sin cobros registrados para el periodo seleccionado.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = rows
      .map((r) => {
        const pct = Math.round((r.amount / maxVal) * 100);
        return `
          <div class="dash-bar-row">
            <div class="dash-bar-meta">
              <span>${escapeHtml(r.label)} <small>(${r.count})</small></span>
              <strong class="tabular">${formatMoney(r.amount)}</strong>
            </div>
            <div class="dash-bar-track">
              <div class="dash-bar-fill ${r.colorClass || fillClass}" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderResumenTab() {
    document.getElementById('dash-date-input').value = state.dateRef;
    document.querySelectorAll('[data-dash-range]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dashRange === state.rangeMode);
    });
    document.getElementById('dash-hero-period-label').textContent = getRangeDescription();

    const filteredSales = state.data.sales.filter((s) => isDateInRange(s.dateKey));
    const filteredAptPays = collectApartadoPaymentsInRange();
    const filteredAcaPays = collectAcademiaPaymentsInRange();
    const filteredLogs = state.data.logs.filter((l) => isDateInRange(l.dateKey));

    const Ledger = window.TBCashLedger;
    const getSaleSalon = (r) => (Ledger && Ledger.getSaleSalonAmount ? Ledger.getSaleSalonAmount(r) : Number(r.totalSalon != null ? r.totalSalon : r.totalSale || 0));
    const directSales = filteredSales.filter((r) => !r.fromApartadoFolio);
    const posTotal = filteredSales.reduce((s, r) => s + Number(r.totalSale || 0), 0);
    const posSalon = directSales.reduce((s, r) => s + getSaleSalon(r), 0);
    const aptTotal = filteredAptPays.reduce((s, p) => s + Number(p.salonAmount != null ? p.salonAmount : (p.amount || 0)), 0);
    const acaTotal = filteredAcaPays.reduce((s, p) => s + Number(p.amount || 0), 0);
    const filteredEgresos = (state.data.egresos || []).filter((e) => isDateInRange(e.dateKey));
    const egresosTotal = filteredEgresos.reduce((s, e) => s + Number(e.amount || 0), 0);
    const consolidatedRevenue = posSalon + aptTotal + acaTotal - egresosTotal;

    const activeApartados = state.data.apartados.filter((a) => a.status !== 'completed');
    const aptPending = activeApartados.reduce((s, a) => s + Number(a.remaining || 0), 0);

    const discountEntries = collectDiscountEntries(filteredSales);
    const totalDiscounted = discountEntries.reduce((s, d) => s + d.totalDiscount, 0);

    const openShiftsNow = state.data.logs.filter((l) => !l.clockOutAt);
    const workedMinutes = filteredLogs
      .filter((l) => Boolean(l.clockOutAt))
      .reduce((s, l) => s + Number(l.durationMinutes || 0), 0);

    document.getElementById('dash-kpi-revenue').textContent = formatMoney(consolidatedRevenue);
    document.getElementById('dash-kpi-revenue-sub').textContent = `Salón POS ${formatMoney(posSalon)} · Apt ${formatMoney(aptTotal)} · Acad ${formatMoney(acaTotal)} − Egresos ${formatMoney(egresosTotal)}`;

    document.getElementById('dash-kpi-pos').textContent = formatMoney(posSalon);
    document.getElementById('dash-kpi-pos-sub').textContent = `${filteredSales.length} tickets · Venta total ${formatMoney(posTotal)}`;

    document.getElementById('dash-kpi-apartados').textContent = formatMoney(aptTotal);
    document.getElementById('dash-kpi-apartados-sub').textContent = `${activeApartados.length} activos · Saldo ${formatMoney(aptPending)}`;

    document.getElementById('dash-kpi-academia').textContent = formatMoney(acaTotal);
    document.getElementById('dash-kpi-academia-sub').textContent = `${state.data.students.length} alumnas · ${state.data.leads.length} leads`;

    document.getElementById('dash-kpi-discounts').textContent = formatMoney(totalDiscounted);
    document.getElementById('dash-kpi-discounts-sub').textContent = `${discountEntries.length} ${discountEntries.length === 1 ? 'ajuste aplicado' : 'ajustes aplicados'}`;

    document.getElementById('dash-kpi-staff').textContent = String(state.data.users.length);
    document.getElementById('dash-kpi-staff-sub').textContent = `${openShiftsNow.length} en turno hoy · ${formatDuration(workedMinutes)} periodo`;

    // Line of business bars
    document.getElementById('dash-lines-badge').textContent = state.rangeMode === 'today' ? 'Hoy' : state.rangeMode === 'week' ? 'Semana' : state.rangeMode === 'month' ? 'Mes' : 'Total';
    renderProgressBars('dash-lines-breakdown', [
      { label: 'Punto de Venta (Precio Salón)', amount: posSalon, count: `${filteredSales.length} tickets`, colorClass: '' },
      { label: 'Apartados y Citas (Salón)', amount: aptTotal, count: `${filteredAptPays.length} cobros`, colorClass: 'teal' },
      { label: 'Academia de Belleza', amount: acaTotal, count: `${filteredAcaPays.length} pagos`, colorClass: 'rose' },
    ]);

    // Payment methods across POS (Salon Price) + Apartados (Salon Share) + Academia
    const methodTotals = { Efectivo: { amount: 0, count: 0 }, Tarjeta: { amount: 0, count: 0 }, Transferencia: { amount: 0, count: 0 }, Aplazo: { amount: 0, count: 0 } };
    const addMethod = (method, amt) => {
      const key = methodTotals[method] ? method : 'Efectivo';
      methodTotals[key].amount += Number(amt || 0);
      methodTotals[key].count += 1;
    };
    directSales.forEach((s) => addMethod(s.paymentMethod || 'Efectivo', getSaleSalon(s)));
    filteredAptPays.forEach((p) => addMethod(p.method || 'Efectivo', p.salonAmount != null ? p.salonAmount : p.amount));
    filteredAcaPays.forEach((p) => addMethod(p.method || 'Efectivo', p.amount));

    renderProgressBars('dash-methods-breakdown', [
      { label: 'Efectivo', amount: methodTotals.Efectivo.amount, count: `${methodTotals.Efectivo.count} movs` },
      { label: 'Tarjeta', amount: methodTotals.Tarjeta.amount, count: `${methodTotals.Tarjeta.count} movs` },
      { label: 'Transferencia', amount: methodTotals.Transferencia.amount, count: `${methodTotals.Transferencia.count} movs` },
      { label: 'Aplazo', amount: methodTotals.Aplazo.amount, count: `${methodTotals.Aplazo.count} movs`, colorClass: 'teal' },
    ]);

    // 7-day trend chart ending at dateRef
    const [ry, rm, rd] = state.dateRef.split('-').map(Number);
    const refDate = new Date(ry, (rm || 1) - 1, rd || 1);
    const dayColumns = [];
    for (let i = 6; i >= 0; i -= 1) {
      const dt = new Date(refDate);
      dt.setDate(refDate.getDate() - i);
      const dk = getLocalDateKey(dt);
      const posDay = state.data.sales.filter((s) => s.dateKey === dk).reduce((sum, s) => sum + Number(s.totalSale || 0), 0);
      const aptDay = state.data.apartados.reduce(
        (sum, a) => sum + (a.payments || []).filter((p) => p.dateKey === dk).reduce((ps, p) => ps + Number(p.amount || 0), 0),
        0
      );
      const acaDay = state.data.students.reduce(
        (sum, st) => sum + (st.payments || []).filter((p) => p.dateKey === dk).reduce((ps, p) => ps + Number(p.amount || 0), 0),
        0
      );
      dayColumns.push({
        label: dt.toLocaleDateString('es-MX', { weekday: 'short', day: '2-digit' }),
        total: posDay + aptDay + acaDay,
      });
    }
    const maxDay = Math.max(...dayColumns.map((c) => c.total), 1);
    document.getElementById('dash-trend-chart').innerHTML = dayColumns
      .map((col) => {
        const pct = col.total > 0 ? Math.max(8, Math.round((col.total / maxDay) * 100)) : 2;
        return `
          <div class="bar-col">
            <div class="bar-val tabular">${col.total > 0 ? formatMoney(col.total) : '$0'}</div>
            <div class="bar-track">
              <div class="bar-fill" style="height: ${pct}%;"></div>
            </div>
            <div class="bar-label">${escapeHtml(col.label)}</div>
          </div>
        `;
      })
      .join('');

    // Top services in range
    const serviceMap = new Map();
    filteredSales.forEach((s) => {
      (s.items || []).forEach((item) => {
        const key = `${item.name}__${item.stationName || ''}`;
        const prev = serviceMap.get(key) || { name: item.name, station: item.stationName || 'General', qty: 0, total: 0 };
        prev.qty += Number(item.qty || 1);
        prev.total += Number(item.salePrice || 0) * Number(item.qty || 1);
        serviceMap.set(key, prev);
      });
    });
    const topServices = [...serviceMap.values()].sort((a, b) => b.total - a.total).slice(0, 6);
    document.getElementById('dash-top-services-badge').textContent = `${serviceMap.size} servicios`;
    const topEl = document.getElementById('dash-top-services');
    if (topServices.length === 0) {
      topEl.innerHTML = `<div class="empty-state" style="padding: 16px;"><p>Sin servicios vendidos en este periodo.</p></div>`;
    } else {
      topEl.innerHTML = topServices
        .map(
          (sv) => `
            <div class="breakdown-row">
              <div>
                <strong>${escapeHtml(sv.name)}</strong>
                <div style="font-size:11px; color:var(--text-secondary);">${escapeHtml(sv.station)} · ${sv.qty} vendidos</div>
              </div>
              <strong class="tabular">${formatMoney(sv.total)}</strong>
            </div>
          `
        )
        .join('');
    }

    // Unified activity feed (POS + Apartados + Academia + Checador)
    const events = [];
    state.data.sales.slice(0, 25).forEach((s) => {
      events.push({
        ts: s.timestamp,
        area: 'POS',
        badge: 'badge-station',
        detail: `Venta #${String(s.folio).padStart(4, '0')} · ${s.client}`,
        amount: formatMoney(s.totalSale),
      });
    });
    state.data.apartados.slice(0, 20).forEach((a) => {
      events.push({
        ts: a.createdAt,
        area: 'Apartado',
        badge: 'badge-neutral',
        detail: `Cita #${String(a.folio || 0).padStart(4, '0')} · ${a.client}`,
        amount: formatMoney(a.paidTotal),
      });
    });
    state.data.students.slice(0, 20).forEach((st) => {
      events.push({
        ts: st.createdAt,
        area: 'Academia',
        badge: 'badge-success',
        detail: `${st.matricula} · ${st.name}`,
        amount: formatMoney(st.paidTotal),
      });
    });
    state.data.logs.slice(0, 20).forEach((l) => {
      events.push({
        ts: l.clockOutAt || l.clockInAt,
        area: 'Checador',
        badge: l.clockOutAt ? 'badge-neutral' : 'badge-warning',
        detail: `${l.workerName} · ${l.clockOutAt ? 'Salida' : 'Entrada'}`,
        amount: l.clockOutAt ? formatDuration(l.durationMinutes) : formatTime(l.clockInAt),
      });
    });

    events.sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0));
    const recentEvents = events.slice(0, 15);
    document.getElementById('dash-activity-badge').textContent = `${recentEvents.length} recientes`;
    const actEl = document.getElementById('dash-recent-activity');
    if (recentEvents.length === 0) {
      actEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>Aún no hay movimientos registrados en Plataforma Kubo.</p></div>`;
    } else {
      actEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Módulo</th>
              <th>Descripción</th>
              <th>Hora</th>
              <th class="text-right">Monto / Dato</th>
            </tr>
          </thead>
          <tbody>
            ${recentEvents
              .map(
                (ev) => `
                  <tr>
                    <td><span class="badge ${ev.badge}">${escapeHtml(ev.area)}</span></td>
                    <td>${escapeHtml(ev.detail)}</td>
                    <td class="tabular">${formatTime(ev.ts)}</td>
                    <td class="text-right tabular"><strong>${escapeHtml(ev.amount)}</strong></td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Staff today status
    const todayKey = getLocalDateKey();
    const todayLogs = state.data.logs.filter((l) => l.dateKey === todayKey);
    document.getElementById('dash-staff-today-badge').textContent = `${openShiftsNow.length} en turno`;
    const staffEl = document.getElementById('dash-staff-today');
    if (todayLogs.length === 0) {
      staffEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>Nadie ha registrado entrada el día de hoy en el Checador.</p></div>`;
    } else {
      staffEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Trabajador</th>
              <th>Entrada</th>
              <th>Salida</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            ${todayLogs
              .map(
                (l) => `
                  <tr>
                    <td><strong>${escapeHtml(l.workerName)}</strong></td>
                    <td class="tabular">${formatTime(l.clockInAt)}</td>
                    <td class="tabular">${l.clockOutAt ? formatTime(l.clockOutAt) : '—'}</td>
                    <td>
                      ${
                        l.clockOutAt
                          ? `<span class="badge badge-success">${formatDuration(l.durationMinutes)}</span>`
                          : `<span class="badge badge-warning">En turno</span>`
                      }
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  function renderFinanzasTab() {
    const filteredSales = state.data.sales.filter((s) => isDateInRange(s.dateKey));

    // Station performance
    const stationStats = new Map();
    state.data.stations.forEach((st) => {
      stationStats.set(st.name, { name: st.name, qty: 0, sale: 0, salon: 0 });
    });
    filteredSales.forEach((s) => {
      (s.items || []).forEach((item) => {
        const key = item.stationName || 'General';
        const cur = stationStats.get(key) || { name: key, qty: 0, sale: 0, salon: 0 };
        cur.qty += Number(item.qty || 1);
        cur.sale += Number(item.salePrice || 0) * Number(item.qty || 1);
        cur.salon += Number(item.salonPrice || 0) * Number(item.qty || 1);
        stationStats.set(key, cur);
      });
    });

    const stationRows = [...stationStats.values()].sort((a, b) => b.sale - a.sale);
    document.getElementById('dash-stations-badge').textContent = `${stationRows.length} estaciones`;
    const stationEl = document.getElementById('dash-station-table');
    if (stationRows.length === 0) {
      stationEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>No hay estaciones configuradas en Punto de Venta.</p></div>`;
    } else {
      stationEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Estación</th>
              <th class="text-right">Servicios</th>
              <th class="text-right">Total Salón</th>
              <th class="text-right">Total Venta</th>
            </tr>
          </thead>
          <tbody>
            ${stationRows
              .map(
                (r) => `
                  <tr>
                    <td><strong>${escapeHtml(r.name)}</strong></td>
                    <td class="text-right tabular">${r.qty}</td>
                    <td class="text-right tabular">${formatMoney(r.salon)}</td>
                    <td class="text-right tabular"><strong>${formatMoney(r.sale)}</strong></td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Coupons table
    const coupons = state.data.coupons;
    document.getElementById('dash-coupons-badge').textContent = `${coupons.length} cupones`;
    const couponsEl = document.getElementById('dash-coupons-table');
    if (coupons.length === 0) {
      couponsEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>Sin cupones emitidos todavía.</p></div>`;
    } else {
      couponsEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Clienta</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            ${coupons
              .map(
                (c) => `
                  <tr>
                    <td><strong class="tabular">${escapeHtml(c.code)}</strong></td>
                    <td>${escapeHtml(c.clientName || '—')}</td>
                    <td>
                      <span class="badge ${c.used ? 'badge-neutral' : 'badge-success'}">${c.used ? 'Canjeado' : 'Disponible'}</span>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Discounts audit table
    const discounts = collectDiscountEntries(filteredSales);
    document.getElementById('dash-discounts-table-badge').textContent = `${discounts.length} descuentos`;
    const discEl = document.getElementById('dash-discounts-table');
    if (discounts.length === 0) {
      discEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>No se registraron descuentos manuales en el periodo.</p></div>`;
    } else {
      discEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Fecha</th>
              <th>Clienta</th>
              <th>Servicio</th>
              <th>Motivo</th>
              <th class="text-right">Original</th>
              <th class="text-right">Final</th>
              <th class="text-right">Descuento</th>
            </tr>
          </thead>
          <tbody>
            ${discounts
              .map(
                (d) => `
                  <tr>
                    <td><strong class="tabular">#${String(d.folio).padStart(4, '0')}</strong></td>
                    <td class="tabular">${escapeHtml(d.dateKey)}</td>
                    <td>${escapeHtml(d.client)}</td>
                    <td>${d.qty}× ${escapeHtml(d.serviceName)}</td>
                    <td>${escapeHtml(d.reason)}</td>
                    <td class="text-right tabular">${formatMoney(d.originalPrice)}</td>
                    <td class="text-right tabular">${formatMoney(d.finalPrice)}</td>
                    <td class="text-right tabular" style="color:var(--danger);"><strong>-${formatMoney(d.totalDiscount)}</strong></td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Pending Apartados
    const pendingApt = state.data.apartados.filter((a) => a.status !== 'completed');
    document.getElementById('dash-apartados-table-badge').textContent = `${pendingApt.length} activos`;
    const aptEl = document.getElementById('dash-pending-apartados-table');
    if (pendingApt.length === 0) {
      aptEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>No hay apartados con saldo pendiente.</p></div>`;
    } else {
      aptEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Clienta</th>
              <th>Cita</th>
              <th class="text-right">Total</th>
              <th class="text-right">Abonado</th>
              <th class="text-right">Por Liquidar</th>
            </tr>
          </thead>
          <tbody>
            ${pendingApt
              .map(
                (a) => `
                  <tr>
                    <td><strong class="tabular">APT-${String(a.folio || 0).padStart(4, '0')}</strong></td>
                    <td>${escapeHtml(a.client)}</td>
                    <td class="tabular">${escapeHtml(a.appointmentDate || '—')} ${escapeHtml(a.appointmentTime || '')}</td>
                    <td class="text-right tabular">${formatMoney(a.totalSale)}</td>
                    <td class="text-right tabular">${formatMoney(a.paidTotal)}</td>
                    <td class="text-right tabular"><strong>${formatMoney(a.remaining)}</strong></td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  function renderEquipoTab() {
    const students = state.data.students;
    const leads = state.data.leads;
    const convertedLeads = leads.filter((l) => l.status === 'converted').length;
    const activeLeads = leads.length - convertedLeads;
    const acaPending = students.reduce((s, st) => s + Number(st.remaining || 0), 0);

    const { startKey, endKey } = getWeekBounds(state.dateRef);
    const weekLogs = state.data.logs.filter((l) => l.dateKey >= startKey && l.dateKey <= endKey && Boolean(l.clockOutAt));
    const weekMinutes = weekLogs.reduce((s, l) => s + Number(l.durationMinutes || 0), 0);

    document.getElementById('dash-aca-students-kpi').textContent = String(students.length);
    document.getElementById('dash-aca-leads-kpi').textContent = String(leads.length);
    document.getElementById('dash-aca-leads-sub').textContent = `${activeLeads} en seguimiento · ${convertedLeads} convertidas`;
    document.getElementById('dash-aca-pending-kpi').textContent = formatMoney(acaPending);
    document.getElementById('dash-chk-hours-kpi').textContent = formatDuration(weekMinutes);

    // Leads pipeline
    document.getElementById('dash-leads-badge').textContent = `${leads.length} leads`;
    const leadsEl = document.getElementById('dash-leads-pipeline');
    if (leads.length === 0) {
      leadsEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>Sin prospectos registrados en Academia.</p></div>`;
    } else {
      leadsEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Prospecto</th>
              <th>Curso de interés</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            ${leads
              .map(
                (ld) => `
                  <tr>
                    <td><strong>${escapeHtml(ld.name)}</strong><div style="font-size:11px; color:var(--text-secondary);">${escapeHtml(ld.phone || '')}</div></td>
                    <td>${escapeHtml(ld.courseName || 'Por definir')}</td>
                    <td>
                      <span class="badge ${ld.status === 'converted' ? 'badge-success' : 'badge-warning'}">
                        ${ld.status === 'converted' ? 'Alumna inscrita' : 'En seguimiento'}
                      </span>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Students with pending balance
    const pendingStudents = students.filter((s) => Number(s.remaining || 0) > 0);
    document.getElementById('dash-students-bal-badge').textContent = `${pendingStudents.length} con saldo`;
    const balEl = document.getElementById('dash-students-balance-table');
    if (pendingStudents.length === 0) {
      balEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>No hay alumnas con saldo pendiente.</p></div>`;
    } else {
      balEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Matrícula</th>
              <th>Alumna</th>
              <th class="text-right">Pagado</th>
              <th class="text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            ${pendingStudents
              .map(
                (st) => `
                  <tr>
                    <td><strong class="tabular">${escapeHtml(st.matricula)}</strong></td>
                    <td>${escapeHtml(st.name)}</td>
                    <td class="text-right tabular">${formatMoney(st.paidTotal)}</td>
                    <td class="text-right tabular" style="color:var(--warning);"><strong>${formatMoney(st.remaining)}</strong></td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Weekly hours per worker (Lun-Dom)
    document.getElementById('dash-weekly-hours-badge').textContent = `${startKey} al ${endKey}`;
    const byWorker = new Map();
    weekLogs.forEach((l) => {
      const key = String(l.username || l.workerName || '').toLowerCase();
      const cur = byWorker.get(key) || { name: l.workerName || l.username, role: l.role || 'Trabajador', shifts: 0, minutes: 0, days: new Set() };
      cur.shifts += 1;
      cur.minutes += Number(l.durationMinutes || 0);
      cur.days.add(l.dateKey);
      byWorker.set(key, cur);
    });
    const workerRows = [...byWorker.values()].sort((a, b) => b.minutes - a.minutes);
    const hoursEl = document.getElementById('dash-weekly-hours-table');
    if (workerRows.length === 0) {
      hoursEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>Sin jornadas completadas en la semana seleccionada.</p></div>`;
    } else {
      hoursEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Trabajador</th>
              <th>Rol</th>
              <th class="text-right">Días</th>
              <th class="text-right">Turnos</th>
              <th class="text-right">Total Horas</th>
            </tr>
          </thead>
          <tbody>
            ${workerRows
              .map(
                (w) => `
                  <tr>
                    <td><strong>${escapeHtml(w.name)}</strong></td>
                    <td><span class="badge badge-neutral">${escapeHtml(w.role)}</span></td>
                    <td class="text-right tabular">${w.days.size}</td>
                    <td class="text-right tabular">${w.shifts}</td>
                    <td class="text-right tabular"><strong>${formatDuration(w.minutes)}</strong></td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  function renderPeriodosTab() {
    const weekInput = document.getElementById('period-week-input');
    const monthInput = document.getElementById('period-month-input');
    const yearInput = document.getElementById('period-year-input');
    const rangeLabelEl = document.getElementById('period-range-label');
    if (!weekInput || !monthInput || !yearInput || !rangeLabelEl) return;

    document.querySelectorAll('[data-period]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.period === state.periodMode);
    });

    weekInput.style.display = state.periodMode === 'week' ? 'block' : 'none';
    monthInput.style.display = state.periodMode === 'month' ? 'block' : 'none';
    yearInput.style.display = state.periodMode === 'year' ? 'block' : 'none';

    weekInput.value = state.periodWeekRef;
    monthInput.value = state.periodMonthRef;
    yearInput.value = String(state.periodYearRef);

    const sales = Array.isArray(state.data.sales) ? state.data.sales : [];
    let filteredSales = [];
    let rangeLabel = '';
    let buckets = [];
    const chartTitleEl = document.getElementById('period-chart-title');

    if (state.periodMode === 'week') {
      const { start, end, startKey, endKey } = getWeekBounds(state.periodWeekRef);
      rangeLabel = `${formatShortDate(start)} — ${formatShortDate(end)}`;
      filteredSales = sales.filter((s) => s && s.dateKey >= startKey && s.dateKey <= endKey);

      const dayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
      buckets = dayLabels.map((label, idx) => {
        const d = new Date(start);
        d.setDate(start.getDate() + idx);
        const key = getLocalDateKey(d);
        const total = filteredSales
          .filter((s) => s.dateKey === key)
          .reduce((sum, s) => sum + getPeriodSaleSalonAmount(s), 0);
        return { label: `${label} ${d.getDate()}`, value: total };
      });
      if (chartTitleEl) chartTitleEl.textContent = 'Ingresos del Salón por Día (Precio Salón)';
    } else if (state.periodMode === 'month') {
      const [yearStr, monthStr] = String(state.periodMonthRef || getLocalMonthKey()).split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const daysInMonth = new Date(year, month, 0).getDate();
      const monthDate = new Date(year, month - 1, 1);
      rangeLabel = monthDate.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
      rangeLabel = rangeLabel.charAt(0).toUpperCase() + rangeLabel.slice(1);

      const prefix = `${yearStr}-${monthStr}-`;
      filteredSales = sales.filter((s) => s && String(s.dateKey || '').startsWith(prefix));

      buckets = Array.from({ length: daysInMonth }, (_, idx) => {
        const dayNum = idx + 1;
        const key = `${prefix}${String(dayNum).padStart(2, '0')}`;
        const total = filteredSales
          .filter((s) => s.dateKey === key)
          .reduce((sum, s) => sum + getPeriodSaleSalonAmount(s), 0);
        return { label: String(dayNum), value: total };
      });
      if (chartTitleEl) chartTitleEl.textContent = 'Ingresos Diarios del Mes (Precio Salón)';
    } else {
      const yearStr = String(state.periodYearRef);
      rangeLabel = `Año ${yearStr}`;
      filteredSales = sales.filter((s) => s && String(s.dateKey || '').startsWith(`${yearStr}-`));

      const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      buckets = monthNames.map((label, idx) => {
        const prefix = `${yearStr}-${String(idx + 1).padStart(2, '0')}-`;
        const total = filteredSales
          .filter((s) => String(s.dateKey || '').startsWith(prefix))
          .reduce((sum, s) => sum + getPeriodSaleSalonAmount(s), 0);
        return { label, value: total };
      });
      if (chartTitleEl) chartTitleEl.textContent = 'Ingresos Mensuales del Año (Precio Salón)';
    }

    filteredSales.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    const totalSale = filteredSales.reduce((sum, s) => sum + Number(s.totalSale || 0), 0);
    const totalSalon = filteredSales.reduce((sum, s) => sum + getPeriodSaleSalonAmount(s), 0);
    const avgTicket = filteredSales.length > 0 ? totalSalon / filteredSales.length : 0;

    rangeLabelEl.textContent = rangeLabel;
    document.getElementById('period-kpi-count').textContent = String(filteredSales.length);
    document.getElementById('period-kpi-sale').textContent = formatMoney(totalSale);
    document.getElementById('period-kpi-salon').textContent = formatMoney(totalSalon);
    document.getElementById('period-kpi-avg').textContent = formatMoney(avgTicket);
    document.getElementById('period-table-badge').textContent = `${filteredSales.length} ${filteredSales.length === 1 ? 'registro' : 'registros'}`;

    const chartEl = document.getElementById('period-bar-chart');
    if (chartEl) {
      const maxVal = Math.max(...buckets.map((b) => b.value), 0);
      const showTopValues = buckets.length <= 12;
      chartEl.innerHTML = buckets
        .map((bucket) => {
          const pct = maxVal > 0 ? Math.max((bucket.value / maxVal) * 100, bucket.value > 0 ? 6 : 2) : 2;
          const isEmpty = bucket.value <= 0;
          const labelAmt = showTopValues && !isEmpty ? formatMoney(bucket.value) : '';
          return `
            <div class="bar-col" title="${escapeHtml(bucket.label)}: ${formatMoney(bucket.value)}">
              ${showTopValues ? `<span class="bar-amount tabular">${labelAmt}</span>` : ''}
              <div class="bar-fill ${isEmpty ? 'empty' : ''}" style="height: ${pct}%;"></div>
              <span class="bar-label">${escapeHtml(bucket.label)}</span>
            </div>
          `;
        })
        .join('');
    }

    const stContainer = document.getElementById('period-station-breakdown');
    const stBadge = document.getElementById('period-stations-badge');
    if (stContainer && stBadge) {
      const stMap = new Map();
      filteredSales.forEach((sale) => {
        (sale.items || []).forEach((item) => {
          const key = item.stationName || 'Sin estación';
          const current = stMap.get(key) || { name: key, qty: 0, sale: 0, salon: 0 };
          const qty = Number(item.qty || 1);
          current.qty += qty;
          current.sale += Number(item.salePrice || 0) * qty;
          current.salon += Number(item.salonPrice != null ? item.salonPrice : item.salePrice || 0) * qty;
          stMap.set(key, current);
        });
      });
      const stRows = Array.from(stMap.values()).sort((a, b) => b.salon - a.salon);
      stBadge.textContent = `${stRows.length} ${stRows.length === 1 ? 'estación' : 'estaciones'}`;
      stContainer.innerHTML = stRows.length === 0
        ? '<div class="empty-state" style="padding: 28px 18px;"><p>Aquí verás el acumulado por estación cuando haya ventas en el periodo.</p></div>'
        : stRows
            .map(
              (row) => `
                <div class="breakdown-row">
                  <div>
                    <strong>${escapeHtml(row.name)}</strong>
                    <div style="font-size:12px; color:var(--text-secondary);">${row.qty} ${row.qty === 1 ? 'servicio' : 'servicios'} · Venta: ${formatMoney(row.sale)}</div>
                  </div>
                  <strong class="tabular" style="font-size:15px; color:var(--accent-primary-hover);">${formatMoney(row.salon)}</strong>
                </div>
              `
            )
            .join('');
    }

    const tableContainer = document.getElementById('period-table-container');
    if (tableContainer) {
      if (filteredSales.length === 0) {
        tableContainer.innerHTML = `
          <div class="empty-state" style="margin: 20px;">
            <h3>Sin ventas en este periodo</h3>
            <p>No hay tickets registrados para el rango seleccionado (${escapeHtml(rangeLabel)}).</p>
          </div>
        `;
      } else {
        tableContainer.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>Folio</th>
                <th>Fecha / Hora</th>
                <th>Cliente</th>
                <th>Servicios</th>
                <th>Método</th>
                <th class="text-right">Total Salón</th>
                <th class="text-right">Total Venta</th>
              </tr>
            </thead>
            <tbody>
              ${filteredSales
                .map((sale) => {
                  const servicesSummary = (sale.items || [])
                    .map((i) => `${i.qty || 1}× ${escapeHtml(i.name)} (${escapeHtml(i.stationName || '—')})`)
                    .join(', ');
                  return `
                    <tr>
                      <td><strong class="tabular">#${String(sale.folio || 0).padStart(4, '0')}</strong></td>
                      <td class="tabular">${escapeHtml(sale.dateKey || '')} · ${formatTime(sale.timestamp)}</td>
                      <td>
                        <div>${sale.client ? escapeHtml(sale.client) : '<span style="color: var(--text-muted);">Público general</span>'}</div>
                        ${sale.whatsapp ? `<div class="tabular" style="font-size:11.5px; color:var(--text-secondary);">WA: ${escapeHtml(sale.whatsapp)}</div>` : ''}
                      </td>
                      <td>${servicesSummary}</td>
                      <td><span class="badge badge-neutral">${escapeHtml(sale.paymentMethod || 'Efectivo')}</span></td>
                      <td class="text-right tabular"><strong>${formatMoney(getPeriodSaleSalonAmount(sale))}</strong></td>
                      <td class="text-right tabular">${formatMoney(sale.totalSale || 0)}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `;
      }
    }
  }

  function renderAll() {
    reloadData();
    renderSidebarStats();
    renderResumenTab();
    renderFinanzasTab();
    renderEquipoTab();
    renderPeriodosTab();
    if (window.TBPageState) {
      window.TBPageState.saveDraft('dash_ui', {
        activeTab: state.activeTab,
        rangeMode: state.rangeMode,
        dateRef: state.dateRef,
        periodMode: state.periodMode,
        periodWeekRef: state.periodWeekRef,
        periodMonthRef: state.periodMonthRef,
        periodYearRef: state.periodYearRef,
      });
    }
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);

    document.addEventListener('click', (e) => {
      if (state.sidebarCollapsed) return;
      if (!e.target.closest('#sidebar') && !e.target.closest('#btn-toggle-sidebar')) {
        closeSidebar();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });

    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        closeSidebar();
      });
    });

    document.getElementById('btn-dash-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.getElementById('btn-dash-refresh').addEventListener('click', () => {
      renderAll();
      showToast('Métricas de Plataforma Kubo actualizadas.', 'success');
    });

    document.querySelectorAll('[data-dash-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rangeMode = btn.dataset.dashRange;
        renderAll();
      });
    });

    document.getElementById('dash-date-input').addEventListener('change', (e) => {
      if (e.target.value) {
        state.dateRef = e.target.value;
        renderAll();
      }
    });

    document.querySelectorAll('[data-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.periodMode = btn.dataset.period || 'week';
        renderPeriodosTab();
      });
    });

    const pWeekEl = document.getElementById('period-week-input');
    if (pWeekEl) {
      pWeekEl.addEventListener('change', (e) => {
        if (e.target.value) {
          state.periodWeekRef = e.target.value;
          renderPeriodosTab();
        }
      });
    }

    const pMonthEl = document.getElementById('period-month-input');
    if (pMonthEl) {
      pMonthEl.addEventListener('change', (e) => {
        if (e.target.value) {
          state.periodMonthRef = e.target.value;
          renderPeriodosTab();
        }
      });
    }

    const pYearEl = document.getElementById('period-year-input');
    if (pYearEl) {
      pYearEl.addEventListener('change', (e) => {
        const y = Number(e.target.value);
        if (Number.isFinite(y) && y >= 2020 && y <= 2100) {
          state.periodYearRef = Math.floor(y);
          renderPeriodosTab();
        }
      });
    }

    window.addEventListener('storage', (ev) => {
      if (Object.values(STORAGE_KEYS).includes(ev.key)) {
        renderAll();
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
    const minDisplayMs = 850;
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
    if (window.TBPageState) {
      const draft = window.TBPageState.loadDraft('dash_ui', null);
      if (draft) {
        if (draft.activeTab) state.activeTab = draft.activeTab;
        if (draft.rangeMode) state.rangeMode = draft.rangeMode;
        if (draft.dateRef) state.dateRef = draft.dateRef;
        if (draft.periodMode) state.periodMode = draft.periodMode;
        if (draft.periodWeekRef) state.periodWeekRef = draft.periodWeekRef;
        if (draft.periodMonthRef) state.periodMonthRef = draft.periodMonthRef;
        if (Number.isFinite(Number(draft.periodYearRef))) state.periodYearRef = Number(draft.periodYearRef);
      }
    }
    try {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab === 'resumen' || urlTab === 'finanzas' || urlTab === 'equipo' || urlTab === 'periodos') {
        state.activeTab = urlTab;
      }
    } catch (_) {}
    document.getElementById('dash-user-pill').textContent = `${activeUser.name || activeUser.username} · ${activeUser.role || 'Usuario'}`;
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    renderAll();
    switchTab(state.activeTab);
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
