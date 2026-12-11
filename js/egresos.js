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
    users: 'tb_users',
    egresos: 'tb_egresos',
    sales: 'tb_pv_sales',
    apartados: 'tb_pv_apartados',
    students: 'tb_aca_students',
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

  function hashCredential(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= ch + ((h1 >>> 0) & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, '0')}:${(h2 >>> 0).toString(16).padStart(8, '0')}`;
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

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  const todayKey = getLocalDateKey(new Date());
  const firstOfMonthKey = `${todayKey.slice(0, 7)}-01`;

  const TAB_META = {
    registrar: {
      title: 'Registrar Egreso',
      subtitle: 'Registra gastos del día autorizados con contraseña y descuéntalos del ingreso generado hoy.',
    },
    resumen: {
      title: 'Resumen de Gastos del Día',
      subtitle: 'Consulta en qué se realizaron los gastos de ese día y el saldo neto restante.',
    },
    historico: {
      title: 'Histórico de Egresos',
      subtitle: 'Filtra ingresos, gastos y saldo neto en el rango de fechas que selecciones.',
    },
  };

  const state = {
    activeTab: 'registrar',
    sidebarCollapsed: true,
    egresos: loadJson(STORAGE_KEYS.egresos, []),
    summaryDate: todayKey,
    histFrom: firstOfMonthKey,
    histTo: todayKey,
    histSearch: '',
  };

  function persistUiDraft() {
    if (!window.TBPageState) return;
    window.TBPageState.saveDraft('egr_ui', {
      activeTab: state.activeTab,
      summaryDate: state.summaryDate,
      histFrom: state.histFrom,
      histTo: state.histTo,
      histSearch: state.histSearch,
    });
  }

  function saveEgresos() {
    localStorage.setItem(STORAGE_KEYS.egresos, JSON.stringify(state.egresos));
  }

  function computeSalonIncomeInRange(startKey, endKey) {
    const sales = loadJson(STORAGE_KEYS.sales, []);
    const apartados = loadJson(STORAGE_KEYS.apartados, []);
    const students = loadJson(STORAGE_KEYS.students, []);

    const inRange = (dk) => Boolean(dk && dk >= startKey && dk <= endKey);

    const Ledger = window.TBCashLedger;
    const getSaleSalon = (s) => (Ledger && Ledger.getSaleSalonAmount ? Ledger.getSaleSalonAmount(s) : Number(s.totalSalon != null ? s.totalSalon : s.totalSale || 0));
    const getAptSalon = (a, p) => (Ledger && Ledger.getApartadoPaymentSalonAmount ? Ledger.getApartadoPaymentSalonAmount(a, p) : Number(p.amount || 0));

    const posTotal = sales
      .filter((s) => inRange(s.dateKey) && !s.fromApartadoFolio)
      .reduce((sum, s) => sum + getSaleSalon(s), 0);

    const aptTotal = apartados.reduce((sum, a) => {
      const paid = (a.payments || [])
        .filter((p) => inRange(p.dateKey))
        .reduce((ps, p) => ps + getAptSalon(a, p), 0);
      return sum + paid;
    }, 0);

    const acaTotal = students.reduce((sum, st) => {
      const paid = (st.payments || [])
        .filter((p) => inRange(p.dateKey))
        .reduce((ps, p) => ps + Number(p.amount || 0), 0);
      return sum + paid;
    }, 0);

    return {
      posTotal,
      aptTotal,
      acaTotal,
      totalIncome: posTotal + aptTotal + acaTotal,
    };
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

  function switchTab(tabName) {
    if (!TAB_META[tabName]) return;
    state.activeTab = tabName;

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    document.getElementById('topbar-title').textContent = TAB_META[tabName].title;
    document.getElementById('topbar-subtitle').textContent = TAB_META[tabName].subtitle;

    persistUiDraft();
    renderAll();
  }

  function renderUserOptions() {
    const selectEl = document.getElementById('egr-user');
    if (!selectEl) return;
    const prevVal = selectEl.value;
    const users = loadJson(STORAGE_KEYS.users, []).filter((u) => u && u.active);

    if (users.length === 0) {
      selectEl.innerHTML = `<option value="">Sin usuarios configurados en ad.html</option>`;
      return;
    }

    selectEl.innerHTML = users
      .map(
        (u) =>
          `<option value="${escapeHtml(u.username)}">${escapeHtml(u.name || u.username)} (${escapeHtml(u.role || 'Usuario')})</option>`
      )
      .join('');

    if (prevVal && users.some((u) => u.username === prevVal)) {
      selectEl.value = prevVal;
    } else if (users.some((u) => u.username.toLowerCase() === activeUser.username.toLowerCase())) {
      const match = users.find((u) => u.username.toLowerCase() === activeUser.username.toLowerCase());
      selectEl.value = match.username;
    }
  }

  function renderExpensesTable(containerId, rows, emptyTitle, emptyDesc, showDateCol = false) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (rows.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>${escapeHtml(emptyTitle)}</h3>
          <p>${escapeHtml(emptyDesc)}</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            ${showDateCol ? '<th>Fecha</th>' : ''}
            <th>Hora</th>
            <th>Registró</th>
            <th>Motivo</th>
            <th class="text-right">Monto</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
                <tr>
                  ${showDateCol ? `<td class="tabular">${escapeHtml(r.dateKey)}</td>` : ''}
                  <td class="tabular">${formatTime(r.timestamp)}</td>
                  <td>
                    <strong>${escapeHtml(r.registeredByName || r.registeredByUsername)}</strong>
                    <div style="font-size:10.5px; color:var(--text-secondary);">${escapeHtml(r.registeredByRole || '')}</div>
                  </td>
                  <td>${escapeHtml(r.reason)}</td>
                  <td class="text-right tabular" style="color:var(--danger);"><strong>-${formatMoney(r.amount)}</strong></td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  function renderRegistrarTab() {
    renderUserOptions();
    const today = getLocalDateKey(new Date());
    const inc = computeSalonIncomeInRange(today, today);
    const todayRows = state.egresos
      .filter((e) => e.dateKey === today)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const expensesTotal = todayRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const netTotal = inc.totalIncome - expensesTotal;

    document.getElementById('reg-kpi-income').textContent = formatMoney(inc.totalIncome);
    document.getElementById('reg-kpi-income-sub').textContent = `POS ${formatMoney(inc.posTotal)} · Apt ${formatMoney(inc.aptTotal)} · Acad ${formatMoney(inc.acaTotal)}`;
    document.getElementById('reg-kpi-expenses').textContent = formatMoney(expensesTotal);
    document.getElementById('reg-kpi-expenses-sub').textContent = `${todayRows.length} ${todayRows.length === 1 ? 'egreso registrado hoy' : 'egresos registrados hoy'}`;
    document.getElementById('reg-kpi-net').textContent = formatMoney(netTotal);

    document.getElementById('reg-today-badge').textContent = `${todayRows.length} ${todayRows.length === 1 ? 'registro' : 'registros'}`;
    renderExpensesTable(
      'reg-today-table-container',
      todayRows,
      'Sin egresos registrados hoy',
      'Los gastos que registres en el formulario aparecerán aquí y se descontarán del ingreso de hoy.',
      false
    );

    document.getElementById('egr-side-today-count').textContent = String(todayRows.length);
    document.getElementById('egr-side-today-total').textContent = formatMoney(expensesTotal);
    document.getElementById('egr-side-all-count').textContent = String(state.egresos.length);
  }

  function renderResumenTab() {
    const dk = state.summaryDate || getLocalDateKey(new Date());
    document.getElementById('res-date-input').value = dk;
    document.getElementById('res-date-badge').textContent = dk === getLocalDateKey(new Date()) ? `Hoy (${dk})` : dk;

    const inc = computeSalonIncomeInRange(dk, dk);
    const rows = state.egresos
      .filter((e) => e.dateKey === dk)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const expensesTotal = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const netTotal = inc.totalIncome - expensesTotal;

    document.getElementById('res-kpi-income').textContent = formatMoney(inc.totalIncome);
    document.getElementById('res-kpi-income-sub').textContent = `POS ${formatMoney(inc.posTotal)} · Apt ${formatMoney(inc.aptTotal)} · Acad ${formatMoney(inc.acaTotal)}`;
    document.getElementById('res-kpi-expenses').textContent = formatMoney(expensesTotal);
    document.getElementById('res-kpi-expenses-sub').textContent = `${rows.length} ${rows.length === 1 ? 'egreso en el día' : 'egresos en el día'}`;
    document.getElementById('res-kpi-net').textContent = formatMoney(netTotal);

    document.getElementById('res-table-badge').textContent = `${rows.length} ${rows.length === 1 ? 'gasto' : 'gastos'}`;
    renderExpensesTable(
      'res-table-container',
      rows,
      'Sin gastos en esta fecha',
      `No hay egresos registrados el día ${dk}.`,
      false
    );
  }

  function renderHistoricoTab() {
    let fromKey = state.histFrom || firstOfMonthKey;
    let toKey = state.histTo || getLocalDateKey(new Date());
    if (fromKey > toKey) {
      const tmp = fromKey;
      fromKey = toKey;
      toKey = tmp;
    }

    document.getElementById('hist-from-input').value = fromKey;
    document.getElementById('hist-to-input').value = toKey;
    document.getElementById('hist-range-badge').textContent = `${fromKey} al ${toKey}`;

    const inc = computeSalonIncomeInRange(fromKey, toKey);
    const query = state.histSearch.trim().toLowerCase();

    const rowsInRange = state.egresos
      .filter((e) => e.dateKey >= fromKey && e.dateKey <= toKey)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const filteredRows = query
      ? rowsInRange.filter(
          (r) =>
            String(r.reason || '').toLowerCase().includes(query) ||
            String(r.registeredByName || '').toLowerCase().includes(query) ||
            String(r.registeredByUsername || '').toLowerCase().includes(query)
        )
      : rowsInRange;

    const totalExpensesRange = rowsInRange.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const filteredExpensesSum = filteredRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const netRange = inc.totalIncome - totalExpensesRange;

    document.getElementById('hist-kpi-income').textContent = formatMoney(inc.totalIncome);
    document.getElementById('hist-kpi-income-sub').textContent = `POS ${formatMoney(inc.posTotal)} · Apt ${formatMoney(inc.aptTotal)} · Acad ${formatMoney(inc.acaTotal)}`;
    document.getElementById('hist-kpi-expenses').textContent = formatMoney(query ? filteredExpensesSum : totalExpensesRange);
    document.getElementById('hist-kpi-expenses-sub').textContent = `${filteredRows.length} ${filteredRows.length === 1 ? 'egreso encontrado' : 'egresos encontrados'}`;
    document.getElementById('hist-kpi-net').textContent = formatMoney(netRange);

    document.getElementById('hist-table-badge').textContent = `${filteredRows.length} ${filteredRows.length === 1 ? 'registro' : 'registros'}`;
    renderExpensesTable(
      'hist-table-container',
      filteredRows,
      'Sin egresos en este rango de fechas',
      `No se encontraron gastos registrados entre ${fromKey} y ${toKey}.`,
      true
    );
  }

  function renderAll() {
    state.egresos = loadJson(STORAGE_KEYS.egresos, []);
    renderRegistrarTab();
    renderResumenTab();
    renderHistoricoTab();
  }

  function handleAddEgreso(e) {
    e.preventDefault();
    const userSelect = document.getElementById('egr-user');
    const amountInput = document.getElementById('egr-amount');
    const reasonInput = document.getElementById('egr-reason');
    const passInput = document.getElementById('egr-password');

    const selectedUsername = (userSelect.value || '').trim();
    const amount = Number(amountInput.value);
    const reason = (reasonInput.value || '').trim();
    const password = passInput.value;

    if (!selectedUsername) {
      showToast('Selecciona quién registra el gasto.', 'error');
      userSelect.focus();
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Ingresa un monto mayor a $0.00.', 'error');
      amountInput.focus();
      return;
    }

    if (!reason) {
      showToast('Ingresa el motivo del gasto.', 'error');
      reasonInput.focus();
      return;
    }

    if (!password) {
      showToast('Ingresa la contraseña de acceso para confirmar el gasto.', 'error');
      passInput.focus();
      return;
    }

    const users = loadJson(STORAGE_KEYS.users, []);
    const foundUser = users.find(
      (u) => u && String(u.username || '').toLowerCase() === selectedUsername.toLowerCase()
    );

    if (!foundUser || !foundUser.active) {
      showToast('El usuario seleccionado no está activo en Administración.', 'error');
      return;
    }

    if (foundUser.passwordHash !== hashCredential(password)) {
      showToast('Contraseña incorrecta. No se pudo autorizar el egreso.', 'error');
      passInput.value = '';
      passInput.focus();
      return;
    }

    const now = new Date();
    const entry = {
      id: generateId('egr'),
      dateKey: getLocalDateKey(now),
      timestamp: now.toISOString(),
      amount,
      reason,
      registeredById: foundUser.id,
      registeredByUsername: foundUser.username,
      registeredByName: foundUser.name || foundUser.username,
      registeredByRole: foundUser.role || 'Usuario',
    };

    state.egresos.unshift(entry);
    saveEgresos();

    amountInput.value = '';
    reasonInput.value = '';
    passInput.value = '';
    if (window.TBPageState) window.TBPageState.saveAllInputs();

    renderAll();
    showToast(`Egreso de ${formatMoney(amount)} registrado por ${entry.registeredByName}.`, 'success', 4500);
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
      if (e.key === 'Escape') closeSidebar();
    });

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        closeSidebar();
      });
    });

    document.getElementById('btn-egr-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.getElementById('form-add-egreso').addEventListener('submit', handleAddEgreso);

    document.getElementById('btn-toggle-egr-pass').addEventListener('click', () => {
      const p = document.getElementById('egr-password');
      p.type = p.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('res-date-input').addEventListener('change', (e) => {
      if (e.target.value) {
        state.summaryDate = e.target.value;
        persistUiDraft();
        renderResumenTab();
      }
    });

    document.getElementById('btn-res-today').addEventListener('click', () => {
      state.summaryDate = getLocalDateKey(new Date());
      persistUiDraft();
      renderResumenTab();
    });

    document.getElementById('hist-from-input').addEventListener('change', (e) => {
      if (e.target.value) {
        state.histFrom = e.target.value;
        persistUiDraft();
        renderHistoricoTab();
      }
    });

    document.getElementById('hist-to-input').addEventListener('change', (e) => {
      if (e.target.value) {
        state.histTo = e.target.value;
        persistUiDraft();
        renderHistoricoTab();
      }
    });

    document.getElementById('btn-hist-month').addEventListener('click', () => {
      const nowKey = getLocalDateKey(new Date());
      state.histFrom = `${nowKey.slice(0, 7)}-01`;
      state.histTo = nowKey;
      persistUiDraft();
      renderHistoricoTab();
    });

    document.getElementById('hist-search-input').addEventListener('input', (e) => {
      state.histSearch = e.target.value;
      persistUiDraft();
      renderHistoricoTab();
    });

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
    if (window.TBPageState) {
      const draft = window.TBPageState.loadDraft('egr_ui', null);
      if (draft) {
        if (draft.activeTab && TAB_META[draft.activeTab]) state.activeTab = draft.activeTab;
        if (draft.summaryDate) state.summaryDate = draft.summaryDate;
        if (draft.histFrom) state.histFrom = draft.histFrom;
        if (draft.histTo) state.histTo = draft.histTo;
        if (typeof draft.histSearch === 'string') state.histSearch = draft.histSearch;
      }
    }
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    renderAll();
    if (window.TBPageState) window.TBPageState.restoreInputs();
    if (state.activeTab !== 'registrar') switchTab(state.activeTab);
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
