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
      return {
        username: parsed.username,
        name: parsed.name || parsed.username,
        role: parsed.role || 'Usuario',
      };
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
    stations: 'tb_pv_stations',
    services: 'tb_pv_services',
    sales: 'tb_pv_sales',
    coupons: 'tb_pv_coupons',
    apartados: 'tb_pv_apartados',
    nextFolio: 'tb_pv_next_folio',
    nextApartadoFolio: 'tb_pv_next_apartado_folio',
    sidebarCollapsed: 'tb_pv_sidebar_collapsed',
    cashRegister: 'tb_pv_cash_register',
    cashHistory: 'tb_pv_cash_history',
    retoques: 'tb_retoques',
  };

  const APARTADO_GUESTS = [
    'cortesavilafrancisco9@gmail.com',
    'dayanagracia8172@gmail.com',
    'totalbeautysalondebelleza@gmail.com',
  ];

  const CONFIG_ACCESS_DIGEST = '94607e41:c8695f3d';

  const TAB_META = {
    vender: {
      title: 'Punto de Venta',
      subtitle: 'Selecciona servicios  y registra la venta.',
    },
    apartados: {
      title: 'Apartados y Citas',
      subtitle: 'Agenda citas con anticipo, confirma asistencia y registra liquidaciones.',
    },
    dia: {
      title: 'Ventas del Día',
      subtitle: 'Consulta las operaciones cerradas, montos de venta y totales del salón por día.',
    },
    periodos: {
      title: 'Ventas por Semana, Mes y Año',
      subtitle: 'Analiza el rendimiento acumulado por periodo y por estación.',
    },
    config: {
      title: 'Configuración del Sistema',
      subtitle: ' ',
    },
  };

  // State (zero test/seed data; loads strictly from localStorage)
  const state = {
    activeTab: 'vender',
    sidebarCollapsed: true,
    configUnlocked: false,
    stations: loadJson(STORAGE_KEYS.stations, []),
    services: loadJson(STORAGE_KEYS.services, []),
    sales: loadJson(STORAGE_KEYS.sales, []),
    coupons: loadJson(STORAGE_KEYS.coupons, []),
    apartados: loadJson(STORAGE_KEYS.apartados, []),
    nextFolio: loadNumber(STORAGE_KEYS.nextFolio, 1),
    nextApartadoFolio: loadNumber(STORAGE_KEYS.nextApartadoFolio, 1),
    cashRegister: loadJsonObject(STORAGE_KEYS.cashRegister, null),
    cashHistory: loadJson(STORAGE_KEYS.cashHistory, []),
    retoques: loadJson(STORAGE_KEYS.retoques, []),

    // Vender view state
    posStationFilter: 'all',
    posSearch: '',
    cart: [],
    ticketStep: 1,
    appliedCoupon: null,
    couponPerformedByUserId: '',
    couponPerformedByUsername: '',
    couponPerformedByName: '',
    retoqueChoice: '', // '' | 'no' | 'si'
    retoqueDate: '',

    // Apartados view state
    apartadoDraftItems: [],
    apartadoFilter: 'active', // 'active' | 'completed' | 'all'
    apartadoSearch: '',

    // Daily view state
    dailyDate: getLocalDateKey(new Date()),
    weeklyBoxDate: getLocalDateKey(new Date()),

    // Period view state
    periodMode: 'week', // 'week' | 'month' | 'year'
    periodWeekRef: getLocalDateKey(new Date()),
    periodMonthRef: getLocalMonthKey(new Date()),
    periodYearRef: new Date().getFullYear(),

    // Config catalog filter & sort state
    configServicesSort: 'station_az',
    configServicesStationFilter: 'all',
    configServicesSearch: '',
  };

  // =========================================================================
  // Storage & Utilities
  // =========================================================================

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

  function loadJsonObject(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function loadNumber(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      const num = Number(raw);
      return Number.isFinite(num) && num >= 1 ? Math.floor(num) : fallback;
    } catch {
      return fallback;
    }
  }

  function persistUiDraft() {
    if (!window.TBPageState) return;
    window.TBPageState.saveDraft('pv_ui', {
      activeTab: state.activeTab === 'config' ? 'vender' : state.activeTab,
      posStationFilter: state.posStationFilter,
      posSearch: state.posSearch,
      cart: state.cart,
      ticketStep: state.ticketStep,
      appliedCoupon: state.appliedCoupon,
      couponPerformedByUserId: state.couponPerformedByUserId,
      couponPerformedByUsername: state.couponPerformedByUsername,
      couponPerformedByName: state.couponPerformedByName,
      retoqueChoice: state.retoqueChoice,
      retoqueDate: state.retoqueDate,
      apartadoDraftItems: state.apartadoDraftItems,
      apartadoFilter: state.apartadoFilter,
      apartadoSearch: state.apartadoSearch,
      dailyDate: state.dailyDate,
      periodMode: state.periodMode,
      periodWeekRef: state.periodWeekRef,
      periodMonthRef: state.periodMonthRef,
      periodYearRef: state.periodYearRef,
    });
  }

  function restoreUiDraft() {
    if (!window.TBPageState) return;
    const d = window.TBPageState.loadDraft('pv_ui', null);
    if (!d || typeof d !== 'object') return;
    if (d.activeTab && TAB_META[d.activeTab] && d.activeTab !== 'config') state.activeTab = d.activeTab;
    if (d.posStationFilter) state.posStationFilter = d.posStationFilter;
    if (typeof d.posSearch === 'string') state.posSearch = d.posSearch;
    if (Array.isArray(d.cart)) state.cart = d.cart;
    if (Number.isFinite(Number(d.ticketStep))) state.ticketStep = Number(d.ticketStep);
    if (d.appliedCoupon) state.appliedCoupon = d.appliedCoupon;
    if (typeof d.couponPerformedByUserId === 'string') state.couponPerformedByUserId = d.couponPerformedByUserId;
    if (typeof d.couponPerformedByUsername === 'string') state.couponPerformedByUsername = d.couponPerformedByUsername;
    if (typeof d.couponPerformedByName === 'string') state.couponPerformedByName = d.couponPerformedByName;
    if (d.retoqueChoice === 'no' || d.retoqueChoice === 'si' || d.retoqueChoice === '') {
      state.retoqueChoice = d.retoqueChoice;
    }
    if (typeof d.retoqueDate === 'string') state.retoqueDate = d.retoqueDate;
    if (Array.isArray(d.apartadoDraftItems)) state.apartadoDraftItems = d.apartadoDraftItems;
    if (d.apartadoFilter) state.apartadoFilter = d.apartadoFilter;
    if (typeof d.apartadoSearch === 'string') state.apartadoSearch = d.apartadoSearch;
    if (d.dailyDate) state.dailyDate = d.dailyDate;
    if (d.periodMode) state.periodMode = d.periodMode;
    if (d.periodWeekRef) state.periodWeekRef = d.periodWeekRef;
    if (d.periodMonthRef) state.periodMonthRef = d.periodMonthRef;
    if (Number.isFinite(Number(d.periodYearRef))) state.periodYearRef = Number(d.periodYearRef);
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEYS.stations, JSON.stringify(state.stations));
    localStorage.setItem(STORAGE_KEYS.services, JSON.stringify(state.services));
    localStorage.setItem(STORAGE_KEYS.sales, JSON.stringify(state.sales));
    localStorage.setItem(STORAGE_KEYS.coupons, JSON.stringify(state.coupons));
    localStorage.setItem(STORAGE_KEYS.apartados, JSON.stringify(state.apartados));
    localStorage.setItem(STORAGE_KEYS.retoques, JSON.stringify(state.retoques));
    localStorage.setItem(STORAGE_KEYS.nextFolio, String(state.nextFolio));
    localStorage.setItem(STORAGE_KEYS.nextApartadoFolio, String(state.nextApartadoFolio));
    persistUiDraft();
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const currencyFormatter = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function formatMoney(amount) {
    const num = Number(amount);
    return currencyFormatter.format(Number.isFinite(num) ? num : 0);
  }

  function getLocalDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getLocalMonthKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  function parseLocalDate(dateKey) {
    const [y, m, d] = String(dateKey).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function formatReadableDate(dateKey) {
    if (!dateKey) return '—';
    const d = parseLocalDate(dateKey);
    return d.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function formatShortDate(date) {
    return date.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function formatTime(isoString) {
    const d = new Date(isoString);
    return d.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatFolio(folio) {
    return `#${String(folio).padStart(4, '0')}`;
  }

  function getStationName(stationId) {
    if (!stationId) return 'Sin estación';
    const found = state.stations.find((s) => s.id === stationId);
    return found ? found.name : 'Sin estación';
  }

  // =========================================================================
  // Toast & Modal Helpers
  // =========================================================================

  function showToast(message, type = 'info', duration = 3200) {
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

  const modalEl = document.getElementById('app-modal');
  const modalTitleEl = document.getElementById('modal-title');
  const modalBodyEl = document.getElementById('modal-body');
  const modalFooterEl = document.getElementById('modal-footer');
  let activeModalOnClose = null;

  function openModal({ title, bodyHtml, buttons = [], onClose = null }) {
    if (typeof activeModalOnClose === 'function') {
      const prev = activeModalOnClose;
      activeModalOnClose = null;
      try { prev(); } catch { /* ignore */ }
    }
    activeModalOnClose = typeof onClose === 'function' ? onClose : null;
    modalTitleEl.textContent = title;
    modalBodyEl.innerHTML = bodyHtml;
    modalFooterEl.innerHTML = '';

    buttons.forEach((btnConfig) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = btnConfig.className || 'btn btn-secondary';
      btn.textContent = btnConfig.label;
      btn.addEventListener('click', () => {
        if (btnConfig.onClick) btnConfig.onClick();
        if (btnConfig.closeOnClick !== false) closeModal();
      });
      modalFooterEl.appendChild(btn);
    });

    modalEl.classList.add('open');
  }

  function closeModal() {
    modalEl.classList.remove('open');
    if (typeof activeModalOnClose === 'function') {
      const fn = activeModalOnClose;
      activeModalOnClose = null;
      try { fn(); } catch { /* ignore */ }
    }
  }

  document.getElementById('modal-close-x').addEventListener('click', closeModal);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  // =========================================================================
  // Clock & Navigation
  // =========================================================================

  function updateClock() {
    const now = new Date();
    const dateStr = now.toLocaleDateString('es-MX', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    document.getElementById('clock-date').textContent = dateStr;
    document.getElementById('clock-time').textContent = timeStr;

    const openDtEl = document.getElementById('cash-open-datetime');
    if (openDtEl) {
      openDtEl.textContent = `${now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })} · ${timeStr}`;
    }
  }

  function hashAccessKey(str) {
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

  function verifyConfigKey(rawInput) {
    return hashAccessKey(String(rawInput || '').trim()) === CONFIG_ACCESS_DIGEST;
  }

  const NO_CASH_REQUIRED_TABS = new Set(['apartados', 'dia', 'config']);
  let manualCashOpenRequested = false;
  let lastNonConfigTab = 'vender';

  function promptConfigAccess() {
    openModal({
      title: 'Acceso a Configuración',
      onClose: () => {
        if (!state.configUnlocked && !isCashRegisterOpen()) {
          syncCashRegisterLockUi();
        }
      },
      bodyHtml: `
        <p style="font-size:12.5px; color:var(--text-secondary);">Esta sección está protegida. Ingresa la clave para continuar.</p>
        <div class="form-group">
          <label class="form-label" for="config-access-key-input">Clave de acceso</label>
          <input type="password" class="form-control tabular" id="config-access-key-input" placeholder="Ingresa la clave" autocomplete="off" />
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Acceder',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const input = document.getElementById('config-access-key-input');
            if (!input) return;
            if (verifyConfigKey(input.value)) {
              state.configUnlocked = true;
              manualCashOpenRequested = false;
              closeModal();
              switchTab('config');
              showToast('Acceso concedido a Configuración.', 'success');
            } else {
              input.value = '';
              input.focus();
              showToast('Clave incorrecta.', 'error');
            }
          },
        },
      ],
    });

    const input = document.getElementById('config-access-key-input');
    if (input) {
      setTimeout(() => input.focus(), 40);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const confirmBtn = modalFooterEl.querySelector('.btn-primary');
          if (confirmBtn) confirmBtn.click();
        }
      });
    }
  }

  function switchTab(tabName) {
    if (!TAB_META[tabName]) return;
    if (tabName === 'config' && !state.configUnlocked) {
      promptConfigAccess();
      return;
    }
    manualCashOpenRequested = false;
    if (tabName !== 'config') {
      lastNonConfigTab = tabName;
    }
    state.activeTab = tabName;

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    const railEl = document.getElementById('tb-master-rail');
    if (railEl) {
      railEl.querySelectorAll('.tb-rail-link').forEach((lnk) => {
        const rk = lnk.getAttribute('data-rail-key');
        const activeMatch =
          (tabName === 'apartados' && rk === 'apartados') ||
          (tabName === 'dia' && rk === 'ventas-dia') ||
          (tabName === 'vender' && rk === 'pv');
        lnk.classList.toggle('active', activeMatch);
      });
    }
    const pvQuickBar = document.getElementById('tb-pv-quick-bar');
    if (pvQuickBar) {
      pvQuickBar.querySelectorAll('.tb-auto-subtab-pill').forEach((pill) => {
        pill.classList.toggle('active', pill.dataset && pill.dataset.pvTab === tabName);
      });
    }

    const gearBtn = document.getElementById('btn-pv-config-gear');
    if (gearBtn) gearBtn.classList.toggle('active', tabName === 'config');

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    document.getElementById('topbar-title').textContent = TAB_META[tabName].title;
    document.getElementById('topbar-subtitle').textContent = TAB_META[tabName].subtitle;

    persistUiDraft();
    renderActiveTab();
    syncCashRegisterLockUi();
  }

  window.__TB_PV_SWITCH_TAB = switchTab;

  function updateSidebarStats() {
    const todayKey = getLocalDateKey(new Date());
    const todayCount = state.sales.filter((s) => s.dateKey === todayKey).length;
    const activeApartados = state.apartados.filter((a) => a.status !== 'completed').length;

    const stEl = document.getElementById('sidebar-stations-count');
    const svEl = document.getElementById('sidebar-services-count');
    const aptEl = document.getElementById('sidebar-apartados-count');
    const tdEl = document.getElementById('sidebar-today-count');
    if (stEl) stEl.textContent = String(state.stations.length);
    if (svEl) svEl.textContent = String(state.services.length);
    if (aptEl) aptEl.textContent = String(activeApartados);
    if (tdEl) tdEl.textContent = String(todayCount);
  }

  function renderAll() {
    updateSidebarStats();
    renderPosView();
    renderApartadosView();
    renderDailyView();
    renderConfigView();
  }

  function renderActiveTab() {
    updateSidebarStats();
    if (state.activeTab === 'vender') renderPosView();
    if (state.activeTab === 'apartados') renderApartadosView();
    if (state.activeTab === 'dia') renderDailyView();
    if (state.activeTab === 'config') renderConfigView();
  }

  // =========================================================================
  // TAB 1: VENDER (POS)
  // =========================================================================

  function renderPosView() {
    renderPosStationFilters();
    renderPosServicesGrid();
    renderTicket();
  }

  function compareEsText(a, b) {
    return String(a || '').trim().localeCompare(String(b || '').trim(), 'es', { sensitivity: 'base', numeric: true });
  }

  function getSortedStationsList() {
    return [...state.stations].sort((a, b) => compareEsText(a && a.name, b && b.name));
  }

  function sortServicesList(list, mode = 'station_az') {
    const arr = Array.isArray(list) ? [...list] : [];
    if (mode === 'default') return arr;
    const stationRankName = (srv) => {
      const hasValidStation = Boolean(srv && srv.stationId && state.stations.some((s) => s.id === srv.stationId));
      return hasValidStation ? getStationName(srv.stationId) : '\uffffSin estación';
    };
    return arr.sort((a, b) => {
      if (mode === 'az') return compareEsText(a && a.name, b && b.name);
      if (mode === 'za') return compareEsText(b && b.name, a && a.name);
      if (mode === 'station_za') {
        const stCmp = compareEsText(stationRankName(a), stationRankName(b));
        return stCmp !== 0 ? stCmp : compareEsText(b && b.name, a && a.name);
      }
      // Default: 'station_az' (Por Estación A->Z y luego Abecedario A->Z)
      const stCmp = compareEsText(stationRankName(a), stationRankName(b));
      return stCmp !== 0 ? stCmp : compareEsText(a && a.name, b && b.name);
    });
  }

  function renderPosStationFilters() {
    const container = document.getElementById('pos-station-filters');
    if (state.posStationFilter !== 'all' && !state.stations.some((s) => s.id === state.posStationFilter)) {
      state.posStationFilter = 'all';
    }

    const pills = [
      `<button type="button" class="pill-btn ${state.posStationFilter === 'all' ? 'active' : ''}" data-station="all">Todas</button>`,
      ...getSortedStationsList().map(
        (station) =>
          `<button type="button" class="pill-btn ${state.posStationFilter === station.id ? 'active' : ''}" data-station="${escapeHtml(station.id)}">${escapeHtml(station.name)}</button>`
      ),
    ];
    container.innerHTML = pills.join('');
  }

  function renderPosServicesGrid() {
    const container = document.getElementById('pos-services-container');

    if (state.stations.length === 0 || state.services.length === 0) {
      const missingStations = state.stations.length === 0;
      container.innerHTML = `
        <div class="empty-state" style="height: 100%;">
          <div class="empty-state-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </div>
          <h3>${missingStations ? 'Aún no hay estaciones configuradas' : 'Aún no hay servicios registrados'}</h3>
          <p>${
            missingStations
              ? 'Para comenzar a vender, primero registra tus estaciones y agrega los servicios con su precio de venta y precio del salón.'
              : 'Ya tienes estaciones creadas. Ahora agrega servicios en Configuración para poder cobrarlos aquí.'
          }</p>
          <button type="button" class="btn btn-primary" id="btn-go-config-from-pos">Ir a Configuración</button>
        </div>
      `;
      const goBtn = document.getElementById('btn-go-config-from-pos');
      if (goBtn) goBtn.addEventListener('click', () => switchTab('config'));
      return;
    }

    const query = state.posSearch.trim().toLowerCase();
    const filtered = sortServicesList(
      state.services.filter((service) => {
        const matchesStation =
          state.posStationFilter === 'all' || service.stationId === state.posStationFilter;
        const stationName = getStationName(service.stationId).toLowerCase();
        const matchesQuery =
          !query ||
          service.name.toLowerCase().includes(query) ||
          stationName.includes(query);
        return matchesStation && matchesQuery;
      }),
      'station_az'
    );

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Sin coincidencias</h3>
          <p>No se encontraron servicios con los filtros actuales.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="services-grid">
        ${filtered
          .map((service) => {
            const stationName = getStationName(service.stationId);
            const hasStation = Boolean(service.stationId && state.stations.some((s) => s.id === service.stationId));
            return `
              <button type="button" class="service-card" data-add-service="${escapeHtml(service.id)}" ${hasStation ? '' : 'title="Asigna una estación en Configuración"'}>
                <div class="service-card-top">
                  <span class="badge ${hasStation ? 'badge-station' : 'badge-neutral'}">${escapeHtml(stationName)}</span>
                  <div class="service-card-title">${escapeHtml(service.name)}</div>
                </div>
                <div class="service-card-prices">
                  <div class="price-main">
                    <span>Venta</span>
                    <strong class="tabular">${formatMoney(service.salePrice)}</strong>
                  </div>
                  <div class="price-salon-tag tabular">Salón: ${formatMoney(service.salonPrice)}</div>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function addServiceToCart(serviceId) {
    if (!isCashRegisterOpen()) {
      syncCashRegisterLockUi();
      return;
    }
    const service = state.services.find((s) => s.id === serviceId);
    if (!service) return;

    if (!service.stationId || !state.stations.some((st) => st.id === service.stationId)) {
      showToast('Este servicio no tiene una estación asignada. Asígnala en Configuración.', 'error');
      return;
    }

    const existing = state.cart.find((item) => item.serviceId === serviceId);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        serviceId: service.id,
        name: service.name,
        stationId: service.stationId,
        stationName: getStationName(service.stationId),
        originalSalePrice: Number(service.salePrice),
        originalSalonPrice: Number(service.salonPrice),
        salePrice: Number(service.salePrice),
        salonPrice: Number(service.salonPrice),
        priceModified: false,
        discountReason: '',
        performedByUserId: '',
        performedByUsername: '',
        performedByName: '',
        qty: 1,
      });
    }
    renderTicket();
  }

  function isPrivilegedPriceRole() {
    const role = String((activeUser && activeUser.role) || '');
    return role === 'Administrador' || role === 'Gerente';
  }

  function formatAuthCountdown(msLeft) {
    const secs = Math.max(0, Math.ceil(msLeft / 1000));
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function authorizePriceModification({ targetLabel, onAuthorized }) {
    if (typeof onAuthorized !== 'function') return;
    if (isPrivilegedPriceRole()) {
      onAuthorized();
      return;
    }

    let pendingReqId = null;
    let consumed = false;
    let timerId = null;
    let stopWatchingStatus = null;

    const cleanup = () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
      if (typeof stopWatchingStatus === 'function') {
        stopWatchingStatus();
        stopWatchingStatus = null;
      }
      if (pendingReqId && !consumed && window.TBFirebaseSync && typeof window.TBFirebaseSync.cancelPriceAuthCode === 'function') {
        const idToCancel = pendingReqId;
        pendingReqId = null;
        window.TBFirebaseSync.cancelPriceAuthCode(idToCancel);
      }
    };

    const showWaitingApprovalStage = (reqData) => {
      pendingReqId = reqData.id;
      const expiresAtMs = Number(reqData.expiresAtMs || (Date.now() + 5 * 60 * 1000));

      modalTitleEl.textContent = 'Esperando Autorización';
      modalBodyEl.innerHTML = `
        <div class="confirm-card">
          <div class="confirm-row">
            <span>Concepto</span>
            <strong>${escapeHtml(targetLabel || 'Modificación de precio')}</strong>
          </div>
          <div class="confirm-row">
            <span>Vigencia de solicitud</span>
            <strong class="tabular" id="modal-price-auth-countdown" style="color:var(--accent-primary-hover);">${formatAuthCountdown(expiresAtMs - Date.now())}</strong>
          </div>
        </div>
        <div id="modal-price-auth-status-box" style="margin:12px 0 8px; padding:12px 14px; border-radius:12px; background:#fffbeb; border:1.5px solid rgba(217,119,6,0.38); color:#92400e; font-size:13px; font-weight:700; line-height:1.45;">
          ⏳ Solicitud enviada. En cuanto un Administrador o Gerente presione <strong>Aceptar</strong> en su sistema, se abrirá automáticamente la edición de precio.
        </div>
        <div id="modal-price-auth-error" style="min-height:18px; font-size:12.5px; font-weight:600; color:var(--danger, #b91c1c);"></div>
      `;

      modalFooterEl.innerHTML = '';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary';
      cancelBtn.textContent = 'Cancelar solicitud';
      cancelBtn.addEventListener('click', () => {
        closeModal();
      });
      modalFooterEl.appendChild(cancelBtn);

      const errEl = document.getElementById('modal-price-auth-error');
      const statusBoxEl = document.getElementById('modal-price-auth-status-box');
      const countdownEl = document.getElementById('modal-price-auth-countdown');

      timerId = setInterval(() => {
        const left = expiresAtMs - Date.now();
        if (countdownEl) countdownEl.textContent = formatAuthCountdown(left);
        if (left <= 0) {
          clearInterval(timerId);
          timerId = null;
          consumed = true;
          if (typeof stopWatchingStatus === 'function') {
            stopWatchingStatus();
            stopWatchingStatus = null;
          }
          if (statusBoxEl) {
            statusBoxEl.style.background = '#fef2f2';
            statusBoxEl.style.borderColor = 'rgba(220,38,38,0.38)';
            statusBoxEl.style.color = '#991b1b';
            statusBoxEl.textContent = 'La solicitud expiró (5 minutos). Cierra e intenta nuevamente.';
          }
          cancelBtn.textContent = 'Cerrar';
        }
      }, 1000);

      if (window.TBFirebaseSync && typeof window.TBFirebaseSync.watchPriceAuthRequestStatus === 'function') {
        stopWatchingStatus = window.TBFirebaseSync.watchPriceAuthRequestStatus(pendingReqId, (statusEvt) => {
          if (!statusEvt || consumed) return;
          if (statusEvt.status === 'approved') {
            consumed = true;
            pendingReqId = null;
            if (timerId) {
              clearInterval(timerId);
              timerId = null;
            }
            if (typeof stopWatchingStatus === 'function') {
              stopWatchingStatus();
              stopWatchingStatus = null;
            }
            closeModal();
            showToast(`Autorización aceptada por ${statusEvt.approvedByName || 'Gerencia'}. Ya puedes modificar el precio.`, 'success');
            onAuthorized();
            return;
          }
          if (statusEvt.status === 'rejected') {
            consumed = true;
            pendingReqId = null;
            if (timerId) {
              clearInterval(timerId);
              timerId = null;
            }
            if (statusBoxEl) {
              statusBoxEl.style.background = '#fef2f2';
              statusBoxEl.style.borderColor = 'rgba(220,38,38,0.38)';
              statusBoxEl.style.color = '#991b1b';
              statusBoxEl.textContent = `Solicitud rechazada por ${statusEvt.rejectedByName || 'Administración'}.`;
            }
            cancelBtn.textContent = 'Cerrar';
            if (errEl) errEl.textContent = 'No se autorizó la modificación de precio.';
          } else if (statusEvt.status === 'expired' || statusEvt.status === 'cancelled') {
            consumed = true;
            pendingReqId = null;
            if (timerId) {
              clearInterval(timerId);
              timerId = null;
            }
            if (errEl) errEl.textContent = 'La solicitud expiró o fue cancelada.';
            cancelBtn.textContent = 'Cerrar';
          }
        });
      }
    };

    openModal({
      title: 'Autorización de Modificación de Precio',
      onClose: cleanup,
      bodyHtml: `
        <div class="confirm-card">
          <div class="confirm-row">
            <span>Concepto</span>
            <strong>${escapeHtml(targetLabel || 'Modificación de precio')}</strong>
          </div>
          <div class="confirm-row">
            <span>Solicita</span>
            <strong>${escapeHtml(activeUser.name || activeUser.username)} (${escapeHtml(activeUser.role || 'Usuario')})</strong>
          </div>
        </div>
        <p style="margin:12px 0 6px; font-size:13.5px; line-height:1.5; color:var(--text-main);">
          La modificación de precios requiere autorización en tiempo real de un <strong>Administrador o Gerente</strong>. Envía la solicitud y espera a que la acepten desde su sistema.
        </p>
        <div id="modal-price-req-error" style="min-height:18px; font-size:12.5px; font-weight:600; color:var(--danger, #b91c1c);"></div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Solicitar autorización',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: async () => {
            const errBox = document.getElementById('modal-price-req-error');
            const reqBtns = modalFooterEl.querySelectorAll('button');
            const reqBtn = reqBtns[1];
            if (!window.TBFirebaseSync || typeof window.TBFirebaseSync.requestPriceAuthCode !== 'function') {
              if (errBox) errBox.textContent = 'No se detectó Firebase Sync para enviar la solicitud.';
              return;
            }
            if (reqBtn) {
              reqBtn.disabled = true;
              reqBtn.textContent = 'Enviando solicitud...';
            }
            if (errBox) errBox.textContent = '';

            const res = await window.TBFirebaseSync.requestPriceAuthCode({
              requestedByUsername: activeUser.username,
              requestedByName: activeUser.name || activeUser.username,
              targetLabel,
            });

            if (!res || !res.ok) {
              if (reqBtn) {
                reqBtn.disabled = false;
                reqBtn.textContent = 'Solicitar autorización';
              }
              if (errBox) errBox.textContent = (res && res.error) || 'No se pudo enviar la solicitud en Firebase.';
              return;
            }

            showWaitingApprovalStage(res);
          },
        },
      ],
    });
  }

  function openSaleAndSalonPriceEditorModal({
    title,
    basePriceLabel,
    basePrice,
    baseSalon,
    currentPriceLabel,
    currentPrice,
    currentSalon,
    priceInputLabel,
    salonInputLabel,
    currentReason,
    minPrice = 0,
    extraRowHtml = '',
    onCancel = null,
    onSave,
  }) {
    const cleanMin = Math.max(0, Number(minPrice || 0));
    openModal({
      title,
      bodyHtml: `
        <div class="confirm-card">
          <div class="confirm-row">
            <span>${escapeHtml(basePriceLabel || 'Precio base')}</span>
            <strong class="tabular">${formatMoney(basePrice)} (Salón: ${formatMoney(baseSalon)})</strong>
          </div>
          <div class="confirm-row">
            <span>${escapeHtml(currentPriceLabel || 'Precio actual')}</span>
            <strong class="tabular">${formatMoney(currentPrice)} (Salón: ${formatMoney(currentSalon)})</strong>
          </div>
          ${extraRowHtml}
        </div>
        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="modal-edit-price-val">${escapeHtml(priceInputLabel || 'Nuevo precio de venta ($)')}</label>
            <input type="number" class="form-control tabular" id="modal-edit-price-val" min="${cleanMin.toFixed(2)}" step="0.01" value="${Number(currentPrice || 0).toFixed(2)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="modal-edit-salon-val">${escapeHtml(salonInputLabel || '¿Cuánto se quedará en el salón? ($)')}</label>
            <input type="number" class="form-control tabular" id="modal-edit-salon-val" min="0" step="0.01" value="${Number(currentSalon || 0).toFixed(2)}" />
          </div>
        </div>
        <span class="field-hint" style="display:block; margin:-6px 0 10px;">El monto del salón no puede ser mayor al nuevo precio de venta y es el que se registrará en caja y Resumen del Día.</span>
        <div class="form-group">
          <label class="form-label" for="modal-edit-price-reason">Confirmación / Motivo de modificación</label>
          <textarea class="form-control" id="modal-edit-price-reason" rows="2" placeholder="Indica el motivo del descuento o ajuste de precio...">${escapeHtml(currentReason || '')}</textarea>
          <span class="field-hint">Este motivo es de control interno y no se mostrará en el ticket del cliente.</span>
        </div>
      `,
      buttons: [
        {
          label: 'Cancelar',
          className: 'btn btn-secondary',
          closeOnClick: !onCancel,
          onClick: onCancel || undefined,
        },
        {
          label: 'Confirmar Cambio',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const valInput = document.getElementById('modal-edit-price-val');
            const salonInput = document.getElementById('modal-edit-salon-val');
            const reasonInput = document.getElementById('modal-edit-price-reason');
            const newPrice = Math.round(Number(valInput.value) * 100) / 100;
            const newSalon = Math.round(Number(salonInput.value) * 100) / 100;
            const reason = reasonInput.value.trim();

            if (!Number.isFinite(newPrice) || newPrice < cleanMin - 0.001) {
              showToast(
                cleanMin > 0
                  ? `El precio no puede ser menor a ${formatMoney(cleanMin)}.`
                  : 'Ingresa un precio de venta válido mayor o igual a 0.',
                'error'
              );
              valInput.focus();
              return;
            }
            if (!Number.isFinite(newSalon) || newSalon < 0) {
              showToast('Ingresa un monto para el salón válido mayor o igual a 0.', 'error');
              salonInput.focus();
              return;
            }
            if (newSalon > newPrice + 0.001) {
              showToast('El monto que se queda en el salón no puede ser mayor al precio de venta.', 'error');
              salonInput.focus();
              return;
            }

            const changed = Math.abs(newPrice - basePrice) >= 0.01 || Math.abs(newSalon - baseSalon) >= 0.01;
            if (changed && !reason) {
              showToast('Debes escribir el motivo de la modificación de precio.', 'error');
              reasonInput.focus();
              return;
            }

            onSave({ newPrice, newSalon, reason, changed });
          },
        },
      ],
    });

    setTimeout(() => {
      const input = document.getElementById('modal-edit-price-val');
      if (input) {
        input.focus();
        input.select();
      }
    }, 40);
  }

  function openEditTicketPriceForm(serviceId) {
    const item = state.cart.find((c) => c.serviceId === serviceId);
    if (!item) return;

    const basePrice = Number.isFinite(item.originalSalePrice) ? item.originalSalePrice : item.salePrice;
    const baseSalon = Number.isFinite(item.originalSalonPrice) ? item.originalSalonPrice : item.salonPrice;

    openSaleAndSalonPriceEditorModal({
      title: `Modificar Precio · ${item.name}`,
      basePriceLabel: 'Precio de catálogo c/u',
      basePrice,
      baseSalon,
      currentPriceLabel: `Precio actual (×${item.qty})`,
      currentPrice: item.salePrice,
      currentSalon: item.salonPrice,
      priceInputLabel: 'Nuevo precio de venta c/u ($)',
      salonInputLabel: '¿Cuánto se quedará en el salón c/u? ($)',
      currentReason: item.discountReason || '',
      onSave: ({ newPrice, newSalon, reason, changed }) => {
        item.originalSalePrice = basePrice;
        item.originalSalonPrice = baseSalon;
        item.salePrice = newPrice;
        item.salonPrice = newSalon;
        item.priceModified = changed;
        item.discountReason = changed ? reason : '';

        closeModal();
        renderTicket();
        showToast(
          changed
            ? `Precio actualizado: Venta ${formatMoney(newPrice)} · Salón ${formatMoney(newSalon)} c/u.`
            : 'Precio restablecido al costo original.',
          'success'
        );
      },
    });
  }

  function openEditTicketPriceModal(serviceId) {
    const item = state.cart.find((c) => c.serviceId === serviceId);
    if (!item) return;
    authorizePriceModification({
      targetLabel: `Ticket Actual · ${item.name}`,
      onAuthorized: () => openEditTicketPriceForm(serviceId),
    });
  }

  function updateCartQty(serviceId, delta) {
    const idx = state.cart.findIndex((item) => item.serviceId === serviceId);
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }
    renderTicket();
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

  function getVisitsCountForPhone(phoneRaw) {
    const normalized = normalizeWhatsappNumber(phoneRaw);
    if (!normalized) return 0;
    return state.sales.filter((s) => normalizeWhatsappNumber(s.whatsapp) === normalized).length;
  }

  const VISIT_COUPON_MILESTONES = [
    {
      visits: 10,
      codePrefix: 'CEJAS',
      reward: 'Laminado de cejas gratis',
      shortTitle: 'Laminado de Cejas GRATIS',
      couponType: 'milestone_10_laminado',
      applyType: 'free_gift',
      discountPercent: 100,
    },
    {
      visits: 17,
      codePrefix: 'GEL',
      reward: 'Gel gratis',
      shortTitle: 'Gel GRATIS',
      couponType: 'milestone_17_gel',
      applyType: 'free_gift',
      discountPercent: 100,
    },
    {
      visits: 28,
      codePrefix: 'LIFT',
      reward: 'Lifting de pestañas con 80% de descuento',
      shortTitle: 'Lifting de Pestañas (80% OFF)',
      couponType: 'milestone_28_lifting80',
      applyType: 'percent_target',
      discountPercent: 80,
      targetKind: 'lifting',
    },
    {
      visits: 35,
      codePrefix: 'UNAS',
      reward: 'Uñas acrílicas con 80% de descuento',
      shortTitle: 'Uñas Acrílicas (80% OFF)',
      couponType: 'milestone_35_acrilicas80',
      applyType: 'percent_target',
      discountPercent: 80,
      targetKind: 'acrylic_nails',
    },
  ];

  function getCouponMilestoneForVisit(visitNumber) {
    const n = Number(visitNumber) || 0;
    return VISIT_COUPON_MILESTONES.find((m) => m.visits === n) || null;
  }

  function getVisitProgressState(visitNumber) {
    const n = Math.max(0, Number(visitNumber) || 0);
    const exactMilestone = getCouponMilestoneForVisit(n);
    const nextMilestone = VISIT_COUPON_MILESTONES.find((m) => m.visits > n) || null;
    const prevBoundary = [...VISIT_COUPON_MILESTONES].reverse().find((m) => m.visits < n);
    const startAt = prevBoundary ? prevBoundary.visits : 0;

    if (exactMilestone) {
      return {
        visitNumber: n,
        exactMilestone,
        nextMilestone: exactMilestone,
        span: Math.max(1, exactMilestone.visits - startAt),
        progressInSpan: Math.max(1, exactMilestone.visits - startAt),
        remaining: 0,
        badgeLabel: `${n} / ${exactMilestone.visits}`,
        ratio: 1,
      };
    }

    if (nextMilestone) {
      const span = Math.max(1, nextMilestone.visits - startAt);
      const progressInSpan = Math.max(0, n - startAt);
      const remaining = Math.max(0, nextMilestone.visits - n);
      return {
        visitNumber: n,
        exactMilestone: null,
        nextMilestone,
        span,
        progressInSpan,
        remaining,
        badgeLabel: `${n} / ${nextMilestone.visits}`,
        ratio: Math.min(1, progressInSpan / span),
      };
    }

    return {
      visitNumber: n,
      exactMilestone: null,
      nextMilestone: null,
      span: 10,
      progressInSpan: 10,
      remaining: 0,
      badgeLabel: `${n} visitas`,
      ratio: 1,
    };
  }

  function generateUniqueCouponCode(prefix = 'CEJAS') {
    const cleanPrefix = String(prefix || 'CEJAS').toUpperCase();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    do {
      let suffix = '';
      for (let i = 0; i < 4; i += 1) {
        suffix += chars[Math.floor(Math.random() * chars.length)];
      }
      code = `${cleanPrefix}-${suffix}`;
    } while (state.coupons.some((c) => String(c.code || '').toUpperCase() === code));
    return code;
  }

  function generateMilestoneCouponForVisit(visitNumber, normalizedWa, clientName, dateKey, now = new Date()) {
    const milestone = getCouponMilestoneForVisit(visitNumber);
    if (!milestone || !normalizedWa) return null;

    const newCoupon = {
      code: generateUniqueCouponCode(milestone.codePrefix),
      phoneNormalized: normalizedWa,
      clientName,
      reward: milestone.reward,
      shortTitle: milestone.shortTitle,
      couponType: milestone.couponType,
      discountType: milestone.applyType === 'percent_target' ? milestone.targetKind : 'free_gift',
      discountPercent: milestone.discountPercent,
      targetKind: milestone.targetKind || null,
      createdAt: now.toISOString(),
      createdDateKey: dateKey,
      visitNumber,
      used: false,
      usedAt: null,
      usedDateKey: null,
      usedByName: null,
    };
    state.coupons.unshift(newCoupon);
    return newCoupon;
  }

  function getSalonServicePerformers() {
    const users = loadJson('tb_users', []);
    return users.filter((u) => u && u.active && u.performsServices === true);
  }

  function isLashesServiceItem(item) {
    if (!item) return false;
    const text = `${item.stationName || ''} ${item.name || ''}`.toLowerCase();
    return /pestañ|pestan|lash|extensi|rimel|lifting/i.test(text);
  }

  function isLiftingServiceItem(item) {
    if (!item) return false;
    const text = `${item.stationName || ''} ${item.name || ''}`.toLowerCase();
    return /lifting/i.test(text);
  }

  function isAcrylicNailsServiceItem(item) {
    if (!item) return false;
    const text = `${item.stationName || ''} ${item.name || ''}`.toLowerCase();
    return /acr[ií]lic|uñ|una|manicure/i.test(text);
  }

  function getCouponRuleMeta(coupon) {
    if (!coupon) return null;
    if (coupon.discountType === 'percent_lashes' || coupon.couponType === 'uso_imagen_pestanas') {
      return {
        isPercentDiscount: true,
        pct: Number(coupon.discountPercent || 10),
        label: `${Number(coupon.discountPercent || 10)}% OFF Pestañas`,
        sub: 'Uso de imagen · Descuento aplicado',
        emptyHint: `El cupón ${coupon.code} aplica ${Number(coupon.discountPercent || 10)}% OFF en servicios de pestañas. Agrega un servicio de pestañas al ticket.`,
        matcher: isLashesServiceItem,
      };
    }
    if (coupon.couponType === 'milestone_28_lifting80' || coupon.targetKind === 'lifting') {
      const pct = Number(coupon.discountPercent || 80);
      return {
        isPercentDiscount: true,
        pct,
        label: `Lifting de Pestañas · ${pct}% OFF`,
        sub: 'Recompensa por 28 visitas · Descuento aplicado',
        emptyHint: `El cupón ${coupon.code} aplica ${pct}% OFF en Lifting de pestañas. Agrega el servicio de Lifting al ticket.`,
        matcher: isLiftingServiceItem,
      };
    }
    if (coupon.couponType === 'milestone_35_acrilicas80' || coupon.targetKind === 'acrylic_nails') {
      const pct = Number(coupon.discountPercent || 80);
      return {
        isPercentDiscount: true,
        pct,
        label: `Uñas Acrílicas · ${pct}% OFF`,
        sub: 'Recompensa por 35 visitas · Descuento aplicado',
        emptyHint: `El cupón ${coupon.code} aplica ${pct}% OFF en Uñas acrílicas. Agrega un servicio de Uñas acrílicas al ticket.`,
        matcher: isAcrylicNailsServiceItem,
      };
    }
    const rewardTitle = coupon.shortTitle || coupon.reward || 'Laminado de cejas gratis';
    const visitsLabel = Number(coupon.visitNumber || 0) === 17 ? '17 visitas' : `${Number(coupon.visitNumber || 10)} visitas`;
    return {
      isPercentDiscount: false,
      pct: 100,
      label: `${rewardTitle} (Cupón ${coupon.code})`,
      freeTitle: rewardTitle,
      sub: `Recompensa por ${visitsLabel} · Canjeado`,
      shortReason: `Recompensa por ${visitsLabel}`,
      matcher: null,
    };
  }

  function isPercentLashesCoupon(coupon) {
    const meta = getCouponRuleMeta(coupon);
    return Boolean(meta && meta.isPercentDiscount);
  }

  function getTicketTotals() {
    const subtotalSale = state.cart.reduce((sum, item) => sum + item.salePrice * item.qty, 0);
    let couponDiscount = 0;
    const rule = getCouponRuleMeta(state.appliedCoupon);
    if (rule && rule.isPercentDiscount && typeof rule.matcher === 'function') {
      const matchingSubtotal = state.cart.filter(rule.matcher).reduce((sum, item) => sum + item.salePrice * item.qty, 0);
      couponDiscount = Math.round(matchingSubtotal * (rule.pct / 100) * 100) / 100;
    }
    const totalSale = Math.max(0, subtotalSale - couponDiscount);
    return { subtotalSale, couponDiscount, totalSale };
  }

  function renderStep2Performers() {
    const container = document.getElementById('step2-performers-box');
    if (!container) return;

    const performers = getSalonServicePerformers();
    const needsCouponPerformer = Boolean(state.appliedCoupon && !isPercentLashesCoupon(state.appliedCoupon));
    const totalServicesCount = state.cart.length + (needsCouponPerformer ? 1 : 0);

    if (performers.length === 0) {
      container.innerHTML = `
        <div class="performers-step-header">
          <strong>¿Quién realizó el servicio?</strong>
          <span class="badge badge-neutral">Opcional</span>
        </div>
        <p class="performers-empty-note">
          Aún no hay usuarias marcadas con <strong>"Realiza servicios de salón"</strong> en Administración (<strong>ad.html</strong>). Puedes continuar o habilitarlas allá.
        </p>
      `;
      return;
    }

    // Auto-select automatically when exactly 1 active stylist is configured
    if (performers.length === 1) {
      const only = performers[0];
      const onlyName = only.name || only.username;
      state.cart.forEach((item) => {
        if (!item.performedByUserId) {
          item.performedByUserId = only.id;
          item.performedByUsername = only.username;
          item.performedByName = onlyName;
        }
      });
      if (needsCouponPerformer && !state.couponPerformedByUserId) {
        state.couponPerformedByUserId = only.id;
        state.couponPerformedByUsername = only.username;
        state.couponPerformedByName = onlyName;
      }
    }

    const buildOptions = (selectedId) => [
      `<option value="">— Seleccionar quién realizó —</option>`,
      ...performers.map((u) => {
        const label = escapeHtml(u.name || u.username);
        const sel = selectedId === u.id ? 'selected' : '';
        return `<option value="${escapeHtml(u.id)}" ${sel}>${label}</option>`;
      }),
    ].join('');

    const applyAllHtml =
      totalServicesCount > 1
        ? `
          <div class="performer-item-row" style="padding-bottom:6px; border-bottom:1px dashed var(--border-subtle);">
            <label class="performer-item-label" for="step2-apply-all-performer">
              <span>Asignar la misma persona a todos</span>
            </label>
            <select class="form-control" id="step2-apply-all-performer">
              ${buildOptions('')}
            </select>
          </div>
        `
        : '';

    const itemsRowsHtml = state.cart
      .map(
        (item) => `
          <div class="performer-item-row">
            <label class="performer-item-label">
              <span>${item.qty} ${escapeHtml(item.name)}</span>
              <span class="badge badge-station">${escapeHtml(item.stationName)}</span>
            </label>
            <select class="form-control" data-item-performer="${escapeHtml(item.serviceId)}">
              ${buildOptions(item.performedByUserId || '')}
            </select>
          </div>
        `
      )
      .join('');

    const couponRowMeta = needsCouponPerformer ? getCouponRuleMeta(state.appliedCoupon) : null;
    const couponRowHtml = needsCouponPerformer
      ? `
        <div class="performer-item-row">
          <label class="performer-item-label">
            <span>1× ${escapeHtml((couponRowMeta && couponRowMeta.freeTitle) || 'Servicio de Cupón')} (Cupón)</span>
            <span class="badge badge-success">Cupón</span>
          </label>
          <select class="form-control" id="step2-coupon-performer">
            ${buildOptions(state.couponPerformedByUserId || '')}
          </select>
        </div>
      `
      : '';

    container.innerHTML = `
      <div class="performers-step-header">
        <strong>¿Quién realizó el servicio?</strong>
        <span class="badge badge-station">${performers.length} disponibles</span>
      </div>
      <div class="performers-step-list">
        ${applyAllHtml}
        ${itemsRowsHtml}
        ${couponRowHtml}
      </div>
    `;
  }

  function validateStep2Performers() {
    const performers = getSalonServicePerformers();
    if (performers.length === 0) return { ok: true };

    for (const item of state.cart) {
      if (!item.performedByUserId || !performers.some((p) => p.id === item.performedByUserId)) {
        return {
          ok: false,
          message: `Selecciona quién realizó "${item.name}".`,
          selector: `[data-item-performer="${item.serviceId}"]`,
        };
      }
    }

    if (
      state.appliedCoupon &&
      !isPercentLashesCoupon(state.appliedCoupon) &&
      (!state.couponPerformedByUserId || !performers.some((p) => p.id === state.couponPerformedByUserId))
    ) {
      return {
        ok: false,
        message: 'Selecciona quién realizó el servicio del cupón.',
        selector: '#step2-coupon-performer',
      };
    }

    return { ok: true };
  }

  function setTicketStep(step) {
    const targetStep = Math.max(1, Math.min(3, Number(step) || 1));

    if (targetStep >= 2 && state.cart.length === 0 && !state.appliedCoupon) {
      showToast('Primero selecciona al menos un servicio o aplica un cupón válido.', 'error');
      return;
    }

    if (targetStep === 3) {
      const clientInput = document.getElementById('sale-client');
      const whatsappInput = document.getElementById('sale-whatsapp');
      const clientName = clientInput.value.trim();
      const normalizedWa = normalizeWhatsappNumber(whatsappInput.value.trim());

      if (!clientName) {
        showToast('Ingresa el nombre de la clienta (solo el nombre).', 'error');
        setTicketStep(2);
        clientInput.focus();
        return;
      }

      if (!normalizedWa) {
        showToast('Ingresa un número de WhatsApp válido (mínimo 10 dígitos).', 'error');
        setTicketStep(2);
        whatsappInput.focus();
        return;
      }

      const performerCheck = validateStep2Performers();
      if (!performerCheck.ok) {
        showToast(performerCheck.message, 'error');
        setTicketStep(2);
        const el = document.querySelector(performerCheck.selector);
        if (el) el.focus();
        return;
      }
    }

    state.ticketStep = targetStep;

    document.querySelectorAll('[data-ticket-step]').forEach((pill) => {
      const n = Number(pill.dataset.ticketStep);
      pill.classList.toggle('active', n === targetStep);
      pill.classList.toggle('done', n < targetStep);
    });

    [1, 2, 3].forEach((n) => {
      const panel = document.getElementById(`ticket-step-${n}`);
      if (panel) panel.classList.toggle('active', n === targetStep);
    });

    if (targetStep === 2) {
      updateClientVisitsPreview();
      renderStep2Performers();
    }
    if (targetStep === 3) renderConfirmStep();
    persistUiDraft();
  }

  function updateClientVisitsPreview() {
    const previewEl = document.getElementById('client-visits-preview');
    const waValue = document.getElementById('sale-whatsapp').value.trim();
    const normalized = normalizeWhatsappNumber(waValue);

    if (!normalized) {
      previewEl.className = 'visits-preview-box';
      previewEl.innerHTML = '<span></span>';
      return;
    }

    const prevVisits = getVisitsCountForPhone(waValue);
    const nextVisit = prevVisits + 1;
    const prog = getVisitProgressState(nextVisit);
    const isMilestone = Boolean(prog.exactMilestone);

    previewEl.className = isMilestone ? 'visits-preview-box milestone' : 'visits-preview-box';
    previewEl.innerHTML = `
      <strong>Visitas anteriores: ${prevVisits} · Esta venta será su visita #${nextVisit}</strong>
      <span>${
        isMilestone
          ? `¡Completa ${prog.exactMilestone.visits} visitas hoy! Al confirmar se generará automáticamente su cupón de ${escapeHtml(prog.exactMilestone.shortTitle)}.`
          : prog.nextMilestone
            ? `Progreso: ${nextVisit} de ${prog.nextMilestone.visits} visitas para recibir ${escapeHtml(prog.nextMilestone.shortTitle)} (te faltan ${prog.remaining}).`
            : `Clienta frecuente con ${nextVisit} visitas registradas.`
      }</span>
    `;
  }

  function renderCouponFeedback(type, html) {
    const el = document.getElementById('coupon-feedback');
    if (!type) {
      el.className = 'coupon-feedback';
      el.innerHTML = '';
      return;
    }
    el.className = `coupon-feedback show ${type}`;
    el.innerHTML = html;
  }

  function applyCouponCode(rawCode) {
    state.coupons = loadJson(STORAGE_KEYS.coupons, []);
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) {
      showToast('Escribe el número de cupón para verificarlo.', 'error');
      return;
    }

    const coupon = state.coupons.find((c) => c.code.toUpperCase() === code);
    if (!coupon) {
      state.appliedCoupon = null;
      renderCouponFeedback(null, '');
      renderTicket();
      showToast(`No se encontró el cupón "${code}".`, 'error', 5000);
      return;
    }

    if (coupon.used) {
      state.appliedCoupon = null;
      renderCouponFeedback(
        'invalid',
        `<span>Cupón deshabilitado: el cupón fue usado el día: <strong>${escapeHtml(coupon.usedDateKey || '—')}</strong> por la clienta: <strong>${escapeHtml(coupon.usedByName || '—')}</strong>.</span>`
      );
      renderTicket();
      return;
    }

    const todayKey = getLocalDateKey(new Date());
    if (coupon.expiryDateKey && todayKey > coupon.expiryDateKey) {
      state.appliedCoupon = null;
      renderCouponFeedback(
        'invalid',
        `<span>Cupón vencido: la vigencia de 90 días terminó el <strong>${escapeHtml(coupon.expiryDateKey)}</strong>.</span>`
      );
      renderTicket();
      return;
    }

    state.appliedCoupon = coupon;
    const ruleMeta = getCouponRuleMeta(coupon);
    const validLabel = ruleMeta && ruleMeta.isPercentDiscount
      ? `✓ Cupón <strong>${escapeHtml(coupon.code)}</strong> válido: ${escapeHtml(coupon.reward || ruleMeta.label)}${coupon.expiryDateKey ? ` (Vigencia ${escapeHtml(coupon.expiryDateKey)})` : ''}`
      : `✓ Cupón <strong>${escapeHtml(coupon.code)}</strong> válido: ${escapeHtml(coupon.reward || 'Laminado de cejas gratis')} ($0.00)`;

    renderCouponFeedback(
      'valid',
      `<span>${validLabel}</span>
       <button type="button" class="btn-danger-ghost" id="btn-remove-coupon" style="padding:3px 7px;">Quitar</button>`
    );
    const removeBtn = document.getElementById('btn-remove-coupon');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        state.appliedCoupon = null;
        document.getElementById('coupon-code-input').value = '';
        renderCouponFeedback(null, '');
        renderTicket();
      });
    }
    renderTicket();
    showToast(`Cupón ${coupon.code} aplicado al ticket.`, 'success');
  }

  function renderConfirmStep() {
    const container = document.getElementById('confirm-summary-container');
    const clientName = document.getElementById('sale-client').value.trim();
    const whatsapp = document.getElementById('sale-whatsapp').value.trim();
    const paymentMethod = document.getElementById('sale-payment').value || 'Efectivo';

    const nextVisit = getVisitsCountForPhone(whatsapp) + 1;
    const reachedMilestone = getCouponMilestoneForVisit(nextVisit);
    const isMilestone = Boolean(reachedMilestone);
    const { subtotalSale, couponDiscount, totalSale } = getTicketTotals();
    const couponRule = getCouponRuleMeta(state.appliedCoupon);
    const isPercentCoupon = Boolean(couponRule && couponRule.isPercentDiscount);

    const itemsHtml = [
      ...state.cart.map(
        (item) => `<br>
          <div class="confirm-row">
            <span>${item.qty} ${escapeHtml(item.name)}</small></span>
            <strong class="tabular">${formatMoney(item.salePrice * item.qty)}</strong>
          </div>
        `
      ),
      ...(state.appliedCoupon
        ? [
            isPercentCoupon
              ? `
          <div class="confirm-row" style="color: var(--success);">
            <span>Cupón ${escapeHtml(state.appliedCoupon.code)} (${escapeHtml(couponRule.label)})</span>
            <strong class="tabular">-${formatMoney(couponDiscount)}</strong>
          </div>
        `
              : `
          <div class="confirm-row" style="color: var(--success);">
            <span>1× ${escapeHtml(couponRule.freeTitle)} (Cupón ${escapeHtml(state.appliedCoupon.code)}${state.couponPerformedByName ? ` · Atendió: ${escapeHtml(state.couponPerformedByName)}` : ''})</span>
            <strong class="tabular">$0.00</strong>
          </div>
        `,
          ]
        : []),
    ].join('');

    container.innerHTML = `
      <div class="confirm-card">
        <div class="confirm-row">
          <span>Clienta</span>
          <strong>${escapeHtml(clientName)}</strong>
        </div>
        <div class="confirm-row">
          <span>WhatsApp</span>
          <strong class="tabular">${escapeHtml(whatsapp)}</strong>
        </div>
        <div class="confirm-row">
          <span>Método de pago</span>
          <span class="badge badge-neutral">${escapeHtml(paymentMethod)}</span>
        </div>
        <div class="confirm-row">
          <span>Visita registrada</span>
          <span class="badge ${isMilestone ? 'badge-station' : 'badge-neutral'} tabular">Visita #${nextVisit}</span>
        </div>

        <div class="confirm-items-list">
          ${itemsHtml}
        </div>
      </div>

      ${
        isMilestone
          ? `
            <div class="visits-preview-box milestone">
              <strong>¡Visita #${nextVisit} completada!</strong>
              <span>Al confirmar esta venta se generará su cupón de <strong>${escapeHtml(reachedMilestone.shortTitle)}</strong> y aparecerá en su ticket.</span>
            </div>
          `
          : ''
      }

      <div class="ticket-summary">
        <div class="summary-row total" style="border-top: none; padding-top: 0;">
          <span>Total Pagado</span>
          <strong class="tabular">${formatMoney(totalSale)}</strong>
        </div>
      </div>
    `;
    syncStep3RetoqueUi();
  }

  function addDaysToDateKey(dateKey, days) {
    const base = dateKey ? new Date(`${dateKey}T12:00:00`) : new Date();
    base.setDate(base.getDate() + Number(days || 0));
    return getLocalDateKey(base);
  }

  function formatRetoqueReadableDate(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return dateKey || '—';
    const d = new Date(`${dateKey}T12:00:00`);
    return d.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function syncStep3RetoqueUi() {
    const noBtn = document.getElementById('btn-retoque-no');
    const siBtn = document.getElementById('btn-retoque-si');
    const datePanel = document.getElementById('retoque-date-panel');
    const dateInput = document.getElementById('sale-retoque-date');
    const hintEl = document.getElementById('step3-retoque-hint');
    const badgeEl = document.getElementById('step3-retoque-badge');
    const completeBtn = document.getElementById('btn-complete-sale');
    if (!noBtn || !siBtn || !datePanel || !dateInput || !hintEl || !completeBtn) return;

    const todayKey = getLocalDateKey(new Date());
    dateInput.min = todayKey;

    if (dateInput.value !== (state.retoqueDate || '')) {
      dateInput.value = state.retoqueDate || '';
    }

    noBtn.classList.toggle('active', state.retoqueChoice === 'no');
    siBtn.classList.toggle('active', state.retoqueChoice === 'si');
    datePanel.style.display = state.retoqueChoice === 'si' ? 'flex' : 'none';

    const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(String(state.retoqueDate || ''));
    const canConfirm = state.retoqueChoice === 'no' || (state.retoqueChoice === 'si' && hasValidDate);

    completeBtn.disabled = !canConfirm;

    if (state.retoqueChoice === 'no') {
      hintEl.className = 'retoque-status-hint ready';
      hintEl.textContent = '✓ Venta sin retoque posterior. Ya puedes confirmar la venta.';
      if (badgeEl) {
        badgeEl.className = 'badge badge-success';
        badgeEl.textContent = 'Listo';
      }
    } else if (state.retoqueChoice === 'si' && hasValidDate) {
      hintEl.className = 'retoque-status-hint ready';
      hintEl.textContent = `✓ Retoque guardado para el ${formatRetoqueReadableDate(state.retoqueDate)}. Ya puedes confirmar.`;
      if (badgeEl) {
        badgeEl.className = 'badge badge-success';
        badgeEl.textContent = 'Listo';
      }
    } else if (state.retoqueChoice === 'si') {
      hintEl.className = 'retoque-status-hint pending';
      hintEl.textContent = 'Selecciona en el calendario el día que le toca retoque para habilitar Confirmar Venta.';
      if (badgeEl) {
        badgeEl.className = 'badge badge-danger';
        badgeEl.textContent = 'Falta fecha';
      }
    } else {
      hintEl.className = 'retoque-status-hint pending';
      hintEl.textContent = 'Responde obligatoriamente si la clienta necesita retoque para habilitar Confirmar Venta.';
      if (badgeEl) {
        badgeEl.className = 'badge badge-danger';
        badgeEl.textContent = 'Obligatorio';
      }
    }
  }

  function renderTicket() {
    const listEl = document.getElementById('ticket-items-list');
    const countEl = document.getElementById('ticket-items-count');
    const saleTotalEl = document.getElementById('ticket-sale-total');
    const nextBtn = document.getElementById('btn-step1-next');

    const isPercentCoupon = isPercentLashesCoupon(state.appliedCoupon);
    const totalQty = state.cart.reduce((sum, item) => sum + item.qty, 0) + (state.appliedCoupon && !isPercentCoupon ? 1 : 0);
    const { couponDiscount, totalSale } = getTicketTotals();

    countEl.textContent = `${totalQty} ${totalQty === 1 ? 'servicio' : 'servicios'}`;
    saleTotalEl.textContent = formatMoney(totalSale);
    nextBtn.disabled = state.cart.length === 0 && (!state.appliedCoupon || isPercentCoupon);

    if (state.cart.length === 0 && !state.appliedCoupon) {
      listEl.innerHTML = `
        <div class="empty-state" style="height: 100%; padding: 22px 16px;">
          <div class="empty-state-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="8" cy="21" r="1" />
              <circle cx="19" cy="21" r="1" />
              <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
            </svg>
          </div>
          <h3>Paso 1: Selecciona servicios</h3>
          <p>Haz clic en los servicios o productos de la izquierda, o ingresa un cupón arriba.</p>
        </div>
      `;
      if (state.ticketStep === 3) renderConfirmStep();
      return;
    }

    const couponMeta = getCouponRuleMeta(state.appliedCoupon);
    const couponCardHtml = state.appliedCoupon
      ? isPercentCoupon
        ? `
        <div class="ticket-item coupon-ticket-item">
          <div class="ticket-item-info">
            <h4 style="color: var(--success);">Cupón ${escapeHtml(state.appliedCoupon.code)} · ${escapeHtml(couponMeta.label)}</h4>
            <div class="ticket-item-meta">${
              couponDiscount > 0
                ? escapeHtml(couponMeta.sub)
                : escapeHtml(couponMeta.emptyHint)
            }</div>
          </div>
          <div class="ticket-item-controls">
            <span class="ticket-item-subtotal tabular" style="color: var(--success);">-${formatMoney(couponDiscount)}</span>
            <button type="button" class="btn-danger-ghost" data-remove-ticket-coupon="1" style="padding: 2px 6px; font-size: 11px;">Quitar</button>
          </div>
        </div>
      `
        : `
        <div class="ticket-item coupon-ticket-item">
          <div class="ticket-item-info">
            <h4 style="color: var(--success);">${escapeHtml(couponMeta.freeTitle)} (Cupón ${escapeHtml(state.appliedCoupon.code)})</h4>
            <div class="ticket-item-meta">${escapeHtml(couponMeta.shortReason)}</div>
          </div>
          <div class="ticket-item-controls">
            <span class="ticket-item-subtotal tabular" style="color: var(--success);">$0.00</span>
            <button type="button" class="btn-danger-ghost" data-remove-ticket-coupon="1" style="padding: 2px 6px; font-size: 11px;">Quitar</button>
          </div>
        </div>
      `
      : '';

    listEl.innerHTML =
      couponCardHtml +
      state.cart
        .map(
          (item) => `
            <div class="ticket-item">
              <div class="ticket-item-info">
                <h4>${escapeHtml(item.name)}</h4>
                <div class="ticket-item-meta">
                  ${escapeHtml(item.stationName)} · ${formatMoney(item.salePrice)} c/u
                  ${item.priceModified ? ' · <span style="color:var(--warning); font-weight:600;">Ajustado</span>' : ''}
                </div>
              </div>
              <div class="ticket-item-controls">
                <button type="button" class="ticket-price-btn tabular ${item.priceModified ? 'modified' : ''}" data-edit-ticket-price="${escapeHtml(item.serviceId)}" title="Toca para modificar precio">${formatMoney(item.salePrice * item.qty)}</button>
                <div class="qty-stepper">
                  <button type="button" data-cart-dec="${escapeHtml(item.serviceId)}" aria-label="Disminuir">−</button>
                  <span class="tabular">${item.qty}</span>
                  <button type="button" data-cart-inc="${escapeHtml(item.serviceId)}" aria-label="Aumentar">+</button>
                </div>
              </div>
            </div>
          `
        )
        .join('');

    if (state.ticketStep === 3) renderConfirmStep();
  }

  function normalizeWhatsappNumber(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    return digits.length === 10 ? `52${digits}` : digits;
  }

  function buildWhatsappUrl(sale) {
    const waNumber = normalizeWhatsappNumber(sale.whatsapp);
    const clientName = sale.client ? ` ${sale.client}` : '';
    const message = `¡Hola${clientName}! Muchas gracias por tu preferencia en Total Beauty. Recuerda que puedes pagar tus servicios a quincenas sin tarjeta con Aplazo y visitar nuestra página https://totalbeautysalon.com.mx ✨`;
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  }

  let currentReceiptSale = null;
  let currentReceiptBlob = null;

  function renderCustomerReceiptHtml(sale) {
    const visitNumber = Number(sale.visitNumber) || getVisitsCountForPhone(sale.whatsapp) || 1;
    const prog = getVisitProgressState(visitNumber);
    const wonMilestone = sale.generatedCouponCode
      ? getCouponMilestoneForVisit(visitNumber) || { visits: visitNumber, reward: sale.generatedCouponReward || 'Premio especial', shortTitle: sale.generatedCouponShortTitle || sale.generatedCouponReward || 'Cupón Total Beauty' }
      : null;
    const filledSlots = Math.max(0, Math.min(10, Math.round(prog.ratio * 10)));
    const redeemedMeta = sale.redeemedCouponCode
      ? getCouponRuleMeta({
          code: sale.redeemedCouponCode,
          couponType: sale.couponType,
          reward: sale.redeemedCouponReward,
          shortTitle: sale.redeemedCouponShortTitle,
          discountPercent: sale.couponDiscountPercent,
          targetKind: sale.couponTargetKind,
          visitNumber: sale.redeemedCouponVisitNumber,
        })
      : null;

    const itemsRows = [
      ...sale.items.map(
        (item) => `
          <div class="receipt-item-row">
            <div>
              <div class="receipt-item-name">${item.qty} ${escapeHtml(item.name)}</div>
              
            </div>
            <div class="receipt-item-amount tabular">${formatMoney(item.salePrice * item.qty)}</div>
          </div>
        `
      ),
      ...(sale.redeemedCouponCode && redeemedMeta
        ? [
            redeemedMeta.isPercentDiscount || Number(sale.couponDiscountAmount || 0) > 0
              ? `
          <div class="receipt-item-row">
            <div>
              <div class="receipt-item-name" style="color:var(--success);">Cupón ${escapeHtml(sale.redeemedCouponCode)} (${escapeHtml(redeemedMeta.label)})</div>
              <div class="receipt-item-sub">${escapeHtml(redeemedMeta.sub)}</div>
            </div>
            <div class="receipt-item-amount tabular" style="color:var(--success);">-${formatMoney(sale.couponDiscountAmount || 0)}</div>
          </div>
        `
              : `
          <div class="receipt-item-row">
            <div>
              <div class="receipt-item-name" style="color:var(--success);">1× ${escapeHtml(redeemedMeta.freeTitle)} (Cupón ${escapeHtml(sale.redeemedCouponCode)})</div>
              <div class="receipt-item-sub">${escapeHtml(redeemedMeta.sub)}</div>
            </div>
            <div class="receipt-item-amount tabular" style="color:var(--success);">$0.00</div>
          </div>
        `,
          ]
        : []),
    ].join('');

    const dotsHtml = Array.from({ length: 10 }, (_, idx) => `<span class="visit-dot ${idx < filledSlots ? 'filled' : ''}"></span>`).join('');

    const couponWonHtml = sale.generatedCouponCode && wonMilestone
      ? `
        <div class="receipt-coupon-won">
          <span>¡Felicidades! Completaste ${wonMilestone.visits} visitas</span>
          <strong class="tabular">${escapeHtml(sale.generatedCouponCode)}</strong>
          <p>Presenta este número de cupón en tu próxima visita para recibir: <strong>${escapeHtml(wonMilestone.shortTitle)}</strong>.</p>
        </div>
      `
      : '';

    return `
      <div class="receipt-hero">
        <div class="receipt-logo-wrap">
          <img src="imagenes/logo.png" alt="Total Beauty" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
          <span class="receipt-logo-fallback" style="display:none;">TB</span>
        </div>
        <div class="receipt-kicker"></div>
        <div class="receipt-folio-row tabular">
          <span>Ticket ${formatFolio(sale.folio)}</span>
          <span>·</span>
          <span>${escapeHtml(sale.dateKey)} ${formatTime(sale.timestamp)}</span>
        </div>
      </div>

      <div class="receipt-body">
        <div class="receipt-client-box">
          <div class="receipt-client-field">
            <span>Clienta</span>
            <strong>${escapeHtml(sale.client)}</strong>
          </div>
          <div class="receipt-client-field">
            <span>WhatsApp</span>
            <strong class="tabular">${escapeHtml(sale.whatsapp)}</strong>
          </div>
          <div class="receipt-client-field" style="grid-column: 1 / -1;">
            <span>Método de Pago</span>
            <strong>${escapeHtml(sale.paymentMethod)}</strong>
          </div>
        </div>

        <div class="receipt-items-list">
          ${itemsRows}
        </div>

        <div class="receipt-total-banner">
          <span>Total Pagado:</span>
          <strong class="tabular">${formatMoney(sale.totalSale)}</strong>
        </div>

        <div class="receipt-loyalty-card">
          <div class="receipt-loyalty-top">
            <strong>Visitas registradas: ${visitNumber}</strong>
            <span class="badge badge-station tabular">${escapeHtml(prog.badgeLabel)}</span>
          </div>
          <div class="receipt-visit-dots">${dotsHtml}</div>
          <div class="receipt-loyalty-msg">
            ${
              wonMilestone
                ? `¡Has completado ${wonMilestone.visits} visitas! Tu premio de <strong>${escapeHtml(wonMilestone.shortTitle)}</strong> está listo.`
                : prog.nextMilestone
                  ? `Al completar ${prog.nextMilestone.visits} visitas recibes <strong>${escapeHtml(prog.nextMilestone.shortTitle)}</strong> (te ${prog.remaining === 1 ? 'falta 1 visita' : `faltan ${prog.remaining} visitas`}).`
                  : '¡Gracias por ser clienta VIP de Total Beauty!'
            }
          </div>
        </div>

        ${couponWonHtml}

        <div class="aplazo-promo-card">
          <div class="aplazo-logo-badge" aria-label="Aplazo">
            <img src="imagenes/aplazo.png" alt="Aplazo" class="aplazo-img-logo" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-block';" />
            <span style="display:none; font-weight:800; font-size:14px; color:#53e2b8;">aplazo</span>
          </div>
          <div class="aplazo-promo-text">
            <strong>¡Paga con Aplazo en tu próximo servicio!</strong>  <br>
            <p>Divide tu compra en quincenas sin tarjeta de crédito de forma rápida y sencilla.</p>
          </div>
        </div>

        <div class="receipt-footer-note">
          ¡Gracias por tu preferencia! Paga a quincenas con Aplazo y visita totalbeautysalon.com.mx
        </div>
      </div>
    `;
  }

  function loadLogoImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve(null), 1200);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  }

  function drawTicketHeroLogo(ctx, cx, heroH, logoImg, kicker, subLine) {
    const heroGrad = ctx.createLinearGradient(0, 0, cx * 2, heroH);
    heroGrad.addColorStop(0, '#17131a');
    heroGrad.addColorStop(1, '#261e2b');
    ctx.fillStyle = heroGrad;
    ctx.fillRect(0, 0, cx * 2, heroH);

    ctx.fillStyle = '#b8864b';
    ctx.fillRect(0, heroH - 3, cx * 2, 3);

    if (logoImg) {
      const maxLogo = 114;
      const ratio = Math.min(maxLogo / logoImg.width, maxLogo / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, cx - dw / 2, 12 + (maxLogo - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#b8864b';
      ctx.font = '700 28px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Total Beauty', cx, 68);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#b8864b';
    ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(kicker, cx, 144);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '500 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(subLine, cx, 165);
  }

  function drawAplazoPromoBox(ctx, padX, y, contentW, aplazoBoxH, aplazoImg, headline) {
    const aplazoGrad = ctx.createLinearGradient(padX, y, padX + contentW, y + aplazoBoxH);
    aplazoGrad.addColorStop(0, '#101d1b');
    aplazoGrad.addColorStop(1, '#172a27');
    drawRoundedRect(ctx, padX, y, contentW, aplazoBoxH, 12);
    ctx.fillStyle = aplazoGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(83, 226, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const logoBoxW = 104;
    const logoBoxH = 34;
    const logoX = padX + 12;
    const logoY = y + (aplazoBoxH - logoBoxH) / 2;

    if (aplazoImg) {
      const ratio = Math.min(logoBoxW / aplazoImg.width, logoBoxH / aplazoImg.height);
      const dw = aplazoImg.width * ratio;
      const dh = aplazoImg.height * ratio;
      ctx.drawImage(aplazoImg, logoX + (logoBoxW - dw) / 2, logoY + (logoBoxH - dh) / 2, dw, dh);
    } else {
      drawRoundedRect(ctx, logoX, logoY, logoBoxW, logoBoxH, 17);
      ctx.fillStyle = '#40d0eb';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#101d1b';
      ctx.font = '800 15px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText('aplazo', logoX + logoBoxW / 2, logoY + 22);
    }

    const textX = padX + 128;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#53e2b8';
    ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(headline, textX, y + 29);

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '400 10.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('Divide tu compra en quincenas sin tarjeta', textX, y + 46);
    ctx.fillText('de crédito de forma rápida y sencilla.', textX, y + 60);
  }

  function buildTicketCanvas(sale, logoImg, aplazoImg) {
    const width = 460;
    const scale = 2;
    const padX = 24;
    const contentW = width - padX * 2;

    const visitNumber = Number(sale.visitNumber) || getVisitsCountForPhone(sale.whatsapp) || 1;
    const prog = getVisitProgressState(visitNumber);
    const wonMilestone = sale.generatedCouponCode
      ? getCouponMilestoneForVisit(visitNumber) || { visits: visitNumber, reward: sale.generatedCouponReward || 'Premio especial', shortTitle: sale.generatedCouponShortTitle || sale.generatedCouponReward || 'Cupón Total Beauty' }
      : null;
    const filledSlots = Math.max(0, Math.min(10, Math.round(prog.ratio * 10)));
    const redeemedMeta = sale.redeemedCouponCode
      ? getCouponRuleMeta({
          code: sale.redeemedCouponCode,
          couponType: sale.couponType,
          reward: sale.redeemedCouponReward,
          shortTitle: sale.redeemedCouponShortTitle,
          discountPercent: sale.couponDiscountPercent,
          targetKind: sale.couponTargetKind,
          visitNumber: sale.redeemedCouponVisitNumber,
        })
      : null;

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    mCtx.font = '600 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';

    const displayItems = [
      ...sale.items.map((item) => ({
        title: `${item.qty}× ${item.name}`,
        sub: `${item.stationName} · ${formatMoney(item.salePrice)} c/u`,
        amount: formatMoney(item.salePrice * item.qty),
        isReward: false,
      })),
      ...(sale.redeemedCouponCode && redeemedMeta
        ? [
            redeemedMeta.isPercentDiscount || Number(sale.couponDiscountAmount || 0) > 0
              ? {
                  title: `Cupón ${sale.redeemedCouponCode} · ${redeemedMeta.label}`,
                  sub: redeemedMeta.sub,
                  amount: `-${formatMoney(sale.couponDiscountAmount || 0)}`,
                  isReward: true,
                }
              : {
                  title: `1× ${redeemedMeta.freeTitle} (Cupón ${sale.redeemedCouponCode})`,
                  sub: redeemedMeta.sub,
                  amount: '$0.00',
                  isReward: true,
                },
          ]
        : []),
    ];

    const itemLayouts = displayItems.map((entry) => {
      const titleLines = wrapCanvasText(mCtx, entry.title, contentW - 105);
      const rowHeight = Math.max(40, titleLines.length * 17 + 22);
      return { entry, titleLines, rowHeight };
    });

    const itemsTotalH = itemLayouts.reduce((sum, l) => sum + l.rowHeight + 8, 0);
    const heroH = 182;
    const clientBoxH = 104;
    const totalBoxH = 56;
    const loyaltyBoxH = 82;
    const couponWonBoxH = sale.generatedCouponCode ? 92 : 0;
    const couponGap = sale.generatedCouponCode ? 12 : 0;
    const aplazoBoxH = 74;
    const footerH = 44;
    const totalHeight =
      heroH +
      20 +
      clientBoxH +
      16 +
      itemsTotalH +
      12 +
      totalBoxH +
      12 +
      loyaltyBoxH +
      couponGap +
      couponWonBoxH +
      12 +
      aplazoBoxH +
      14 +
      footerH +
      18;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, totalHeight);

    const cx = width / 2;
    drawTicketHeroLogo(
      ctx,
      cx,
      heroH,
      logoImg,
      'COMPROBANTE DE COMPRA',
      `Ticket ${formatFolio(sale.folio)}   ·   ${sale.dateKey} ${formatTime(sale.timestamp)}`
    );

    // Client box
    let y = heroH + 20;
    drawRoundedRect(ctx, padX, y, contentW, clientBoxH, 10);
    ctx.fillStyle = '#fbf9f6';
    ctx.fill();
    ctx.strokeStyle = '#ebe4db';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8c8291';
    ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('CLIENTA', padX + 14, y + 22);
    ctx.fillText('WHATSAPP', padX + contentW / 2 + 6, y + 22);
    ctx.fillText('MÉTODO DE PAGO', padX + 14, y + 66);

    ctx.fillStyle = '#1a161d';
    ctx.font = '600 13px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(String(sale.client || '').slice(0, 24), padX + 14, y + 40);
    ctx.fillText(String(sale.whatsapp || '').slice(0, 20), padX + contentW / 2 + 6, y + 40);
    ctx.fillText(String(sale.paymentMethod || ''), padX + 14, y + 84);

    // Items list (Sale price ONLY)
    y += clientBoxH + 18;
    itemLayouts.forEach(({ entry, titleLines, rowHeight }, index) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = entry.isReward ? '#247a53' : '#1a161d';
      ctx.font = '600 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      titleLines.forEach((line, li) => {
        ctx.fillText(line, padX, y + 14 + li * 17);
      });

      const subY = y + 14 + (titleLines.length - 1) * 17 + 16;
      ctx.fillStyle = '#5e5563';
      ctx.font = '400 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(entry.sub, padX, subY);

      ctx.textAlign = 'right';
      ctx.fillStyle = entry.isReward ? '#247a53' : '#1a161d';
      ctx.font = '700 14px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(entry.amount, width - padX, y + 16);

      if (index < itemLayouts.length - 1) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#e5ddd3';
        ctx.beginPath();
        ctx.moveTo(padX, y + rowHeight);
        ctx.lineTo(width - padX, y + rowHeight);
        ctx.stroke();
        ctx.restore();
      }
      y += rowHeight + 8;
    });

    // Total Sale Banner
    y += 6;
    const totalGrad = ctx.createLinearGradient(padX, y, width - padX, y + totalBoxH);
    totalGrad.addColorStop(0, '#fbf7f1');
    totalGrad.addColorStop(1, '#f5ecdf');
    drawRoundedRect(ctx, padX, y, contentW, totalBoxH, 12);
    ctx.fillStyle = totalGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(184, 134, 75, 0.4)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5e5563';
    ctx.font = '700 12.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('TOTAL PAGADO', padX + 16, y + 33);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#a1723b';
    ctx.font = '700 22px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(formatMoney(sale.totalSale), width - padX - 16, y + 36);

    // Loyalty Visits Card
    y += totalBoxH + 12;
    drawRoundedRect(ctx, padX, y, contentW, loyaltyBoxH, 12);
    ctx.fillStyle = '#faf6ef';
    ctx.fill();
    ctx.strokeStyle = '#e4d6c1';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1a161d';
    ctx.font = '700 12.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`Visitas registradas: ${visitNumber}`, padX + 14, y + 22);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8a5e2b';
    ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(prog.badgeLabel, width - padX - 14, y + 22);

    // 10-slot progress bar
    const barGap = 4;
    const barTotalW = contentW - 28;
    const slotW = (barTotalW - barGap * 9) / 10;
    for (let i = 0; i < 10; i += 1) {
      const sx = padX + 14 + i * (slotW + barGap);
      drawRoundedRect(ctx, sx, y + 32, slotW, 8, 4);
      ctx.fillStyle = i < filledSlots ? '#b8864b' : '#e6ddd0';
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5e5563';
    ctx.font = '500 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    const loyaltyLine = wonMilestone
      ? `¡Completaste ${wonMilestone.visits} visitas! ${wonMilestone.shortTitle}.`
      : prog.nextMilestone
        ? `${prog.nextMilestone.visits} visitas: ${prog.nextMilestone.shortTitle} (faltan ${prog.remaining}).`
        : '¡Clienta VIP de Total Beauty! Gracias por tu lealtad.';
    ctx.fillText(loyaltyLine, padX + 14, y + 61);

    y += loyaltyBoxH;

    // Generated Coupon Box (when reaching milestone 10, 17, 28, or 35 visits)
    if (sale.generatedCouponCode && wonMilestone) {
      y += 12;
      const cGrad = ctx.createLinearGradient(padX, y, width - padX, y + couponWonBoxH);
      cGrad.addColorStop(0, '#1b151e');
      cGrad.addColorStop(1, '#2a2030');
      drawRoundedRect(ctx, padX, y, contentW, couponWonBoxH, 12);
      ctx.fillStyle = cGrad;
      ctx.fill();
      ctx.strokeStyle = '#c89b54';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#e4bc7d';
      ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(`¡FELICIDADES! ${wonMilestone.shortTitle.toUpperCase()}`, cx, y + 24);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 21px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(sale.generatedCouponCode, cx, y + 52);

      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '400 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText('Preséntalo en tu próxima visita para canjear tu premio.', cx, y + 74);

      y += couponWonBoxH;
    }

    // Aplazo Promo Card
    y += 12;
    drawAplazoPromoBox(ctx, padX, y, contentW, aplazoBoxH, aplazoImg, '¡Paga con Aplazo en tu próximo servicio!');

    // Footer note
    y += aplazoBoxH + 22;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5e5563';
    ctx.font = '500 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('¡Gracias por tu preferencia! Paga a quincenas con Aplazo', cx, y);
    ctx.fillText('y visita nuestra página totalbeautysalon.com.mx', cx, y + 16);

    return canvas;
  }

  function canvasToBlobAsync(canvas) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('No se pudo generar la imagen'));
        }, 'image/png');
      } catch (err) {
        reject(err);
      }
    });
  }

  let currentReceiptKind = 'sale'; // 'sale' | 'apartado'

  async function loadReceiptCanvasAssets() {
    const assets = window.TB_ASSETS || {};
    const isFileProtocol = window.location.protocol === 'file:';

    if (isFileProtocol && assets.logo && assets.aplazo) {
      return Promise.all([loadLogoImage(assets.logo), loadLogoImage(assets.aplazo)]);
    }

    const [fileLogo, fileAplazo] = await Promise.all([
      loadLogoImage('imagenes/logo.png'),
      loadLogoImage('imagenes/aplazo.png'),
    ]);

    const logoImg = fileLogo || (assets.logo ? await loadLogoImage(assets.logo) : null);
    const aplazoImg = fileAplazo || (assets.aplazo ? await loadLogoImage(assets.aplazo) : null);
    return [logoImg, aplazoImg];
  }

  async function renderTicketToCanvasBlob(sale) {
    const [logoImg, aplazoImg] = await loadReceiptCanvasAssets();
    try {
      const canvas = buildTicketCanvas(sale, logoImg, aplazoImg);
      return await canvasToBlobAsync(canvas);
    } catch {
      const assets = window.TB_ASSETS || {};
      const [safeLogo, safeAplazo] = await Promise.all([
        assets.logo ? loadLogoImage(assets.logo) : Promise.resolve(null),
        assets.aplazo ? loadLogoImage(assets.aplazo) : Promise.resolve(null),
      ]);
      try {
        const safeCanvas = buildTicketCanvas(sale, safeLogo, safeAplazo);
        return await canvasToBlobAsync(safeCanvas);
      } catch {
        const cleanCanvas = buildTicketCanvas(sale, null, null);
        return await canvasToBlobAsync(cleanCanvas);
      }
    }
  }

  async function renderApartadoToCanvasBlob(apartado) {
    const [logoImg, aplazoImg] = await loadReceiptCanvasAssets();
    try {
      const canvas = buildApartadoCanvas(apartado, logoImg, aplazoImg);
      return await canvasToBlobAsync(canvas);
    } catch {
      const assets = window.TB_ASSETS || {};
      const [safeLogo, safeAplazo] = await Promise.all([
        assets.logo ? loadLogoImage(assets.logo) : Promise.resolve(null),
        assets.aplazo ? loadLogoImage(assets.aplazo) : Promise.resolve(null),
      ]);
      try {
        const safeCanvas = buildApartadoCanvas(apartado, safeLogo, safeAplazo);
        return await canvasToBlobAsync(safeCanvas);
      } catch {
        const cleanCanvas = buildApartadoCanvas(apartado, null, null);
        return await canvasToBlobAsync(cleanCanvas);
      }
    }
  }

  async function getCurrentReceiptBlob() {
    if (currentReceiptBlob) return currentReceiptBlob;
    if (!currentReceiptSale) return null;
    currentReceiptBlob =
      currentReceiptKind === 'apartado'
        ? await renderApartadoToCanvasBlob(currentReceiptSale)
        : await renderTicketToCanvasBlob(currentReceiptSale);
    return currentReceiptBlob;
  }

  async function copyBlobToClipboard(blob) {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'denied' };
    }
  }

  function openReceiptModal(sale) {
    currentReceiptKind = 'sale';
    currentReceiptSale = sale;
    currentReceiptBlob = null;
    document.getElementById('ticket-capture-area').innerHTML = renderCustomerReceiptHtml(sale);
    const calLinks = document.getElementById('receipt-calendar-links');
    calLinks.style.display = 'none';
    calLinks.innerHTML = '';
    const statusEl = document.getElementById('receipt-clipboard-status');
    statusEl.className = 'receipt-status-pill';
    statusEl.textContent = 'Generando captura del ticket...';
    document.getElementById('receipt-modal').classList.add('open');
  }

  function openApartadoReceiptModal(apartado) {
    currentReceiptKind = 'apartado';
    currentReceiptSale = apartado;
    currentReceiptBlob = null;
    document.getElementById('ticket-capture-area').innerHTML = renderApartadoReceiptHtml(apartado);

    const calLinks = document.getElementById('receipt-calendar-links');
    const sorted = [...apartado.items].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const uniqueSlots = new Set(sorted.map((i) => `${i.date} ${i.time}`));

    const linksHtml = [
      `<a class="btn btn-secondary btn-sm" href="${escapeHtml(buildInternalCalendarUrl(apartado))}">📅 Ver o Reagendar en Agenda Total Beauty</a>`,
      `<a class="btn btn-secondary btn-sm" href="https://wa.me/?text=${encodeURIComponent(buildApartadoBlockMessage(apartado))}" target="_blank" rel="noopener">📲 Enviar Bloque Apartado WA</a>`,
      ...(uniqueSlots.size > 1
        ? sorted.map(
            (item) =>
              `<a class="btn btn-secondary btn-sm" href="${escapeHtml(buildInternalCalendarUrl(apartado, item))}">📅 ${escapeHtml(item.name)} (${escapeHtml(item.date)} ${escapeHtml(item.time)})</a>`
          )
        : []),
    ].join('');

    calLinks.innerHTML = linksHtml;
    calLinks.style.display = 'flex';

    const statusEl = document.getElementById('receipt-clipboard-status');
    statusEl.className = 'receipt-status-pill';
    statusEl.textContent = 'Generando captura del ticket de cita...';
    document.getElementById('receipt-modal').classList.add('open');
  }

  function closeReceiptModal() {
    document.getElementById('receipt-modal').classList.remove('open');
  }

  function updateGiftCardStatusBox(codeInputId, statusElId, requiredAmount) {
    const input = document.getElementById(codeInputId);
    const statusEl = document.getElementById(statusElId);
    if (!input || !statusEl) return;

    const clean = String(input.value || '').replace(/\D/g, '');
    if (!clean) {
      statusEl.style.color = 'var(--text-secondary)';
      statusEl.textContent = 'Ingresa los 12 dígitos de la tarjeta para validar su saldo.';
      return;
    }
    if (clean.length < 12) {
      statusEl.style.color = 'var(--text-secondary)';
      statusEl.textContent = `Faltan ${12 - clean.length} dígito(s) (${clean.length}/12).`;
      return;
    }

    const GC = window.TBGiftCards;
    const card = GC && typeof GC.findByCode === 'function' ? GC.findByCode(clean) : null;
    if (!card) {
      statusEl.style.color = 'var(--danger, #b91c1c)';
      statusEl.textContent = 'No existe ninguna Tarjeta Digital con ese código de 12 dígitos.';
      return;
    }

    const bal = Number(card.balance || 0);
    const req = Number(requiredAmount || 0);
    const holder = card.recipientName || card.buyerName || 'Clienta Total Beauty';
    if (bal <= 0) {
      statusEl.style.color = 'var(--danger, #b91c1c)';
      statusEl.textContent = `Tarjeta de ${holder} sin saldo disponible ($0.00).`;
      return;
    }
    if (req > 0 && bal < req - 0.001) {
      statusEl.style.color = 'var(--danger, #b91c1c)';
      statusEl.textContent = `Saldo insuficiente (${formatMoney(bal)}) para cubrir ${formatMoney(req)}. Titular: ${holder}.`;
      return;
    }

    statusEl.style.color = '#15803d';
    statusEl.textContent = `✓ Saldo disponible: ${formatMoney(bal)} · Titular: ${holder}.`;
  }

  function syncTicketGiftCardBox() {
    const payEl = document.getElementById('sale-payment');
    const boxEl = document.getElementById('sale-giftcard-box');
    if (!payEl || !boxEl) return;
    const isGc = payEl.value === 'Tarjeta Digital de Regalo';
    boxEl.style.display = isGc ? 'block' : 'none';
    if (isGc) {
      const { totalSale } = getTicketTotals();
      updateGiftCardStatusBox('sale-giftcard-code', 'sale-giftcard-status', totalSale);
    }
  }

  function syncApartadoGiftCardBox() {
    const methodEl = document.getElementById('apt-deposit-method');
    const boxEl = document.getElementById('apt-giftcard-box');
    if (!methodEl || !boxEl) return;
    const isGc = methodEl.value === 'Tarjeta Digital de Regalo';
    boxEl.style.display = isGc ? 'block' : 'none';
    if (isGc) {
      const dep = Number((document.getElementById('apt-deposit-input') && document.getElementById('apt-deposit-input').value) || 0);
      updateGiftCardStatusBox('apt-giftcard-code', 'apt-giftcard-status', dep);
    }
  }

  async function completeSale() {
    if (!isCashRegisterOpen()) {
      syncCashRegisterLockUi();
      return;
    }
    if (state.cart.length === 0 && !state.appliedCoupon) return;

    const clientInput = document.getElementById('sale-client');
    const whatsappInput = document.getElementById('sale-whatsapp');
    const paymentSelect = document.getElementById('sale-payment');

    const clientName = clientInput.value.trim();
    const rawWhatsapp = whatsappInput.value.trim();
    const normalizedWa = normalizeWhatsappNumber(rawWhatsapp);

    if (!clientName) {
      showToast('Ingresa el nombre de la clienta (solo el nombre).', 'error');
      setTicketStep(2);
      clientInput.focus();
      return;
    }

    if (!normalizedWa) {
      showToast('Ingresa un número de WhatsApp válido (mínimo 10 dígitos).', 'error');
      setTicketStep(2);
      whatsappInput.focus();
      return;
    }

    const performerCheck = validateStep2Performers();
    if (!performerCheck.ok) {
      showToast(performerCheck.message, 'error');
      setTicketStep(2);
      const el = document.querySelector(performerCheck.selector);
      if (el) el.focus();
      return;
    }

    const hasValidRetoqueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(state.retoqueDate || ''));
    if (state.retoqueChoice !== 'no' && !(state.retoqueChoice === 'si' && hasValidRetoqueDate)) {
      showToast('Debes responder si la clienta necesita retoque (y elegir fecha si aplica) antes de confirmar.', 'error');
      setTicketStep(3);
      syncStep3RetoqueUi();
      const cardEl = document.getElementById('step3-retoque-card');
      if (cardEl) cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const appliedRule = getCouponRuleMeta(state.appliedCoupon);
    if (appliedRule && appliedRule.isPercentDiscount && !state.cart.some(appliedRule.matcher)) {
      showToast(appliedRule.emptyHint, 'error', 4500);
      setTicketStep(1);
      return;
    }

    const now = new Date();
    const dateKey = getLocalDateKey(now);
    const { subtotalSale, couponDiscount, totalSale } = getTicketTotals();
    const totalSalon = state.cart.reduce((sum, item) => sum + item.salonPrice * item.qty, 0);
    const chosenPaymentMethod = paymentSelect.value || 'Efectivo';

    let giftCardRedeemRes = null;
    if (chosenPaymentMethod === 'Tarjeta Digital de Regalo') {
      const gcInput = document.getElementById('sale-giftcard-code');
      const gcCodeRaw = gcInput ? gcInput.value : '';
      const GC = window.TBGiftCards;
      if (!GC || typeof GC.redeem !== 'function') {
        showToast('Módulo de Tarjetas Digitales no disponible.', 'error');
        return;
      }
      giftCardRedeemRes = GC.redeem({
        code: gcCodeRaw,
        amount: totalSale,
        reference: `Servicio Ticket ${formatFolio(state.nextFolio)} · ${clientName}`,
        userObj: activeUser,
      });
      if (!giftCardRedeemRes.ok) {
        showToast(giftCardRedeemRes.error || 'No se pudo aplicar la Tarjeta Digital.', 'error', 4500);
        setTicketStep(2);
        syncTicketGiftCardBox();
        if (gcInput) gcInput.focus();
        return;
      }
    }

    // Count total visits by this phone number (including current sale)
    const visitNumber = getVisitsCountForPhone(rawWhatsapp) + 1;

    // Redeem coupon if applied in Step 1
    let redeemedCouponCode = null;
    let redeemedCouponType = null;
    let redeemedCouponReward = null;
    let redeemedCouponShortTitle = null;
    let couponDiscountPercent = null;
    let couponTargetKind = null;
    let redeemedCouponVisitNumber = null;
    if (state.appliedCoupon) {
      state.coupons = loadJson(STORAGE_KEYS.coupons, []);
      const targetCoupon = state.coupons.find((c) => c.code === state.appliedCoupon.code && !c.used);
      if (targetCoupon) {
        targetCoupon.used = true;
        targetCoupon.usedAt = now.toISOString();
        targetCoupon.usedDateKey = dateKey;
        targetCoupon.usedByName = clientName;
        redeemedCouponCode = targetCoupon.code;
        redeemedCouponType = targetCoupon.couponType || null;
        redeemedCouponReward = targetCoupon.reward || null;
        redeemedCouponShortTitle = targetCoupon.shortTitle || null;
        couponDiscountPercent = targetCoupon.discountPercent || null;
        couponTargetKind = targetCoupon.targetKind || null;
        redeemedCouponVisitNumber = targetCoupon.visitNumber || null;
      }
    }

    // Generate milestone coupon on exact visits: 10, 17, 28, 35
    const generatedCoupon = generateMilestoneCouponForVisit(visitNumber, normalizedWa, clientName, dateKey, now);
    const generatedCouponCode = generatedCoupon ? generatedCoupon.code : null;

    const needsRetoque = state.retoqueChoice === 'si';
    const retoqueDateKey = needsRetoque ? state.retoqueDate : '';

    const newSale = {
      id: generateId('sale'),
      folio: state.nextFolio,
      timestamp: now.toISOString(),
      dateKey,
      client: clientName,
      whatsapp: rawWhatsapp,
      paymentMethod: chosenPaymentMethod,
      giftCardCode: giftCardRedeemRes ? giftCardRedeemRes.card.code : null,
      giftCardBalanceAfter: giftCardRedeemRes ? giftCardRedeemRes.balanceAfter : null,
      items: state.cart.map((item) => ({ ...item })),
      subtotalBeforeCoupon: subtotalSale,
      couponDiscountAmount: redeemedCouponCode ? couponDiscount : 0,
      couponType: redeemedCouponType,
      redeemedCouponReward,
      redeemedCouponShortTitle,
      couponDiscountPercent,
      couponTargetKind,
      redeemedCouponVisitNumber,
      totalSale,
      totalSalon,
      visitNumber,
      redeemedCouponCode,
      couponPerformedByUserId: redeemedCouponCode ? state.couponPerformedByUserId : '',
      couponPerformedByUsername: redeemedCouponCode ? state.couponPerformedByUsername : '',
      couponPerformedByName: redeemedCouponCode ? state.couponPerformedByName : '',
      generatedCouponCode,
      generatedCouponReward: generatedCoupon ? generatedCoupon.reward : null,
      generatedCouponShortTitle: generatedCoupon ? generatedCoupon.shortTitle : null,
      needsRetoque,
      retoqueDateKey,
    };

    if (needsRetoque && retoqueDateKey) {
      const servicesList = newSale.items.map((item) => ({
        name: item.name,
        qty: item.qty,
        performedByName: item.performedByName || '',
      }));
      state.retoques.unshift({
        id: generateId('ret'),
        saleId: newSale.id,
        folio: newSale.folio,
        clientName,
        whatsapp: rawWhatsapp,
        whatsappNormalized: normalizedWa,
        services: servicesList,
        servicesText: servicesList.map((i) => `${i.qty > 1 ? `${i.qty}× ` : ''}${i.name}`).join(', '),
        visitDateKey: dateKey,
        retoqueDateKey,
        status: 'pending', // 'pending' | 'scheduled' | 'blacklisted'
        whatsappSentCount: 0,
        lastWhatsappSentAt: null,
        scheduledAt: null,
        scheduledBy: '',
        blacklistedAt: null,
        blacklistReason: '',
        blacklistedBy: '',
        createdAt: now.toISOString(),
        createdBy: activeUser.name || activeUser.username,
      });
    }

    state.sales.unshift(newSale);
    state.nextFolio += 1;
    state.cart = [];
    state.appliedCoupon = null;
    state.couponPerformedByUserId = '';
    state.couponPerformedByUsername = '';
    state.couponPerformedByName = '';
    state.retoqueChoice = '';
    state.retoqueDate = '';
    clientInput.value = '';
    whatsappInput.value = '';
    document.getElementById('coupon-code-input').value = '';
    const saleGcInput = document.getElementById('sale-giftcard-code');
    if (saleGcInput) saleGcInput.value = '';
    syncTicketGiftCardBox();
    const retoqueDateEl = document.getElementById('sale-retoque-date');
    if (retoqueDateEl) retoqueDateEl.value = '';
    renderCouponFeedback(null, '');
    syncStep3RetoqueUi();
    saveState();
    if (window.TBPageState) window.TBPageState.saveAllInputs();

    updateSidebarStats();
    renderTicket();
    setTicketStep(1);
    openReceiptModal(newSale);
    showToast(`Venta ${formatFolio(newSale.folio)} registrada por ${formatMoney(newSale.totalSale)}`, 'success');

    // Capture ONLY the ticket as PNG & copy to clipboard BEFORE opening WhatsApp
    const statusEl = document.getElementById('receipt-clipboard-status');
    try {
      const blob = await renderTicketToCanvasBlob(newSale);
      currentReceiptBlob = blob;
      const copyRes = await copyBlobToClipboard(blob);
      if (copyRes.ok) {
        statusEl.className = 'receipt-status-pill';
        statusEl.textContent = '✓ Captura del ticket copiada. En WhatsApp solo presiona Ctrl+V (Pegar) y envía.';
      } else {
        statusEl.className = 'receipt-status-pill warning';
        statusEl.textContent = 'No se pudo copiar automáticamente al portapapeles. Usa "Copiar Imagen" o "Descargar PNG".';
      }
    } catch {
      statusEl.className = 'receipt-status-pill warning';
      statusEl.textContent = 'No se pudo generar la captura automática.';
    }

    // Open direct WhatsApp chat with thank-you + AI scheduling text
    const waUrl = buildWhatsappUrl(newSale);
    const waWin = window.open(waUrl, '_blank', 'noopener');
    if (!waWin) {
      showToast('El navegador bloqueó la ventana de WhatsApp. Haz clic en "Abrir WhatsApp" en el ticket.', 'info');
    }
  }

  // =========================================================================
  // TAB 2: APARTADOS Y CITAS (Agenda Total Beauty + Abonos + Venta del Día)
  // =========================================================================

  function formatApartadoFolio(folio) {
    return `APT-${String(folio).padStart(4, '0')}`;
  }

  function buildInternalCalendarUrl(apartado, specificItem = null) {
    const sorted = [...(apartado.items || [])].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const first = specificItem || sorted[0];
    const params = new URLSearchParams();
    if (first && first.date) params.set('date', first.date);
    if (apartado && apartado.folio != null) params.set('folio', String(apartado.folio));
    const q = params.toString();
    return q ? `calendario.html?${q}` : 'calendario.html';
  }

  function buildApartadoWhatsappUrl(apartado) {
    const waNumber = normalizeWhatsappNumber(apartado.phone);
    const sorted = [...apartado.items].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const first = sorted[0];
    const fechaTexto = first ? formatReadableDate(first.date) : 'la fecha acordada';
    const horaTexto = first ? first.time : '';
    const serviciosDetalle = sorted
      .map((i) => `${i.name} (${i.date} a las ${i.time})`)
      .join(', ');

    const message = `¡Hola ${apartado.client}! Tu cita en Total Beauty se agendó para el día ${fechaTexto}${horaTexto ? ` a las ${horaTexto}` : ''} (${serviciosDetalle}). Tu anticipo fue de ${formatMoney(apartado.paidTotal)} y resta por pagar ${formatMoney(apartado.remaining)} el día de tu cita. Te compartimos tu ticket.`;
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  }

  function renderApartadoReceiptHtml(apartado) {
    const sorted = [...apartado.items].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const itemsHtml = sorted
      .map(
        (item) => `
          <div class="receipt-item-row">
            <div>
              <div class="receipt-item-name">${escapeHtml(item.name)}</div>
              <div class="receipt-item-sub">${escapeHtml(item.stationName)} · Día: <strong>${escapeHtml(item.date)}</strong> · Hora: <strong>${escapeHtml(item.time)}</strong></div>
            </div>
            <div class="receipt-item-amount tabular">${formatMoney(item.salePrice)}</div>
          </div>
        `
      )
      .join('');

    return `
      <div class="receipt-hero">
        <div class="receipt-logo-wrap">
          <img src="imagenes/logo.png" alt="Total Beauty" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
          <span class="receipt-logo-fallback" style="display:none;">TB</span>
        </div>
        <div class="receipt-kicker">Cita Agendada Exitosamente</div>
        <div class="receipt-folio-row tabular">
          <span>Apartado ${formatApartadoFolio(apartado.folio)}</span>
          <span>·</span>
          <span>${escapeHtml(apartado.createdDateKey)}</span>
        </div>
      </div>

      <div class="receipt-body">
        <div class="receipt-client-box">
          <div class="receipt-client-field">
            <span>Clienta</span>
            <strong>${escapeHtml(apartado.client)}</strong>
          </div>
          <div class="receipt-client-field">
            <span>Teléfono</span>
            <strong class="tabular">${escapeHtml(apartado.phone)}</strong>
          </div>
          ${
            apartado.specialistName
              ? `<div class="receipt-client-field">
            <span>Especialista</span>
            <strong>${escapeHtml(apartado.specialistName)}</strong>
          </div>`
              : ''
          }
          <div class="receipt-client-field" ${apartado.specialistName ? '' : 'style="grid-column: 1 / -1;"'}>
            <span>Estado de Cita</span>
            <strong style="color: var(--success);">Confirmada y Agendada</strong>
          </div>
        </div>

        <div class="receipt-items-list">
          ${itemsHtml}
        </div>

        <div class="ticket-summary">
          <div class="summary-row">
            <span>Total de Servicios</span>
            <strong class="tabular">${formatMoney(apartado.totalSale)}</strong>
          </div>
          <div class="summary-row">
            <span>Anticipo / Abonado</span>
            <strong class="tabular" style="color: var(--success);">${formatMoney(apartado.paidTotal)}</strong>
          </div>
        </div>

        <div class="receipt-total-banner">
          <span>Resta el día de tu cita</span>
          <strong class="tabular">${formatMoney(apartado.remaining)}</strong>
        </div>

        <div class="receipt-arrival-alert" style="margin:12px 0 10px; padding:11px 13px; border-radius:11px; background:#fffbeb; border:2px solid #d97706; color:#78350f; text-align:center;">
          <div style="font-size:11.5px; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; color:#b45309; margin-bottom:3px;">
            📌 Importante · Control de Asistencia
          </div>
          <div style="font-size:12.5px; font-weight:700; line-height:1.35;">
            Al llegar, pide en recepción marcar tu llegada al salón para el servicio.
          </div>
        </div>

        <div class="receipt-penalty-policy" style="margin:0 0 12px; padding:11px 13px; border-radius:11px; background:#faf6f5; border:1.5px solid #e7d7d9; color:#3f3542; font-size:11px; line-height:1.45;">
          <div style="font-size:11px; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; color:#881337; margin-bottom:6px;">
            Políticas de Puntualidad, Reagendas y Cancelación
          </div>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span>• Retraso de 1 a 10 min:</span><strong>Sin penalización</strong></div>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span>• Retraso de 11 a 15 min:</span><strong>15% del total del servicio</strong></div>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span>• Retraso mayor a 15 min:</span><strong>Reagenda con 17% del total</strong></div>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span>• Reagendar +24 h previas (1ª vez):</span><strong>Sin penalización</strong></div>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span>• Reagendar 2ª ocasión o más:</span><strong>20% del total del servicio</strong></div>
          <div style="display:flex; justify-content:space-between; gap:8px;"><span>• Cancelar mismo día o no acudir:</span><strong style="color:#9f1239;">Retención 100% del apartado</strong></div>
        </div>

        <div class="aplazo-promo-card">
          <div class="aplazo-logo-badge" aria-label="Aplazo">
            <img src="imagenes/aplazo.png" alt="Aplazo" class="aplazo-img-logo" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-block';" />
            <span style="display:none; font-weight:800; font-size:14px; color:#53e2b8;">aplazo</span>
          </div>
          <div class="aplazo-promo-text">
            <strong>¡Liquida con Aplazo el día de tu cita!</strong>
            <p>Divide tu pago en quincenas sin tarjeta de crédito de forma rápida y sencilla.</p>
          </div>
        </div>

        <div class="receipt-footer-note">
          ¡Te esperamos en Total Beauty! Cualquier cambio escríbenos por WhatsApp.
        </div>
      </div>
    `;
  }

  function buildApartadoCanvas(apartado, logoImg, aplazoImg) {
    const width = 460;
    const scale = 2;
    const padX = 24;
    const contentW = width - padX * 2;
    const sorted = [...apartado.items].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    mCtx.font = '600 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';

    const itemLayouts = sorted.map((item) => {
      const titleLines = wrapCanvasText(mCtx, item.name, contentW - 105);
      const rowHeight = Math.max(42, titleLines.length * 17 + 24);
      return { item, titleLines, rowHeight };
    });

    const itemsTotalH = itemLayouts.reduce((sum, l) => sum + l.rowHeight + 8, 0);
    const heroH = 182;
    const clientBoxH = 104;
    const summaryBoxH = 62;
    const remainingBoxH = 56;
    const arrivalNoticeBoxH = 64;
    const policyBoxH = 148;
    const aplazoBoxH = 74;
    const footerH = 40;
    const totalHeight =
      heroH +
      20 +
      clientBoxH +
      16 +
      itemsTotalH +
      12 +
      summaryBoxH +
      10 +
      remainingBoxH +
      12 +
      arrivalNoticeBoxH +
      10 +
      policyBoxH +
      12 +
      aplazoBoxH +
      14 +
      footerH +
      18;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, totalHeight);

    const cx = width / 2;
    drawTicketHeroLogo(
      ctx,
      cx,
      heroH,
      logoImg,
      'CITA AGENDADA EXITOSAMENTE',
      `Apartado ${formatApartadoFolio(apartado.folio)}   ·   ${apartado.createdDateKey}`
    );

    let y = heroH + 20;
    drawRoundedRect(ctx, padX, y, contentW, clientBoxH, 10);
    ctx.fillStyle = '#fbf9f6';
    ctx.fill();
    ctx.strokeStyle = '#ebe4db';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8c8291';
    ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('CLIENTA', padX + 14, y + 22);
    ctx.fillText('TELÉFONO', padX + contentW / 2 + 6, y + 22);
    ctx.fillText('ESTADO DE CITA', padX + 14, y + 66);
    if (apartado.specialistName) {
      ctx.fillText('ESPECIALISTA', padX + contentW / 2 + 6, y + 66);
    }

    ctx.fillStyle = '#1a161d';
    ctx.font = '600 13px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(String(apartado.client || '').slice(0, 24), padX + 14, y + 40);
    ctx.fillText(String(apartado.phone || '').slice(0, 20), padX + contentW / 2 + 6, y + 40);
    ctx.fillStyle = '#247a53';
    ctx.fillText('Confirmada y Agendada', padX + 14, y + 84);
    if (apartado.specialistName) {
      ctx.fillStyle = '#1a161d';
      ctx.fillText(String(apartado.specialistName).slice(0, 20), padX + contentW / 2 + 6, y + 84);
    }

    y += clientBoxH + 18;
    itemLayouts.forEach(({ item, titleLines, rowHeight }, index) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1a161d';
      ctx.font = '600 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      titleLines.forEach((line, li) => {
        ctx.fillText(line, padX, y + 14 + li * 17);
      });

      const subY = y + 14 + (titleLines.length - 1) * 17 + 16;
      ctx.fillStyle = '#5e5563';
      ctx.font = '400 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(`${item.stationName} · Día: ${item.date} · Hora: ${item.time}`, padX, subY);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#1a161d';
      ctx.font = '700 14px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(formatMoney(item.salePrice), width - padX, y + 16);

      if (index < itemLayouts.length - 1) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#e5ddd3';
        ctx.beginPath();
        ctx.moveTo(padX, y + rowHeight);
        ctx.lineTo(width - padX, y + rowHeight);
        ctx.stroke();
        ctx.restore();
      }
      y += rowHeight + 8;
    });

    y += 6;
    drawRoundedRect(ctx, padX, y, contentW, summaryBoxH, 10);
    ctx.fillStyle = '#fbf9f6';
    ctx.fill();
    ctx.strokeStyle = '#ebe4db';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5e5563';
    ctx.font = '600 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('Total de Servicios', padX + 14, y + 24);
    ctx.fillText('Anticipo / Abonado', padX + 14, y + 46);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1a161d';
    ctx.font = '700 13px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(formatMoney(apartado.totalSale), width - padX - 14, y + 24);
    ctx.fillStyle = '#247a53';
    ctx.fillText(formatMoney(apartado.paidTotal), width - padX - 14, y + 46);

    y += summaryBoxH + 10;
    const remGrad = ctx.createLinearGradient(padX, y, width - padX, y + remainingBoxH);
    remGrad.addColorStop(0, '#fbf7f1');
    remGrad.addColorStop(1, '#f5ecdf');
    drawRoundedRect(ctx, padX, y, contentW, remainingBoxH, 12);
    ctx.fillStyle = remGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(184, 134, 75, 0.4)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5e5563';
    ctx.font = '700 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('RESTA EL DÍA DE TU CITA', padX + 16, y + 33);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#a1723b';
    ctx.font = '700 21px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(formatMoney(apartado.remaining), width - padX - 16, y + 36);

    y += remainingBoxH + 12;
    // Visible Reception Check-In Box
    drawRoundedRect(ctx, padX, y, contentW, arrivalNoticeBoxH, 11);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#b45309';
    ctx.font = '800 10.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('IMPORTANTE · CONTROL DE ASISTENCIA', cx, y + 20);
    ctx.fillStyle = '#78350f';
    ctx.font = '700 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('Pide en recepción marcar tu llegada', cx, y + 38);
    ctx.fillText('al salón para el servicio.', cx, y + 53);

    y += arrivalNoticeBoxH + 10;
    // Penalty Policy Box
    drawRoundedRect(ctx, padX, y, contentW, policyBoxH, 11);
    ctx.fillStyle = '#faf6f5';
    ctx.fill();
    ctx.strokeStyle = '#e7d7d9';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#881337';
    ctx.font = '800 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('POLÍTICAS DE PUNTUALIDAD Y REAGENDAS', padX + 12, y + 20);

    const policyRows = [
      ['Retraso 1 a 10 min:', 'Sin penalización'],
      ['Retraso 11 a 15 min:', '15% del total del servicio'],
      ['Retraso > 15 min:', 'Reagenda con 17% del total'],
      ['Reagendar +24h (1ª vez):', 'Sin penalización'],
      ['Reagendar 2ª ocasión o +:', '20% del total del servicio'],
      ['Cancelar mismo día / No acudir:', 'Retención 100% apartado'],
    ];
    policyRows.forEach(([label, val], idx) => {
      const ry = y + 39 + idx * 18;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#4b3f4f';
      ctx.font = '500 10.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(`• ${label}`, padX + 12, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = idx === 5 ? '#9f1239' : '#1a161d';
      ctx.font = '700 10.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(val, width - padX - 12, ry);
    });

    y += policyBoxH + 12;
    drawAplazoPromoBox(ctx, padX, y, contentW, aplazoBoxH, aplazoImg, '¡Liquida con Aplazo el día de tu cita!');

    y += aplazoBoxH + 22;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5e5563';
    ctx.font = '500 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('¡Te esperamos en Total Beauty!', cx, y);
    ctx.fillText('Cualquier cambio escríbenos por WhatsApp.', cx, y + 16);

    return canvas;
  }

  function renderApartadosCashBoxBanner() {
    const tempEl = document.getElementById('apt-box-temp');
    const cancEl = document.getElementById('apt-box-cancelled');
    const totalEl = document.getElementById('apt-box-total');
    if (!tempEl && !cancEl && !totalEl) return;

    const Ledger = window.TBCashLedger;
    const box = Ledger && typeof Ledger.computeApartadosBoxSummary === 'function'
      ? Ledger.computeApartadosBoxSummary()
      : { temporarilyHeld: 0, cancelledRetainedTotal: 0, totalInApartadosBox: 0 };

    if (tempEl) tempEl.textContent = formatMoney(box.temporarilyHeld);
    if (cancEl) cancEl.textContent = formatMoney(box.cancelledRetainedTotal);
    if (totalEl) totalEl.textContent = formatMoney(box.totalInApartadosBox);
  }

  function renderApartadosSpecialistSelect() {
    const selectEl = document.getElementById('apt-specialist-select');
    if (!selectEl) return;

    const performers = getSalonServicePerformers()
      .slice()
      .sort((a, b) => String(a.name || a.username || '').localeCompare(String(b.name || b.username || ''), 'es', { sensitivity: 'base' }));
    const prevValue = String(selectEl.value || '').trim();

    if (performers.length === 0) {
      selectEl.innerHTML = '<option value="">— Sin especialistas configuradas (configúralas en Administración) —</option>';
      selectEl.value = '';
      selectEl.disabled = true;
      return;
    }

    selectEl.disabled = false;
    selectEl.innerHTML = [
      '<option value="">— Seleccionar especialista —</option>',
      ...performers.map((u) => {
        const label = escapeHtml(u.name || u.username);
        return `<option value="${escapeHtml(u.id)}">${label}</option>`;
      }),
    ].join('');

    if (prevValue && performers.some((u) => String(u.id) === prevValue)) {
      selectEl.value = prevValue;
    } else if (performers.length === 1) {
      selectEl.value = String(performers[0].id);
    } else {
      selectEl.value = '';
    }
  }

  function renderApartadosView() {
    renderApartadosCashBoxBanner();
    renderApartadosServiceSelect();
    renderApartadosSpecialistSelect();
    renderApartadoDraftList();
    updateApartadoDraftTotals();
    renderApartadosTable();
  }

  function renderApartadosServiceSelect() {
    const selectEl = document.getElementById('apt-service-select');
    const addBtn = document.getElementById('btn-apt-add-service');
    const dateInput = document.getElementById('apt-service-date');
    const timeInput = document.getElementById('apt-service-time');
    const searchInput = document.getElementById('apt-service-search');

    if (!dateInput.value) dateInput.value = getLocalDateKey(new Date());
    if (!timeInput.value) timeInput.value = '10:00';

    if (state.services.length === 0) {
      selectEl.innerHTML = '<option value="">Primero registra servicios en Configuración</option>';
      selectEl.disabled = true;
      addBtn.disabled = true;
      return;
    }

    const query = (searchInput ? searchInput.value : '').trim().toLowerCase();
    const filtered = sortServicesList(
      state.services.filter((srv) => {
        if (!query) return true;
        const stationName = getStationName(srv.stationId).toLowerCase();
        return srv.name.toLowerCase().includes(query) || stationName.includes(query);
      }),
      'station_az'
    );

    if (filtered.length === 0) {
      selectEl.innerHTML = '<option value="">Sin coincidencias para la búsqueda</option>';
      selectEl.disabled = true;
      addBtn.disabled = true;
      return;
    }

    selectEl.disabled = false;
    addBtn.disabled = false;
    selectEl.innerHTML = filtered
      .map(
        (srv) =>
          `<option value="${escapeHtml(srv.id)}">${escapeHtml(srv.name)} (${escapeHtml(getStationName(srv.stationId))}) — ${formatMoney(srv.salePrice)}</option>`
      )
      .join('');
  }

  function addServiceToApartadoDraft() {
    const serviceId = document.getElementById('apt-service-select').value;
    const dateVal = document.getElementById('apt-service-date').value;
    const timeVal = document.getElementById('apt-service-time').value;

    const service = state.services.find((s) => s.id === serviceId);
    if (!service) {
      showToast('Selecciona un servicio válido.', 'error');
      return;
    }
    if (!dateVal || !timeVal) {
      showToast('Indica el día y la hora para el servicio.', 'error');
      return;
    }

    state.apartadoDraftItems.push({
      uid: generateId('aptitem'),
      serviceId: service.id,
      name: service.name,
      stationId: service.stationId,
      stationName: getStationName(service.stationId),
      originalSalePrice: Number(service.salePrice),
      originalSalonPrice: Number(service.salonPrice),
      salePrice: Number(service.salePrice),
      salonPrice: Number(service.salonPrice),
      priceModified: false,
      discountReason: '',
      date: dateVal,
      time: timeVal,
    });

    renderApartadoDraftList();
    updateApartadoDraftTotals();
  }

  function openApartadoDraftPriceForm(uid) {
    const item = state.apartadoDraftItems.find((i) => i.uid === uid);
    if (!item) return;

    const basePrice = Number.isFinite(item.originalSalePrice) ? item.originalSalePrice : item.salePrice;
    const baseSalon = Number.isFinite(item.originalSalonPrice) ? item.originalSalonPrice : item.salonPrice;

    openSaleAndSalonPriceEditorModal({
      title: `Modificar Precio Apartado · ${item.name}`,
      basePriceLabel: 'Precio de catálogo',
      basePrice,
      baseSalon,
      currentPriceLabel: 'Precio actual en apartado',
      currentPrice: item.salePrice,
      currentSalon: item.salonPrice,
      priceInputLabel: 'Nuevo precio de venta ($)',
      salonInputLabel: '¿Cuánto se quedará en el salón? ($)',
      currentReason: item.discountReason || '',
      onSave: ({ newPrice, newSalon, reason, changed }) => {
        item.originalSalePrice = basePrice;
        item.originalSalonPrice = baseSalon;
        item.salePrice = newPrice;
        item.salonPrice = newSalon;
        item.priceModified = changed;
        item.discountReason = changed ? reason : '';

        closeModal();
        renderApartadoDraftList();
        updateApartadoDraftTotals();
        showToast(
          changed
            ? `Apartado actualizado: Venta ${formatMoney(newPrice)} · Salón ${formatMoney(newSalon)}.`
            : 'Precio restablecido al costo original.',
          'success'
        );
      },
    });
  }

  function openEditApartadoDraftPriceModal(uid) {
    const item = state.apartadoDraftItems.find((i) => i.uid === uid);
    if (!item) return;
    authorizePriceModification({
      targetLabel: `Apartado · ${item.name}`,
      onAuthorized: () => openApartadoDraftPriceForm(uid),
    });
  }

  function renderApartadoDraftList() {
    const container = document.getElementById('apt-draft-items');
    if (state.apartadoDraftItems.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 18px 14px;">
          <p>Agrega arriba los servicios indicando el día y la hora de cada uno.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = state.apartadoDraftItems
      .map(
        (item) => `
          <div class="apt-draft-item">
            <div class="apt-draft-top">
              <div>
                <strong>${escapeHtml(item.name)}</strong>
                <span class="badge badge-station" style="margin-left:6px;">${escapeHtml(item.stationName)}</span>
                ${item.priceModified ? '<span style="margin-left:6px; font-size:11px; color:var(--warning); font-weight:700;">Ajustado</span>' : ''}
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <button type="button" class="ticket-price-btn tabular ${item.priceModified ? 'modified' : ''}" data-edit-apt-draft-price="${escapeHtml(item.uid)}" title="Toca para modificar precio">${formatMoney(item.salePrice)}</button>
                <button type="button" class="btn-danger-ghost" data-remove-apt-draft="${escapeHtml(item.uid)}" style="padding:2px 6px;">×</button>
              </div>
            </div>
            <div class="apt-draft-schedule">
              <input type="date" class="form-control tabular" value="${escapeHtml(item.date)}" data-edit-apt-date="${escapeHtml(item.uid)}" aria-label="Día de ${escapeHtml(item.name)}" />
              <input type="time" class="form-control tabular" value="${escapeHtml(item.time)}" data-edit-apt-time="${escapeHtml(item.uid)}" aria-label="Hora de ${escapeHtml(item.name)}" />
            </div>
          </div>
        `
      )
      .join('');
  }

  function updateApartadoDraftTotals() {
    const total = state.apartadoDraftItems.reduce((sum, item) => sum + Number(item.salePrice), 0);
    const depositRaw = Number(document.getElementById('apt-deposit-input').value || 0);
    const deposit = Number.isFinite(depositRaw) && depositRaw > 0 ? depositRaw : 0;
    const remaining = Math.max(0, total - deposit);

    document.getElementById('apt-total-display').textContent = formatMoney(total);
    document.getElementById('apt-remaining-display').textContent = formatMoney(remaining);
    const aptSubmitBtn = document.getElementById('btn-apt-submit');
    if (aptSubmitBtn) {
      const cashOpen = isCashRegisterOpen();
      aptSubmitBtn.disabled = cashOpen ? state.apartadoDraftItems.length === 0 : false;
      aptSubmitBtn.textContent = cashOpen ? 'Agendar Apartado' : 'Aperturar Caja para Agendar';
    }
  }

  async function confirmCreateApartado() {
    if (!isCashRegisterOpen()) {
      openCashOpenModal('Debes aperturar la caja para poder agendar un apartado o cita.');
      return;
    }
    if (state.apartadoDraftItems.length === 0) return;

    const clientInput = document.getElementById('apt-client');
    const phoneInput = document.getElementById('apt-phone');
    const specialistSelect = document.getElementById('apt-specialist-select');
    const depositInput = document.getElementById('apt-deposit-input');
    const methodSelect = document.getElementById('apt-deposit-method');

    const clientName = clientInput.value.trim();
    const rawPhone = phoneInput.value.trim();
    const normalizedPhone = normalizeWhatsappNumber(rawPhone);
    const performers = getSalonServicePerformers();
    const selectedSpecialistId = specialistSelect ? String(specialistSelect.value || '').trim() : '';
    const selectedSpecialist = performers.find(
      (u) => String(u.id) === selectedSpecialistId || String(u.username || '') === selectedSpecialistId
    ) || null;
    const specialistName = selectedSpecialist ? String(selectedSpecialist.name || selectedSpecialist.username || '').trim() : '';

    if (!clientName) {
      showToast('Ingresa el nombre de la clienta (solo el nombre).', 'error');
      clientInput.focus();
      return;
    }

    if (!normalizedPhone) {
      showToast('Ingresa un número de teléfono válido (mínimo 10 dígitos).', 'error');
      phoneInput.focus();
      return;
    }

    const invalidSchedule = state.apartadoDraftItems.some((i) => !i.date || !i.time);
    if (invalidSchedule) {
      showToast('Todos los servicios deben tener día y hora asignados.', 'error');
      return;
    }

    if (performers.length > 0 && !selectedSpecialist) {
      showToast('Selecciona a qué especialista será asignado el apartado.', 'error');
      if (specialistSelect) specialistSelect.focus();
      return;
    }

    const totalSale = state.apartadoDraftItems.reduce((sum, item) => sum + Number(item.salePrice), 0);
    const totalSalon = state.apartadoDraftItems.reduce((sum, item) => sum + Number(item.salonPrice), 0);
    const depositVal = Number(depositInput.value || 0);

    if (!Number.isFinite(depositVal) || depositVal < 50) {
      showToast('El anticipo mínimo para poder apartar es de $50.00.', 'error');
      depositInput.focus();
      return;
    }
    if (depositVal > totalSale) {
      showToast('El anticipo no puede ser mayor al total de los servicios.', 'error');
      depositInput.focus();
      return;
    }

    const now = new Date();
    const dateKey = getLocalDateKey(now);
    const method = methodSelect.value || 'Efectivo';

    let aptGcRedeemRes = null;
    if (method === 'Tarjeta Digital de Regalo') {
      const gcInput = document.getElementById('apt-giftcard-code');
      const GC = window.TBGiftCards;
      if (!GC || typeof GC.redeem !== 'function') {
        showToast('Módulo de Tarjetas Digitales no disponible.', 'error');
        return;
      }
      aptGcRedeemRes = GC.redeem({
        code: gcInput ? gcInput.value : '',
        amount: depositVal,
        reference: `Anticipo Apartado ${formatApartadoFolio(state.nextApartadoFolio)} · ${clientName}`,
        userObj: activeUser,
      });
      if (!aptGcRedeemRes.ok) {
        showToast(aptGcRedeemRes.error || 'No se pudo aplicar la Tarjeta Digital al anticipo.', 'error', 4500);
        syncApartadoGiftCardBox();
        if (gcInput) gcInput.focus();
        return;
      }
    }

    const newApartado = {
      id: generateId('apt'),
      folio: state.nextApartadoFolio,
      createdAt: now.toISOString(),
      createdDateKey: dateKey,
      client: clientName,
      phone: rawPhone,
      specialistUserId: selectedSpecialist ? selectedSpecialist.id : '',
      specialistUsername: selectedSpecialist ? selectedSpecialist.username : '',
      specialistName,
      items: state.apartadoDraftItems.map((i) => ({
        ...i,
        performedByUserId: (selectedSpecialist && selectedSpecialist.id) || i.performedByUserId || '',
        performedByUsername: (selectedSpecialist && selectedSpecialist.username) || i.performedByUsername || '',
        performedByName: specialistName || i.performedByName || '',
      })),
      totalSale,
      totalSalon,
      deposit: depositVal,
      paidTotal: depositVal,
      remaining: Math.max(0, totalSale - depositVal),
      payments: depositVal > 0
        ? [{
            amount: depositVal,
            method,
            dateKey,
            timestamp: now.toISOString(),
            giftCardCode: aptGcRedeemRes ? aptGcRedeemRes.card.code : null,
          }]
        : [],
      arrived: false,
      status: 'scheduled', // 'scheduled' | 'arrived' | 'completed'
      saleFolio: null,
      completedAt: null,
    };

    state.apartados.unshift(newApartado);
    state.nextApartadoFolio += 1;
    state.apartadoDraftItems = [];
    clientInput.value = '';
    phoneInput.value = '';
    if (specialistSelect && performers.length > 1) specialistSelect.value = '';
    depositInput.value = '';
    const aptGcInput = document.getElementById('apt-giftcard-code');
    if (aptGcInput) aptGcInput.value = '';
    syncApartadoGiftCardBox();
    saveState();
    if (window.TBPageState) window.TBPageState.saveAllInputs();

    updateSidebarStats();
    renderApartadosView();
    openApartadoReceiptModal(newApartado);
    showToast(`Apartado ${formatApartadoFolio(newApartado.folio)} agendado exitosamente.`, 'success');

    // Capture ONLY the ticket as PNG & copy to clipboard BEFORE opening WhatsApp/Calendar
    const statusEl = document.getElementById('receipt-clipboard-status');
    try {
      const blob = await renderApartadoToCanvasBlob(newApartado);
      currentReceiptBlob = blob;
      const copyRes = await copyBlobToClipboard(blob);
      if (copyRes.ok) {
        statusEl.className = 'receipt-status-pill';
        statusEl.textContent = '✓ Ticket de cita copiado. En WhatsApp presiona Ctrl+V (Pegar) para enviarlo.';
      } else {
        statusEl.className = 'receipt-status-pill warning';
        statusEl.textContent = 'Usa "Copiar Imagen" o "Descargar PNG" para pegar el ticket en WhatsApp.';
      }
    } catch {
      statusEl.className = 'receipt-status-pill warning';
      statusEl.textContent = 'Vista previa lista. Usa los botones debajo para copiar o descargar.';
    }

    // Open WhatsApp (la cita ya quedó sincronizada automáticamente en calendario.html)
    const waWin = window.open(buildApartadoWhatsappUrl(newApartado), '_blank', 'noopener');
    if (!waWin) {
      showToast('Si el navegador bloqueó la pestaña de WhatsApp, usa el botón "Abrir WhatsApp" en el ticket.', 'info');
    }
  }

  const KUBO_PUBLIC_HOST_ROOT = 'https://cortesavilafrancisco9-crypto.github.io/kuboapp/';

  function buildPublicApartadoUrl(apartado) {
    if (!apartado) return '';
    const docId = String(apartado._docId || apartado.id || '');
    const folioLabel = formatApartadoFolio(apartado.folio);
    const isHttp = typeof window !== 'undefined' && window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
    const hostLower = (typeof window !== 'undefined' && window.location && String(window.location.hostname || '').toLowerCase()) || '';
    const isLocalHost = !hostLower || hostLower === 'localhost' || hostLower === '127.0.0.1' || hostLower === '0.0.0.0';
    let baseUrl = `${KUBO_PUBLIC_HOST_ROOT}cita.html`;
    if (isHttp && !isLocalHost) {
      try {
        const isMovil = String(window.location.pathname || '').toLowerCase().includes('/movil/');
        baseUrl = new URL(isMovil ? '../cita.html' : 'cita.html', window.location.href).href.split('?')[0];
      } catch {
        baseUrl = `${KUBO_PUBLIC_HOST_ROOT}cita.html`;
      }
    }
    const qs = new URLSearchParams({ d: docId, f: folioLabel });
    return `${baseUrl}?${qs.toString()}`;
  }

  function formatDateDMYKey(dateKey) {
    const clean = String(dateKey || '').slice(0, 10);
    const p = clean.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : clean;
  }

  function formatTime12hAmPm(t) {
    const parts = String(t || '10:00').split(':');
    const hh = parseInt(parts[0], 10);
    const mm = parts[1] || '00';
    if (!Number.isFinite(hh)) return String(t || '—');
    const ampm = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ampm}`;
  }

  function buildApartadoBlockMessage(apartado) {
    const shareUrl = buildPublicApartadoUrl(apartado);
    const folioLabel = formatApartadoFolio(apartado.folio);
    const digits = String(apartado.phone || '').replace(/\D/g, '');
    const last4 = digits.length >= 4 ? `•••• ${digits.slice(-4)}` : '••••';
    const lines = (Array.isArray(apartado.items) ? apartado.items : [])
      .slice()
      .sort((a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`))
      .map((it) => `• *${it.name}* — ${formatDateDMYKey(it.date)} a las ${formatTime12hAmPm(it.time)}`)
      .join('\n');

    return [
      `✨ *Total Beauty · ${folioLabel}* ✨`,
      `👤 *Clienta:* ${apartado.client || 'Clienta'}`,
      `📱 *Tel:* ${last4}`,
      `💅 *Servicios agendados:*`,
      lines,
      ``,
      `🔗 *Abre este enlace para ver el detalle, la imagen de referencia y agregar la cita a tu Google Calendar:*`,
      shareUrl,
    ].join('\n');
  }

  function openShareApartadoBlockModal(apartadoId) {
    const apt = state.apartados.find((a) => String(a.id) === String(apartadoId));
    if (!apt) return;
    const shareUrl = buildPublicApartadoUrl(apt);
    const msg = buildApartadoBlockMessage(apt);
    const folioLabel = formatApartadoFolio(apt.folio);
    const waDigits = normalizeWhatsappNumber(apt.phone);

    openModal({
      title: `Enviar Bloque ${folioLabel} por WhatsApp`,
      bodyHtml: `
        <p style="margin:0 0 10px; font-size:13px; color:var(--text-muted); line-height:1.45;">
          Quien abra este enlace podrá ver fecha y hora, nombre, últimos 4 dígitos del teléfono, servicios <strong>sin mostrar costo</strong>, botón <strong>🖼️ Ver Imagen</strong> y <strong>Agregar a Google Calendar</strong>.
        </p>
        <textarea id="modal-share-apt-text" class="form-control" rows="8" readonly style="font-size:12.5px; line-height:1.45; margin-bottom:12px;">${escapeHtml(msg)}</textarea>
        <div style="display:flex; flex-direction:column; gap:8px;">
          <a href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" class="btn btn-primary" style="text-decoration:none; text-align:center;">
            💬 Enviar por WhatsApp (Elegir contacto o grupo)
          </a>
          ${waDigits ? `<a href="https://wa.me/${escapeHtml(waDigits)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" class="btn btn-secondary" style="text-decoration:none; text-align:center;">📱 Enviar directo a ${escapeHtml(apt.client)}</a>` : ''}
          <a href="${escapeHtml(shareUrl)}" target="_blank" rel="noopener" class="btn btn-secondary" style="text-decoration:none; text-align:center;">👁️ Abrir Vista Pública</a>
        </div>
      `,
      buttons: [
        { label: 'Cerrar', className: 'btn btn-secondary' },
        {
          label: 'Copiar Bloque y Link',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(msg);
              showToast(`Bloque ${folioLabel} copiado al portapapeles.`, 'success');
            } catch {
              showToast('Copia el texto del recuadro.', 'info');
            }
          },
        },
      ],
    });
  }

  function renderApartadosTable() {
    document.querySelectorAll('[data-apt-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.aptFilter === state.apartadoFilter);
    });

    const query = state.apartadoSearch.trim().toLowerCase();
    const filtered = state.apartados.filter((apt) => {
      const matchesFilter =
        state.apartadoFilter === 'all' ||
        (state.apartadoFilter === 'active' && apt.status !== 'completed') ||
        (state.apartadoFilter === 'completed' && apt.status === 'completed');
      const folioLabel = formatApartadoFolio(apt.folio).toLowerCase();
      const matchesQuery =
        !query ||
        apt.client.toLowerCase().includes(query) ||
        apt.phone.toLowerCase().includes(query) ||
        folioLabel.includes(query);
      return matchesFilter && matchesQuery;
    });

    document.getElementById('apt-count-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'apartado' : 'apartados'}`;
    const container = document.getElementById('apartados-table-container');

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin apartados registrados</h3>
          <p>Crea un apartado a la izquierda con los servicios, día, hora y anticipo para agendarlo en el Calendario Total Beauty.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Folio</th>
            <th>Clienta</th>
            <th>Servicios y Horarios</th>
            <th class="text-right">Total</th>
            <th class="text-right">Abonado</th>
            <th class="text-right">Resta</th>
            <th>Estado</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((apt) => {
              const servicesList = [...apt.items]
                .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
                .map(
                  (i) =>
                    `<div class="apt-service-Schedule-tag"><strong>${escapeHtml(i.name)}</strong> · ${escapeHtml(i.date)} ${escapeHtml(i.time)}</div>`
                )
                .join('');

              let statusBadge = '<span class="badge badge-warning">Agendado</span>';
              if (apt.status === 'arrived') {
                statusBadge = '<span class="badge badge-station">Ya vino · En salón</span>';
              } else if (apt.status === 'completed') {
                statusBadge = `<span class="badge badge-success">Completado · ${apt.saleFolio ? formatFolio(apt.saleFolio) : 'En Venta'}</span>`;
              }

              return `
                <tr>
                  <td><strong class="tabular">${formatApartadoFolio(apt.folio)}</strong></td>
                  <td>
                    <div><strong>${escapeHtml(apt.client)}</strong></div>
                    <div class="tabular" style="font-size:11px; color:var(--text-secondary);">${escapeHtml(apt.phone)}</div>
                    ${apt.specialistName ? `<div style="font-size:11px; color:var(--accent-primary-hover); font-weight:600; margin-top:2px;">👩‍🎨 ${escapeHtml(apt.specialistName)}</div>` : ''}
                  </td>
                  <td>${servicesList}</td>
                  <td class="text-right tabular">${formatMoney(apt.totalSale)}</td>
                  <td class="text-right tabular" style="color:var(--success);">${formatMoney(apt.paidTotal)}</td>
                  <td class="text-right tabular"><strong>${formatMoney(apt.remaining)}</strong></td>
                  <td>${statusBadge}</td>
                  <td class="text-right">
                    ${
                      canEditRegisteredApartados() && apt.status !== 'completed'
                        ? `<button type="button" class="btn-edit-ghost" data-edit-apt="${escapeHtml(apt.id)}">Editar</button>`
                        : ''
                    }
                    ${
                      apt.status !== 'completed'
                        ? `<button type="button" class="btn-edit-ghost" data-manage-apt="${escapeHtml(apt.id)}">Asistencia / Liquidar</button>`
                        : ''
                    }
                    <button type="button" class="btn-edit-ghost" data-ticket-apt="${escapeHtml(apt.id)}">Ticket</button>
                    <button type="button" class="btn-edit-ghost" data-share-apt="${escapeHtml(apt.id)}">Bloque WA</button>
                    <a class="btn-edit-ghost" href="${escapeHtml(buildInternalCalendarUrl(apt))}" style="text-decoration:none;">Agenda</a>
                    ${
                      canEditRegisteredApartados() && apt.status !== 'completed'
                        ? `<button type="button" class="btn-danger-ghost" data-delete-apt="${escapeHtml(apt.id)}">Eliminar</button>`
                        : ''
                    }
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function canEditRegisteredApartados() {
    return isPrivilegedPriceRole();
  }

  function openEditRegisteredApartadoModal(apartadoId) {
    if (!canEditRegisteredApartados()) {
      showToast('Solo Administrador o Gerente puede editar Citas y Apartados Registrados.', 'error');
      return;
    }
    const apt = state.apartados.find((a) => a.id === apartadoId);
    if (!apt || apt.status === 'completed') return;

    const minAllowed = Math.max(0, Number(apt.paidTotal || 0));
    const currentSalon = Number(apt.totalSalon != null ? apt.totalSalon : apt.totalSale || 0);
    const performers = getSalonServicePerformers()
      .slice()
      .sort((a, b) => String(a.name || a.username || '').localeCompare(String(b.name || b.username || ''), 'es', { sensitivity: 'base' }));
    const currentSpecId = String(apt.specialistUserId || '');
    const specialistSelectHtml = performers.length > 0
      ? `
        <div class="form-group">
          <label class="form-label" for="edit-apt-specialist">Especialista asignada</label>
          <select class="form-control" id="edit-apt-specialist">
            <option value="">— Sin asignar —</option>
            ${performers.map((u) => {
              const sel = String(u.id) === currentSpecId || (apt.specialistName && String(u.name || u.username) === String(apt.specialistName)) ? 'selected' : '';
              return `<option value="${escapeHtml(u.id)}" ${sel}>${escapeHtml(u.name || u.username)}</option>`;
            }).join('')}
          </select>
        </div>
      `
      : '';
    const itemsHtml = (apt.items || [])
      .map(
        (item, idx) => `
          <div class="confirm-card" style="padding:10px 12px; margin-bottom:8px;">
            <div style="font-weight:700; margin-bottom:6px;">${escapeHtml(item.name || 'Servicio')} <span class="badge badge-station" style="margin-left:6px;">${escapeHtml(item.stationName || '')}</span></div>
            <div class="ticket-meta-grid">
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" for="edit-apt-item-date-${idx}">Día</label>
                <input type="date" class="form-control tabular" id="edit-apt-item-date-${idx}" value="${escapeHtml(item.date || '')}" />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" for="edit-apt-item-time-${idx}">Hora</label>
                <input type="time" class="form-control tabular" id="edit-apt-item-time-${idx}" value="${escapeHtml(item.time || '')}" />
              </div>
            </div>
          </div>
        `
      )
      .join('');

    openModal({
      title: `Editar Apartado ${formatApartadoFolio(apt.folio)}`,
      bodyHtml: `
        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="edit-apt-client">Nombre de la clienta</label>
            <input type="text" class="form-control" id="edit-apt-client" value="${escapeHtml(apt.client || '')}" autocomplete="off" />
          </div>
          <div class="form-group">
            <label class="form-label" for="edit-apt-phone">WhatsApp / Teléfono</label>
            <input type="text" class="form-control tabular" id="edit-apt-phone" value="${escapeHtml(apt.phone || '')}" autocomplete="off" />
          </div>
        </div>
        ${specialistSelectHtml}
        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="edit-apt-total-sale">Total del apartado ($)</label>
            <input type="number" class="form-control tabular" id="edit-apt-total-sale" min="${minAllowed.toFixed(2)}" step="0.01" value="${Number(apt.totalSale || 0).toFixed(2)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="edit-apt-total-salon">Monto para el salón ($)</label>
            <input type="number" class="form-control tabular" id="edit-apt-total-salon" min="0" step="0.01" value="${currentSalon.toFixed(2)}" />
          </div>
        </div>
        <span class="field-hint" style="display:block; margin:-6px 0 10px;">Abonado hasta ahora: ${formatMoney(minAllowed)}. El total no puede ser menor a lo ya abonado.</span>
        <div class="form-group" style="margin-bottom:8px;">
          <label class="form-label">Servicios y Horarios de la Cita</label>
          ${itemsHtml}
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="edit-apt-reason">Motivo de edición</label>
          <input type="text" class="form-control" id="edit-apt-reason" value="${escapeHtml(apt.discountReason || '')}" placeholder="Opcional si no cambió el precio" autocomplete="off" />
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Guardar Edición',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const clientVal = document.getElementById('edit-apt-client').value.trim();
            const phoneVal = document.getElementById('edit-apt-phone').value.trim();
            const normalizedWa = normalizeWhatsappNumber(phoneVal);
            const newTotal = Math.round(Number(document.getElementById('edit-apt-total-sale').value) * 100) / 100;
            const newSalon = Math.round(Number(document.getElementById('edit-apt-total-salon').value) * 100) / 100;
            const reasonVal = document.getElementById('edit-apt-reason').value.trim();

            if (!clientVal) {
              showToast('El nombre de la clienta es obligatorio.', 'error');
              return;
            }
            if (!normalizedWa) {
              showToast('Ingresa un teléfono válido de al menos 10 dígitos.', 'error');
              return;
            }
            if (!Number.isFinite(newTotal) || newTotal < minAllowed - 0.001) {
              showToast(`El total no puede ser menor a lo ya abonado (${formatMoney(minAllowed)}).`, 'error');
              return;
            }
            if (!Number.isFinite(newSalon) || newSalon < 0 || newSalon > newTotal + 0.001) {
              showToast('El monto para el salón debe estar entre $0.00 y el total del apartado.', 'error');
              return;
            }

            const updatedItems = [];
            for (let idx = 0; idx < (apt.items || []).length; idx += 1) {
              const dVal = document.getElementById(`edit-apt-item-date-${idx}`).value;
              const tVal = document.getElementById(`edit-apt-item-time-${idx}`).value;
              if (!dVal || !tVal) {
                showToast('Todos los servicios deben tener día y hora.', 'error');
                return;
              }
              updatedItems.push({ ...apt.items[idx], date: dVal, time: tVal });
            }

            const baseSale = Number.isFinite(apt.originalTotalSale) ? apt.originalTotalSale : Number(apt.totalSale || 0);
            const baseSalon = Number.isFinite(apt.originalTotalSalon) ? apt.originalTotalSalon : currentSalon;
            const priceChanged = Math.abs(newTotal - baseSale) >= 0.01 || Math.abs(newSalon - baseSalon) >= 0.01;
            if (priceChanged && !reasonVal) {
              showToast('Indica el motivo de edición al modificar el precio.', 'error');
              document.getElementById('edit-apt-reason').focus();
              return;
            }

            apt.client = clientVal;
            apt.phone = phoneVal;
            const editSpecEl = document.getElementById('edit-apt-specialist');
            if (editSpecEl) {
              const specId = String(editSpecEl.value || '').trim();
              const specUser = performers.find((u) => String(u.id) === specId) || null;
              apt.specialistUserId = specUser ? specUser.id : '';
              apt.specialistUsername = specUser ? specUser.username : '';
              apt.specialistName = specUser ? String(specUser.name || specUser.username || '').trim() : '';
              updatedItems.forEach((it) => {
                it.performedByUserId = apt.specialistUserId;
                it.performedByUsername = apt.specialistUsername;
                it.performedByName = apt.specialistName;
              });
            }
            apt.items = updatedItems;
            apt.originalTotalSale = baseSale;
            apt.originalTotalSalon = baseSalon;
            apt.totalSale = newTotal;
            apt.totalSalon = newSalon;
            apt.remaining = Math.max(0, Math.round((newTotal - minAllowed) * 100) / 100);
            apt.priceModified = priceChanged;
            if (priceChanged) apt.discountReason = reasonVal;

            saveState();
            closeModal();
            renderAll();
            showToast(`Apartado ${formatApartadoFolio(apt.folio)} actualizado.`, 'success');
          },
        },
      ],
    });
  }

  function openSavedApartadoPriceForm(apartadoId, authorizedViaCode = false) {
    if (!authorizedViaCode && !canEditRegisteredApartados()) {
      showToast('Solo Administrador o Gerente puede editar Citas y Apartados Registrados.', 'error');
      return;
    }
    const apt = state.apartados.find((a) => a.id === apartadoId);
    if (!apt || apt.status === 'completed') return;

    const baseTotal = Number.isFinite(apt.originalTotalSale) ? apt.originalTotalSale : Number(apt.totalSale || 0);
    const baseSalon = Number.isFinite(apt.originalTotalSalon) ? apt.originalTotalSalon : Number(apt.totalSalon != null ? apt.totalSalon : baseTotal);
    const minAllowed = Math.max(0, Number(apt.paidTotal || 0));

    openSaleAndSalonPriceEditorModal({
      title: `Modificar Precio · ${formatApartadoFolio(apt.folio)}`,
      basePriceLabel: 'Precio base del apartado',
      basePrice: baseTotal,
      baseSalon,
      currentPriceLabel: 'Total actual',
      currentPrice: Number(apt.totalSale || 0),
      currentSalon: Number(apt.totalSalon != null ? apt.totalSalon : apt.totalSale || 0),
      priceInputLabel: 'Nuevo total del apartado ($)',
      salonInputLabel: '¿Cuánto se quedará en el salón? ($)',
      currentReason: apt.discountReason || '',
      minPrice: minAllowed,
      extraRowHtml: `
        <div class="confirm-row">
          <span>Abonado hasta ahora</span>
          <strong class="tabular" style="color:var(--success);">${formatMoney(minAllowed)}</strong>
        </div>
      `,
      onCancel: () => openApartadoManageModal(apt.id),
      onSave: ({ newPrice, newSalon, reason, changed }) => {
        apt.originalTotalSale = baseTotal;
        apt.originalTotalSalon = baseSalon;
        apt.totalSale = newPrice;
        apt.totalSalon = newSalon;
        apt.remaining = Math.max(0, Math.round((newPrice - minAllowed) * 100) / 100);
        apt.priceModified = changed;
        apt.discountReason = changed ? reason : '';

        saveState();
        renderAll();
        showToast(`Apartado actualizado: Venta ${formatMoney(apt.totalSale)} · Salón ${formatMoney(apt.totalSalon)}.`, 'success');
        openApartadoManageModal(apt.id);
      },
    });
  }

  function openApartadoManageModal(apartadoId) {
    const apt = state.apartados.find((a) => a.id === apartadoId);
    if (!apt || apt.status === 'completed') return;

    const paymentsHistoryHtml =
      apt.payments.length > 0
        ? apt.payments
            .map(
              (p) =>
                `<div class="confirm-row"><span>${escapeHtml(p.dateKey)} (${escapeHtml(p.method)})</span><strong class="tabular">${formatMoney(p.amount)}</strong></div>`
            )
            .join('')
        : '<div style="font-size:11.5px; color:var(--text-muted);">Sin abonos previos registrados.</div>';

    openModal({
      title: `Seguimiento ${formatApartadoFolio(apt.folio)} · ${apt.client}`,
      bodyHtml: `
        <div class="confirm-card">
          <div class="confirm-row">
            <span>Total de servicios ${apt.priceModified ? '<span style="color:var(--warning); font-weight:700;">(Ajustado)</span>' : ''}</span>
            <button type="button" class="ticket-price-btn tabular ${apt.priceModified ? 'modified' : ''}" id="btn-modal-apt-edit-price" title="Toca para modificar precio del apartado">${formatMoney(apt.totalSale)}</button>
          </div>
          <div class="confirm-row">
            <span>Abonado hasta ahora</span>
            <strong class="tabular" style="color:var(--success);">${formatMoney(apt.paidTotal)}</strong>
          </div>
          <div class="confirm-row">
            <span>Resta por pagar</span>
            <strong class="tabular" style="color:var(--accent-primary-hover);">${formatMoney(apt.remaining)}</strong>
          </div>
          <div class="confirm-items-list">${paymentsHistoryHtml}</div>
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-weight:600; cursor:pointer;">
          <input type="checkbox" id="modal-apt-arrived" ${apt.arrived ? 'checked' : ''} />
          <span>Confirmar que la clienta ya vino a su cita</span>
        </label>

        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="modal-apt-pay">Monto que abona o liquida hoy ($)</label>
            <input type="number" class="form-control tabular" id="modal-apt-pay" min="0" max="${apt.remaining}" step="0.01" value="${apt.remaining.toFixed(2)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="modal-apt-method">Método de pago</label>
            <select class="form-control" id="modal-apt-method">
              <option value="Efectivo">Efectivo</option>
              <option value="Tarjeta">Tarjeta</option>
              <option value="Transferencia">Transferencia</option>
              <option value="Aplazo">Aplazo</option>
              <option value="Tarjeta Digital de Regalo">Tarjeta Digital de Regalo</option>
            </select>
          </div>
        </div>

        <div id="modal-apt-giftcard-box" style="display:none; padding:12px; border-radius:12px; border:1px solid rgba(184,134,75,0.42); background:rgba(244,211,139,0.1); margin-bottom:12px;">
          <label class="form-label" for="modal-apt-giftcard-code" style="margin-bottom:6px;">Código Tarjeta Digital de Regalo (12 dígitos)</label>
          <input type="text" class="form-control tabular" id="modal-apt-giftcard-code" placeholder="Ej. 4829 1048 5732" maxlength="16" autocomplete="off" style="letter-spacing:0.08em; font-weight:700;" />
          <div id="modal-apt-giftcard-status" style="margin-top:6px; font-size:12px; font-weight:600; color:var(--text-secondary);">Ingresa los 12 dígitos de la tarjeta para validar su saldo.</div>
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-weight:600; cursor:pointer; padding:10px; border-radius:8px; background:var(--success-soft); color:var(--success);">
          <input type="checkbox" id="modal-apt-complete" checked />
          <span>Se completó el servicio — pasar a Venta del Día</span>
        </label>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Guardar Cambios',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const arrived = document.getElementById('modal-apt-arrived').checked;
            const payAmount = Number(document.getElementById('modal-apt-pay').value || 0);
            const payMethod = document.getElementById('modal-apt-method').value || 'Efectivo';
            const completeNow = document.getElementById('modal-apt-complete').checked;

            if (!Number.isFinite(payAmount) || payAmount < 0 || payAmount > apt.remaining + 0.001) {
              showToast(`Ingresa un abono entre $0.00 y ${formatMoney(apt.remaining)}.`, 'error');
              return;
            }
            if ((payAmount > 0 || completeNow) && !isCashRegisterOpen()) {
              closeModal();
              openCashOpenModal('Debes aperturar la caja para registrar abonos o liquidar un apartado.');
              return;
            }

            let modalGcRedeem = null;
            if (payAmount > 0 && payMethod === 'Tarjeta Digital de Regalo') {
              const gcInput = document.getElementById('modal-apt-giftcard-code');
              const GC = window.TBGiftCards;
              if (!GC || typeof GC.redeem !== 'function') {
                showToast('Módulo de Tarjetas Digitales no disponible.', 'error');
                return;
              }
              modalGcRedeem = GC.redeem({
                code: gcInput ? gcInput.value : '',
                amount: payAmount,
                reference: `Abono/Liquidación ${formatApartadoFolio(apt.folio)} · ${apt.client}`,
                userObj: activeUser,
              });
              if (!modalGcRedeem.ok) {
                showToast(modalGcRedeem.error || 'No se pudo aplicar la Tarjeta Digital.', 'error', 4500);
                updateGiftCardStatusBox('modal-apt-giftcard-code', 'modal-apt-giftcard-status', payAmount);
                if (gcInput) gcInput.focus();
                return;
              }
            }

            const now = new Date();
            const dateKey = getLocalDateKey(now);

            if (payAmount > 0) {
              apt.payments.push({
                amount: payAmount,
                method: payMethod,
                dateKey,
                timestamp: now.toISOString(),
                giftCardCode: modalGcRedeem ? modalGcRedeem.card.code : null,
              });
              apt.paidTotal += payAmount;
              apt.remaining = Math.max(0, apt.totalSale - apt.paidTotal);
            }

            apt.arrived = arrived || completeNow;
            if (!completeNow) {
              apt.status = apt.arrived ? 'arrived' : 'scheduled';
              saveState();
              closeModal();
              renderAll();
              showToast(`Apartado ${formatApartadoFolio(apt.folio)} actualizado.`, 'success');
              return;
            }

            // Pass completed service to Ventas del Día (transfers full apartado + liquidation from Caja de Apartados -> Caja de Ventas del Día)
            const Ledger = window.TBCashLedger;
            const breakdown = Ledger && typeof Ledger.getApartadoPaymentsSalonBreakdown === 'function'
              ? Ledger.getApartadoPaymentsSalonBreakdown(apt)
              : [];
            const apartadoSalonMethods = {};
            if (breakdown.length > 0) {
              breakdown.forEach((entry) => {
                if (entry.salonAmount <= 0) return;
                const m = (entry.payment && entry.payment.method) || 'Efectivo';
                apartadoSalonMethods[m] = Math.round(((apartadoSalonMethods[m] || 0) + entry.salonAmount) * 100) / 100;
              });
            } else {
              const totalSal = apt.totalSalon != null ? Number(apt.totalSalon) : Number(apt.totalSale || 0);
              apartadoSalonMethods[payMethod] = Math.round(totalSal * 100) / 100;
            }

            const visitNumber = getVisitsCountForPhone(apt.phone) + 1;
            const normalizedWa = normalizeWhatsappNumber(apt.phone);
            const generatedCoupon = generateMilestoneCouponForVisit(visitNumber, normalizedWa, apt.client, dateKey, now);
            const generatedCouponCode = generatedCoupon ? generatedCoupon.code : null;

            const newSale = {
              id: generateId('sale'),
              folio: state.nextFolio,
              timestamp: now.toISOString(),
              dateKey,
              client: apt.client,
              whatsapp: apt.phone,
              paymentMethod: payMethod,
              apartadoSalonMethods,
              apartadoPaidAtCompletion: Math.round((Number(apt.paidTotal || 0)) * 100) / 100,
              items: apt.items.map((i) => ({
                serviceId: i.serviceId,
                name: i.name,
                stationId: i.stationId,
                stationName: i.stationName,
                salePrice: Number(i.salePrice),
                salonPrice: Number(i.salonPrice),
                qty: 1,
                performedByUserId: i.performedByUserId || apt.specialistUserId || '',
                performedByUsername: i.performedByUsername || apt.specialistUsername || '',
                performedByName: i.performedByName || apt.specialistName || '',
              })),
              totalSale: apt.totalSale,
              totalSalon: apt.totalSalon != null ? apt.totalSalon : apt.totalSale,
              visitNumber,
              redeemedCouponCode: null,
              generatedCouponCode,
              generatedCouponReward: generatedCoupon ? generatedCoupon.reward : null,
              generatedCouponShortTitle: generatedCoupon ? generatedCoupon.shortTitle : null,
              fromApartadoFolio: apt.folio,
            };

            state.sales.unshift(newSale);
            state.nextFolio += 1;
            apt.status = 'completed';
            apt.arrived = true;
            apt.saleFolio = newSale.folio;
            apt.completedAt = now.toISOString();

            saveState();
            closeModal();
            renderAll();
            showToast(
              `Servicio completado: ${formatApartadoFolio(apt.folio)} pasó a Venta del Día (${formatFolio(newSale.folio)}).`,
              'success'
            );
          },
        },
      ],
    });

    const aptPriceBtn = document.getElementById('btn-modal-apt-edit-price');
    if (aptPriceBtn) {
      aptPriceBtn.addEventListener('click', () => {
        authorizePriceModification({
          targetLabel: `Apartado ${formatApartadoFolio(apt.folio)} · ${apt.client}`,
          onAuthorized: () => openSavedApartadoPriceForm(apt.id, true),
        });
      });
    }

    const modalMethodEl = document.getElementById('modal-apt-method');
    const modalGcBox = document.getElementById('modal-apt-giftcard-box');
    const modalGcCode = document.getElementById('modal-apt-giftcard-code');
    const modalPayEl = document.getElementById('modal-apt-pay');
    const syncModalGc = () => {
      if (!modalMethodEl || !modalGcBox) return;
      const show = modalMethodEl.value === 'Tarjeta Digital de Regalo';
      modalGcBox.style.display = show ? 'block' : 'none';
      if (show) {
        updateGiftCardStatusBox('modal-apt-giftcard-code', 'modal-apt-giftcard-status', Number((modalPayEl && modalPayEl.value) || 0));
      }
    };
    if (modalMethodEl) modalMethodEl.addEventListener('change', syncModalGc);
    if (modalGcCode) modalGcCode.addEventListener('input', syncModalGc);
    if (modalPayEl) modalPayEl.addEventListener('input', syncModalGc);
  }

  function confirmDeleteApartado(apartadoId) {
    if (!canEditRegisteredApartados()) {
      showToast('Solo Administrador o Gerente puede eliminar Citas y Apartados Registrados.', 'error');
      return;
    }
    const apt = state.apartados.find((a) => a.id === apartadoId);
    if (!apt) return;

    const paidRetention = Math.round(Number(apt.paidTotal || apt.deposit || 0) * 100) / 100;
    openModal({
      title: 'Cancelar o Eliminar Apartado',
      bodyHtml: `<p>¿Qué deseas hacer con el apartado <strong>${formatApartadoFolio(apt.folio)}</strong> de <strong>${escapeHtml(apt.client)}</strong>?</p>
        ${paidRetention > 0 ? `<p style="font-size:12.5px; color:#92400e; background:#fffbeb; border:1px solid #f59e0b; padding:10px 12px; border-radius:10px; margin-top:8px;">Si cancela el servicio, los <strong>${formatMoney(paidRetention)}</strong> abonados se quedan retenidos en la <strong>Caja de Apartados</strong> para pasar a Caja de Productos al final de la semana.</p>` : ''}`,
      buttons: [
        { label: 'Volver', className: 'btn btn-secondary' },
        ...(paidRetention > 0
          ? [{
              label: 'Cancelar Servicio (Retener en Caja Apartados)',
              className: 'btn btn-primary',
              onClick: () => {
                const Ledger = window.TBCashLedger;
                const breakdown = Ledger && typeof Ledger.getApartadoPaymentsSalonBreakdown === 'function'
                  ? Ledger.getApartadoPaymentsSalonBreakdown(apt)
                  : [];
                const retainedSalon = breakdown.length > 0
                  ? Math.round(breakdown.reduce((s, e) => s + e.salonAmount, 0) * 100) / 100
                  : paidRetention;
                const firstItem = (apt.items && apt.items[0]) || {};
                const now = new Date();
                const cancelEvent = {
                  id: `canc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                  folio: apt.folio,
                  folioLabel: formatApartadoFolio(apt.folio),
                  client: apt.client || 'Clienta',
                  phone: apt.phone || '',
                  stationName: firstItem.stationName || 'Salón',
                  service: (apt.items || []).map((i) => i.name).join(', ') || 'Servicio apartado',
                  date: firstItem.date || getLocalDateKey(now),
                  time: firstItem.time || '10:00',
                  notes: 'Apartado cancelado desde PV (dinero retenido en Caja de Apartados)',
                  cancelledFromApartado: true,
                  retainedAmountGross: paidRetention,
                  retainedAmountSalon: retainedSalon,
                  payments: Array.isArray(apt.payments) ? apt.payments : [],
                  totalSale: apt.totalSale,
                  totalSalon: apt.totalSalon != null ? apt.totalSalon : apt.totalSale,
                  status: 'cancelled',
                  cancelledAt: now.toISOString(),
                  cancelledDateKey: getLocalDateKey(now),
                };
                const existingEvents = loadJson('tb_calendar_events', []);
                existingEvents.push(cancelEvent);
                localStorage.setItem('tb_calendar_events', JSON.stringify(existingEvents));
                state.apartados = state.apartados.filter((a) => a.id !== apartadoId);
                saveState();
                renderAll();
                showToast(`Servicio cancelado: ${formatMoney(retainedSalon)} retenidos en Caja de Apartados.`, 'info');
              },
            }]
          : []),
        {
          label: paidRetention > 0 ? 'Eliminar sin retener (Error captura)' : 'Eliminar',
          className: 'btn btn-secondary',
          onClick: () => {
            state.apartados = state.apartados.filter((a) => a.id !== apartadoId);
            saveState();
            renderAll();
            showToast(`Apartado ${formatApartadoFolio(apt.folio)} eliminado.`, 'info');
          },
        },
      ],
    });
  }

  // =========================================================================
  // TAB 3: VENTAS DEL DÍA
  // =========================================================================

  function getSaleSalonAmount(sale) {
    if (window.TBCashLedger && typeof window.TBCashLedger.getSaleSalonAmount === 'function') {
      return window.TBCashLedger.getSaleSalonAmount(sale);
    }
    if (!sale) return 0;
    const saleVal = Number(sale.totalSale || 0);
    const hasSalon = sale.totalSalon !== undefined && sale.totalSalon !== null && Number.isFinite(Number(sale.totalSalon));
    if (!hasSalon) return Math.round(Math.max(0, saleVal) * 100) / 100;
    return Math.round(Math.max(0, Math.min(Number(sale.totalSalon), saleVal)) * 100) / 100;
  }

  function getApartadoPaymentSalonAmount(apt, payment) {
    if (window.TBCashLedger && typeof window.TBCashLedger.getApartadoPaymentSalonAmount === 'function') {
      return window.TBCashLedger.getApartadoPaymentSalonAmount(apt, payment);
    }
    if (!payment) return 0;
    const payAmt = Number(payment.amount || 0);
    if (!Number.isFinite(payAmt) || payAmt <= 0) return 0;
    const saleTotal = Number((apt && apt.totalSale) || 0);
    const hasSalon = apt && apt.totalSalon !== undefined && apt.totalSalon !== null && Number.isFinite(Number(apt.totalSalon));
    if (!hasSalon || saleTotal <= 0) return Math.round(payAmt * 100) / 100;
    const ratio = Math.min(1, Math.max(0, Number(apt.totalSalon) / saleTotal));
    return Math.round(payAmt * ratio * 100) / 100;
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

  function renderWeeklySalesBoxCard() {
    const labelEl = document.getElementById('weekly-box-range-label');
    const totalEl = document.getElementById('weekly-box-total');
    const directEl = document.getElementById('weekly-box-direct');
    const compAptEl = document.getElementById('weekly-box-completed-apt');
    const stripEl = document.getElementById('weekly-box-days-strip');
    if (!labelEl && !totalEl && !stripEl) return;

    const Ledger = window.TBCashLedger;
    const refDate = state.weeklyBoxDate || state.dailyDate || getLocalDateKey(new Date());
    const box = Ledger && typeof Ledger.computeWeeklySalesBox === 'function'
      ? Ledger.computeWeeklySalesBox(refDate)
      : {
          label: '—',
          grossWeekTotal: 0,
          directSalesTotal: 0,
          completedApartadosTotal: 0,
          days: [],
        };

    if (labelEl) labelEl.textContent = box.label;
    if (totalEl) totalEl.textContent = formatMoney(box.grossWeekTotal);
    if (directEl) directEl.textContent = formatMoney(box.directSalesTotal);
    if (compAptEl) compAptEl.textContent = formatMoney(box.completedApartadosTotal);

    if (stripEl) {
      const dayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
      const selectedDate = state.dailyDate || getLocalDateKey(new Date());
      stripEl.innerHTML = (box.days || [])
        .map((d, idx) => {
          const isSel = d.dateKey === selectedDate;
          const shortNum = d.dateKey ? d.dateKey.slice(8, 10) : '';
          return `
            <div style="padding:7px 8px; border-radius:10px; border:1px solid ${isSel ? 'var(--accent-primary)' : 'var(--border-subtle)'}; background:${isSel ? 'rgba(139,116,235,0.12)' : 'var(--bg-surface-alt)'}; text-align:center;">
              <div style="font-size:10.5px; font-weight:700; color:var(--text-secondary);">${dayLabels[idx] || ''} ${escapeHtml(shortNum)}</div>
              <strong class="tabular" style="font-size:12.5px; color:${d.total > 0 ? 'var(--success)' : 'var(--text-primary)'};">${formatMoney(d.total)}</strong>
            </div>
          `;
        })
        .join('');
    }
  }

  function renderDailyView() {
    const selectedDate = state.dailyDate || getLocalDateKey(new Date());
    const dateInput = document.getElementById('daily-date-input');
    dateInput.value = selectedDate;
    document.getElementById('daily-date-label').textContent = formatReadableDate(selectedDate);

    renderWeeklySalesBoxCard();

    const daySales = state.sales
      .filter((sale) => sale && getRecordDateKey(sale.dateKey, sale.timestamp) === selectedDate)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const directSalesList = daySales.filter((s) => !s.fromApartadoFolio);
    const completedAptSalesList = daySales.filter((s) => s.fromApartadoFolio != null);
    const apartadosCompletedSalesCount = completedAptSalesList.length;
    const directSalonSales = directSalesList.reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
    const completedApartadosSalon = completedAptSalesList.reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
    const totalItems = daySales.reduce(
      (sum, s) => sum + (s.items || []).reduce((iSum, item) => iSum + Number(item.qty || 1), 0),
      0
    );

    // Caja de Apartados (Separada): seguimiento informativo de apartados activos/cobrados en la fecha (NO sumado a Ventas del Día hasta completar)
    const dayApartadoPayments = [];
    const aptRowsById = new Map();

    state.apartados.forEach((apt) => {
      if (!apt) return;
      const allPayments = Array.isArray(apt.payments) ? apt.payments : [];
      const matchingDayPayments = allPayments.filter((p) => p && getRecordDateKey(p.dateKey, p.timestamp) === selectedDate);
      if (matchingDayPayments.length === 0) return;

      let paidTodaySalon = 0;
      const methodsUsed = new Set();
      const moveLabels = new Set();
      let latestTs = '';

      matchingDayPayments.forEach((p) => {
        const salonAmt = getApartadoPaymentSalonAmount(apt, p);
        const method = p.method || 'Efectivo';
        const pIdx = allPayments.indexOf(p);
        const isFinalLiquid = apt.status === 'completed' && pIdx === allPayments.length - 1;
        const moveLabel = pIdx === 0 ? 'Anticipo' : (isFinalLiquid ? 'Liquidación' : 'Abono');

        dayApartadoPayments.push({
          ...p,
          method,
          salonAmount: salonAmt,
        });
        paidTodaySalon += salonAmt;
        methodsUsed.add(method);
        moveLabels.add(moveLabel);
        if (!latestTs || new Date(p.timestamp || 0) > new Date(latestTs)) {
          latestTs = p.timestamp || '';
        }
      });

      const totalSalonApt = apt.totalSalon != null && Number.isFinite(Number(apt.totalSalon))
        ? Number(apt.totalSalon)
        : Number(apt.totalSale || 0);
      const paidAllDaysSalon = allPayments.reduce((sum, p) => sum + getApartadoPaymentSalonAmount(apt, p), 0);
      const remainingSalon = apt.status === 'completed'
        ? 0
        : Math.max(0, Math.round((totalSalonApt - paidAllDaysSalon) * 100) / 100);

      aptRowsById.set(apt.id || `folio_${apt.folio}`, {
        apt,
        methods: [...methodsUsed],
        moveLabels: [...moveLabels],
        paidTodaySalon: Math.round(paidTodaySalon * 100) / 100,
        totalSalonApt: Math.round(totalSalonApt * 100) / 100,
        paidAllDaysSalon: Math.round(paidAllDaysSalon * 100) / 100,
        remainingSalon,
        latestTs,
      });
    });

    const totalApartadosCobradoHoy = dayApartadoPayments.reduce((sum, p) => sum + Number(p.salonAmount || 0), 0);
    // CAJA DE VENTAS DEL DÍA: únicamente Ventas Directas + Apartados Completados (sin revolver apartados pendientes ni cancelados)
    const totalSalon = Math.round((directSalonSales + completedApartadosSalon) * 100) / 100;

    document.getElementById('daily-kpi-count').textContent = String(daySales.length);
    const countSubEl = document.getElementById('daily-kpi-count-sub');
    if (countSubEl) {
      countSubEl.textContent = apartadosCompletedSalesCount > 0
        ? `Directas: ${directSalesList.length} · Apartados completados: ${apartadosCompletedSalesCount}`
        : `${directSalesList.length} ${directSalesList.length === 1 ? 'venta directa' : 'ventas directas'} en el día`;
    }

    document.getElementById('daily-kpi-apartados').textContent = formatMoney(completedApartadosSalon);
    document.getElementById('daily-kpi-apartados-sub').textContent = `${apartadosCompletedSalesCount} ${apartadosCompletedSalesCount === 1 ? 'apartado completado' : 'apartados completados'} pasado(s) a Ventas`;
    document.getElementById('daily-kpi-salon').textContent = formatMoney(totalSalon);
    const salonSubEl = document.getElementById('daily-kpi-salon-sub');
    if (salonSubEl) {
      salonSubEl.textContent = `Directas ${formatMoney(directSalonSales)} + Apartados Completados ${formatMoney(completedApartadosSalon)}`;
    }
    document.getElementById('daily-kpi-services').textContent = String(totalItems);

    // Breakdown per payment method strictly for Caja de Ventas del Día (Directas + Apartados Completados)
    const methods = ['Efectivo', 'Tarjeta', 'Transferencia', 'Aplazo', 'Tarjeta Digital de Regalo'];
    let grandTotalMethods = 0;

    const methodCardsHtml = methods
      .map((method) => {
        const directSalesSum = directSalesList
          .filter((s) => (s.paymentMethod || 'Efectivo') === method)
          .reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
        const completedAptSum = completedAptSalesList.reduce((sum, s) => {
          if (s.apartadoSalonMethods && typeof s.apartadoSalonMethods === 'object') {
            return sum + Number(s.apartadoSalonMethods[method] || 0);
          }
          return (s.paymentMethod || 'Efectivo') === method ? sum + getSaleSalonAmount(s) : sum;
        }, 0);
        const totalMethod = Math.round((directSalesSum + completedAptSum) * 100) / 100;
        grandTotalMethods = Math.round((grandTotalMethods + totalMethod) * 100) / 100;

        return `
          <div class="payment-method-box">
            <span class="payment-method-name">${escapeHtml(method)}</span>
            <strong class="payment-method-amount tabular">${formatMoney(totalMethod)}</strong>
            <span class="payment-method-sub tabular">Directas: ${formatMoney(directSalesSum)} · Apt. Completados: ${formatMoney(completedAptSum)}</span>
          </div>
        `;
      })
      .join('');

    document.getElementById('daily-payment-methods-grid').innerHTML = methodCardsHtml;
    document.getElementById('daily-methods-total-badge').textContent = `Caja Ventas del Día Hoy: ${formatMoney(grandTotalMethods)}`;

    const salesTotalBadge = document.getElementById('daily-sales-total-badge');
    if (salesTotalBadge) {
      salesTotalBadge.textContent = `Directas: ${formatMoney(directSalonSales)} · Apt. Completados: ${formatMoney(completedApartadosSalon)}`;
    }

    // Daily discounts / price modifications alert
    const dayDiscounts = [];
    daySales.forEach((sale) => {
      (sale.items || []).forEach((item) => {
        const origUnit = Number.isFinite(item.originalSalePrice) ? Number(item.originalSalePrice) : Number(item.salePrice);
        if (item.priceModified || (origUnit !== Number(item.salePrice) && item.discountReason)) {
          dayDiscounts.push({
            folio: sale.folio,
            time: formatTime(sale.timestamp),
            client: sale.client || 'Público general',
            serviceName: item.name,
            qty: item.qty,
            originalTotal: origUnit * item.qty,
            finalTotal: Number(item.salePrice) * item.qty,
            reason: item.discountReason || 'Sin motivo especificado',
          });
        }
      });
    });

    const discountAlertEl = document.getElementById('daily-discounts-alert');
    if (dayDiscounts.length === 0) {
      discountAlertEl.style.display = 'none';
      discountAlertEl.innerHTML = '';
    } else {
      discountAlertEl.style.display = 'flex';
      discountAlertEl.innerHTML = `
        <div class="discount-alert-header">
          <div class="discount-alert-title">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span>Alerta de Descuentos: ${dayDiscounts.length} ${dayDiscounts.length === 1 ? 'descuento realizado' : 'descuentos realizados'} en este día</span>
          </div>
          <span class="badge badge-warning tabular">${dayDiscounts.length}</span>
        </div>
        <div class="discount-alert-list">
          ${dayDiscounts
            .map(
              (d) => `
                <div class="discount-alert-row">
                  <div>
                    <strong>${formatFolio(d.folio)}</strong> · ${escapeHtml(d.time)} · ${escapeHtml(d.client)} — ${d.qty}× ${escapeHtml(d.serviceName)}
                    <div class="discount-alert-reason">Motivo: ${escapeHtml(d.reason)}</div>
                  </div>
                  <div class="tabular" style="white-space:nowrap;">
                    <span style="text-decoration:line-through; color:var(--text-muted);">${formatMoney(d.originalTotal)}</span>
                    → <strong>${formatMoney(d.finalTotal)}</strong>
                  </div>
                </div>
              `
            )
            .join('')}
        </div>
      `;
    }

    document.getElementById('daily-table-badge').textContent = `${daySales.length} ${daySales.length === 1 ? 'registro' : 'registros'}`;

    const container = document.getElementById('daily-table-container');
    if (daySales.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 20px;">
          <h3>Sin ventas registradas en esta fecha</h3>
          <p>Las ventas completadas en el Punto de Venta aparecerán aquí automáticamente.</p>
        </div>
      `;
    } else {
      container.innerHTML = renderDailySalesTableHtml(daySales, selectedDate);
    }

    renderDailyApartadosTracking([...aptRowsById.values()], totalApartadosCobradoHoy, totalSalon, selectedDate);
  }

  function renderDailySalesTableHtml(salesList, selectedDate) {
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th>Folio</th>
            <th>Fecha / Hora</th>
            <th>Cliente</th>
            <th>Servicios</th>
            <th>Método</th>
            <th class="text-right">En Caja Ventas (Salón)</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${salesList
            .map((sale) => {
              const servicesSummary = (sale.items || [])
                .map((i) => `${i.qty}× ${escapeHtml(i.name)} (${escapeHtml(i.stationName)})`)
                .join(', ');

              const receivedTodaySalon = getSaleSalonAmount(sale);
              let originNote = '';
              if (sale.fromApartadoFolio) {
                const apt = state.apartados.find((a) => Number(a.folio) === Number(sale.fromApartadoFolio));
                if (apt) {
                  const allPays = Array.isArray(apt.payments) ? apt.payments : [];
                  const liquidSalon = allPays
                    .filter((p) => p && getRecordDateKey(p.dateKey, p.timestamp) === selectedDate)
                    .reduce((sum, p) => sum + getApartadoPaymentSalonAmount(apt, p), 0);
                  const priorSalon = Math.max(0, Math.round((receivedTodaySalon - liquidSalon) * 100) / 100);
                  originNote = priorSalon > 0
                    ? `<div style="font-size:11px; color:var(--text-secondary);">De ${formatApartadoFolio(sale.fromApartadoFolio)} · Pasó completo de Caja Apartados (${formatMoney(priorSalon)} previo + ${formatMoney(liquidSalon)} liquidación)</div>`
                    : `<div style="font-size:11px; color:var(--text-secondary);">Liquidado desde ${formatApartadoFolio(sale.fromApartadoFolio)}</div>`;
                } else {
                  originNote = `<div style="font-size:11px; color:var(--text-secondary);">Pasó desde ${formatApartadoFolio(sale.fromApartadoFolio)}</div>`;
                }
              }

              const canEditClientPhone = isPrivilegedPriceRole();
              const visitNum = Number(sale.visitNumber) || 0;
              const phoneMetaHtml = sale.whatsapp
                ? `<div class="tabular" style="font-size:11.5px; color:var(--text-secondary);">WA: ${escapeHtml(sale.whatsapp)}${visitNum > 0 ? ` · Visita #${visitNum}` : ''}</div>`
                : `<div style="font-size:11px; color:var(--text-muted);">Sin teléfono para visitas</div>`;

              return `
                <tr>
                  <td><strong class="tabular">${formatFolio(sale.folio)}</strong></td>
                  <td class="tabular">${escapeHtml(sale.dateKey)} · ${formatTime(sale.timestamp)}</td>
                  <td>
                    <div>${sale.client ? escapeHtml(sale.client) : '<span style="color: var(--text-muted);">Público general</span>'}</div>
                    ${phoneMetaHtml}
                  </td>
                  <td>
                    <div>${servicesSummary}</div>
                    ${originNote}
                  </td>
                  <td><span class="badge badge-neutral">${escapeHtml(sale.paymentMethod)}</span></td>
                  <td class="text-right tabular" style="color:var(--success);"><strong>${formatMoney(receivedTodaySalon)}</strong></td>
                  <td class="text-right">
                    ${canEditClientPhone ? `<button type="button" class="btn-edit-ghost" data-edit-sale-phone="${escapeHtml(sale.id)}">Editar Tel.</button>` : ''}
                    <button type="button" class="btn-edit-ghost" data-view-sale="${escapeHtml(sale.id)}">Detalle</button>
                    <button type="button" class="btn-danger-ghost" data-delete-sale="${escapeHtml(sale.id)}">Eliminar</button>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function renderDailyApartadosTracking(rows, totalApartadosSalon, totalVentasDaySalon, selectedDate) {
    const sortedRows = rows.slice().sort((a, b) => new Date(b.latestTs || 0) - new Date(a.latestTs || 0));
    const badgeEl = document.getElementById('daily-apartados-badge');
    const totalBadgeEl = document.getElementById('daily-apartados-total-badge');
    const container = document.getElementById('daily-apartados-container');
    const trackingBar = document.getElementById('daily-apartados-tracking-bar');

    if (badgeEl) badgeEl.textContent = `${sortedRows.length} ${sortedRows.length === 1 ? 'apartado' : 'apartados'}`;
    if (totalBadgeEl) totalBadgeEl.textContent = `Mov. Apartados hoy: ${formatMoney(totalApartadosSalon)}`;

    const Ledger = window.TBCashLedger;
    const aptBox = Ledger && typeof Ledger.computeApartadosBoxSummary === 'function'
      ? Ledger.computeApartadosBoxSummary()
      : { temporarilyHeld: 0, cancelledRetainedTotal: 0, totalInApartadosBox: 0 };

    const pendingActive = state.apartados.filter((a) => a && a.status !== 'completed');
    const pendingSalonBalance = pendingActive.reduce((sum, a) => {
      const totalSal = a.totalSalon != null && Number.isFinite(Number(a.totalSalon)) ? Number(a.totalSalon) : Number(a.totalSale || 0);
      const paidSal = (Array.isArray(a.payments) ? a.payments : []).reduce((s, p) => s + getApartadoPaymentSalonAmount(a, p), 0);
      return sum + Math.max(0, totalSal - paidSal);
    }, 0);

    if (trackingBar) {
      trackingBar.innerHTML = `
        <div>
          <span>Caja de Apartados (Separada): <strong class="tabular" style="color:var(--accent-primary-hover);">${formatMoney(aptBox.totalInApartadosBox)}</strong> (Temporal ${formatMoney(aptBox.temporarilyHeld)} + Cancelados ${formatMoney(aptBox.cancelledRetainedTotal)})</span>
          <span style="margin-left:14px;">Caja Ventas del Día Hoy: <strong class="tabular" style="color:var(--text-primary);">${formatMoney(totalVentasDaySalon)}</strong></span>
        </div>
        <div>
          <span>Apartados activos pendientes: <strong class="tabular">${pendingActive.length}</strong> · Por cobrar al liquidar (Salón): <strong class="tabular">${formatMoney(pendingSalonBalance)}</strong></span>
        </div>
      `;
    }

    if (!container) return;

    if (sortedRows.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin cobros de apartados en ${escapeHtml(selectedDate)}</h3>
          <p>Los anticipos, abonos y liquidaciones cobrados en esta fecha aparecerán aquí para su seguimiento.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Folio / Hora</th>
            <th>Clienta</th>
            <th>Movimiento</th>
            <th>Servicios y Cita</th>
            <th class="text-right">Recibido Hoy (Salón)</th>
            <th class="text-right">Seguimiento (Resta Salón)</th>
            <th>Estado</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${sortedRows
            .map((r) => {
              const apt = r.apt;
              const servicesText = (apt.items || [])
                .map((i) => `${escapeHtml(i.name || '')} · ${escapeHtml(i.date || '')} ${escapeHtml(i.time || '')}`)
                .join(', ') || 'Servicio';
              let statusBadge = '<span class="badge badge-warning">Agendado</span>';
              if (apt.status === 'arrived') {
                statusBadge = '<span class="badge badge-station">Ya vino · En salón</span>';
              } else if (apt.status === 'completed') {
                statusBadge = `<span class="badge badge-success">Completado${apt.saleFolio ? ` · ${formatFolio(apt.saleFolio)}` : ''}</span>`;
              }
              return `
                <tr>
                  <td>
                    <strong class="tabular">${formatApartadoFolio(apt.folio)}</strong>
                    <div class="tabular" style="font-size:11px; color:var(--text-secondary);">${formatTime(r.latestTs)}</div>
                  </td>
                  <td>
                    <div><strong>${escapeHtml(apt.client)}</strong></div>
                    ${apt.phone ? `<div class="tabular" style="font-size:11px; color:var(--text-secondary);">${escapeHtml(apt.phone)}</div>` : ''}
                    ${apt.specialistName ? `<div style="font-size:11px; color:var(--accent-primary-hover); font-weight:600;">👩‍🎨 ${escapeHtml(apt.specialistName)}</div>` : ''}
                  </td>
                  <td>
                    <span class="badge badge-neutral">${escapeHtml(r.moveLabels.join(' + '))}</span>
                    <div style="font-size:11px; color:var(--text-secondary); margin-top:3px;">${escapeHtml(r.methods.join(', '))}</div>
                  </td>
                  <td style="font-size:12px;">${servicesText}</td>
                  <td class="text-right tabular" style="color:var(--success);"><strong>${formatMoney(r.paidTodaySalon)}</strong></td>
                  <td class="text-right tabular">
                    ${
                      r.remainingSalon > 0
                        ? `<strong>${formatMoney(r.remainingSalon)}</strong><div style="font-size:11px; color:var(--text-secondary);">Abonado: ${formatMoney(r.paidAllDaysSalon)}</div>`
                        : '<span style="color:var(--success); font-weight:700;">Liquidado</span>'
                    }
                  </td>
                  <td>${statusBadge}</td>
                  <td class="text-right">
                    ${
                      isPrivilegedPriceRole()
                        ? `<button type="button" class="btn-edit-ghost" data-edit-apt-phone="${escapeHtml(apt.id)}">Editar Tel.</button>`
                        : ''
                    }
                    ${
                      apt.status !== 'completed'
                        ? `<button type="button" class="btn-edit-ghost" data-manage-apt="${escapeHtml(apt.id)}">Seguimiento / Liquidar</button>`
                        : ''
                    }
                    <button type="button" class="btn-edit-ghost" data-ticket-apt="${escapeHtml(apt.id)}">Ticket</button>
                    <button type="button" class="btn-edit-ghost" data-share-apt="${escapeHtml(apt.id)}">Bloque WA</button>
                    <a class="btn-edit-ghost" href="${escapeHtml(buildInternalCalendarUrl(apt))}" style="text-decoration:none;">Agenda</a>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function renderSalesTableHtml(salesList, showDelete) {
    return `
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
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${salesList
            .map((sale) => {
              const servicesSummary = sale.items
                .map((i) => `${i.qty}× ${escapeHtml(i.name)} (${escapeHtml(i.stationName)})`)
                .join(', ');
              return `
                <tr>
                  <td><strong class="tabular">${formatFolio(sale.folio)}</strong></td>
                  <td class="tabular">${escapeHtml(sale.dateKey)} · ${formatTime(sale.timestamp)}</td>
                  <td>
                    <div>${sale.client ? escapeHtml(sale.client) : '<span style="color: var(--text-muted);">Público general</span>'}</div>
                    ${sale.whatsapp ? `<div class="tabular" style="font-size:11.5px; color:var(--text-secondary);">WA: ${escapeHtml(sale.whatsapp)}</div>` : ''}
                  </td>
                  <td>${servicesSummary}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(sale.paymentMethod)}</span></td>
                  <td class="text-right tabular">${formatMoney(sale.totalSalon)}</td>
                  <td class="text-right tabular"><strong>${formatMoney(sale.totalSale)}</strong></td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-view-sale="${escapeHtml(sale.id)}">Detalle</button>
                    ${
                      showDelete
                        ? `<button type="button" class="btn-danger-ghost" data-delete-sale="${escapeHtml(sale.id)}">Eliminar</button>`
                        : ''
                    }
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function openSaleDetailModal(saleId) {
    const sale = state.sales.find((s) => s.id === saleId);
    if (!sale) return;

    const itemsRows = sale.items
      .map(
        (item) => `
          <tr>
            <td>
              <div>${escapeHtml(item.name)}</div>
              ${
                item.priceModified && item.discountReason
                  ? `<div style="font-size:11px; color:var(--warning);">Motivo ajuste: ${escapeHtml(item.discountReason)}</div>`
                  : ''
              }
            </td>
            <td><span class="badge badge-station">${escapeHtml(item.stationName)}</span></td>
            <td class="text-right tabular">${item.qty}</td>
            <td class="text-right tabular">${formatMoney(item.salonPrice * item.qty)}</td>
            <td class="text-right tabular"><strong>${formatMoney(item.salePrice * item.qty)}</strong></td>
          </tr>
        `
      )
      .join('');

    openModal({
      title: `Ticket ${formatFolio(sale.folio)}`,
      bodyHtml: `
        <div style="display:flex; justify-content:space-between; font-size:13px; color:var(--text-secondary);">
          <span>Fecha: <strong style="color:var(--text-primary);">${escapeHtml(sale.dateKey)} · ${formatTime(sale.timestamp)}</strong></span>
          <span>Pago: <strong style="color:var(--text-primary);">${escapeHtml(sale.paymentMethod)}</strong></span>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:13px; color:var(--text-secondary);">
          <span>Cliente: <strong style="color:var(--text-primary);">${sale.client ? escapeHtml(sale.client) : 'Público general'}</strong></span>
          <span>WhatsApp: <strong class="tabular" style="color:var(--text-primary);">${sale.whatsapp ? escapeHtml(sale.whatsapp) : '—'}</strong></span>
        </div>
        <div style="border:1px solid var(--border-subtle); border-radius:10px; overflow:hidden; margin-top:4px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Servicio</th>
                <th>Estación</th>
                <th class="text-right">Cant.</th>
                <th class="text-right">Salón</th>
                <th class="text-right">Venta</th>
              </tr>
            </thead>
            <tbody>${itemsRows}</tbody>
          </table>
        </div>
        <div class="ticket-summary">
          <div class="summary-row">
            <span>Total Precio del Salón</span>
            <strong class="tabular">${formatMoney(sale.totalSalon)}</strong>
          </div>
          <div class="summary-row total">
            <span>Total Pagado</span>
            <strong class="tabular">${formatMoney(sale.totalSale)}</strong>
          </div>
        </div>
      `,
      buttons: [
        ...(isPrivilegedPriceRole()
          ? [
              {
                label: 'Editar Teléfono',
                className: 'btn btn-secondary',
                closeOnClick: false,
                onClick: () => openEditSalePhoneModal(sale.id),
              },
            ]
          : []),
        {
          label: 'Ver Ticket Cliente',
          className: 'btn btn-secondary',
          onClick: async () => {
            openReceiptModal(sale);
            const statusEl = document.getElementById('receipt-clipboard-status');
            try {
              const blob = await renderTicketToCanvasBlob(sale);
              currentReceiptBlob = blob;
              const res = await copyBlobToClipboard(blob);
              if (res.ok) {
                statusEl.className = 'receipt-status-pill';
                statusEl.textContent = '✓ Captura del ticket copiada al portapapeles.';
              } else {
                statusEl.className = 'receipt-status-pill warning';
                statusEl.textContent = 'Listo. Usa "Copiar Imagen" o "Descargar PNG".';
              }
            } catch {
              statusEl.className = 'receipt-status-pill warning';
              statusEl.textContent = 'Vista previa lista.';
            }
          },
        },
        { label: 'Cerrar', className: 'btn btn-primary' },
      ],
    });
  }

  function recalculateVisitNumbersForPhone(normalizedPhone) {
    if (!normalizedPhone) return;
    const matching = state.sales
      .filter((s) => s && normalizeWhatsappNumber(s.whatsapp) === normalizedPhone)
      .sort((a, b) => {
        const ta = new Date(a.timestamp || a.dateKey || 0).getTime() || 0;
        const tb = new Date(b.timestamp || b.dateKey || 0).getTime() || 0;
        if (ta !== tb) return ta - tb;
        return (Number(a.folio) || 0) - (Number(b.folio) || 0);
      });
    matching.forEach((s, idx) => {
      s.visitNumber = idx + 1;
    });
  }

  function applySalePhoneUpdate(saleId, rawPhoneInput) {
    if (!isPrivilegedPriceRole()) {
      showToast('Solo el Administrador o Gerente puede modificar el número de un cliente en Ventas del Día.', 'error');
      return { ok: false, error: 'Solo Administrador o Gerente puede modificar el teléfono.' };
    }
    const sale = state.sales.find((s) => s && s.id === saleId);
    if (!sale) return { ok: false, error: 'Venta no encontrada.' };

    const newPhone = String(rawPhoneInput || '').trim();
    const newNorm = normalizeWhatsappNumber(newPhone);
    if (!newNorm) {
      return { ok: false, error: 'Ingresa un número de teléfono válido (al menos 10 dígitos).' };
    }

    const oldNorm = normalizeWhatsappNumber(sale.whatsapp);
    sale.whatsapp = newPhone;
    sale.whatsappEditedBy = activeUser.name || activeUser.username;
    sale.whatsappEditedAt = new Date().toISOString();

    if (oldNorm && oldNorm !== newNorm) {
      recalculateVisitNumbersForPhone(oldNorm);
    }
    recalculateVisitNumbersForPhone(newNorm);

    let generatedCoupon = null;
    const reachedMilestone = getCouponMilestoneForVisit(sale.visitNumber);
    if (reachedMilestone) {
      const alreadyExists = state.coupons.some(
        (c) =>
          c &&
          c.phoneNormalized === newNorm &&
          Number(c.visitNumber) === Number(sale.visitNumber)
      );
      if (!alreadyExists && !sale.generatedCouponCode) {
        generatedCoupon = generateMilestoneCouponForVisit(
          sale.visitNumber,
          newNorm,
          sale.client || 'Clienta',
          sale.dateKey || getLocalDateKey(new Date())
        );
        if (generatedCoupon) {
          sale.generatedCouponCode = generatedCoupon.code;
          sale.generatedCouponReward = generatedCoupon.reward;
          sale.generatedCouponShortTitle = generatedCoupon.shortTitle;
        }
      }
    }

    if (sale.fromApartadoFolio) {
      const linkedApt = state.apartados.find((a) => a && Number(a.folio) === Number(sale.fromApartadoFolio));
      if (linkedApt) {
        linkedApt.phone = newPhone;
      }
    }

    state.retoques.forEach((r) => {
      if (r && r.saleId === sale.id) {
        r.whatsapp = newPhone;
      }
    });

    saveState();
    renderAll();
    updateClientVisitsPreview();

    return { ok: true, sale, generatedCoupon };
  }

  function openEditSalePhoneModal(saleId) {
    if (!isPrivilegedPriceRole()) {
      showToast('Solo el Administrador o Gerente puede modificar el número de un cliente en Ventas del Día.', 'error');
      return;
    }
    const sale = state.sales.find((s) => s && s.id === saleId);
    if (!sale) return;

    openModal({
      title: `Modificar Teléfono · ${formatFolio(sale.folio)}`,
      bodyHtml: `
        <div class="summary-row" style="margin-bottom:8px;">
          <span>Clienta: <strong>${escapeHtml(sale.client || 'Público general')}</strong></span>
          <span class="badge badge-station">Solo Admin / Gerente</span>
        </div>
        <div class="form-group" style="margin-bottom:10px;">
          <label class="form-label" for="edit-sale-phone-input">Número de teléfono / WhatsApp (10 dígitos)</label>
          <input type="tel" class="form-control tabular" id="edit-sale-phone-input" value="${escapeHtml(sale.whatsapp || '')}" placeholder="Ej. 5512345678" autocomplete="off" />
          <small id="edit-sale-phone-preview" class="field-hint" style="display:block; margin-top:6px;">
            Al guardar, esta venta quedará vinculada al conteo de visitas de este número.
          </small>
        </div>
        <div id="edit-sale-phone-error" style="display:none; color:var(--danger); font-size:12.5px; font-weight:600;"></div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Guardar Teléfono y Visita',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const val = document.getElementById('edit-sale-phone-input').value;
            const res = applySalePhoneUpdate(sale.id, val);
            if (!res.ok) {
              const errEl = document.getElementById('edit-sale-phone-error');
              if (errEl) {
                errEl.textContent = res.error;
                errEl.style.display = 'block';
              }
              return;
            }
            closeModal();
            showToast(
              `Teléfono actualizado (${res.sale.whatsapp}) · Visita #${res.sale.visitNumber} registrada.${res.generatedCoupon ? ` ¡Cupón ${res.generatedCoupon.code} generado!` : ''}`,
              'success'
            );
          },
        },
      ],
    });

    const inputEl = document.getElementById('edit-sale-phone-input');
    const previewEl = document.getElementById('edit-sale-phone-preview');
    if (inputEl && previewEl) {
      const updatePreview = () => {
        const errEl = document.getElementById('edit-sale-phone-error');
        if (errEl) errEl.style.display = 'none';
        const norm = normalizeWhatsappNumber(inputEl.value.trim());
        if (!norm) {
          previewEl.textContent = 'Ingresa al menos 10 dígitos para registrar su visita.';
          return;
        }
        const alreadySameSale = normalizeWhatsappNumber(sale.whatsapp) === norm;
        const count = getVisitsCountForPhone(inputEl.value.trim());
        const resultingVisit = alreadySameSale ? count : count + 1;
        previewEl.textContent = `Este número tendrá ${resultingVisit} visita(s) registrada(s) contando este ticket.`;
      };
      inputEl.addEventListener('input', updatePreview);
      updatePreview();
    }
  }

  function openEditApartadoPhoneModal(aptId) {
    if (!isPrivilegedPriceRole()) {
      showToast('Solo el Administrador o Gerente puede modificar el número de un cliente en Ventas del Día.', 'error');
      return;
    }
    const apt = state.apartados.find((a) => a && a.id === aptId);
    if (!apt) return;

    openModal({
      title: `Modificar Teléfono · ${formatApartadoFolio(apt.folio)}`,
      bodyHtml: `
        <div class="summary-row" style="margin-bottom:8px;">
          <span>Clienta: <strong>${escapeHtml(apt.client || 'Clienta')}</strong></span>
          <span class="badge badge-station">Solo Admin / Gerente</span>
        </div>
        <div class="form-group" style="margin-bottom:10px;">
          <label class="form-label" for="edit-apt-quick-phone">Número de teléfono / WhatsApp (10 dígitos)</label>
          <input type="tel" class="form-control tabular" id="edit-apt-quick-phone" value="${escapeHtml(apt.phone || '')}" placeholder="Ej. 5512345678" autocomplete="off" />
          <small class="field-hint" style="display:block; margin-top:6px;">
            Se actualizará en el apartado para registrar correctamente su visita al liquidar.
          </small>
        </div>
        <div id="edit-apt-quick-phone-error" style="display:none; color:var(--danger); font-size:12.5px; font-weight:600;"></div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Guardar Teléfono',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            if (!isPrivilegedPriceRole()) return;
            const rawVal = document.getElementById('edit-apt-quick-phone').value.trim();
            const norm = normalizeWhatsappNumber(rawVal);
            if (!norm) {
              const errEl = document.getElementById('edit-apt-quick-phone-error');
              if (errEl) {
                errEl.textContent = 'Ingresa un número de teléfono válido (al menos 10 dígitos).';
                errEl.style.display = 'block';
              }
              return;
            }
            apt.phone = rawVal;
            const linkedSale = state.sales.find(
              (s) => s && (Number(s.fromApartadoFolio) === Number(apt.folio) || (apt.saleFolio && Number(s.folio) === Number(apt.saleFolio)))
            );
            if (linkedSale) {
              applySalePhoneUpdate(linkedSale.id, rawVal);
            } else {
              saveState();
              renderAll();
            }
            closeModal();
            showToast(`Teléfono del apartado actualizado a ${rawVal}.`, 'success');
          },
        },
      ],
    });
  }

  function confirmDeleteSale(saleId) {
    const sale = state.sales.find((s) => s.id === saleId);
    if (!sale) return;

    openModal({
      title: 'Eliminar Venta',
      bodyHtml: `<p>¿Deseas eliminar el ticket <strong>${formatFolio(sale.folio)}</strong> por <strong>${formatMoney(sale.totalSale)}</strong>? Esta acción no se puede deshacer.</p>`,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Eliminar Venta',
          className: 'btn btn-primary',
          onClick: () => {
            state.sales = state.sales.filter((s) => s.id !== saleId);
            saveState();
            renderActiveTab();
            showToast(`Ticket ${formatFolio(sale.folio)} eliminado.`, 'info');
          },
        },
      ],
    });
  }

  // =========================================================================
  // TAB 3: VENTAS POR SEMANA, MES Y AÑO
  // =========================================================================

  function getWeekBounds(dateKey) {
    const ref = parseLocalDate(dateKey);
    const dayOfWeek = ref.getDay(); // 0 = Sun, 1 = Mon...
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(ref);
    monday.setDate(ref.getDate() + diffToMonday);
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    return { start: monday, end: sunday };
  }

  function renderPeriodsView() {
    document.querySelectorAll('[data-period]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.period === state.periodMode);
    });

    const weekInput = document.getElementById('period-week-input');
    const monthInput = document.getElementById('period-month-input');
    const yearInput = document.getElementById('period-year-input');

    weekInput.style.display = state.periodMode === 'week' ? 'block' : 'none';
    monthInput.style.display = state.periodMode === 'month' ? 'block' : 'none';
    yearInput.style.display = state.periodMode === 'year' ? 'block' : 'none';

    weekInput.value = state.periodWeekRef;
    monthInput.value = state.periodMonthRef;
    yearInput.value = String(state.periodYearRef);

    let filteredSales = [];
    let rangeLabel = '';
    let buckets = [];

    if (state.periodMode === 'week') {
      const { start, end } = getWeekBounds(state.periodWeekRef);
      const startKey = getLocalDateKey(start);
      const endKey = getLocalDateKey(end);
      rangeLabel = `${formatShortDate(start)} — ${formatShortDate(end)}`;
      filteredSales = state.sales.filter((s) => s.dateKey >= startKey && s.dateKey <= endKey);

      const dayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
      buckets = dayLabels.map((label, idx) => {
        const d = new Date(start);
        d.setDate(start.getDate() + idx);
        const key = getLocalDateKey(d);
        const total = filteredSales
          .filter((s) => s.dateKey === key)
          .reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
        return { label: `${label} ${d.getDate()}`, value: total };
      });
      document.getElementById('period-chart-title').textContent = 'Ingresos del Salón por Día (Precio Salón)';
    } else if (state.periodMode === 'month') {
      const [yearStr, monthStr] = state.periodMonthRef.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const daysInMonth = new Date(year, month, 0).getDate();
      const monthDate = new Date(year, month - 1, 1);
      rangeLabel = monthDate.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
      rangeLabel = rangeLabel.charAt(0).toUpperCase() + rangeLabel.slice(1);

      const prefix = `${yearStr}-${monthStr}-`;
      filteredSales = state.sales.filter((s) => s.dateKey.startsWith(prefix));

      buckets = Array.from({ length: daysInMonth }, (_, idx) => {
        const dayNum = idx + 1;
        const key = `${prefix}${String(dayNum).padStart(2, '0')}`;
        const total = filteredSales
          .filter((s) => s.dateKey === key)
          .reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
        return { label: String(dayNum), value: total };
      });
      document.getElementById('period-chart-title').textContent = 'Ingresos Diarios del Mes (Precio Salón)';
    } else {
      const yearStr = String(state.periodYearRef);
      rangeLabel = `Año ${yearStr}`;
      filteredSales = state.sales.filter((s) => s.dateKey.startsWith(`${yearStr}-`));

      const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      buckets = monthNames.map((label, idx) => {
        const prefix = `${yearStr}-${String(idx + 1).padStart(2, '0')}-`;
        const total = filteredSales
          .filter((s) => s.dateKey.startsWith(prefix))
          .reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
        return { label, value: total };
      });
      document.getElementById('period-chart-title').textContent = 'Ingresos Mensuales del Año (Precio Salón)';
    }

    filteredSales.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const totalSale = filteredSales.reduce((sum, s) => sum + Number(s.totalSale), 0);
    const totalSalon = filteredSales.reduce((sum, s) => sum + getSaleSalonAmount(s), 0);
    const avgTicket = filteredSales.length > 0 ? totalSalon / filteredSales.length : 0;

    document.getElementById('period-range-label').textContent = rangeLabel;
    document.getElementById('period-kpi-count').textContent = String(filteredSales.length);
    document.getElementById('period-kpi-sale').textContent = formatMoney(totalSale);
    document.getElementById('period-kpi-salon').textContent = formatMoney(totalSalon);
    document.getElementById('period-kpi-avg').textContent = formatMoney(avgTicket);
    document.getElementById('period-table-badge').textContent = `${filteredSales.length} ${filteredSales.length === 1 ? 'registro' : 'registros'}`;

    renderBarChart(buckets);
    renderStationBreakdown(filteredSales);

    const tableContainer = document.getElementById('period-table-container');
    if (filteredSales.length === 0) {
      tableContainer.innerHTML = `
        <div class="empty-state" style="margin: 20px;">
          <h3>Sin ventas en este periodo</h3>
          <p>No hay tickets registrados para el rango seleccionado (${escapeHtml(rangeLabel)}).</p>
        </div>
      `;
    } else {
      tableContainer.innerHTML = renderSalesTableHtml(filteredSales, false);
    }
  }

  function renderBarChart(buckets) {
    const chartEl = document.getElementById('period-bar-chart');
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

  function renderStationBreakdown(filteredSales) {
    const container = document.getElementById('period-station-breakdown');
    const badge = document.getElementById('period-stations-badge');

    const map = new Map();
    filteredSales.forEach((sale) => {
      sale.items.forEach((item) => {
        const key = item.stationName || 'Sin estación';
        const current = map.get(key) || { name: key, qty: 0, sale: 0, salon: 0 };
        current.qty += item.qty;
        current.sale += item.salePrice * item.qty;
        current.salon += item.salonPrice * item.qty;
        map.set(key, current);
      });
    });

    const rows = Array.from(map.values()).sort((a, b) => b.sale - a.sale);
    badge.textContent = `${rows.length} ${rows.length === 1 ? 'estación' : 'estaciones'}`;

    if (rows.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 28px 18px;">
          <p>Aquí verás el acumulado por estación cuando haya ventas en el periodo.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = rows
      .map(
        (row) => `
          <div class="breakdown-row">
            <div>
              <strong>${escapeHtml(row.name)}</strong>
              <div style="font-size:12px; color:var(--text-secondary);">${row.qty} ${row.qty === 1 ? 'servicio' : 'servicios'} · Salón: ${formatMoney(row.salon)}</div>
            </div>
            <strong class="tabular" style="font-size:15px; color:var(--accent-primary-hover);">${formatMoney(row.sale)}</strong>
          </div>
        `
      )
      .join('');
  }

  // =========================================================================
  // TAB 4: CONFIGURACIÓN (Estaciones, Servicios y Precios)
  // =========================================================================

  function renderConfigView() {
    renderConfigStations();
    renderConfigServiceFormSelect();
    renderConfigServicesTable();
  }

  function renderConfigStations() {
    const listEl = document.getElementById('config-stations-list');
    document.getElementById('config-stations-badge').textContent = String(state.stations.length);

    if (state.stations.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state" style="padding: 32px 16px;">
          <h3>Sin estaciones</h3>
          <p>Agrega tu primera estación arriba para poder asignar tus servicios.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.stations
      .map((station) => {
        const count = state.services.filter((s) => s.stationId === station.id).length;
        return `
          <div class="station-item">
            <div class="station-item-info">
              <strong>${escapeHtml(station.name)}</strong>
              <span>${count} ${count === 1 ? 'servicio asignado' : 'servicios asignados'}</span>
            </div>
            <button type="button" class="btn-danger-ghost" data-delete-station="${escapeHtml(station.id)}">Eliminar</button>
          </div>
        `;
      })
      .join('');
  }

  function renderConfigServiceFormSelect() {
    const selectEl = document.getElementById('service-station-select');
    const submitBtn = document.getElementById('btn-submit-service');

    if (state.stations.length === 0) {
      selectEl.innerHTML = '<option value="">Primero agrega una estación</option>';
      selectEl.disabled = true;
      submitBtn.disabled = true;
      return;
    }

    selectEl.disabled = false;
    submitBtn.disabled = false;
    selectEl.innerHTML = getSortedStationsList()
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
      .join('');
  }

  function renderConfigServicesTable() {
    const container = document.getElementById('config-services-container');
    const badgeEl = document.getElementById('config-services-badge');
    const stFilterEl = document.getElementById('config-services-station-filter');
    const sortEl = document.getElementById('config-services-sort');
    const searchEl = document.getElementById('config-services-search');

    const sortedStations = getSortedStationsList();
    if (stFilterEl) {
      if (state.configServicesStationFilter !== 'all' && state.configServicesStationFilter !== '__none__' && !sortedStations.some((s) => s.id === state.configServicesStationFilter)) {
        state.configServicesStationFilter = 'all';
      }
      stFilterEl.innerHTML = [
        '<option value="all">Todas las estaciones</option>',
        ...sortedStations.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`),
        '<option value="__none__">Sin estación asignada</option>',
      ].join('');
      stFilterEl.value = state.configServicesStationFilter || 'all';
    }
    if (sortEl) {
      sortEl.value = state.configServicesSort || 'station_az';
    }
    if (searchEl && searchEl.value !== state.configServicesSearch) {
      searchEl.value = state.configServicesSearch || '';
    }

    if (state.services.length === 0) {
      if (badgeEl) badgeEl.textContent = '0 servicios';
      container.innerHTML = `
        <div class="empty-state" style="margin: 20px;">
          <h3>Sin servicios registrados</h3>
          <p>Registra servicios arriba indicando su estación, precio de venta y precio del salón.</p>
        </div>
      `;
      return;
    }

    const q = String(state.configServicesSearch || '').trim().toLowerCase();
    const stFilter = state.configServicesStationFilter || 'all';
    const filtered = state.services.filter((srv) => {
      const hasValidStation = Boolean(srv.stationId && state.stations.some((s) => s.id === srv.stationId));
      if (stFilter === '__none__' && hasValidStation) return false;
      if (stFilter !== 'all' && stFilter !== '__none__' && srv.stationId !== stFilter) return false;
      if (q) {
        const stName = getStationName(srv.stationId).toLowerCase();
        if (!String(srv.name || '').toLowerCase().includes(q) && !stName.includes(q)) return false;
      }
      return true;
    });

    const sortMode = state.configServicesSort || 'station_az';
    const displayed = sortServicesList(filtered, sortMode);

    if (badgeEl) {
      badgeEl.textContent = displayed.length === state.services.length
        ? `${state.services.length} ${state.services.length === 1 ? 'servicio' : 'servicios'}`
        : `${displayed.length} de ${state.services.length} servicios`;
    }

    if (displayed.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 20px;">
          <h3>Sin coincidencias</h3>
          <p>No hay servicios que coincidan con esa estación o búsqueda.</p>
        </div>
      `;
      return;
    }

    const stationOptionsHtml = (selectedId) => {
      const hasMatch = state.stations.some((s) => s.id === selectedId);
      const placeholder = hasMatch ? '' : '<option value="" selected>Sin estación (asignar)</option>';
      return (
        placeholder +
        sortedStations
          .map(
            (s) =>
              `<option value="${escapeHtml(s.id)}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
          )
          .join('')
      );
    };

    const groupByStationHeader = sortMode === 'station_az' || sortMode === 'station_za';
    let lastStationGroup = null;
    const rowsHtml = displayed
      .map((service) => {
        const stLabel = service.stationId && state.stations.some((s) => s.id === service.stationId)
          ? getStationName(service.stationId)
          : 'Sin estación asignada';
        let groupRow = '';
        if (groupByStationHeader && stLabel !== lastStationGroup) {
          lastStationGroup = stLabel;
          groupRow = `
            <tr class="cfg-station-group-row" style="background:#f6eff4;">
              <td colspan="5" style="padding:7px 12px; font-size:11.5px; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; color:#7d2552;">
                📍 ${escapeHtml(stLabel)}
              </td>
            </tr>
          `;
        }
        return `${groupRow}
          <tr>
            <td>
              <input type="text" class="inline-select" style="width:100%; min-width:190px; font-weight:600;" value="${escapeHtml(service.name)}" data-edit-service-name="${escapeHtml(service.id)}" aria-label="Nombre de ${escapeHtml(service.name)}" autocomplete="off" />
            </td>
            <td>
              <select class="inline-select" data-edit-station="${escapeHtml(service.id)}" aria-label="Estación de ${escapeHtml(service.name)}">
                ${stationOptionsHtml(service.stationId)}
              </select>
            </td>
            <td class="text-right">
              <input type="number" class="inline-price-input tabular" min="0" step="0.01" value="${Number(service.salePrice).toFixed(2)}" data-edit-sale-price="${escapeHtml(service.id)}" aria-label="Precio de venta de ${escapeHtml(service.name)}" />
            </td>
            <td class="text-right">
              <input type="number" class="inline-price-input tabular" min="0" step="0.01" value="${Number(service.salonPrice).toFixed(2)}" data-edit-salon-price="${escapeHtml(service.id)}" aria-label="Precio del salón de ${escapeHtml(service.name)}" />
            </td>
            <td class="text-right">
              <button type="button" class="btn-danger-ghost" data-delete-service="${escapeHtml(service.id)}">Eliminar</button>
            </td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Servicio</th>
            <th>Estación Asignada</th>
            <th class="text-right">Precio de Venta</th>
            <th class="text-right">Precio del Salón</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    `;
  }

  function handleAddStation(e) {
    e.preventDefault();
    const input = document.getElementById('station-name-input');
    const name = input.value.trim();
    if (!name) return;

    const exists = state.stations.some((s) => s.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      showToast('Ya existe una estación con ese nombre.', 'error');
      return;
    }

    state.stations.push({ id: generateId('st'), name });
    saveState();
    input.value = '';
    renderAll();
    showToast(`Estación "${name}" agregada.`, 'success');
  }

  function confirmDeleteStation(stationId) {
    const station = state.stations.find((s) => s.id === stationId);
    if (!station) return;

    const assignedCount = state.services.filter((s) => s.stationId === stationId).length;
    const warningMsg =
      assignedCount > 0
        ? `Esta estación tiene <strong>${assignedCount}</strong> ${assignedCount === 1 ? 'servicio asignado' : 'servicios asignados'}. Si la eliminas, esos servicios quedarán como <em>Sin estación</em> hasta que los reasignes.`
        : '¿Seguro que deseas eliminar esta estación?';

    openModal({
      title: `Eliminar "${station.name}"`,
      bodyHtml: `<p>${warningMsg}</p>`,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Eliminar Estación',
          className: 'btn btn-primary',
          onClick: () => {
            state.stations = state.stations.filter((s) => s.id !== stationId);
            state.services = state.services.map((srv) =>
              srv.stationId === stationId ? { ...srv, stationId: '' } : srv
            );
            saveState();
            renderAll();
            showToast(`Estación "${station.name}" eliminada.`, 'info');
          },
        },
      ],
    });
  }

  function handleAddService(e) {
    e.preventDefault();
    const nameInput = document.getElementById('service-name-input');
    const stationSelect = document.getElementById('service-station-select');
    const saleInput = document.getElementById('service-sale-price-input');
    const salonInput = document.getElementById('service-salon-price-input');

    const name = nameInput.value.trim();
    const stationId = stationSelect.value;
    const salePrice = Number(saleInput.value);
    const salonPrice = Number(salonInput.value);

    if (!name || !stationId) {
      showToast('Completa el nombre y selecciona una estación.', 'error');
      return;
    }

    if (!Number.isFinite(salePrice) || salePrice < 0 || !Number.isFinite(salonPrice) || salonPrice < 0) {
      showToast('Ingresa precios válidos mayores o iguales a cero.', 'error');
      return;
    }

    state.services.push({
      id: generateId('srv'),
      name,
      stationId,
      salePrice,
      salonPrice,
    });

    saveState();
    nameInput.value = '';
    saleInput.value = '';
    salonInput.value = '';
    renderAll();
    showToast(`Servicio "${name}" agregado.`, 'success');
  }

  function updateServiceField(serviceId, field, rawValue) {
    const service = state.services.find((s) => s.id === serviceId);
    if (!service) return;

    if (field === 'name') {
      const nextName = String(rawValue || '').trim();
      if (!nextName) {
        showToast('El nombre del servicio no puede quedar vacío.', 'error');
        renderConfigServicesTable();
        return;
      }
      if (nextName === service.name) return;
      service.name = nextName;
      saveState();
      renderAll();
      showToast(`Nombre del servicio actualizado a "${nextName}".`, 'success');
      return;
    }

    if (field === 'stationId') {
      service.stationId = rawValue;
      saveState();
      renderAll();
      showToast(`Estación actualizada para "${service.name}".`, 'success');
      return;
    }

    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0) {
      showToast('El precio debe ser un número mayor o igual a 0.', 'error');
      renderConfigServicesTable();
      return;
    }

    service[field] = num;
    saveState();
    renderPosServicesGrid();
    showToast(
      `${field === 'salePrice' ? 'Precio de venta' : 'Precio del salón'} actualizado para "${service.name}".`,
      'success'
    );
  }

  function confirmDeleteService(serviceId) {
    const service = state.services.find((s) => s.id === serviceId);
    if (!service) return;

    openModal({
      title: 'Eliminar Servicio',
      bodyHtml: `<p>¿Seguro que deseas eliminar el servicio <strong>${escapeHtml(service.name)}</strong> del catálogo?</p>`,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Eliminar',
          className: 'btn btn-primary',
          onClick: () => {
            state.services = state.services.filter((s) => s.id !== serviceId);
            state.cart = state.cart.filter((c) => c.serviceId !== serviceId);
            saveState();
            renderAll();
            showToast(`Servicio "${service.name}" eliminado.`, 'info');
          },
        },
      ],
    });
  }

  // =========================================================================
  // Event Listeners & Initialization
  // =========================================================================

  function bindEvents() {
    // Hamburger sidebar toggle & click-outside close (when sidebar exists)
    const toggleSidebarBtn = document.getElementById('btn-toggle-sidebar');
    if (toggleSidebarBtn) {
      toggleSidebarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSidebar();
      });
    }

    const sidebarBackdropEl = document.getElementById('sidebar-backdrop');
    if (sidebarBackdropEl) sidebarBackdropEl.addEventListener('click', closeSidebar);

    document.addEventListener('click', (e) => {
      if (state.sidebarCollapsed) return;
      const clickedSidebar = e.target.closest('#sidebar');
      const clickedToggle = e.target.closest('#btn-toggle-sidebar');
      if (!clickedSidebar && !clickedToggle) {
        closeSidebar();
      }
    });

    const gearConfigBtn = document.getElementById('btn-pv-config-gear');
    if (gearConfigBtn) {
      gearConfigBtn.addEventListener('click', () => {
        if (state.activeTab === 'config') {
          switchTab(lastNonConfigTab || 'vender');
          return;
        }
        manualCashOpenRequested = false;
        switchTab('config');
      });
    }

    const configBackBtn = document.getElementById('btn-config-back-pos');
    if (configBackBtn) {
      configBackBtn.addEventListener('click', () => {
        switchTab(lastNonConfigTab || 'vender');
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSidebar();
        closeAplazoPosModal();
        closeCashCloseModal();
      }
    });

    // Aplazo POS iframe modal
    const APLAZO_POS_URL = 'https://posui.aplazo.mx/authorization/login';

    function openAplazoPosModal(selectPaymentMethod = false) {
      const modal = document.getElementById('aplazo-pos-modal');
      const iframe = document.getElementById('aplazo-pos-iframe');
      const totalEl = document.getElementById('aplazo-modal-ticket-total');
      if (!modal || !iframe) return;

      if (selectPaymentMethod) {
        const paySelect = document.getElementById('sale-payment');
        if (paySelect) paySelect.value = 'Aplazo';
      }

      const currentTotal = state.cart.reduce((sum, item) => sum + item.salePrice * item.qty, 0);
      if (totalEl) totalEl.textContent = formatMoney(currentTotal);

      if (!iframe.getAttribute('src')) {
        iframe.src = APLAZO_POS_URL;
      }

      modal.classList.add('open');
    }

    function closeAplazoPosModal() {
      const modal = document.getElementById('aplazo-pos-modal');
      if (modal) modal.classList.remove('open');
    }

    document.getElementById('btn-open-aplazo-pos').addEventListener('click', () => {
      openAplazoPosModal(false);
    });

    document.getElementById('btn-ticket-open-aplazo').addEventListener('click', () => {
      openAplazoPosModal(true);
    });

    document.getElementById('btn-aplazo-close').addEventListener('click', closeAplazoPosModal);

    document.getElementById('aplazo-pos-modal').addEventListener('click', (e) => {
      if (e.target.id === 'aplazo-pos-modal') closeAplazoPosModal();
    });

    document.getElementById('btn-aplazo-reload').addEventListener('click', () => {
      const iframe = document.getElementById('aplazo-pos-iframe');
      if (iframe) iframe.src = APLAZO_POS_URL;
    });

    document.getElementById('btn-aplazo-use-method').addEventListener('click', () => {
      const paySelect = document.getElementById('sale-payment');
      if (paySelect) paySelect.value = 'Aplazo';
      closeAplazoPosModal();
      switchTab('vender');
      if (state.cart.length > 0 || state.appliedCoupon) {
        setTicketStep(2);
      }
      showToast('Método de pago actualizado a Aplazo en el ticket.', 'success');
    });

    // Sidebar navigation
    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        closeSidebar();
      });
    });

    const pvLogoutBtn = document.getElementById('btn-pv-logout');
    if (pvLogoutBtn) {
      pvLogoutBtn.addEventListener('click', () => {
        if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
        else {
          sessionStorage.removeItem('tb_active_user');
          window.location.replace('index.html');
        }
      });
    }

    // Ticket 3-step wizard controls
    document.querySelectorAll('[data-ticket-step]').forEach((pill) => {
      pill.addEventListener('click', () => setTicketStep(Number(pill.dataset.ticketStep)));
    });

    document.getElementById('btn-step1-next').addEventListener('click', () => setTicketStep(2));
    document.getElementById('btn-step2-back').addEventListener('click', () => setTicketStep(1));
    document.getElementById('btn-step2-next').addEventListener('click', () => setTicketStep(3));
    document.getElementById('btn-step3-back').addEventListener('click', () => setTicketStep(2));

    document.getElementById('sale-whatsapp').addEventListener('input', updateClientVisitsPreview);

    // Step 2: Quién realizó cada servicio
    document.getElementById('step2-performers-box').addEventListener('change', (e) => {
      const performers = getSalonServicePerformers();
      const applyAllSel = e.target.closest('#step2-apply-all-performer');
      if (applyAllSel) {
        const chosen = performers.find((p) => p.id === applyAllSel.value);
        const pId = chosen ? chosen.id : '';
        const pUser = chosen ? chosen.username : '';
        const pName = chosen ? chosen.name || chosen.username : '';
        state.cart.forEach((item) => {
          item.performedByUserId = pId;
          item.performedByUsername = pUser;
          item.performedByName = pName;
        });
        if (state.appliedCoupon) {
          state.couponPerformedByUserId = pId;
          state.couponPerformedByUsername = pUser;
          state.couponPerformedByName = pName;
        }
        renderStep2Performers();
        return;
      }

      const itemSel = e.target.closest('[data-item-performer]');
      if (itemSel) {
        const targetItem = state.cart.find((c) => c.serviceId === itemSel.dataset.itemPerformer);
        if (!targetItem) return;
        const chosen = performers.find((p) => p.id === itemSel.value);
        targetItem.performedByUserId = chosen ? chosen.id : '';
        targetItem.performedByUsername = chosen ? chosen.username : '';
        targetItem.performedByName = chosen ? chosen.name || chosen.username : '';
        return;
      }

      const couponSel = e.target.closest('#step2-coupon-performer');
      if (couponSel) {
        const chosen = performers.find((p) => p.id === couponSel.value);
        state.couponPerformedByUserId = chosen ? chosen.id : '';
        state.couponPerformedByUsername = chosen ? chosen.username : '';
        state.couponPerformedByName = chosen ? chosen.name || chosen.username : '';
      }
    });

    // Coupon input & manager in Step 1
    document.getElementById('btn-apply-coupon').addEventListener('click', () => {
      applyCouponCode(document.getElementById('coupon-code-input').value);
    });

    const openCouponGenBtn = document.getElementById('btn-open-coupon-gen');
    if (openCouponGenBtn && window.TBSessionManager && !window.TBSessionManager.hasSectionAccess('cupon')) {
      openCouponGenBtn.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('Tu política de seguridad no tiene permiso para el Generador de Cupones.', 'error');
      });
    }

    document.getElementById('coupon-code-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCouponCode(e.target.value);
      }
    });

    // POS station pills
    document.getElementById('pos-station-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-station]');
      if (!btn) return;
      state.posStationFilter = btn.dataset.station;
      renderPosStationFilters();
      renderPosServicesGrid();
    });

    // POS search
    document.getElementById('pos-search').addEventListener('input', (e) => {
      state.posSearch = e.target.value;
      renderPosServicesGrid();
    });

    // Add service to cart
    document.getElementById('pos-services-container').addEventListener('click', (e) => {
      const card = e.target.closest('[data-add-service]');
      if (!card) return;
      addServiceToCart(card.dataset.addService);
    });

    // Cart qty controls, price modification & applied coupon removal
    document.getElementById('ticket-items-list').addEventListener('click', (e) => {
      const editPriceBtn = e.target.closest('[data-edit-ticket-price]');
      if (editPriceBtn) {
        openEditTicketPriceModal(editPriceBtn.dataset.editTicketPrice);
        return;
      }
      const removeCouponBtn = e.target.closest('[data-remove-ticket-coupon]');
      if (removeCouponBtn) {
        state.appliedCoupon = null;
        state.couponPerformedByUserId = '';
        state.couponPerformedByUsername = '';
        state.couponPerformedByName = '';
        document.getElementById('coupon-code-input').value = '';
        renderCouponFeedback(null, '');
        renderTicket();
        return;
      }
      const decBtn = e.target.closest('[data-cart-dec]');
      if (decBtn) return updateCartQty(decBtn.dataset.cartDec, -1);
      const incBtn = e.target.closest('[data-cart-inc]');
      if (incBtn) return updateCartQty(incBtn.dataset.cartInc, 1);
    });

    document.getElementById('btn-clear-ticket').addEventListener('click', () => {
      state.cart = [];
      state.appliedCoupon = null;
      state.couponPerformedByUserId = '';
      state.couponPerformedByUsername = '';
      state.couponPerformedByName = '';
      state.retoqueChoice = '';
      state.retoqueDate = '';
      document.getElementById('coupon-code-input').value = '';
      const retoqueDateEl = document.getElementById('sale-retoque-date');
      if (retoqueDateEl) retoqueDateEl.value = '';
      renderCouponFeedback(null, '');
      syncStep3RetoqueUi();
      renderTicket();
    });

    // Step 3: Retoque posterior obligatorio
    document.querySelectorAll('[data-retoque-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const choice = btn.dataset.retoqueChoice === 'si' ? 'si' : 'no';
        state.retoqueChoice = choice;
        if (choice === 'no') {
          state.retoqueDate = '';
        }
        syncStep3RetoqueUi();
        persistUiDraft();
        if (choice === 'si') {
          const dateEl = document.getElementById('sale-retoque-date');
          if (dateEl && !dateEl.value) dateEl.focus();
        }
      });
    });

    document.getElementById('sale-retoque-date').addEventListener('change', (e) => {
      state.retoqueChoice = 'si';
      state.retoqueDate = e.target.value || '';
      syncStep3RetoqueUi();
      persistUiDraft();
    });

    document.querySelectorAll('[data-retoque-days]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const days = Number(chip.dataset.retoqueDays) || 15;
        state.retoqueChoice = 'si';
        state.retoqueDate = addDaysToDateKey(getLocalDateKey(new Date()), days);
        syncStep3RetoqueUi();
        persistUiDraft();
      });
    });

    document.getElementById('btn-complete-sale').addEventListener('click', completeSale);
    const salePaySel = document.getElementById('sale-payment');
    if (salePaySel) salePaySel.addEventListener('change', syncTicketGiftCardBox);
    const saleGcInput = document.getElementById('sale-giftcard-code');
    if (saleGcInput) saleGcInput.addEventListener('input', syncTicketGiftCardBox);

    // Customer receipt modal controls
    document.getElementById('btn-receipt-close').addEventListener('click', closeReceiptModal);
    document.getElementById('receipt-modal').addEventListener('click', (e) => {
      if (e.target.id === 'receipt-modal') closeReceiptModal();
    });

    document.getElementById('btn-receipt-copy').addEventListener('click', async () => {
      if (!currentReceiptSale) return;
      const statusEl = document.getElementById('receipt-clipboard-status');
      const blob = await getCurrentReceiptBlob();
      if (!blob) return;
      const res = await copyBlobToClipboard(blob);
      if (res.ok) {
        statusEl.className = 'receipt-status-pill';
        statusEl.textContent = '✓ Captura del ticket copiada. En WhatsApp presiona Ctrl+V (Pegar).';
        showToast('Imagen del ticket copiada al portapapeles.', 'success');
      } else {
        statusEl.className = 'receipt-status-pill warning';
        statusEl.textContent = 'Tu navegador bloqueó el portapapeles automático. Usa "Descargar PNG".';
        showToast('No se pudo copiar automáticamente; puedes usar Descargar PNG.', 'error');
      }
    });

    document.getElementById('btn-receipt-download').addEventListener('click', async () => {
      if (!currentReceiptSale) return;
      const blob = await getCurrentReceiptBlob();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const prefix = currentReceiptKind === 'apartado' ? 'apartado' : 'ticket';
      a.download = `${prefix}-${String(currentReceiptSale.folio).padStart(4, '0')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    document.getElementById('btn-receipt-whatsapp').addEventListener('click', () => {
      if (!currentReceiptSale) return;
      const url =
        currentReceiptKind === 'apartado'
          ? buildApartadoWhatsappUrl(currentReceiptSale)
          : buildWhatsappUrl(currentReceiptSale);
      window.open(url, '_blank', 'noopener');
    });

    // Apartados controls
    document.getElementById('apt-service-search').addEventListener('input', renderApartadosServiceSelect);
    document.getElementById('btn-apt-add-service').addEventListener('click', addServiceToApartadoDraft);

    document.getElementById('apt-draft-items').addEventListener('click', (e) => {
      const editPriceBtn = e.target.closest('[data-edit-apt-draft-price]');
      if (editPriceBtn) {
        openEditApartadoDraftPriceModal(editPriceBtn.dataset.editAptDraftPrice);
        return;
      }
      const btn = e.target.closest('[data-remove-apt-draft]');
      if (!btn) return;
      state.apartadoDraftItems = state.apartadoDraftItems.filter((i) => i.uid !== btn.dataset.removeAptDraft);
      renderApartadoDraftList();
      updateApartadoDraftTotals();
    });

    document.getElementById('apt-draft-items').addEventListener('change', (e) => {
      const dateInput = e.target.closest('[data-edit-apt-date]');
      if (dateInput) {
        const target = state.apartadoDraftItems.find((i) => i.uid === dateInput.dataset.editAptDate);
        if (target) target.date = dateInput.value;
      }
      const timeInput = e.target.closest('[data-edit-apt-time]');
      if (timeInput) {
        const target = state.apartadoDraftItems.find((i) => i.uid === timeInput.dataset.editAptTime);
        if (target) target.time = timeInput.value;
      }
    });

    document.getElementById('apt-deposit-input').addEventListener('input', () => {
      updateApartadoDraftTotals();
      syncApartadoGiftCardBox();
    });
    const aptDepMethodSel = document.getElementById('apt-deposit-method');
    if (aptDepMethodSel) aptDepMethodSel.addEventListener('change', syncApartadoGiftCardBox);
    const aptGcCodeInput = document.getElementById('apt-giftcard-code');
    if (aptGcCodeInput) aptGcCodeInput.addEventListener('input', syncApartadoGiftCardBox);

    document.getElementById('btn-apt-clear').addEventListener('click', () => {
      state.apartadoDraftItems = [];
      document.getElementById('apt-client').value = '';
      document.getElementById('apt-phone').value = '';
      document.getElementById('apt-service-search').value = '';
      document.getElementById('apt-deposit-input').value = '';
      renderApartadosServiceSelect();
      renderApartadoDraftList();
      updateApartadoDraftTotals();
    });

    document.getElementById('btn-apt-submit').addEventListener('click', confirmCreateApartado);

    document.querySelectorAll('[data-apt-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.apartadoFilter = btn.dataset.aptFilter;
        renderApartadosTable();
      });
    });

    document.getElementById('apt-search').addEventListener('input', (e) => {
      state.apartadoSearch = e.target.value;
      renderApartadosTable();
    });

    document.getElementById('apartados-table-container').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-apt]');
      if (editBtn) return openEditRegisteredApartadoModal(editBtn.dataset.editApt);

      const manageBtn = e.target.closest('[data-manage-apt]');
      if (manageBtn) return openApartadoManageModal(manageBtn.dataset.manageApt);

      const shareBtn = e.target.closest('[data-share-apt]');
      if (shareBtn) return openShareApartadoBlockModal(shareBtn.dataset.shareApt);

      const ticketBtn = e.target.closest('[data-ticket-apt]');
      if (ticketBtn) {
        const apt = state.apartados.find((a) => a.id === ticketBtn.dataset.ticketApt);
        if (!apt) return;
        openApartadoReceiptModal(apt);
        const statusEl = document.getElementById('receipt-clipboard-status');
        try {
          const blob = await renderApartadoToCanvasBlob(apt);
          currentReceiptBlob = blob;
          const res = await copyBlobToClipboard(blob);
          statusEl.className = res.ok ? 'receipt-status-pill' : 'receipt-status-pill warning';
          statusEl.textContent = res.ok
            ? '✓ Captura del ticket copiada al portapapeles.'
            : 'Vista previa lista. Usa "Copiar Imagen" o "Descargar PNG".';
        } catch {
          statusEl.className = 'receipt-status-pill warning';
          statusEl.textContent = 'Vista previa lista.';
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-apt]');
      if (delBtn) return confirmDeleteApartado(delBtn.dataset.deleteApt);
    });

    // Daily view date picker
    document.getElementById('daily-date-input').addEventListener('change', (e) => {
      if (e.target.value) {
        state.dailyDate = e.target.value;
        state.weeklyBoxDate = e.target.value;
        renderDailyView();
      }
    });

    document.getElementById('btn-daily-today').addEventListener('click', () => {
      const todayKey = getLocalDateKey(new Date());
      state.dailyDate = todayKey;
      state.weeklyBoxDate = todayKey;
      renderDailyView();
    });

    const shiftWeeklyBox = (deltaDays) => {
      const cur = state.weeklyBoxDate || state.dailyDate || getLocalDateKey(new Date());
      const parts = cur.split('-').map(Number);
      const d = new Date(parts[0], (parts[1] || 1) - 1, (parts[2] || 1) + deltaDays, 12, 0, 0, 0);
      state.weeklyBoxDate = getLocalDateKey(d);
      renderWeeklySalesBoxCard();
    };
    const wPrevBtn = document.getElementById('btn-weekly-prev');
    const wCurBtn = document.getElementById('btn-weekly-current');
    const wNextBtn = document.getElementById('btn-weekly-next');
    if (wPrevBtn) wPrevBtn.addEventListener('click', () => shiftWeeklyBox(-7));
    if (wCurBtn) {
      wCurBtn.addEventListener('click', () => {
        state.weeklyBoxDate = getLocalDateKey(new Date());
        renderWeeklySalesBoxCard();
      });
    }
    if (wNextBtn) wNextBtn.addEventListener('click', () => shiftWeeklyBox(7));

    // Daily & Period table actions (detail / delete sale / edit client phone)
    const handleSalesTableClick = (e) => {
      const editPhoneBtn = e.target.closest('[data-edit-sale-phone]');
      if (editPhoneBtn) return openEditSalePhoneModal(editPhoneBtn.dataset.editSalePhone);
      const viewBtn = e.target.closest('[data-view-sale]');
      if (viewBtn) return openSaleDetailModal(viewBtn.dataset.viewSale);
      const delBtn = e.target.closest('[data-delete-sale]');
      if (delBtn) return confirmDeleteSale(delBtn.dataset.deleteSale);
    };

    document.getElementById('daily-table-container').addEventListener('click', handleSalesTableClick);
    const periodTableContainer = document.getElementById('period-table-container');
    if (periodTableContainer) periodTableContainer.addEventListener('click', handleSalesTableClick);

    const dailyApartadosContainer = document.getElementById('daily-apartados-container');
    if (dailyApartadosContainer) {
      dailyApartadosContainer.addEventListener('click', async (e) => {
        const editAptPhoneBtn = e.target.closest('[data-edit-apt-phone]');
        if (editAptPhoneBtn) return openEditApartadoPhoneModal(editAptPhoneBtn.dataset.editAptPhone);

        const manageBtn = e.target.closest('[data-manage-apt]');
        if (manageBtn) return openApartadoManageModal(manageBtn.dataset.manageApt);

        const shareBtn = e.target.closest('[data-share-apt]');
      if (shareBtn) return openShareApartadoBlockModal(shareBtn.dataset.shareApt);

      const ticketBtn = e.target.closest('[data-ticket-apt]');
        if (ticketBtn) {
          const apt = state.apartados.find((a) => a.id === ticketBtn.dataset.ticketApt);
          if (!apt) return;
          openApartadoReceiptModal(apt);
          const statusEl = document.getElementById('receipt-clipboard-status');
          try {
            const blob = await renderApartadoToCanvasBlob(apt);
            currentReceiptBlob = blob;
            const res = await copyBlobToClipboard(blob);
            if (statusEl) {
              statusEl.className = res.ok ? 'receipt-status-pill' : 'receipt-status-pill warning';
              statusEl.textContent = res.ok
                ? '✓ Captura del ticket copiada al portapapeles.'
                : 'Vista previa lista. Usa "Copiar Imagen" o "Descargar PNG".';
            }
          } catch {
            if (statusEl) {
              statusEl.className = 'receipt-status-pill warning';
              statusEl.textContent = 'Vista previa lista.';
            }
          }
        }
      });
    }

    // Period controls (null-safe since histórico moved to Dashboard)
    document.querySelectorAll('[data-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.periodMode = btn.dataset.period;
        renderPeriodsView();
      });
    });

    const pWeekEl = document.getElementById('period-week-input');
    if (pWeekEl) {
      pWeekEl.addEventListener('change', (e) => {
        if (e.target.value) {
          state.periodWeekRef = e.target.value;
          renderPeriodsView();
        }
      });
    }

    const pMonthEl = document.getElementById('period-month-input');
    if (pMonthEl) {
      pMonthEl.addEventListener('change', (e) => {
        if (e.target.value) {
          state.periodMonthRef = e.target.value;
          renderPeriodsView();
        }
      });
    }

    const pYearEl = document.getElementById('period-year-input');
    if (pYearEl) {
      pYearEl.addEventListener('change', (e) => {
        const y = Number(e.target.value);
        if (Number.isFinite(y) && y >= 2020 && y <= 2100) {
          state.periodYearRef = Math.floor(y);
          renderPeriodsView();
        }
      });
    }

    // Configuration forms & inline edits
    document.getElementById('form-add-station').addEventListener('submit', handleAddStation);
    document.getElementById('form-add-service').addEventListener('submit', handleAddService);

    document.getElementById('config-stations-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-station]');
      if (btn) confirmDeleteStation(btn.dataset.deleteStation);
    });

    const configServicesContainer = document.getElementById('config-services-container');
    const cfgSearchEl = document.getElementById('config-services-search');
    const cfgStationFilterEl = document.getElementById('config-services-station-filter');
    const cfgSortEl = document.getElementById('config-services-sort');
    const cfgSaveOrderBtn = document.getElementById('btn-save-services-order');

    if (cfgSearchEl) {
      cfgSearchEl.addEventListener('input', (e) => {
        state.configServicesSearch = e.target.value || '';
        renderConfigServicesTable();
      });
    }
    if (cfgStationFilterEl) {
      cfgStationFilterEl.addEventListener('change', (e) => {
        state.configServicesStationFilter = e.target.value || 'all';
        renderConfigServicesTable();
      });
    }
    if (cfgSortEl) {
      cfgSortEl.addEventListener('change', (e) => {
        state.configServicesSort = e.target.value || 'station_az';
        renderConfigServicesTable();
      });
    }
    if (cfgSaveOrderBtn) {
      cfgSaveOrderBtn.addEventListener('click', () => {
        const mode = state.configServicesSort === 'default' ? 'station_az' : (state.configServicesSort || 'station_az');
        state.services = sortServicesList(state.services, mode);
        saveState();
        renderAll();
        showToast('Catálogo de servicios ordenado y guardado.', 'success');
      });
    }
    configServicesContainer.addEventListener('change', (e) => {
      const nameInput = e.target.closest('[data-edit-service-name]');
      if (nameInput) return updateServiceField(nameInput.dataset.editServiceName, 'name', nameInput.value);

      const stationSelect = e.target.closest('[data-edit-station]');
      if (stationSelect) return updateServiceField(stationSelect.dataset.editStation, 'stationId', stationSelect.value);

      const salePriceInput = e.target.closest('[data-edit-sale-price]');
      if (salePriceInput) return updateServiceField(salePriceInput.dataset.editSalePrice, 'salePrice', salePriceInput.value);

      const salonPriceInput = e.target.closest('[data-edit-salon-price]');
      if (salonPriceInput) return updateServiceField(salonPriceInput.dataset.editSalonPrice, 'salonPrice', salonPriceInput.value);
    });

    configServicesContainer.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-service]');
      if (delBtn) confirmDeleteService(delBtn.dataset.deleteService);
    });

    // Cash register open / close / reminders
    document.getElementById('form-cash-open').addEventListener('submit', handleOpenCashRegister);
    const openAmtEl = document.getElementById('cash-open-amount');
    if (openAmtEl) {
      openAmtEl.addEventListener('input', hideCashOpenAuditWarning);
    }
    const recountBtn = document.getElementById('btn-cash-open-recount');
    if (recountBtn) {
      recountBtn.addEventListener('click', () => {
        hideCashOpenAuditWarning();
        if (openAmtEl) {
          openAmtEl.focus();
          openAmtEl.select();
        }
      });
    }
    const auditOpenBtn = document.getElementById('btn-cash-open-audit');
    if (auditOpenBtn) {
      auditOpenBtn.addEventListener('click', () => completeOpenCashRegister(true));
    }
    const openConfigBtn = document.getElementById('btn-cash-open-config');
    if (openConfigBtn) {
      openConfigBtn.addEventListener('click', () => {
        manualCashOpenRequested = false;
        if (!state.configUnlocked) {
          const openModalEl = document.getElementById('cash-open-modal');
          if (openModalEl) openModalEl.classList.remove('open');
          promptConfigAccess();
          return;
        }
        switchTab('config');
      });
    }
    const backToOpenCashBtn = document.getElementById('btn-config-open-cash-modal');
    if (backToOpenCashBtn) {
      backToOpenCashBtn.addEventListener('click', () => {
        manualCashOpenRequested = false;
        switchTab('vender');
      });
    }
    const aptOpenCashBtn = document.getElementById('btn-apt-open-cash-modal');
    if (aptOpenCashBtn) {
      aptOpenCashBtn.addEventListener('click', () => {
        openCashOpenModal('Ingresa el fondo inicial para aperturar la caja y agendar.');
      });
    }
    const cancelOpenCashBtn = document.getElementById('btn-cash-open-cancel');
    if (cancelOpenCashBtn) {
      cancelOpenCashBtn.addEventListener('click', () => {
        manualCashOpenRequested = false;
        syncCashRegisterLockUi();
      });
    }
    const cashOpenModalBackdrop = document.getElementById('cash-open-modal');
    if (cashOpenModalBackdrop) {
      cashOpenModalBackdrop.addEventListener('click', (e) => {
        if (e.target.id === 'cash-open-modal' && NO_CASH_REQUIRED_TABS.has(state.activeTab)) {
          manualCashOpenRequested = false;
          syncCashRegisterLockUi();
        }
      });
    }
    document.getElementById('btn-cash-close').addEventListener('click', openCashCloseModal);
    document.getElementById('btn-cash-close-x').addEventListener('click', closeCashCloseModal);
    document.getElementById('btn-cash-close-cancel').addEventListener('click', closeCashCloseModal);
    document.getElementById('cash-close-modal').addEventListener('click', (e) => {
      if (e.target.id === 'cash-close-modal') closeCashCloseModal();
    });
    document.getElementById('btn-cash-close-confirm').addEventListener('click', confirmCloseCashRegister);
    document.getElementById('btn-cash-close-copy').addEventListener('click', handleCopyCashCloseCapture);
    document.getElementById('btn-cash-close-download').addEventListener('click', handleDownloadCashCloseCapture);

    document.getElementById('btn-reminder-open-close').addEventListener('click', () => {
      hideCashReminderBanner();
      openCashCloseModal();
    });
    document.getElementById('btn-reminder-dismiss').addEventListener('click', hideCashReminderBanner);

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      const extraCashKeys = ['tb_users', 'tb_cash_ledger', 'tb_cash_deposits', 'tb_cash_audits', 'tb_egresos', 'tb_gift_cards'];
      if (!Object.values(STORAGE_KEYS).includes(ev.key) && !extraCashKeys.includes(ev.key)) return;
      if (ev.key === 'tb_gift_cards') {
        syncTicketGiftCardBox();
        syncApartadoGiftCardBox();
        renderDailyView();
        return;
      }
      state.stations = loadJson(STORAGE_KEYS.stations, []);
      state.services = loadJson(STORAGE_KEYS.services, []);
      state.sales = loadJson(STORAGE_KEYS.sales, []);
      state.coupons = loadJson(STORAGE_KEYS.coupons, []);
      state.apartados = loadJson(STORAGE_KEYS.apartados, []);
      state.nextFolio = loadNumber(STORAGE_KEYS.nextFolio, 1);
      state.nextApartadoFolio = loadNumber(STORAGE_KEYS.nextApartadoFolio, 1);
      state.cashRegister = loadJsonObject(STORAGE_KEYS.cashRegister, null);
      state.cashHistory = loadJson(STORAGE_KEYS.cashHistory, []);
      state.retoques = loadJson(STORAGE_KEYS.retoques, []);
      renderAll();
      if (ev.key === STORAGE_KEYS.cashRegister || ev.key === STORAGE_KEYS.cashHistory || ev.key === 'tb_cash_ledger' || ev.key === 'tb_cash_deposits') {
        syncCashRegisterLockUi();
      }
    });
  }

  // =========================================================================
  // Apertura / Cierre de Caja + Recordatorios constantes 15 / 30 min
  // =========================================================================

  let cashReminderTimerId = null;

  function isCashRegisterOpen() {
    return Boolean(state.cashRegister && state.cashRegister.openedAt && !state.cashRegister.closedAt);
  }

  function saveCashState() {
    if (state.cashRegister) {
      localStorage.setItem(STORAGE_KEYS.cashRegister, JSON.stringify(state.cashRegister));
    } else {
      localStorage.removeItem(STORAGE_KEYS.cashRegister);
    }
    localStorage.setItem(STORAGE_KEYS.cashHistory, JSON.stringify(state.cashHistory));
  }

  function showCashReminderBanner() {
    if (!isCashRegisterOpen()) return;
    const banner = document.getElementById('cash-reminder-banner');
    const textEl = document.getElementById('cash-reminder-text');
    const summary = computeShiftCashBreakdown();
    const userLabel = activeUser.name || activeUser.username;
    if (textEl) {
      textEl.textContent = `${userLabel}, recuerda cerrar caja antes de irte: Efectivo ${formatMoney(summary.efectivo)}, Transferencias ${formatMoney(summary.transferencia)} y Tarjeta: ${formatMoney(summary.tarjeta)} van a Santander .`;
    }
    if (banner) banner.classList.add('open');
    showToast('Recordatorio: No olvides cerrar caja y enviar la captura al grupo antes de irte.', 'info', 6000);
  }

  function hideCashReminderBanner() {
    const banner = document.getElementById('cash-reminder-banner');
    if (banner) banner.classList.remove('open');
  }

  function stopCashReminderLoop() {
    if (cashReminderTimerId) {
      clearInterval(cashReminderTimerId);
      cashReminderTimerId = null;
    }
    hideCashReminderBanner();
  }

  function startCashReminderLoop() {
    stopCashReminderLoop();
    if (!isCashRegisterOpen()) return;
    const mins = Number(state.cashRegister.reminderIntervalMinutes) === 30 ? 30 : 15;
    const intervalMs = mins * 60 * 1000;
    cashReminderTimerId = setInterval(() => {
      if (isCashRegisterOpen()) {
        showCashReminderBanner();
      } else {
        stopCashReminderLoop();
      }
    }, intervalMs);
  }

  function openCashOpenModal(reasonMessage) {
    if (isCashRegisterOpen()) return;
    manualCashOpenRequested = true;
    syncCashRegisterLockUi();
    const amountEl = document.getElementById('cash-open-amount');
    if (amountEl) {
      setTimeout(() => {
        try {
          amountEl.focus();
          amountEl.select();
        } catch { /* ignore */ }
      }, 40);
    }
    if (reasonMessage) {
      showToast(reasonMessage, 'info', 4200);
    }
  }

  function syncCashRegisterLockUi() {
    const shell = document.getElementById('app-shell');
    const openModalEl = document.getElementById('cash-open-modal');
    const statusTextEl = document.getElementById('cash-status-text');
    const openUserEl = document.getElementById('cash-open-session-user');
    const noCashBannerEl = document.getElementById('config-no-cash-banner');
    const aptNoCashBannerEl = document.getElementById('apt-no-cash-banner');
    const cancelOpenBtn = document.getElementById('btn-cash-open-cancel');
    const cashTopBtn = document.getElementById('btn-cash-close');

    if (openUserEl) {
      openUserEl.textContent = `${activeUser.name || activeUser.username}`;
    }

    const open = isCashRegisterOpen();
    if (open) manualCashOpenRequested = false;

    const noCashTabActive = NO_CASH_REQUIRED_TABS.has(state.activeTab);
    const shouldLockWorkspace = !open && !noCashTabActive;
    const shouldShowOpenModal = !open && (!noCashTabActive || manualCashOpenRequested);

    if (shell) shell.classList.toggle('cash-locked', shouldLockWorkspace);
    if (noCashBannerEl) {
      noCashBannerEl.style.display = !open && state.activeTab === 'config' && state.configUnlocked ? 'flex' : 'none';
    }
    if (aptNoCashBannerEl) {
      aptNoCashBannerEl.style.display = !open && state.activeTab === 'apartados' ? 'flex' : 'none';
    }
    if (cancelOpenBtn) {
      cancelOpenBtn.style.display = !open && manualCashOpenRequested && noCashTabActive ? '' : 'none';
    }
    if (cashTopBtn) {
      const dotEl = cashTopBtn.querySelector ? cashTopBtn.querySelector('.cash-status-dot') : null;
      const labelEl = cashTopBtn.querySelector ? cashTopBtn.querySelector('strong') : null;
      if (dotEl) dotEl.classList.toggle('closed', !open);
      if (labelEl) labelEl.textContent = open ? 'Cerrar Caja' : 'Aperturar Caja';
      cashTopBtn.title = open ? 'Ver corte / Cerrar Caja' : 'Abrir caja para vender o agendar';
    }

    updateApartadoDraftTotals();

    if (!open) {
      stopCashReminderLoop();
      hideCashOpenAuditWarning();
      if (openModalEl) {
        if (shouldShowOpenModal) openModalEl.classList.add('open');
        else openModalEl.classList.remove('open');
      }
      if (statusTextEl) statusTextEl.textContent = 'Caja cerrada';
    } else {
      hideCashOpenAuditWarning();
      if (openModalEl) openModalEl.classList.remove('open');
      if (statusTextEl) {
        statusTextEl.textContent = `Caja abierta · Fondo ${formatMoney(state.cashRegister.openingAmount)}`;
      }
      startCashReminderLoop();
    }
  }

  function showCashOpenAuditWarning() {
    const warnEl = document.getElementById('cash-open-audit-warning');
    const submitBtn = document.getElementById('btn-cash-open-submit');
    if (warnEl) warnEl.style.display = 'flex';
    if (submitBtn) submitBtn.style.display = 'none';
  }

  function hideCashOpenAuditWarning() {
    const warnEl = document.getElementById('cash-open-audit-warning');
    const submitBtn = document.getElementById('btn-cash-open-submit');
    if (warnEl) warnEl.style.display = 'none';
    if (submitBtn) submitBtn.style.display = '';
  }

  let isOpeningCashPending = false;

  function handleOpenCashRegister(e) {
    e.preventDefault();
    completeOpenCashRegister(false);
  }

  async function completeOpenCashRegister(forceAudit) {
    if (isOpeningCashPending) return;
    const amountInput = document.getElementById('cash-open-amount');
    const reminderSelect = document.getElementById('cash-open-reminder');
    const notesInput = document.getElementById('cash-open-notes');
    const submitBtn = document.getElementById('btn-cash-open-submit');
    const auditBtn = document.getElementById('btn-cash-open-audit');

    const rawAmount = Number(amountInput.value);
    if (!Number.isFinite(rawAmount) || rawAmount < 0 || String(amountInput.value).trim() === '') {
      showToast('Ingresa un monto de fondo inicial válido.', 'error');
      amountInput.focus();
      return;
    }

    isOpeningCashPending = true;
    const prevSubmitLabel = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Verificando cierre anterior...';
    }
    if (auditBtn) auditBtn.disabled = true;

    try {
      if (window.TBFirebaseSync && typeof window.TBFirebaseSync.isConfigured === 'function' && window.TBFirebaseSync.isConfigured()) {
        await Promise.race([
          window.TBFirebaseSync.ready,
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]);
        state.cashRegister = loadJsonObject(STORAGE_KEYS.cashRegister, null);
        state.cashHistory = loadJson(STORAGE_KEYS.cashHistory, []);
      }

      if (isCashRegisterOpen()) {
        syncCashRegisterLockUi();
        if (state.activeTab && state.activeTab !== 'vender' && state.activeTab !== 'config') {
          switchTab(state.activeTab);
        }
        showToast('La caja ya se encontraba abierta.', 'info');
        return;
      }

      const Ledger = window.TBCashLedger;
      const round = Ledger ? Ledger.roundMoney : (v) => Math.round((Number(v) || 0) * 100) / 100;
      const reported = round(rawAmount);
      const ledger = Ledger
        ? (typeof Ledger.reconcileCashLedger === 'function' ? Ledger.reconcileCashLedger(true) : Ledger.readCashLedger())
        : { expectedDrawerCash: 0, pendingShortage: 0 };
      const expected = round(ledger.expectedDrawerCash || 0);
      const discrepancy = round(reported - expected);
      const shortage = round(expected - reported);

      // Blind validation: do NOT disclose expected amount in apertura UI
      if (!forceAudit && Math.abs(discrepancy) >= 0.01) {
        showCashOpenAuditWarning();
        const recountBtn = document.getElementById('btn-cash-open-recount');
        if (recountBtn) recountBtn.focus();
        return;
      }

      const reminderMins = Number(reminderSelect.value) === 30 ? 30 : 15;
      const now = new Date();
      const auditTriggered = Boolean(forceAudit && Math.abs(discrepancy) >= 0.01);

      state.cashRegister = {
        id: generateId('cash'),
        openedAt: now.toISOString(),
        openedDateKey: getLocalDateKey(now),
        openedByUsername: activeUser.username,
        openedByName: activeUser.name || activeUser.username,
        openedByRole: activeUser.role || 'Usuario',
        openingAmount: reported,
        expectedOpeningAmount: expected,
        openingDiscrepancy: discrepancy,
        openingShortage: shortage,
        auditTriggered,
        reminderIntervalMinutes: reminderMins,
        notes: (notesInput.value || '').trim(),
        closedAt: null,
      };

      if (auditTriggered && Ledger) {
        const audits = Ledger.readCashAudits();
        audits.unshift({
          id: generateId('audit'),
          createdAt: now.toISOString(),
          dateKey: getLocalDateKey(now),
          shiftId: state.cashRegister.id,
          status: 'pending',
          expectedAmount: expected,
          reportedAmount: reported,
          discrepancy,
          shortage,
          openedByUsername: activeUser.username,
          openedByName: activeUser.name || activeUser.username,
          openedByRole: activeUser.role || 'Usuario',
          lastClosedShiftId: ledger.lastClosedShiftId || '',
          lastClosedDateKey: ledger.lastClosedDateKey || '',
          lastClosedByName: ledger.lastClosedByName || '',
          lastCloseExpectedCash: round(ledger.lastCloseExpectedCash || 0),
          lastCloseDrawerPhysical: round(ledger.lastCloseDrawerPhysical || 0),
          depositsSinceLastClose: round(ledger.depositsSinceLastClose || 0),
          openingNotes: state.cashRegister.notes || '',
          resolutionAction: '',
          resolutionNote: '',
          resolvedAt: null,
          resolvedByName: '',
        });
        Ledger.saveCashAudits(audits);
        ledger.pendingShortage = shortage;
        Ledger.writeCashLedger(ledger);
      }

      saveCashState();
      hideCashOpenAuditWarning();
      amountInput.value = '';
      notesInput.value = '';
      syncCashRegisterLockUi();
      if (state.activeTab && state.activeTab !== 'vender') {
        switchTab(state.activeTab);
      }
      showToast(
        auditTriggered
          ? `Caja aperturada con ${formatMoney(reported)}. Se generó reporte de auditoría para Administración y Gerencia.`
          : `Caja aperturada con ${formatMoney(reported)}.`,
        auditTriggered ? 'info' : 'success',
        5000
      );
    } finally {
      isOpeningCashPending = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = prevSubmitLabel || 'Aperturar Caja y Vender';
      }
      if (auditBtn) auditBtn.disabled = false;
    }
  }

  function computeShiftCashBreakdown() {
    if (window.TBCashLedger && typeof window.TBCashLedger.computeShiftCashBreakdown === 'function') {
      return window.TBCashLedger.computeShiftCashBreakdown(state.cashRegister);
    }
    const openedMs = state.cashRegister && state.cashRegister.openedAt
      ? new Date(state.cashRegister.openedAt).getTime()
      : 0;

    let efectivo = 0;
    let transferencia = 0;
    let tarjeta = 0;
    let aplazo = 0;
    let tarjetaRegalo = 0;

    const addAmount = (method, amount) => {
      const val = Number(amount || 0);
      if (!Number.isFinite(val) || val <= 0) return;
      if (method === 'Transferencia') transferencia += val;
      else if (method === 'Tarjeta') tarjeta += val;
      else if (method === 'Aplazo') aplazo += val;
      else if (method === 'Tarjeta Digital de Regalo') tarjetaRegalo += val;
      else efectivo += val;
    };

    state.sales.forEach((sale) => {
      const ts = new Date(sale.timestamp || 0).getTime();
      if (ts >= openedMs && !sale.fromApartadoFolio) {
        addAmount(sale.paymentMethod || 'Efectivo', getSaleSalonAmount(sale));
      }
    });

    state.apartados.forEach((apt) => {
      (apt.payments || []).forEach((p) => {
        const ts = new Date(p.timestamp || 0).getTime();
        if (ts >= openedMs) {
          addAmount(p.method || 'Efectivo', getApartadoPaymentSalonAmount(apt, p));
        }
      });
    });

    const egresos = loadJson('tb_egresos', []);
    const egresosShift = egresos
      .filter((e) => new Date(e.timestamp || 0).getTime() >= openedMs)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const opening = state.cashRegister ? Number(state.cashRegister.openingAmount || 0) : 0;
    const totalCobrado = efectivo + transferencia + tarjeta + aplazo + tarjetaRegalo - egresosShift;
    const efectivoNeto = efectivo - egresosShift;
    const drawerCashTotal = opening + efectivoNeto;

    return {
      opening,
      expectedOpening: opening,
      openingDiscrepancy: 0,
      openingShortage: 0,
      efectivo: efectivoNeto,
      efectivoBruto: efectivo,
      egresosShift,
      depositsShift: 0,
      transferencia,
      tarjeta,
      aplazo,
      tarjetaRegalo,
      totalCobrado,
      drawerCashTotal,
      drawerCashExpectedTotal: drawerCashTotal,
    };
  }

  let lastCashCloseMeta = null;

  function openCashCloseModal() {
    if (!isCashRegisterOpen()) {
      openCashOpenModal('Ingresa el fondo inicial para aperturar la caja.');
      return;
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const openTime = new Date(state.cashRegister.openedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

    const summary = computeShiftCashBreakdown();
    const datetimeText = `${dateStr} · ${timeStr}`;
    const userText = `${activeUser.name || activeUser.username} (${activeUser.username})`;
    const openInfoText = `${openTime} · Fondo ${formatMoney(summary.opening)}`;

    lastCashCloseMeta = {
      dateKey: getLocalDateKey(now),
      datetimeText,
      userText,
      openInfoText,
      summary,
    };

    document.getElementById('cash-close-datetime').textContent = datetimeText;
    document.getElementById('cash-close-session-user').textContent = userText;
    document.getElementById('cash-close-open-info').textContent = openInfoText;

    const expectedDrawer = summary.drawerCashExpectedTotal !== undefined
      ? summary.drawerCashExpectedTotal
      : summary.drawerCashTotal;
    document.getElementById('cash-close-cash-amount').textContent = formatMoney(expectedDrawer);

    const noteParts = [
      `Apertura: ${formatMoney(summary.opening)}`,
      `Ventas efec.: ${formatMoney(summary.efectivo)}`,
    ];
    if (summary.egresosShift > 0) {
      noteParts.push(`Egresos: -${formatMoney(summary.egresosShift)}`);
    }
    if (summary.depositsShift > 0) {
      noteParts.push(`Depósitos en turno: -${formatMoney(summary.depositsShift)}`);
    }
    noteParts.push(`En gaveta físico: ${formatMoney(summary.drawerCashTotal)}`);
    document.getElementById('cash-close-drawer-note').textContent = noteParts.join(' · ');

    const shortagePill = document.getElementById('cash-close-shortage-pill');
    if (shortagePill) {
      if (Math.abs(summary.openingShortage || 0) >= 0.01) {
        shortagePill.style.display = 'inline-block';
        shortagePill.textContent = summary.openingShortage > 0
          ? `Contemplando faltante de auditoría: ${formatMoney(summary.openingShortage)} · Esperado total: ${formatMoney(expectedDrawer)}`
          : `Contemplando sobrante previo: ${formatMoney(Math.abs(summary.openingShortage))}`;
      } else {
        shortagePill.style.display = 'none';
      }
    }
    document.getElementById('cash-close-transfer-amount').textContent = formatMoney(summary.transferencia);
    document.getElementById('cash-close-card-amount').textContent = formatMoney(summary.tarjeta);
    document.getElementById('cash-close-aplazo-amount').textContent = formatMoney(summary.aplazo);
    const gcCloseEl = document.getElementById('cash-close-giftcard-amount');
    if (gcCloseEl) gcCloseEl.textContent = formatMoney(summary.tarjetaRegalo || 0);
    document.getElementById('cash-close-total-amount').textContent = formatMoney(summary.totalCobrado);

    const statusEl = document.getElementById('cash-close-copy-status');
    if (statusEl) {
      statusEl.className = 'receipt-status-pill';
      statusEl.textContent = 'Presiona "Capturar Resumen" para copiar solo esta tarjeta y pegarla en WhatsApp.';
    }

    document.getElementById('cash-close-modal').classList.add('open');
  }

  async function buildCashCloseCaptureBlob() {
    if (!lastCashCloseMeta) return null;
    const { datetimeText, userText, openInfoText, summary } = lastCashCloseMeta;

    const [logoImg] = await loadReceiptCanvasAssets();
    const scale = 2;
    const w = 540;
    const h = 660;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, 0, 0, w, h, 16);
    ctx.fill();

    // Header
    const heroGrad = ctx.createLinearGradient(0, 0, w, 74);
    heroGrad.addColorStop(0, '#161219');
    heroGrad.addColorStop(1, '#251d2a');
    ctx.fillStyle = heroGrad;
    ctx.fillRect(0, 0, w, 74);
    ctx.fillStyle = '#b8864b';
    ctx.fillRect(0, 72, w, 3);

    if (logoImg) {
      const r = Math.min(44 / logoImg.width, 44 / logoImg.height);
      const dw = logoImg.width * r;
      const dh = logoImg.height * r;
      ctx.drawImage(logoImg, 20 + (44 - dw) / 2, 15 + (44 - dh) / 2, dw, dh);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4bc7d';
    ctx.font = '700 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('PLATAFORMA KUBO · CORTE DE CAJA', 76, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Resumen para Envío al Grupo', 76, 54);

    // Meta bar
    ctx.fillStyle = '#faf7f2';
    ctx.fillRect(0, 75, w, 62);
    ctx.strokeStyle = '#e7dfd4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 137);
    ctx.lineTo(w, 137);
    ctx.stroke();

    const metaCols = [
      { label: 'FECHA Y HORA', val: datetimeText, x: 20 },
      { label: 'INICIÓ SESIÓN', val: userText.slice(0, 24), x: 198 },
      { label: 'APERTURA', val: openInfoText, x: 378 },
    ];
    metaCols.forEach((m) => {
      ctx.fillStyle = '#8c8291';
      ctx.font = '700 9px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(m.label, m.x, 97);
      ctx.fillStyle = '#1a161d';
      ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(m.val, m.x, 116);
    });

    const expectedDrawer = summary.drawerCashExpectedTotal !== undefined
      ? summary.drawerCashExpectedTotal
      : summary.drawerCashTotal;
    const shortageLine = Math.abs(summary.openingShortage || 0) >= 0.01
      ? ` · Contemplando faltante: ${formatMoney(summary.openingShortage)}`
      : '';

    // Rows
    const rows = [
      {
        title: 'Efectivo esperado para depositar',
        sub: 'Depositar solo billetes a tarjeta Santander 5579 0870 2191 0739',
        note: `Ventas efec.: ${formatMoney(summary.efectivo)} · Gaveta física: ${formatMoney(summary.drawerCashTotal)}${shortageLine}`,
        amount: formatMoney(expectedDrawer),
        muted: false,
      },
      {
        title: 'Transferencias',
        sub: 'Deben ser transferidas a la cuenta ',
        note: '',
        amount: formatMoney(summary.transferencia),
        muted: false,
      },
      {
        title: 'Pagos con Tarjeta',
        sub: 'Deben ser transferidas a la cuenta ',
        note: '',
        amount: formatMoney(summary.tarjeta),
        muted: false,
      },
      {
        title: 'Aplazo',
        sub: 'Cobros autorizados con Aplazo en el turno',
        note: '',
        amount: formatMoney(summary.aplazo),
        muted: true,
      },
      {
        title: 'Tarjeta Digital de Regalo',
        sub: 'Cobros descontados de tarjetas de regalo Total Beauty',
        note: '',
        amount: formatMoney(summary.tarjetaRegalo || 0),
        muted: true,
      },
    ];

    let ry = 154;
    rows.forEach((row) => {
      const rh = row.note ? 76 : 64;
      drawRoundedRect(ctx, 20, ry, w - 40, rh, 12);
      ctx.fillStyle = row.muted ? '#f8f5f1' : '#fcfaf6';
      ctx.fill();
      ctx.strokeStyle = row.muted ? '#e7dfd4' : '#e6dac8';
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1a161d';
      ctx.font = '700 13.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(row.title, 34, ry + 23);

      ctx.fillStyle = '#6b4b22';
      ctx.font = '600 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(row.sub, 34, ry + 41);

      if (row.note) {
        ctx.fillStyle = '#6d6473';
        ctx.font = '500 10.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText(row.note, 34, ry + 59);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#161219';
      ctx.font = '800 18px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(row.amount, w - 34, ry + rh / 2 + 6);

      ry += rh + 10;
    });

    // Total bar
    drawRoundedRect(ctx, 20, ry + 4, w - 40, 52, 12);
    ctx.fillStyle = '#17131a';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('Total Cobrado en el Turno', 36, ry + 35);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f4d99b';
    ctx.font = '800 19px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(formatMoney(summary.totalCobrado), w - 36, ry + 36);

    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  async function handleCopyCashCloseCapture() {
    const statusEl = document.getElementById('cash-close-copy-status');
    try {
      const blob = await buildCashCloseCaptureBlob();
      if (!blob) return;
      const res = await copyBlobToClipboard(blob);
      if (res.ok) {
        if (statusEl) {
          statusEl.className = 'receipt-status-pill';
          statusEl.textContent = '✓ Captura copiada. Pega en WhatsApp (Ctrl+V).';
        }
        showToast('Captura copiada, pega en WhatsApp.', 'success', 4500);
      } else {
        if (statusEl) {
          statusEl.className = 'receipt-status-pill warning';
          statusEl.textContent = 'El navegador bloqueó el portapapeles automático. Usa "Descargar PNG".';
        }
        showToast('No se pudo copiar automático; usa "Descargar PNG".', 'error', 4000);
      }
    } catch {
      showToast('No se pudo generar la captura del resumen.', 'error');
    }
  }

  async function handleDownloadCashCloseCapture() {
    if (!lastCashCloseMeta) return;
    const blob = await buildCashCloseCaptureBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `corte-caja-${lastCashCloseMeta.dateKey}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Resumen descargado en PNG. Compártelo en WhatsApp.', 'success');
  }

  function closeCashCloseModal() {
    const modal = document.getElementById('cash-close-modal');
    if (modal) modal.classList.remove('open');
  }

  async function confirmCloseCashRegister() {
    if (!isCashRegisterOpen()) return;
    const confirmBtn = document.getElementById('btn-cash-close-confirm');
    if (confirmBtn) {
      if (confirmBtn.disabled) return;
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Cerrando caja...';
    }

    const now = new Date();
    const summary = computeShiftCashBreakdown();

    const closedRecord = {
      ...state.cashRegister,
      closedAt: now.toISOString(),
      closedDateKey: getLocalDateKey(now),
      closedByUsername: activeUser.username,
      closedByName: activeUser.name || activeUser.username,
      summary,
    };

    if (window.TBFirebaseSync && typeof window.TBFirebaseSync.markRegisterClosed === 'function') {
      window.TBFirebaseSync.markRegisterClosed(closedRecord.id);
    }

    state.cashHistory.unshift(closedRecord);
    state.cashRegister = null;
    saveCashState();
    if (window.TBCashLedger && typeof window.TBCashLedger.applyClosedShiftToLedger === 'function') {
      window.TBCashLedger.applyClosedShiftToLedger(closedRecord);
    }
    stopCashReminderLoop();
    closeCashCloseModal();
    sessionStorage.setItem(
      'tb_resdia_cierre_trigger',
      JSON.stringify({ closedId: closedRecord.id, dateKey: closedRecord.closedDateKey, ts: Date.now() })
    );

    if (window.TBFirebaseSync && typeof window.TBFirebaseSync.flushNow === 'function') {
      await Promise.race([
        window.TBFirebaseSync.flushNow(),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    }
    window.location.href = 'resdia.html?cierre=1';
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
    const minDisplayMs = 950;
    const startAt = Date.now();
    const dismiss = () => {
      const elapsed = Date.now() - startAt;
      const wait = Math.max(0, minDisplayMs - elapsed);
      setTimeout(hidePageLoader, wait);
    };

    if (document.readyState === 'complete') {
      dismiss();
    } else {
      window.addEventListener('load', dismiss, { once: true });
      setTimeout(hidePageLoader, 2500);
    }
  }

  function getRequestedTabFromUrl() {
    try {
      const requested = new URLSearchParams(window.location.search).get('tab');
      if (requested === 'periodos') {
        window.location.replace('dasboard.html?tab=periodos');
        return '';
      }
      if (requested && TAB_META[requested] && requested !== 'config') {
        return requested;
      }
    } catch (_) {}
    return '';
  }

  function init() {
    restoreUiDraft();
    const requestedTab = getRequestedTabFromUrl();
    state.activeTab = requestedTab || 'vender';
    lastNonConfigTab = state.activeTab;
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    renderAll();
    if (window.TBPageState) window.TBPageState.restoreInputs();
    if (state.activeTab && state.activeTab !== 'vender' && state.activeTab !== 'config') {
      switchTab(state.activeTab);
    }
    if (state.ticketStep > 1 && (state.cart.length > 0 || state.appliedCoupon)) {
      setTicketStep(state.ticketStep);
    }
    window.addEventListener('pagehide', persistUiDraft);
    window.addEventListener('beforeunload', persistUiDraft);
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 70);
    syncCashRegisterLockUi();
    setupPageLoader();
  }

  init();
})();
