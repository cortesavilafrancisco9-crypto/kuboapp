(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const ACTIVE_KEY = 'tb_active_user';
  const PERSISTENT_KEY = 'tb_persistent_session';
  const NOTICE_KEY = 'tb_forced_logout_notice';
  const POLICY_KEY = 'tb_active_security_policy';
  const LAST_ACTIVITY_KEY = 'tb_last_activity_at';
  const IDLE_LOCK_KEY = 'tb_idle_lock_state';
  const ACCOUNTS_NOTICE_KEY = 'tb_prev_user_accounts_notice';
  const INACTIVITY_LIMIT_MS = 20 * 60 * 1000; // 20 minutos sin actividad

  const CASH_REGISTER_KEY = 'tb_pv_cash_register';
  const CASH_HISTORY_KEY = 'tb_pv_cash_history';
  const PROD_CASH_REGISTER_KEY = 'tb_prod_cash_register';
  const PROD_CASH_HISTORY_KEY = 'tb_prod_cash_history';
  const PROD_SALES_KEY = 'tb_prod_sales';
  const CASH_LEDGER_KEY = 'tb_cash_ledger';
  const CASH_DEPOSITS_KEY = 'tb_cash_deposits';
  const CASH_AUDITS_KEY = 'tb_cash_audits';
  const APARTADOS_WEEKLY_TRANSFERS_KEY = 'tb_apartados_weekly_transfers';
  const SANTANDER_CARD = '5579087021910739';
  const SANTANDER_CARD_FORMATTED = '5579 0870 2191 0739';

  const SECTION_CATALOG = [
    { key: 'pv', label: 'Punto de Venta', defaultNonAdmin: true },
    { key: 'retoque', label: 'Seguimiento de Retoques', defaultNonAdmin: true },
    { key: 'checador', label: 'Checador de Asistencia', defaultNonAdmin: true },
    { key: 'academia', label: 'Gestión de Academia', defaultNonAdmin: true },
    { key: 'egresos', label: 'Egresos y Gastos', defaultNonAdmin: true },
    { key: 'resdia', label: 'Resumen del Día', defaultNonAdmin: true },
    { key: 'resgen', label: 'Resumen General', defaultNonAdmin: true },
    { key: 'depositos', label: 'Registrar Depósito', defaultNonAdmin: true },
    { key: 'entregar', label: 'Entregar Dinero', defaultNonAdmin: false },
    { key: 'prod', label: 'Productos (POS Independiente)', defaultNonAdmin: true },
    { key: 'tdl', label: 'Tarjeta Digital de Regalo', defaultNonAdmin: true },
    { key: 'cupon', label: 'Generador de Cupones', defaultNonAdmin: true },
    { key: 'cotizacion', label: 'Cotizaciones', defaultNonAdmin: true },
    { key: 'auditoria', label: 'Auditoría de Caja', defaultNonAdmin: false },
    { key: 'dashboard', label: 'Dashboard Ejecutivo', defaultNonAdmin: false },
    { key: 'ad', label: 'Panel de Administración', defaultNonAdmin: false },
    { key: 'manual', label: 'Manual de Usuario', defaultNonAdmin: true },
  ];

  const ALL_SECTION_KEYS = SECTION_CATALOG.map((s) => s.key);
  const DEFAULT_NON_ADMIN_SECTIONS = SECTION_CATALOG.filter((s) => s.defaultNonAdmin).map((s) => s.key);

  const PAGE_TO_SECTION = {
    'pv.html': 'pv',
    'retoque.html': 'retoque',
    'checador.html': 'checador',
    'academia.html': 'academia',
    'egresos.html': 'egresos',
    'resdia.html': 'resdia',
    'resgen.html': 'resgen',
    'depositos.html': 'depositos',
    'entregar.html': 'entregar',
    'prod.html': 'prod',
    'tdl.html': 'tdl',
    'cupon.html': 'cupon',
    'cotizacion.html': 'cotizacion',
    'auditoria.html': 'auditoria',
    'dasboard.html': 'dashboard',
    'ad.html': 'ad',
    'manual.html': 'manual',
  };

  function getCurrentPageFile() {
    const raw = (window.location.pathname || '').split('/').pop() || 'index.html';
    return raw.toLowerCase();
  }

  function isLoginPage() {
    const f = getCurrentPageFile();
    return f === '' || f === 'index.html';
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function computeNextElevenPmMs(now = new Date()) {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 0, 0, 0);
    if (now.getTime() >= target.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    return target.getTime();
  }

  function safeParse(raw) {
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function getUsersList() {
    const users = safeParse(localStorage.getItem('tb_users'));
    return Array.isArray(users) ? users : [];
  }

  function isUserStillActive(username) {
    if (!username) return false;
    const users = getUsersList();
    if (users.length === 0) return true;
    const found = users.find((u) => String(u.username || '').toLowerCase() === String(username).toLowerCase());
    return Boolean(found && found.active);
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

  function verifyUserPassword(username, password) {
    if (!username) return { ok: false, reason: 'No hay usuario activo.' };
    const users = getUsersList();
    const found = users.find((u) => String(u.username || '').toLowerCase() === String(username).toLowerCase());
    if (!found) {
      return { ok: false, reason: 'El usuario ya no existe en la configuración.' };
    }
    if (!found.active || found.canLogin === false || found.role === 'Instructora') {
      return { ok: false, reason: 'Este usuario está desactivado.' };
    }
    if (!password) {
      return { ok: false, reason: 'Ingresa tu contraseña para continuar.' };
    }
    if (found.passwordHash !== hashCredential(String(password))) {
      return { ok: false, reason: 'Contraseña incorrecta. Verifica e intenta de nuevo.' };
    }
    return { ok: true, user: found };
  }

  function resolveAllowedSections(userLike, policyLike) {
    if (policyLike && Array.isArray(policyLike.allowedSections)) {
      return [...policyLike.allowedSections];
    }
    if (userLike && Array.isArray(userLike.allowedSections)) {
      return [...userLike.allowedSections];
    }
    const role = (policyLike && policyLike.role) || (userLike && userLike.role) || 'Usuario';
    if (role === 'Administrador') return [...ALL_SECTION_KEYS];
    if (role === 'Gerente') return [...new Set([...DEFAULT_NON_ADMIN_SECTIONS, 'auditoria', 'entregar'])];
    return [...DEFAULT_NON_ADMIN_SECTIONS];
  }

  function getStoredPolicy() {
    const p = safeParse(localStorage.getItem(POLICY_KEY));
    return p && Array.isArray(p.allowedSections) ? p : null;
  }

  function setStoredPolicy(policyObj) {
    if (!policyObj || !policyObj.username) return;
    const allowed = resolveAllowedSections(policyObj, policyObj);
    const record = {
      username: policyObj.username,
      role: policyObj.role || 'Usuario',
      allowedSections: allowed,
      downloadedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(POLICY_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage errors
    }
  }

  function clearStoredPolicy() {
    try {
      localStorage.removeItem(POLICY_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function ensureActivePolicyForUser(sessUser) {
    if (!sessUser || !sessUser.username) return null;
    const current = getStoredPolicy();
    if (current && String(current.username || '').toLowerCase() === String(sessUser.username).toLowerCase()) {
      return current;
    }
    const policies = safeParse(localStorage.getItem('tb_security_policies'));
    const polRec = Array.isArray(policies)
      ? policies.find((p) => String(p.username || '').toLowerCase() === String(sessUser.username).toLowerCase())
      : null;
    const users = getUsersList();
    const usrRec = users.find((u) => String(u.username || '').toLowerCase() === String(sessUser.username).toLowerCase());
    const allowed = resolveAllowedSections(usrRec || sessUser, polRec);
    const derived = {
      username: sessUser.username,
      role: (usrRec && usrRec.role) || sessUser.role || 'Usuario',
      allowedSections: allowed,
    };
    setStoredPolicy(derived);
    return derived;
  }

  function hasSectionAccess(sectionKey) {
    if (!sectionKey) return true;
    const active = safeParse(sessionStorage.getItem(ACTIVE_KEY)) || readPersistentSession();
    if (!active || !active.username) return false;
    const role = String(active.role || '');
    if (sectionKey === 'cotizacion') {
      return true;
    }
    if (sectionKey === 'entregar') {
      return role === 'Administrador' || role === 'Gerente';
    }
    if (sectionKey === 'auditoria' && (role === 'Administrador' || role === 'Gerente')) {
      return true;
    }
    const policy = ensureActivePolicyForUser(active);
    if (!policy || !Array.isArray(policy.allowedSections)) return false;
    if (sectionKey === 'depositos' && policy.allowedSections.includes('pv') && !policy.allowedSections.includes('depositos')) {
      return true;
    }
    if (sectionKey === 'resgen' && (policy.allowedSections.includes('resdia') || policy.allowedSections.includes('pv')) && !policy.allowedSections.includes('resgen')) {
      return true;
    }
    if (sectionKey === 'prod' && policy.allowedSections.includes('pv') && !policy.allowedSections.includes('prod')) {
      return true;
    }
    if (sectionKey === 'tdl' && policy.allowedSections.includes('pv') && !policy.allowedSections.includes('tdl')) {
      return true;
    }
    return policy.allowedSections.includes(sectionKey);
  }

  function readPersistentSession() {
    const data = safeParse(localStorage.getItem(PERSISTENT_KEY));
    if (!data || !data.username) return null;
    return data;
  }

  function getDeviceId() {
    const key = 'tb_device_id';
    try {
      let id = localStorage.getItem(key);
      if (!id) {
        id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem(key, id);
      }
      return id;
    } catch {
      return `dev_mem_${Date.now().toString(36)}`;
    }
  }

  function triggerForcedLogout(sessionData) {
    const notice = {
      username: sessionData ? sessionData.username : '',
      name: (sessionData && (sessionData.name || sessionData.username)) || 'Usuario',
      loginDateKey: (sessionData && sessionData.loginDateKey) || getLocalDateKey(new Date()),
      expiredAtMs: (sessionData && sessionData.expiresAtMs) || Date.now(),
      detectedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(NOTICE_KEY, JSON.stringify(notice));
      localStorage.removeItem(PERSISTENT_KEY);
      localStorage.removeItem(POLICY_KEY);
      localStorage.removeItem(LAST_ACTIVITY_KEY);
      localStorage.removeItem(IDLE_LOCK_KEY);
      sessionStorage.removeItem(ACTIVE_KEY);
      if (window.TBFirebaseSync && typeof window.TBFirebaseSync.releaseUserDeviceSession === 'function' && sessionData && sessionData.username) {
        window.TBFirebaseSync.releaseUserDeviceSession(sessionData.username, getDeviceId(), true);
      }
    } catch {
      // Ignore storage errors
    }
  }

  // =========================================================================
  // Libro de Caja, Fondo para Cambio, Depósitos Santander y Auditorías
  // =========================================================================

  function roundMoney(val) {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  function getSaleSalonAmount(sale) {
    if (!sale) return 0;
    const saleVal = Number(sale.totalSale || 0);
    const hasSalon = sale.totalSalon !== undefined && sale.totalSalon !== null && Number.isFinite(Number(sale.totalSalon));
    if (!hasSalon) return roundMoney(Math.max(0, saleVal));
    const salonVal = Number(sale.totalSalon);
    return roundMoney(Math.max(0, Math.min(salonVal, saleVal)));
  }

  function getApartadoPaymentSalonAmount(apt, payment) {
    if (!payment) return 0;
    const payAmt = Number(payment.amount || 0);
    if (!Number.isFinite(payAmt) || payAmt <= 0) return 0;
    const saleTotal = Number((apt && apt.totalSale) || 0);
    const hasSalon = apt && apt.totalSalon !== undefined && apt.totalSalon !== null && Number.isFinite(Number(apt.totalSalon));
    if (!hasSalon || saleTotal <= 0) return roundMoney(payAmt);
    const ratio = Math.min(1, Math.max(0, Number(apt.totalSalon) / saleTotal));
    return roundMoney(payAmt * ratio);
  }

  /**
   * Regla secuencial para Resumen General:
   * El día del apartado pide como máximo el total para el salón (totalSalon),
   * y el día del servicio / abonos posteriores pide únicamente el restante de totalSalon
   * (el excedente corresponde a comisión).
   */
  function getApartadoPaymentsSalonBreakdown(apt) {
    const payments = Array.isArray(apt && apt.payments) ? apt.payments : [];
    const saleTotal = roundMoney(Math.max(0, Number((apt && apt.totalSale) || 0)));
    const hasSalon =
      apt &&
      apt.totalSalon !== undefined &&
      apt.totalSalon !== null &&
      Number.isFinite(Number(apt.totalSalon));
    const salonCap = hasSalon
      ? roundMoney(Math.max(0, saleTotal > 0 ? Math.min(Number(apt.totalSalon), saleTotal) : Number(apt.totalSalon)))
      : roundMoney(
          saleTotal > 0
            ? saleTotal
            : payments.reduce((sum, p) => sum + Math.max(0, Number((p && p.amount) || 0)), 0)
        );

    let salonUsed = 0;
    return payments.map((p, index) => {
      const grossAmount = roundMoney(Math.max(0, Number((p && p.amount) || 0)));
      const remainingSalonRoom = roundMoney(Math.max(0, salonCap - salonUsed));
      const salonAmount = roundMoney(Math.min(grossAmount, remainingSalonRoom));
      const commissionAmount = roundMoney(Math.max(0, grossAmount - salonAmount));
      salonUsed = roundMoney(salonUsed + salonAmount);
      return {
        payment: p,
        index,
        isInitialApartado: index === 0,
        grossAmount,
        salonAmount,
        commissionAmount,
        salonCap,
        remainingSalonAfter: roundMoney(Math.max(0, salonCap - salonUsed)),
      };
    });
  }

  function createDefaultLedger() {
    return {
      initialized: false,
      expectedDrawerCash: 0,
      pendingShortage: 0,
      lastCloseDrawerPhysical: 0,
      lastCloseExpectedCash: 0,
      lastClosedShiftId: null,
      lastClosedDateKey: '',
      lastClosedByName: '',
      depositsSinceLastClose: 0,
      updatedAt: null,
    };
  }

  function readStoredCashLedgerRaw() {
    const raw = safeParse(localStorage.getItem(CASH_LEDGER_KEY));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return createDefaultLedger();
    }
    return { ...createDefaultLedger(), ...raw };
  }

  function getSortedClosedHistory() {
    const raw = safeParse(localStorage.getItem(CASH_HISTORY_KEY));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((h) => h && h.closedAt)
      .slice()
      .sort((a, b) => new Date(b.closedAt || 0).getTime() - new Date(a.closedAt || 0).getTime());
  }

  function getLatestClosedShiftBefore(maxMs = Infinity) {
    const sorted = getSortedClosedHistory();
    return sorted.find((h) => {
      const ms = new Date(h.closedAt || 0).getTime();
      return Number.isFinite(ms) && ms <= maxMs;
    }) || null;
  }

  function computeChainExpectedAfterClose(prevClose, beforeMs = Infinity, inclusiveEnd = false) {
    if (!prevClose || !prevClose.closedAt) {
      return { expected: 0, baseExpectedClose: 0, depositsAfter: 0, adjustedAfter: 0 };
    }
    const prevSummary = prevClose.summary || {};
    const baseExpectedClose = roundMoney(
      prevSummary.drawerCashExpectedTotal !== undefined
        ? prevSummary.drawerCashExpectedTotal
        : (prevSummary.drawerCashTotal !== undefined ? prevSummary.drawerCashTotal : 0)
    );
    const prevCloseMs = new Date(prevClose.closedAt).getTime();
    const prevId = String(prevClose.id || '');
    const deposits = readCashDeposits();
    const audits = readCashAudits();

    const depositsAfter = roundMoney(
      deposits
        .filter((d) => {
          if (!d) return false;
          // Depósito registrado mientras el turno estaba abierto ya fue descontado en prevSummary
          if (!d.appliedToClosedLedger && prevId && String(d.shiftId || '') === prevId) {
            return false;
          }
          const ts = new Date(d.timestamp || 0).getTime();
          if (!Number.isFinite(ts)) return false;
          const afterPrev = d.appliedToClosedLedger ? ts >= prevCloseMs : ts > prevCloseMs;
          const beforeLimit = inclusiveEnd ? ts <= beforeMs : ts < beforeMs;
          return afterPrev && beforeLimit;
        })
        .reduce((sum, d) => sum + Number(d.amount || 0), 0)
    );

    const adjustedAfter = roundMoney(
      audits
        .filter((a) => {
          if (!a || a.status !== 'resolved' || a.resolutionAction !== 'adjust_expected') return false;
          const resolvedMs = new Date(a.resolvedAt || a.createdAt || 0).getTime();
          if (!Number.isFinite(resolvedMs) || resolvedMs <= prevCloseMs) return false;
          return inclusiveEnd ? resolvedMs <= beforeMs : resolvedMs < beforeMs;
        })
        .reduce((sum, a) => {
          const val = a.shortage !== undefined ? Number(a.shortage) : -Number(a.discrepancy || 0);
          return sum + (Number.isFinite(val) ? val : 0);
        }, 0)
    );

    return {
      expected: roundMoney(baseExpectedClose - depositsAfter - adjustedAfter),
      baseExpectedClose,
      depositsAfter,
      adjustedAfter,
    };
  }

  function reconcileCashLedger(persistIfChanged = false) {
    const stored = readStoredCashLedgerRaw();
    const latestClose = getLatestClosedShiftBefore(Infinity);
    if (!latestClose) {
      return stored;
    }

    const chain = computeChainExpectedAfterClose(latestClose, Infinity, true);
    const prevSummary = latestClose.summary || {};
    const sameShift = Boolean(stored.initialized && String(stored.lastClosedShiftId || '') === String(latestClose.id || ''));

    const reconciled = {
      ...stored,
      initialized: true,
      expectedDrawerCash: chain.expected,
      pendingShortage: sameShift
        ? roundMoney(stored.pendingShortage || 0)
        : roundMoney(prevSummary.openingShortage || 0),
      lastCloseDrawerPhysical: roundMoney(
        prevSummary.drawerCashTotal !== undefined ? prevSummary.drawerCashTotal : chain.baseExpectedClose
      ),
      lastCloseExpectedCash: chain.baseExpectedClose,
      lastClosedShiftId: latestClose.id || stored.lastClosedShiftId,
      lastClosedDateKey: latestClose.closedDateKey || stored.lastClosedDateKey || getLocalDateKey(new Date()),
      lastClosedByName: latestClose.closedByName || latestClose.closedByUsername || stored.lastClosedByName || '—',
      depositsSinceLastClose: chain.depositsAfter,
    };

    if (
      persistIfChanged &&
      (!stored.initialized ||
        !sameShift ||
        Math.abs(roundMoney(stored.expectedDrawerCash) - reconciled.expectedDrawerCash) >= 0.01)
    ) {
      return writeCashLedger(reconciled);
    }
    return reconciled;
  }

  function readCashLedger() {
    return reconcileCashLedger(false);
  }

  function writeCashLedger(ledgerObj) {
    const clean = {
      ...createDefaultLedger(),
      ...ledgerObj,
      expectedDrawerCash: roundMoney(ledgerObj.expectedDrawerCash),
      pendingShortage: roundMoney(ledgerObj.pendingShortage),
      lastCloseDrawerPhysical: roundMoney(ledgerObj.lastCloseDrawerPhysical),
      lastCloseExpectedCash: roundMoney(ledgerObj.lastCloseExpectedCash),
      depositsSinceLastClose: roundMoney(ledgerObj.depositsSinceLastClose),
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(CASH_LEDGER_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage errors
    }
    return clean;
  }

  function readCashDeposits() {
    const arr = safeParse(localStorage.getItem(CASH_DEPOSITS_KEY));
    return Array.isArray(arr) ? arr : [];
  }

  function saveCashDeposits(arr) {
    try {
      localStorage.setItem(CASH_DEPOSITS_KEY, JSON.stringify(Array.isArray(arr) ? arr : []));
    } catch {
      // Ignore storage errors
    }
  }

  function readCashAudits() {
    const arr = safeParse(localStorage.getItem(CASH_AUDITS_KEY));
    return Array.isArray(arr) ? arr : [];
  }

  function saveCashAudits(arr) {
    try {
      localStorage.setItem(CASH_AUDITS_KEY, JSON.stringify(Array.isArray(arr) ? arr : []));
    } catch {
      // Ignore storage errors
    }
  }

  function computeAutoCashSummary(cashReg) {
    const openedMs = cashReg && cashReg.openedAt ? new Date(cashReg.openedAt).getTime() : 0;
    const sales = safeParse(localStorage.getItem('tb_pv_sales'));
    const apartados = safeParse(localStorage.getItem('tb_pv_apartados'));
    const egresos = safeParse(localStorage.getItem('tb_egresos'));
    const deposits = readCashDeposits();

    let efectivo = 0;
    let salesEfectivo = 0;
    let apartadosEfectivo = 0;
    let transferencia = 0;
    let tarjeta = 0;
    let aplazo = 0;
    let tarjetaRegalo = 0;

    const addAmount = (method, amount, source = '') => {
      const val = Number(amount || 0);
      if (!Number.isFinite(val) || val <= 0) return;
      if (method === 'Transferencia') transferencia += val;
      else if (method === 'Tarjeta') tarjeta += val;
      else if (method === 'Aplazo') aplazo += val;
      else if (method === 'Tarjeta Digital de Regalo') tarjetaRegalo += val;
      else {
        efectivo += val;
        if (source === 'sale') salesEfectivo += val;
        else if (source === 'apartado') apartadosEfectivo += val;
      }
    };

    (Array.isArray(sales) ? sales : []).forEach((sale) => {
      const ts = new Date((sale && sale.timestamp) || 0).getTime();
      if (ts < openedMs) return;
      if (!sale.fromApartadoFolio) {
        addAmount(sale.paymentMethod || 'Efectivo', getSaleSalonAmount(sale), 'sale');
      } else if (sale.apartadoSalonMethods && typeof sale.apartadoSalonMethods === 'object') {
        Object.entries(sale.apartadoSalonMethods).forEach(([method, amt]) => {
          addAmount(method, amt, 'apartado');
        });
      } else {
        addAmount(sale.paymentMethod || 'Efectivo', getSaleSalonAmount(sale), 'apartado');
      }
    });

    const egresosShift = roundMoney(
      (Array.isArray(egresos) ? egresos : [])
        .filter((e) => new Date((e && e.timestamp) || 0).getTime() >= openedMs)
        .reduce((sum, e) => sum + Number(e.amount || 0), 0)
    );

    const depositsShift = roundMoney(
      deposits
        .filter((d) => {
          if (!d || d.appliedToClosedLedger) return false;
          if (cashReg && cashReg.id && d.shiftId && String(d.shiftId) === String(cashReg.id)) return true;
          const ts = new Date(d.timestamp || 0).getTime();
          return Number.isFinite(ts) && ts >= openedMs;
        })
        .reduce((sum, d) => sum + Number(d.amount || 0), 0)
    );

    const opening = roundMoney((cashReg && cashReg.openingAmount) || 0);
    const hasExpected = cashReg && cashReg.expectedOpeningAmount !== undefined && cashReg.expectedOpeningAmount !== null;
    let expectedOpening = roundMoney(hasExpected ? cashReg.expectedOpeningAmount : opening);
    if (openedMs > 0) {
      const prevClose = getLatestClosedShiftBefore(openedMs);
      if (prevClose) {
        const chainOpen = computeChainExpectedAfterClose(prevClose, openedMs, false);
        if (chainOpen.expected > expectedOpening + 0.01) {
          expectedOpening = chainOpen.expected;
        }
      }
    }
    if (cashReg && cashReg.id) {
      const shiftForgivenShortage = roundMoney(
        readCashAudits()
          .filter((a) => a && a.status === 'resolved' && a.resolutionAction === 'adjust_expected' && String(a.shiftId || '') === String(cashReg.id))
          .reduce((sum, a) => {
            const val = a.shortage !== undefined ? Number(a.shortage) : -Number(a.discrepancy || 0);
            return sum + (Number.isFinite(val) ? val : 0);
          }, 0)
      );
      if (Math.abs(shiftForgivenShortage) >= 0.01) {
        expectedOpening = roundMoney(expectedOpening - shiftForgivenShortage);
      }
    }
    const openingDiscrepancy = roundMoney(opening - expectedOpening);
    const openingShortage = roundMoney(expectedOpening - opening);

    const efectivoNeto = roundMoney(efectivo - egresosShift);
    const totalCobrado = roundMoney(efectivo + transferencia + tarjeta + aplazo + tarjetaRegalo - egresosShift);
    const drawerCashTotal = roundMoney(opening + efectivoNeto - depositsShift);
    const drawerCashExpectedTotal = roundMoney(expectedOpening + efectivoNeto - depositsShift);

    return {
      opening,
      expectedOpening,
      openingDiscrepancy,
      openingShortage,
      efectivo: efectivoNeto,
      efectivoBruto: roundMoney(efectivo),
      salesEfectivo: roundMoney(salesEfectivo),
      apartadosEfectivo: roundMoney(apartadosEfectivo),
      egresosShift,
      depositsShift,
      transferencia: roundMoney(transferencia),
      tarjeta: roundMoney(tarjeta),
      aplazo: roundMoney(aplazo),
      tarjetaRegalo: roundMoney(tarjetaRegalo),
      totalCobrado,
      drawerCashTotal,
      drawerCashExpectedTotal,
    };
  }

  function applyClosedShiftToLedger(closedRecord) {
    if (!closedRecord || !closedRecord.summary) return readCashLedger();
    const s = closedRecord.summary;
    const expectedClose = roundMoney(
      s.drawerCashExpectedTotal !== undefined ? s.drawerCashExpectedTotal : s.drawerCashTotal
    );
    return writeCashLedger({
      initialized: true,
      expectedDrawerCash: expectedClose,
      pendingShortage: roundMoney(s.openingShortage || 0),
      lastCloseDrawerPhysical: roundMoney(s.drawerCashTotal),
      lastCloseExpectedCash: expectedClose,
      lastClosedShiftId: closedRecord.id || null,
      lastClosedDateKey: closedRecord.closedDateKey || getLocalDateKey(new Date()),
      lastClosedByName: closedRecord.closedByName || closedRecord.closedByUsername || '—',
      depositsSinceLastClose: 0,
    });
  }

  function getPendingDepositContext() {
    const cashReg = safeParse(localStorage.getItem(CASH_REGISTER_KEY));
    const ledger = readCashLedger();
    const isOpen = Boolean(cashReg && cashReg.openedAt && !cashReg.closedAt);
    if (isOpen) {
      const s = computeAutoCashSummary(cashReg);
      return {
        mode: 'open',
        expectedAvailable: roundMoney(s.drawerCashExpectedTotal),
        pendingShortage: roundMoney(s.openingShortage),
        physicalEstimate: roundMoney(s.drawerCashTotal),
        ledger,
        cashReg,
        shiftSummary: s,
      };
    }
    const expectedAvailable = roundMoney(ledger.expectedDrawerCash);
    const pendingShortage = roundMoney(ledger.pendingShortage);
    return {
      mode: 'closed',
      expectedAvailable,
      pendingShortage,
      physicalEstimate: roundMoney(expectedAvailable - pendingShortage),
      ledger,
      cashReg: null,
      shiftSummary: null,
    };
  }

  function registerSantanderDeposit({ dateKey, amount, folio, notes, receiptPhoto, userObj }) {
    const amt = roundMoney(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { ok: false, error: 'Ingresa una cantidad depositada mayor a $0.00.' };
    }
    const ctx = getPendingDepositContext();
    const remainingFund = roundMoney(ctx.expectedAvailable - amt);
    const now = new Date();

    const record = {
      id: `dep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      dateKey: dateKey || getLocalDateKey(now),
      timestamp: now.toISOString(),
      amount: amt,
      expectedBeforeDeposit: ctx.expectedAvailable,
      pendingShortageIncluded: ctx.pendingShortage,
      remainingAsFund: remainingFund,
      cardNumber: SANTANDER_CARD,
      folio: String(folio || '').trim(),
      notes: String(notes || '').trim(),
      receiptPhoto: receiptPhoto || '',
      appliedToClosedLedger: ctx.mode === 'closed',
      shiftId: ctx.cashReg ? ctx.cashReg.id : ctx.ledger.lastClosedShiftId || null,
      registeredByUsername: (userObj && userObj.username) || '',
      registeredByName: (userObj && (userObj.name || userObj.username)) || '',
      registeredByRole: (userObj && userObj.role) || '',
    };

    const existing = readCashDeposits();
    existing.unshift(record);
    saveCashDeposits(existing);

    if (ctx.mode === 'closed') {
      writeCashLedger({
        ...ctx.ledger,
        initialized: true,
        expectedDrawerCash: remainingFund,
        depositsSinceLastClose: roundMoney((ctx.ledger.depositsSinceLastClose || 0) + amt),
      });
    }

    return { ok: true, record, remainingFund, contextMode: ctx.mode };
  }

  // =========================================================================
  // Cierre Automático de Caja a las 11:00 p.m.
  // =========================================================================

  function computeCashElevenPmMs(openedAtIso, openedDateKey) {
    const openedDate = openedAtIso ? new Date(openedAtIso) : new Date();
    const baseDate = Number.isFinite(openedDate.getTime()) ? openedDate : new Date();
    const dateKey = openedDateKey && /^\d{4}-\d{2}-\d{2}$/.test(openedDateKey)
      ? openedDateKey
      : getLocalDateKey(baseDate);
    const parts = dateKey.split('-').map(Number);
    const target = new Date(parts[0], parts[1] - 1, parts[2], 23, 0, 0, 0);
    if (baseDate.getTime() >= target.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    return target.getTime();
  }

  function checkCashRegisterAutoClose() {
    const cashReg = safeParse(localStorage.getItem(CASH_REGISTER_KEY));
    if (!cashReg || !cashReg.openedAt || cashReg.closedAt) return false;
    const deadlineMs = computeCashElevenPmMs(cashReg.openedAt, cashReg.openedDateKey);
    if (Date.now() < deadlineMs) return false;

    const summary = computeAutoCashSummary(cashReg);
    const closedAtDate = new Date(deadlineMs);
    const closedRecord = {
      ...cashReg,
      closedAt: closedAtDate.toISOString(),
      closedDateKey: getLocalDateKey(closedAtDate),
      closedByUsername: 'sistema',
      closedByName: 'Cierre Automático (11:00 p.m.)',
      autoClosed: true,
      summary,
    };

    const history = safeParse(localStorage.getItem(CASH_HISTORY_KEY));
    const nextHistory = Array.isArray(history) ? [closedRecord, ...history] : [closedRecord];

    try {
      if (window.TBFirebaseSync && typeof window.TBFirebaseSync.markRegisterClosed === 'function') {
        window.TBFirebaseSync.markRegisterClosed(cashReg.id);
      }
      localStorage.setItem(CASH_HISTORY_KEY, JSON.stringify(nextHistory));
      localStorage.removeItem(CASH_REGISTER_KEY);
      applyClosedShiftToLedger(closedRecord);
      window.dispatchEvent(new StorageEvent('storage', { key: CASH_REGISTER_KEY, newValue: null }));
    } catch {
      // Ignore storage errors
    }
    return true;
  }

  function syncActiveUserSessionStorage(sessionData) {
    if (!sessionData || !sessionData.username) return;
    const payload = {
      username: sessionData.username,
      name: sessionData.name || sessionData.username,
      role: sessionData.role || 'Usuario',
      greetingGender: sessionData.greetingGender === 'o' ? 'o' : 'a',
    };
    try {
      sessionStorage.setItem(ACTIVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function formatNoticeDate(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return 'anterior';
    const d = new Date(`${dateKey}T12:00:00`);
    return d.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function renderForcedLogoutOverlay() {
    if (!isLoginPage()) return;
    const notice = safeParse(localStorage.getItem(NOTICE_KEY));
    if (!notice) return;
    if (document.getElementById('tb-forced-logout-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'tb-forced-logout-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99999',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:radial-gradient(circle at top, rgba(46,32,20,0.94), rgba(14,11,16,0.97))',
      'backdrop-filter:blur(8px)',
      'font-family:"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif',
      'color:#f8f4ed',
    ].join(';');

    const dateLabel = formatNoticeDate(notice.loginDateKey);
    const userLabel = escapeHtml(notice.name || notice.username || 'Usuario');

    overlay.innerHTML = `
      <div style="width:min(520px, 95vw); background:linear-gradient(155deg, #1b151e 0%, #271d18 100%); border:1.5px solid rgba(232,188,108,0.58); border-radius:22px; padding:30px 28px; box-shadow:0 28px 65px rgba(0,0,0,0.55); text-align:center;">
        <div style="display:inline-flex; align-items:center; gap:8px; padding:6px 14px; border-radius:999px; background:rgba(196,69,84,0.2); border:1px solid rgba(235,105,120,0.55); color:#ffb5be; font-size:11.5px; font-weight:800; letter-spacing:0.12em; text-transform:uppercase; margin-bottom:16px;">
          ⚠️ Cierre Automático · 11:00 p.m.
        </div>
        <h2 style="margin:0 0 10px; font-family:'Cormorant Garamond', Georgia, serif; font-size:32px; line-height:1.1; color:#ffffff;">
          No cerraste tu sesión anterior
        </h2>
        <p style="margin:0 0 14px; font-size:14px; line-height:1.58; color:rgba(248,244,237,0.88);">
          La sesión de <strong style="color:#f4d38b;">${userLabel}</strong> del día <strong>${escapeHtml(dateLabel)}</strong> permaneció abierta sin cerrarse y el sistema la cerró automáticamente a las <strong>11:00 p.m.</strong>
        </p>
        <div style="background:rgba(244,211,139,0.1); border:1px solid rgba(244,211,139,0.34); border-radius:14px; padding:13px 16px; margin-bottom:20px; font-size:13px; line-height:1.5; color:#fae8c2;">
          <strong style="display:block; margin-bottom:4px; color:#f4d38b;">Importante · Hábito obligatorio de cierre</strong>
          Debes cerrar siempre tu sesión manualmente usando el botón <strong>Cerrar Sesión</strong> antes de finalizar tu jornada para proteger la caja y los registros.
        </div>
        <button type="button" id="btn-tb-forced-logout-ack" style="width:100%; padding:13px 20px; border:none; border-radius:12px; background:linear-gradient(135deg, #d4a64a 0%, #b5832b 100%); color:#17131a; font-size:14px; font-weight:800; cursor:pointer; box-shadow:0 10px 26px rgba(212,166,74,0.32);">
          Entendido · Ir a Iniciar Sesión
        </button>
      </div>
    `;

    document.body.appendChild(overlay);
    const ackBtn = document.getElementById('btn-tb-forced-logout-ack');
    if (ackBtn) {
      ackBtn.addEventListener('click', () => {
        localStorage.removeItem(NOTICE_KEY);
        overlay.remove();
      });
    }
  }

  let expiryTimerId = null;
  let idleTimerId = null;
  let stopDeviceWatchFn = null;
  let isManualLogoutInProgress = false;
  let lastActivityWriteMs = 0;

  function readLastActivityMs() {
    const raw = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }

  function writeLastActivityMs(ms = Date.now()) {
    lastActivityWriteMs = ms;
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(ms));
    } catch {
      // Ignore storage errors
    }
  }

  function readIdleLockState() {
    const data = safeParse(localStorage.getItem(IDLE_LOCK_KEY));
    return data && data.locked ? data : null;
  }

  function isIdleLocked() {
    return Boolean(readIdleLockState());
  }

  function removeInactivityLockOverlay() {
    const existing = document.getElementById('tb-inactivity-lock-overlay');
    if (existing) existing.remove();
  }

  function resolveFreshDisplayUser(sess) {
    const users = getUsersList();
    const found = users.find((u) => String(u.username || '').toLowerCase() === String((sess && sess.username) || '').toLowerCase());
    if (found) {
      return {
        username: found.username,
        name: found.name || found.username,
        role: found.role || 'Usuario',
      };
    }
    return {
      username: (sess && sess.username) || '',
      name: (sess && (sess.name || sess.username)) || 'Usuario',
      role: (sess && sess.role) || 'Usuario',
    };
  }

  function renderInactivityLockOverlay(sessionData) {
    if (isLoginPage()) return;
    const sess = sessionData || readPersistentSession();
    if (!sess || !sess.username) return;

    if (!document.body) {
      document.addEventListener('DOMContentLoaded', () => renderInactivityLockOverlay(sess), { once: true });
      return;
    }

    if (document.getElementById('tb-inactivity-lock-overlay')) return;

    const info = resolveFreshDisplayUser(sess);
    const initial = escapeHtml((info.name || info.username || 'U').trim().charAt(0).toUpperCase() || 'U');

    const overlay = document.createElement('div');
    overlay.id = 'tb-inactivity-lock-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99998',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:radial-gradient(circle at top, rgba(44,30,22,0.95), rgba(12,10,15,0.98))',
      'backdrop-filter:blur(14px)',
      'font-family:"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif',
      'color:#f8f4ed',
    ].join(';');

    overlay.innerHTML = `
      <form id="tb-idle-unlock-form" novalidate style="width:min(460px, 95vw); background:linear-gradient(155deg, #1b151e 0%, #271d18 100%); border:1.5px solid rgba(232,188,108,0.55); border-radius:22px; padding:30px 28px; box-shadow:0 30px 70px rgba(0,0,0,0.62); text-align:center;">
        <div style="display:inline-flex; align-items:center; gap:7px; padding:5px 13px; border-radius:999px; background:rgba(212,166,74,0.16); border:1px solid rgba(244,211,139,0.45); color:#f4d38b; font-size:11px; font-weight:800; letter-spacing:0.11em; text-transform:uppercase; margin-bottom:16px;">
          🔒 Sesión Bloqueada · 20 Min Sin Actividad
        </div>

        <div style="width:62px; height:62px; margin:0 auto 10px; border-radius:50%; background:linear-gradient(135deg, #d4a64a 0%, #9b6b21 100%); color:#17131a; display:flex; align-items:center; justify-content:center; font-family:'Cormorant Garamond', Georgia, serif; font-size:28px; font-weight:700; box-shadow:0 10px 24px rgba(212,166,74,0.32);">
          ${initial}
        </div>

        <h2 id="tb-idle-lock-name" style="margin:0 0 4px; font-family:'Cormorant Garamond', Georgia, serif; font-size:30px; line-height:1.12; color:#ffffff;">
          ${escapeHtml(info.name)}
        </h2>
        <div style="font-size:12.5px; color:rgba(244,211,139,0.88); font-weight:600; margin-bottom:14px;">
          @${escapeHtml(info.username)} · ${escapeHtml(info.role)}
        </div>

        <p style="margin:0 0 18px; font-size:13px; line-height:1.5; color:rgba(248,244,237,0.82);">
          Por seguridad tras 20 minutos sin actividad en Kubo, ingresa la contraseña de <strong style="color:#f4d38b;">${escapeHtml(info.name)}</strong> para ingresar o autorizar cambiar de usuario.
        </p>

        <div style="text-align:left; margin-bottom:8px;">
          <label for="tb-idle-lock-password" style="display:block; font-size:11.5px; font-weight:700; letter-spacing:0.06em; text-transform:uppercase; color:#f4d38b; margin-bottom:6px;">
            Contraseña de ${escapeHtml(info.name)}
          </label>
          <div style="position:relative; display:flex; align-items:center;">
            <input type="password" id="tb-idle-lock-password" placeholder="Ingresa tu contraseña" autocomplete="current-password" required style="width:100%; box-sizing:border-box; padding:12px 44px 12px 14px; border-radius:12px; border:1.5px solid rgba(244,211,139,0.38); background:rgba(15,12,18,0.86); color:#ffffff; font-size:14px; outline:none;" />
            <button type="button" id="btn-tb-idle-toggle-pass" aria-label="Mostrar u ocultar contraseña" style="position:absolute; right:10px; background:none; border:none; color:rgba(244,211,139,0.82); cursor:pointer; font-size:12px; font-weight:700; padding:4px 6px;">
              Ver
            </button>
          </div>
        </div>

        <div id="tb-idle-lock-error" style="min-height:18px; margin-bottom:14px; font-size:12.5px; font-weight:600; color:#fda4af; text-align:left;"></div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <button type="button" id="btn-tb-idle-switch-user" style="padding:12px 14px; border-radius:12px; border:1px solid rgba(248,244,237,0.28); background:rgba(255,255,255,0.08); color:#f8f4ed; font-size:13.5px; font-weight:700; cursor:pointer;">
            Cambiar de usuario
          </button>
          <button type="submit" id="btn-tb-idle-unlock-submit" style="padding:12px 14px; border-radius:12px; border:none; background:linear-gradient(135deg, #d4a64a 0%, #b5832b 100%); color:#17131a; font-size:13.5px; font-weight:800; cursor:pointer; box-shadow:0 8px 22px rgba(212,166,74,0.3);">
            Ingresar
          </button>
        </div>

        <div style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.12);">
          <button type="button" id="btn-tb-idle-absent-switch" style="background:none; border:none; color:#f4d38b; font-size:12.5px; font-weight:700; text-decoration:underline; cursor:pointer;">
            ¿No está ${escapeHtml(info.name)} para cambiar de usuario? Entrar sin contraseña
          </button>
          <div id="tb-idle-absent-box" style="display:none; margin-top:12px; padding:14px; border-radius:14px; background:rgba(217,119,6,0.16); border:1.5px solid rgba(244,211,139,0.52); text-align:left;">
            <div style="font-size:12px; font-weight:800; color:#f4d38b; margin-bottom:6px;">
              ⚠️ Aviso obligatorio al cambiar sin usuario anterior
            </div>
            <p style="margin:0 0 12px; font-size:12.5px; line-height:1.5; color:#fae8c2;">
              Puedes entrar al sistema para cambiar de usuario aunque <strong>${escapeHtml(info.name)}</strong> no esté presente, pero <strong style="color:#ffffff;">debes pedir las cuentas al usuario anterior (${escapeHtml(info.name)})</strong> para validar caja, ventas y entregas del turno.
            </p>
            <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
              <button type="button" id="btn-tb-idle-absent-cancel" style="padding:9px 12px; border-radius:10px; border:1px solid rgba(248,244,237,0.28); background:rgba(255,255,255,0.08); color:#f8f4ed; font-size:12px; font-weight:700; cursor:pointer;">
                Cancelar
              </button>
              <button type="button" id="btn-tb-idle-absent-confirm" style="padding:9px 14px; border-radius:10px; border:none; background:linear-gradient(135deg, #d4a64a 0%, #b5832b 100%); color:#17131a; font-size:12px; font-weight:800; cursor:pointer;">
                Entendido, pediré las cuentas · Cambiar de usuario
              </button>
            </div>
          </div>
        </div>
      </form>
    `;

    document.body.appendChild(overlay);

    const passEl = document.getElementById('tb-idle-lock-password');
    const toggleBtn = document.getElementById('btn-tb-idle-toggle-pass');
    const errEl = document.getElementById('tb-idle-lock-error');
    const switchBtn = document.getElementById('btn-tb-idle-switch-user');
    const absentSwitchBtn = document.getElementById('btn-tb-idle-absent-switch');
    const absentBox = document.getElementById('tb-idle-absent-box');
    const absentCancelBtn = document.getElementById('btn-tb-idle-absent-cancel');
    const absentConfirmBtn = document.getElementById('btn-tb-idle-absent-confirm');
    const formEl = document.getElementById('tb-idle-unlock-form');

    if (passEl) setTimeout(() => passEl.focus(), 40);

    if (toggleBtn && passEl) {
      toggleBtn.addEventListener('click', () => {
        const show = passEl.type === 'password';
        passEl.type = show ? 'text' : 'password';
        toggleBtn.textContent = show ? 'Ocultar' : 'Ver';
        passEl.focus();
      });
    }

    if (switchBtn) {
      switchBtn.addEventListener('click', () => {
        const pwd = passEl ? passEl.value : '';
        if (!pwd) {
          if (errEl) {
            errEl.textContent = `${info.name} debe ingresar su contraseña para autorizar el cambio de usuario.`;
          }
          if (passEl) {
            passEl.style.borderColor = '#fb7185';
            passEl.focus();
          }
          return;
        }
        const check = verifyUserPassword(sess.username, pwd);
        if (!check.ok) {
          if (errEl) errEl.textContent = check.reason;
          if (passEl) {
            passEl.style.borderColor = '#fb7185';
            passEl.focus();
            passEl.select();
          }
          return;
        }
        clearIdleLock();
        window.TBSessionManager.manualLogout('index.html');
      });
    }

    if (absentSwitchBtn && absentBox) {
      absentSwitchBtn.addEventListener('click', () => {
        absentBox.style.display = absentBox.style.display === 'block' ? 'none' : 'block';
      });
    }
    if (absentCancelBtn && absentBox) {
      absentCancelBtn.addEventListener('click', () => {
        absentBox.style.display = 'none';
      });
    }
    if (absentConfirmBtn) {
      absentConfirmBtn.addEventListener('click', () => {
        try {
          localStorage.setItem(ACCOUNTS_NOTICE_KEY, JSON.stringify({
            prevUsername: info.username,
            prevName: info.name,
            at: new Date().toISOString(),
          }));
        } catch {
          // Ignore storage errors
        }
        clearIdleLock();
        window.TBSessionManager.manualLogout('index.html?switched_absent=1', { skipCashCheck: true });
      });
    }

    if (formEl) {
      formEl.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const pwd = passEl ? passEl.value : '';
        const check = verifyUserPassword(sess.username, pwd);
        if (!check.ok) {
          if (errEl) errEl.textContent = check.reason;
          if (passEl) {
            passEl.style.borderColor = '#fb7185';
            passEl.focus();
            passEl.select();
          }
          return;
        }
        clearIdleLock();
      });
    }
  }

  function lockSessionByInactivity(sess) {
    if (isLoginPage() || !sess || !sess.username) return;
    const info = resolveFreshDisplayUser(sess);
    try {
      localStorage.setItem(IDLE_LOCK_KEY, JSON.stringify({
        locked: true,
        lockedAt: Date.now(),
        username: info.username,
        name: info.name,
        role: info.role,
      }));
    } catch {
      // Ignore storage errors
    }
    if (idleTimerId) clearTimeout(idleTimerId);
    renderInactivityLockOverlay(sess);
  }

  function scheduleIdleWatchdog() {
    if (idleTimerId) clearTimeout(idleTimerId);
    if (isLoginPage()) return;
    const sess = readPersistentSession();
    if (!sess || isIdleLocked()) return;

    let lastMs = readLastActivityMs();
    if (!lastMs) {
      lastMs = Date.now();
      writeLastActivityMs(lastMs);
    }
    const elapsed = Math.max(0, Date.now() - lastMs);
    const remaining = INACTIVITY_LIMIT_MS - elapsed;
    if (remaining <= 0) {
      lockSessionByInactivity(sess);
      return;
    }
    idleTimerId = setTimeout(checkInactivityNow, Math.min(remaining + 100, INACTIVITY_LIMIT_MS + 100));
  }

  function renderPrevUserAccountsNoticeIfNeeded() {
    if (isLoginPage()) return;
    const notice = safeParse(localStorage.getItem(ACCOUNTS_NOTICE_KEY));
    if (!notice || (!notice.prevName && !notice.prevUsername)) return;
    const currentSess = readPersistentSession();
    if (!currentSess || !currentSess.username) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', renderPrevUserAccountsNoticeIfNeeded, { once: true });
      return;
    }
    if (document.getElementById('tb-prev-accounts-overlay')) return;

    const prevLabel = escapeHtml(notice.prevName || notice.prevUsername || 'Usuario anterior');
    const modal = document.createElement('div');
    modal.id = 'tb-prev-accounts-overlay';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99996',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:rgba(14,10,16,0.78)',
      'backdrop-filter:blur(6px)',
      'font-family:"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif',
      'color:#f8f4ed',
    ].join(';');
    modal.innerHTML = `
      <div style="width:min(480px, 95vw); background:linear-gradient(155deg, #1b151e 0%, #271d18 100%); border:1.5px solid rgba(232,188,108,0.58); border-radius:20px; padding:26px 24px; box-shadow:0 26px 65px rgba(0,0,0,0.6); text-align:center;">
        <div style="display:inline-flex; padding:5px 12px; border-radius:999px; background:rgba(217,119,6,0.2); border:1px solid rgba(244,211,139,0.5); color:#f4d38b; font-size:11px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; margin-bottom:12px;">
          ⚠️ Cambio de Usuario Sin Autorización Presencial
        </div>
        <h2 style="margin:0 0 10px; font-family:'Cormorant Garamond', Georgia, serif; font-size:28px; color:#ffffff;">
          Debes pedir las cuentas al usuario anterior
        </h2>
        <p style="margin:0 0 18px; font-size:13.5px; line-height:1.55; color:rgba(248,244,237,0.88);">
          Ingresaste cambiando la sesión de <strong style="color:#f4d38b;">${prevLabel}</strong> sin su contraseña. Por control de caja, <strong style="color:#ffffff;">debes pedir las cuentas a ${prevLabel}</strong> antes de continuar con el turno.
        </p>
        <button type="button" id="btn-tb-prev-accounts-ack" style="width:100%; padding:12px 18px; border:none; border-radius:12px; background:linear-gradient(135deg, #d4a64a 0%, #b5832b 100%); color:#17131a; font-size:13.5px; font-weight:800; cursor:pointer;">
          Entendido · Pediré las cuentas
        </button>
      </div>
    `;
    document.body.appendChild(modal);
    const ackBtn = document.getElementById('btn-tb-prev-accounts-ack');
    if (ackBtn) {
      ackBtn.addEventListener('click', () => {
        localStorage.removeItem(ACCOUNTS_NOTICE_KEY);
        modal.remove();
      });
    }
  }

  function clearIdleLock() {
    try {
      localStorage.removeItem(IDLE_LOCK_KEY);
    } catch {
      // Ignore storage errors
    }
    writeLastActivityMs(Date.now());
    removeInactivityLockOverlay();
    scheduleIdleWatchdog();
  }

  function checkInactivityNow() {
    if (isLoginPage()) return;
    const sess = readPersistentSession();
    if (!sess || !isUserStillActive(sess.username)) return;

    if (isIdleLocked()) {
      renderInactivityLockOverlay(sess);
      return;
    }

    let lastMs = readLastActivityMs();
    if (!lastMs) {
      lastMs = Date.now();
      writeLastActivityMs(lastMs);
    }
    if (Date.now() - lastMs >= INACTIVITY_LIMIT_MS) {
      lockSessionByInactivity(sess);
    } else {
      scheduleIdleWatchdog();
    }
  }

  function recordUserActivity() {
    if (isLoginPage()) return;
    if (isIdleLocked()) return;
    const sess = readPersistentSession();
    if (!sess) return;
    const now = Date.now();
    if (now - lastActivityWriteMs >= 4000) {
      writeLastActivityMs(now);
      scheduleIdleWatchdog();
    }
  }

  function checkLogoutCashBlockers(targetUser = null) {
    const active = (targetUser && targetUser.username ? targetUser : null) ||
      safeParse(sessionStorage.getItem(ACTIVE_KEY)) ||
      readPersistentSession();
    const currentUsername = String((active && active.username) || '').trim().toLowerCase();

    const pvReg = safeParse(localStorage.getItem(CASH_REGISTER_KEY));
    const pvGlobalOpen = Boolean(pvReg && pvReg.openedAt && !pvReg.closedAt);
    const pvOpenedBy = String((pvReg && pvReg.openedByUsername) || '').trim().toLowerCase();
    const pvOpen = Boolean(pvGlobalOpen && currentUsername && pvOpenedBy && pvOpenedBy === currentUsername);

    const prodReg = safeParse(localStorage.getItem(PROD_CASH_REGISTER_KEY));
    const prodRegisterOpen = Boolean(prodReg && prodReg.openedAt && !prodReg.closedAt);
    const prodOpenedBy = String((prodReg && prodReg.openedByUsername) || '').trim().toLowerCase();
    const prodOpenedByMe = Boolean(prodRegisterOpen && currentUsername && prodOpenedBy && prodOpenedBy === currentUsername);

    const prodSalesRaw = safeParse(localStorage.getItem(PROD_SALES_KEY));
    const prodSales = Array.isArray(prodSalesRaw) ? prodSalesRaw : [];
    const prodHistRaw = safeParse(localStorage.getItem(PROD_CASH_HISTORY_KEY));
    const prodHist = Array.isArray(prodHistRaw) ? prodHistRaw : [];

    const lastCutMs = prodHist.reduce((mx, h) => {
      const t = new Date((h && h.closedAt) || 0).getTime();
      return Number.isFinite(t) ? Math.max(mx, t) : mx;
    }, 0);

    const unclosedSales = prodSales.filter((s) => {
      if (!s || s.closedInCutId) return false;
      if (lastCutMs === 0) return true;
      const ts = new Date(s.timestamp || 0).getTime();
      return !Number.isFinite(ts) || ts > lastCutMs;
    });

    const unclosedSalesCount = unclosedSales.length;
    const unclosedSalesTotal = roundMoney(unclosedSales.reduce((acc, s) => acc + (Number(s.totalSale) || 0), 0));
    const hasProdIncomePending = unclosedSalesCount > 0 && unclosedSalesTotal > 0;

    // Solo quien aperturó la caja de productos queda bloqueado hasta cerrarla
    const prodBlocked = prodOpenedByMe;

    return {
      blocked: pvOpen || prodBlocked,
      pvOpen,
      pvGlobalOpen,
      pvOpenedByUsername: pvOpenedBy,
      prodBlocked,
      prodOpenedByMe,
      prodOpenedByUsername: prodOpenedBy,
      hasProdIncomePending,
      unclosedSalesCount,
      unclosedSalesTotal,
      prodRegisterOpen,
      checkedUsername: currentUsername,
    };
  }

  function formatMxCurrency(val) {
    return `$${(Number(val) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function renderLogoutBlockedModal(block) {
    if (!document.body || !block) return;
    const old = document.getElementById('tb-logout-blocked-modal');
    if (old) old.remove();

    const items = [];
    if (block.pvOpen) {
      items.push(`
        <li style="padding:10px 12px; border-radius:10px; background:rgba(185,28,28,0.16); border:1px solid rgba(252,165,165,0.35); text-align:left;">
          <strong style="color:#fecaca; display:block;">• Caja de Servicios (pv.html) aperturada por ti</strong>
          <span style="font-size:12px; color:rgba(248,244,237,0.84);">Como tú aperturaste la caja de servicios, realiza su Cierre / Corte antes de cerrar tu sesión.</span>
        </li>
      `);
    }
    if (block.prodBlocked) {
      const prodDetail = block.unclosedSalesCount > 0
        ? `(${formatMxCurrency(block.unclosedSalesTotal)} · ${block.unclosedSalesCount} venta(s) pendientes de corte)`
        : '(Caja de productos abierta por ti)';
      items.push(`
        <li style="padding:10px 12px; border-radius:10px; background:rgba(185,28,28,0.16); border:1px solid rgba(252,165,165,0.35); text-align:left;">
          <strong style="color:#fecaca; display:block;">• Caja de Productos (prod.html) pendiente de corte ${prodDetail}</strong>
          <span style="font-size:12px; color:rgba(248,244,237,0.84);">Realiza el Corte de Caja de Productos en prod.html para poder cerrar sesión.</span>
        </li>
      `);
    }

    const modal = document.createElement('div');
    modal.id = 'tb-logout-blocked-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99997',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:rgba(14,10,16,0.82)',
      'backdrop-filter:blur(8px)',
      'font-family:"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif',
      'color:#f8f4ed',
    ].join(';');

    modal.innerHTML = `
      <div style="width:min(510px, 95vw); background:linear-gradient(155deg, #1c151f 0%, #271b1c 100%); border:1.5px solid rgba(252,165,165,0.52); border-radius:20px; padding:26px 24px; box-shadow:0 26px 65px rgba(0,0,0,0.6);">
        <div style="display:inline-flex; padding:5px 12px; border-radius:999px; background:rgba(220,38,38,0.22); border:1px solid rgba(252,165,165,0.45); color:#fecaca; font-size:11px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; margin-bottom:12px;">
          ⚠️ Cierre de Sesión Bloqueado
        </div>
        <h2 style="margin:0 0 8px; font-family:'Cormorant Garamond', Georgia, serif; font-size:28px; color:#ffffff;">
          Falta realizar tu corte de caja antes de salir
        </h2>
        <p style="margin:0 0 14px; font-size:13px; line-height:1.5; color:rgba(248,244,237,0.84);">
          Únicamente el usuario que aperturó la caja debe cerrar su corte antes de salir (los demás usuarios pueden cerrar sesión normalmente):
        </p>
        <ul style="list-style:none; margin:0 0 18px; padding:0; display:flex; flex-direction:column; gap:8px;">
          ${items.join('')}
        </ul>
        <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
          ${block.pvOpen ? '<a href="pv.html" style="padding:10px 14px; border-radius:10px; background:rgba(244,211,139,0.16); border:1px solid rgba(244,211,139,0.48); color:#f4d38b; font-size:12.5px; font-weight:700; text-decoration:none;">Ir a Caja pv.html →</a>' : ''}
          ${block.prodBlocked ? '<a href="prod.html?corte=1" style="padding:10px 14px; border-radius:10px; background:rgba(244,211,139,0.16); border:1px solid rgba(244,211,139,0.48); color:#f4d38b; font-size:12.5px; font-weight:700; text-decoration:none;">Ir a Corte prod.html →</a>' : ''}
          <button type="button" id="btn-tb-logout-blocked-close" style="padding:10px 16px; border-radius:10px; border:none; background:linear-gradient(135deg, #d4a64a 0%, #b5832b 100%); color:#17131a; font-size:12.5px; font-weight:800; cursor:pointer;">
            Entendido
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    const closeBtn = document.getElementById('btn-tb-logout-blocked-close');
    if (closeBtn) closeBtn.addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.remove();
    });
  }

  function checkExpiryNow() {
    checkCashRegisterAutoClose();

    const sess = readPersistentSession();
    if (!sess) return;
    if (!isUserStillActive(sess.username) || Date.now() >= Number(sess.expiresAtMs || 0)) {
      if (Date.now() >= Number(sess.expiresAtMs || 0)) {
        triggerForcedLogout(sess);
      } else {
        localStorage.removeItem(PERSISTENT_KEY);
        localStorage.removeItem(LAST_ACTIVITY_KEY);
        localStorage.removeItem(IDLE_LOCK_KEY);
        clearStoredPolicy();
        sessionStorage.removeItem(ACTIVE_KEY);
      }
      if (!isLoginPage()) {
        window.location.replace('index.html');
      } else {
        renderForcedLogoutOverlay();
      }
      return;
    }

    checkInactivityNow();
  }

  function scheduleElevenPmWatchdog(sess) {
    if (expiryTimerId) clearTimeout(expiryTimerId);
    if (!sess || !sess.expiresAtMs) return;
    const msLeft = Math.max(250, Number(sess.expiresAtMs) - Date.now() + 120);
    expiryTimerId = setTimeout(checkExpiryNow, Math.min(msLeft, 86400000));
  }

  // Evaluación síncrona inmediata en el arranque
  (function bootSessionCheck() {
    checkCashRegisterAutoClose();

    const sess = readPersistentSession();
    if (sess) {
      if (!isUserStillActive(sess.username)) {
        localStorage.removeItem(PERSISTENT_KEY);
        localStorage.removeItem(LAST_ACTIVITY_KEY);
        localStorage.removeItem(IDLE_LOCK_KEY);
        clearStoredPolicy();
        sessionStorage.removeItem(ACTIVE_KEY);
        if (!isLoginPage()) {
          window.location.replace('index.html');
          return;
        }
      } else if (Date.now() >= Number(sess.expiresAtMs || 0)) {
        triggerForcedLogout(sess);
        if (!isLoginPage()) {
          window.location.replace('index.html');
          return;
        }
      } else {
        syncActiveUserSessionStorage(sess);
        ensureActivePolicyForUser(sess);
        scheduleElevenPmWatchdog(sess);

        const currentPage = getCurrentPageFile();
        const sectionKey = PAGE_TO_SECTION[currentPage];
        const hasPendingNotice = Boolean(safeParse(localStorage.getItem(NOTICE_KEY)));

        if (isLoginPage() && !hasPendingNotice) {
          window.location.replace('menu.html');
          return;
        }

        if (sectionKey && !hasSectionAccess(sectionKey)) {
          window.location.replace('menu.html?denied=section');
          return;
        }

        if (!isLoginPage()) {
          checkInactivityNow();
          renderPrevUserAccountsNoticeIfNeeded();
        }
      }
    }

    if (isLoginPage()) {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', renderForcedLogoutOverlay, { once: true });
      } else {
        renderForcedLogoutOverlay();
      }
    } else if (sess) {
      const bindDeviceWatch = () => {
        if (isManualLogoutInProgress) return;
        if (window.TBFirebaseSync && typeof window.TBFirebaseSync.watchUserDeviceSession === 'function') {
          if (typeof stopDeviceWatchFn === 'function') {
            stopDeviceWatchFn();
            stopDeviceWatchFn = null;
          }
          stopDeviceWatchFn = window.TBFirebaseSync.watchUserDeviceSession(sess.username, getDeviceId(), () => {
            if (isManualLogoutInProgress) return;
            if (expiryTimerId) clearTimeout(expiryTimerId);
            if (idleTimerId) clearTimeout(idleTimerId);
            localStorage.removeItem(PERSISTENT_KEY);
            localStorage.removeItem(NOTICE_KEY);
            localStorage.removeItem(LAST_ACTIVITY_KEY);
            localStorage.removeItem(IDLE_LOCK_KEY);
            clearStoredPolicy();
            sessionStorage.removeItem(ACTIVE_KEY);
            window.location.replace('index.html?kicked=1');
          });
        }
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(bindDeviceWatch, 120), { once: true });
      } else {
        setTimeout(bindDeviceWatch, 120);
      }
    }
  })();

  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click', 'pointerdown'].forEach((evtName) => {
    document.addEventListener(evtName, recordUserActivity, { passive: true, capture: true });
  });

  setInterval(checkExpiryNow, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkExpiryNow();
  });
  window.addEventListener('focus', checkExpiryNow);
  window.addEventListener('storage', (ev) => {
    if (!ev) return;
    if (ev.key === PERSISTENT_KEY && !ev.newValue && !isLoginPage()) {
      clearStoredPolicy();
      sessionStorage.removeItem(ACTIVE_KEY);
      window.location.replace('index.html');
    }
    if (ev.key === NOTICE_KEY && ev.newValue && isLoginPage()) {
      renderForcedLogoutOverlay();
    }
    if (ev.key === CASH_REGISTER_KEY) {
      checkCashRegisterAutoClose();
    }
    if (ev.key === IDLE_LOCK_KEY && !isLoginPage()) {
      if (ev.newValue) {
        renderInactivityLockOverlay(readPersistentSession());
      } else {
        removeInactivityLockOverlay();
        scheduleIdleWatchdog();
      }
    }
  });

  const GIFT_CARDS_KEY = 'tb_gift_cards';

  const GIFT_CARD_THEMES = [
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

  function normalizeGiftCardCode(raw) {
    return String(raw || '').replace(/\D/g, '').slice(0, 12);
  }

  function formatGiftCardCode(raw) {
    const clean = String(raw || '').replace(/\D/g, '');
    if (clean.length !== 12) return clean || '———— ———— ————';
    return `${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8, 12)}`;
  }

  function formatMaskedGiftCardCode(raw) {
    const clean = String(raw || '').replace(/\D/g, '');
    if (clean.length !== 12) return '•••• •••• ••••';
    return `•••• •••• ${clean.slice(-4)}`;
  }

  function generateUniqueAccessPin(last4Raw, cardsList) {
    const last4 = String(last4Raw || '').replace(/\D/g, '').slice(-4);
    const list = Array.isArray(cardsList) ? cardsList : readGiftCards();
    const usedPins = new Set(
      list
        .map((c) => String((c && c.accessPin) || '').replace(/\D/g, ''))
        .filter((p) => p.length === 4)
    );
    const blockedPairs = new Set(
      list
        .map((c) => `${String((c && c.code) || '').replace(/\D/g, '').slice(-4)}:${String((c && c.accessPin) || '').replace(/\D/g, '')}`)
    );

    const isTrivial = (pin) => /^(\d)\1{3}$/.test(pin) || pin === '1234' || pin === '4321' || pin === '0123';

    for (let attempt = 0; attempt < 1000; attempt += 1) {
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      if (pin === last4) continue;
      if (isTrivial(pin)) continue;
      if (usedPins.has(pin)) continue;
      if (blockedPairs.has(`${last4}:${pin}`)) continue;
      return pin;
    }

    for (let n = 1000; n <= 9999; n += 1) {
      const pin = String(n);
      if (pin !== last4 && !blockedPairs.has(`${last4}:${pin}`) && !usedPins.has(pin)) {
        return pin;
      }
    }

    for (let n = 0; n <= 9999; n += 1) {
      const pin = String(n).padStart(4, '0');
      if (pin !== last4 && !blockedPairs.has(`${last4}:${pin}`)) {
        return pin;
      }
    }
    return last4 === '8492' ? '3719' : '8492';
  }

  function findGiftCardByLast4AndPin(rawLast4, rawPin, cardsList) {
    const last4 = String(rawLast4 || '').replace(/\D/g, '');
    const pin = String(rawPin || '').replace(/\D/g, '');
    if (last4.length !== 4 || pin.length !== 4 || last4 === pin) return null;
    const list = Array.isArray(cardsList) ? cardsList : readGiftCards();
    return list.find((c) => {
      if (!c) return false;
      const codeDigits = String(c.code || '').replace(/\D/g, '');
      const cardLast4 = String(c.last4 || codeDigits.slice(-4)).replace(/\D/g, '');
      const cardPin = String(c.accessPin || '').replace(/\D/g, '');
      return cardLast4 === last4 && cardPin === pin;
    }) || null;
  }

  function readGiftCards() {
    const arr = safeParse(localStorage.getItem(GIFT_CARDS_KEY));
    return Array.isArray(arr) ? arr : [];
  }

  function saveGiftCards(arr) {
    try {
      localStorage.setItem(GIFT_CARDS_KEY, JSON.stringify(Array.isArray(arr) ? arr : []));
    } catch {
      // Ignore storage errors
    }
  }

  function findGiftCardByCode(rawCode) {
    const code = normalizeGiftCardCode(rawCode);
    if (code.length !== 12) return null;
    const list = readGiftCards();
    return list.find((c) => c && normalizeGiftCardCode(c.code) === code) || null;
  }

  function redeemGiftCard({ code, amount, reference, userObj }) {
    const cleanCode = normalizeGiftCardCode(code);
    if (cleanCode.length !== 12) {
      return { ok: false, error: 'El código de la tarjeta digital debe tener 12 dígitos.' };
    }
    const amt = roundMoney(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { ok: false, error: 'El monto a descontar debe ser mayor a $0.00.' };
    }

    const cards = readGiftCards();
    const idx = cards.findIndex((c) => c && normalizeGiftCardCode(c.code) === cleanCode);
    if (idx === -1) {
      return { ok: false, error: 'No existe ninguna Tarjeta Digital de Regalo con ese código de 12 dígitos.' };
    }

    const target = cards[idx];
    const currentBal = roundMoney(target.balance);
    if (currentBal <= 0) {
      return { ok: false, error: 'Esta Tarjeta Digital ya no tiene saldo disponible ($0.00).' };
    }
    if (amt > currentBal + 0.001) {
      return {
        ok: false,
        error: `Saldo insuficiente en la tarjeta (disponible: $${currentBal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, requerido: $${amt.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
      };
    }

    const now = new Date();
    const nextBalance = Math.max(0, roundMoney(currentBal - amt));
    const move = {
      id: `gcmv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'redeem',
      amount: amt,
      balanceBefore: currentBal,
      balanceAfter: nextBalance,
      dateKey: getLocalDateKey(now),
      timestamp: now.toISOString(),
      reference: String(reference || 'Consumo en salón').trim(),
      byUsername: (userObj && userObj.username) || '',
      byName: (userObj && (userObj.name || userObj.username)) || '',
    };

    const existingMoves = Array.isArray(target.movements) ? target.movements : [];
    const updatedCard = {
      ...target,
      balance: nextBalance,
      status: nextBalance <= 0 ? 'depleted' : 'active',
      lastUsedAt: now.toISOString(),
      movements: [move, ...existingMoves],
    };

    cards[idx] = updatedCard;
    saveGiftCards(cards);
    return { ok: true, card: updatedCard, deducted: amt, balanceAfter: nextBalance };
  }

  const GIFT_CARD_ADMIN_TEST_THEME = {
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

  window.TBGiftCards = {
    STORAGE_KEY: GIFT_CARDS_KEY,
    THEMES: GIFT_CARD_THEMES,
    ADMIN_TEST_THEME: GIFT_CARD_ADMIN_TEST_THEME,
    normalizeCode: normalizeGiftCardCode,
    formatCode: formatGiftCardCode,
    formatMaskedCode: formatMaskedGiftCardCode,
    generateAccessPin: generateUniqueAccessPin,
    findByLast4AndPin: findGiftCardByLast4AndPin,
    readAll: readGiftCards,
    saveAll: saveGiftCards,
    findByCode: findGiftCardByCode,
    redeem: redeemGiftCard,
    getThemeForAmount(amount) {
      if (Number(amount) === 0) return GIFT_CARD_ADMIN_TEST_THEME;
      return GIFT_CARD_THEMES.find((t) => Number(t.amount) === Number(amount)) || GIFT_CARD_THEMES[2];
    },
  };

  const SALON_ENTREGAS_KEY = 'tb_salon_entregas';

  function readSalonEntregas() {
    const arr = safeParse(localStorage.getItem(SALON_ENTREGAS_KEY));
    return Array.isArray(arr) ? arr : [];
  }

  function saveSalonEntregas(arr) {
    try {
      localStorage.setItem(SALON_ENTREGAS_KEY, JSON.stringify(Array.isArray(arr) ? arr : []));
    } catch {
      // Ignore storage errors
    }
  }

  function computeSalonTotalBalance() {
    const sales = safeParse(localStorage.getItem('tb_pv_sales')) || [];
    const apartados = safeParse(localStorage.getItem('tb_pv_apartados')) || [];
    const students = safeParse(localStorage.getItem('tb_aca_students')) || [];
    const egresos = safeParse(localStorage.getItem('tb_egresos')) || [];
    const entregas = readSalonEntregas();

    const posSalon = roundMoney(
      (Array.isArray(sales) ? sales : [])
        .filter((s) => s && !s.fromApartadoFolio)
        .reduce((sum, s) => sum + getSaleSalonAmount(s), 0)
    );
    const aptSalon = roundMoney(
      (Array.isArray(apartados) ? apartados : []).reduce((acc, a) => {
        if (!a || !Array.isArray(a.payments)) return acc;
        return acc + a.payments.reduce((pSum, p) => pSum + getApartadoPaymentSalonAmount(a, p), 0);
      }, 0)
    );
    const acaTotal = roundMoney(
      (Array.isArray(students) ? students : []).reduce((acc, stu) => {
        if (!stu || !Array.isArray(stu.payments)) return acc;
        return acc + stu.payments.reduce((pSum, p) => pSum + (Number(p && p.amount) || 0), 0);
      }, 0)
    );

    const totalIngresosSalon = roundMoney(posSalon + aptSalon + acaTotal);
    const egresosSalon = roundMoney(
      (Array.isArray(egresos) ? egresos : []).reduce((sum, e) => sum + (Number(e && e.amount) || 0), 0)
    );
    const entregasTotal = roundMoney(
      entregas.reduce((sum, ent) => sum + (Number(ent && ent.amount) || 0), 0)
    );
    const totalDisponible = roundMoney(totalIngresosSalon - egresosSalon - entregasTotal);

    return {
      posSalon,
      aptSalon,
      acaTotal,
      totalIngresosSalon,
      egresosSalon,
      entregasTotal,
      entregasCount: entregas.length,
      totalDisponible,
    };
  }

  function parseRecordDateKey(explicitDateKey, timestampIso) {
    if (explicitDateKey && /^\d{4}-\d{2}-\d{2}$/.test(String(explicitDateKey).trim())) {
      return String(explicitDateKey).trim();
    }
    if (timestampIso) {
      const dt = new Date(timestampIso);
      if (!Number.isNaN(dt.getTime())) return getLocalDateKey(dt);
    }
    return '';
  }

  function parseLocalMiddayFromInput(refDateOrKey) {
    if (refDateOrKey instanceof Date && !Number.isNaN(refDateOrKey.getTime())) {
      return new Date(refDateOrKey.getFullYear(), refDateOrKey.getMonth(), refDateOrKey.getDate(), 12, 0, 0, 0);
    }
    const str = String(refDateOrKey || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [y, m, d] = str.split('-').map(Number);
      return new Date(y, m - 1, d, 12, 0, 0, 0);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  }

  function getWeekBounds(refDateOrKey) {
    const base = parseLocalMiddayFromInput(refDateOrKey);
    const dayOfWeek = base.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() + mondayOffset, 12, 0, 0, 0);
    const dayKeys = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i, 12, 0, 0, 0);
      dayKeys.push(getLocalDateKey(d));
    }
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 12, 0, 0, 0);
    const startFmt = monday.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
    const endFmt = sunday.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
    return {
      weekStartKey: dayKeys[0],
      weekEndKey: dayKeys[6],
      dayKeys,
      dayOfWeek,
      label: `${startFmt} — ${endFmt}`,
    };
  }

  function readApartadosWeeklyTransfers() {
    const raw = safeParse(localStorage.getItem(APARTADOS_WEEKLY_TRANSFERS_KEY));
    return Array.isArray(raw) ? raw : [];
  }

  function saveApartadosWeeklyTransfers(arr) {
    try {
      localStorage.setItem(APARTADOS_WEEKLY_TRANSFERS_KEY, JSON.stringify(Array.isArray(arr) ? arr : []));
    } catch {
      // Ignore storage errors
    }
  }

  // CAJA 1: Caja de Ventas del Día (Por Semana, suma diaria de directas + apartados completados)
  function computeWeeklySalesBox(refDateOrKey) {
    const bounds = getWeekBounds(refDateOrKey);
    const sales = safeParse(localStorage.getItem('tb_pv_sales')) || [];
    const apartados = safeParse(localStorage.getItem('tb_pv_apartados')) || [];
    const egresos = safeParse(localStorage.getItem('tb_egresos')) || [];

    const dayMap = new Map();
    bounds.dayKeys.forEach((dk) => {
      dayMap.set(dk, {
        dateKey: dk,
        directTotal: 0,
        completedAptTotal: 0,
        egresos: 0,
        total: 0,
        net: 0,
        salesCount: 0,
      });
    });

    const byMethod = { Efectivo: 0, Tarjeta: 0, Transferencia: 0, Aplazo: 0, 'Tarjeta Digital de Regalo': 0 };
    const addMethodAmt = (method, amt) => {
      const val = roundMoney(amt);
      if (val <= 0) return;
      const key = byMethod[method] !== undefined ? method : 'Efectivo';
      byMethod[key] = roundMoney(byMethod[key] + val);
    };

    let directSalesTotal = 0;
    let completedApartadosTotal = 0;
    let salesCount = 0;
    const completedFoliosSeen = new Set();

    (Array.isArray(sales) ? sales : []).forEach((s) => {
      if (!s) return;
      const dk = parseRecordDateKey(s.dateKey, s.timestamp);
      if (!dayMap.has(dk)) return;
      const day = dayMap.get(dk);
      const salonAmt = getSaleSalonAmount(s);

      if (s.fromApartadoFolio != null) {
        completedFoliosSeen.add(Number(s.fromApartadoFolio));
        completedApartadosTotal = roundMoney(completedApartadosTotal + salonAmt);
        day.completedAptTotal = roundMoney(day.completedAptTotal + salonAmt);
        if (s.apartadoSalonMethods && typeof s.apartadoSalonMethods === 'object') {
          Object.entries(s.apartadoSalonMethods).forEach(([m, v]) => addMethodAmt(m, v));
        } else {
          addMethodAmt(s.paymentMethod || 'Efectivo', salonAmt);
        }
      } else {
        directSalesTotal = roundMoney(directSalesTotal + salonAmt);
        day.directTotal = roundMoney(day.directTotal + salonAmt);
        addMethodAmt(s.paymentMethod || 'Efectivo', salonAmt);
      }
      day.salesCount += 1;
      salesCount += 1;
    });

    // Respaldo para apartados completados antiguos sin ticket vinculado en tb_pv_sales
    (Array.isArray(apartados) ? apartados : []).forEach((apt) => {
      if (!apt || apt.status !== 'completed') return;
      if (apt.folio != null && completedFoliosSeen.has(Number(apt.folio))) return;
      const dk = parseRecordDateKey('', apt.completedAt) || parseRecordDateKey(apt.createdDateKey, apt.createdAt);
      if (!dayMap.has(dk)) return;
      const day = dayMap.get(dk);
      const breakdown = getApartadoPaymentsSalonBreakdown(apt);
      const amt = roundMoney(breakdown.reduce((sum, e) => sum + e.salonAmount, 0));
      if (amt <= 0) return;
      completedApartadosTotal = roundMoney(completedApartadosTotal + amt);
      day.completedAptTotal = roundMoney(day.completedAptTotal + amt);
      breakdown.forEach((e) => addMethodAmt((e.payment && e.payment.method) || 'Efectivo', e.salonAmount));
      day.salesCount += 1;
      salesCount += 1;
    });

    let egresosWeekTotal = 0;
    (Array.isArray(egresos) ? egresos : []).forEach((eg) => {
      if (!eg) return;
      const dk = parseRecordDateKey(eg.dateKey, eg.timestamp);
      if (!dayMap.has(dk)) return;
      const amt = roundMoney(Number(eg.amount || 0));
      if (amt <= 0) return;
      const day = dayMap.get(dk);
      day.egresos = roundMoney(day.egresos + amt);
      egresosWeekTotal = roundMoney(egresosWeekTotal + amt);
    });

    const days = bounds.dayKeys.map((dk) => {
      const d = dayMap.get(dk);
      d.total = roundMoney(d.directTotal + d.completedAptTotal);
      d.net = roundMoney(d.total - d.egresos);
      return d;
    });

    const grossWeekTotal = roundMoney(directSalesTotal + completedApartadosTotal);
    const netWeekTotal = roundMoney(grossWeekTotal - egresosWeekTotal);

    return {
      weekStartKey: bounds.weekStartKey,
      weekEndKey: bounds.weekEndKey,
      label: bounds.label,
      days,
      directSalesTotal,
      completedApartadosTotal,
      grossWeekTotal,
      egresosWeekTotal,
      netWeekTotal,
      byMethod,
      salesCount,
    };
  }

  // CAJA 2: Caja de Apartados (Temporal hasta completar servicio + Cancelados retenidos para pasar a Productos)
  function computeApartadosBoxSummary(refDateOrKey) {
    const refDate = parseLocalMiddayFromInput(refDateOrKey);
    const curWeek = getWeekBounds(refDate);
    const isEndOfWeek = refDate.getDay() === 0 || refDate.getDay() === 6; // Sábado o Domingo

    const apartados = safeParse(localStorage.getItem('tb_pv_apartados')) || [];
    const events = safeParse(localStorage.getItem('tb_calendar_events')) || [];
    const transfers = readApartadosWeeklyTransfers();

    const transferredEventIds = new Set();
    transfers.forEach((tr) => {
      if (tr && Array.isArray(tr.cancelledIds)) {
        tr.cancelledIds.forEach((cid) => transferredEventIds.add(String(cid)));
      }
    });

    let temporarilyHeld = 0;
    let temporarilyHeldGross = 0;
    let temporarilyHeldCount = 0;
    const byMethod = { Efectivo: 0, Tarjeta: 0, Transferencia: 0, Aplazo: 0, 'Tarjeta Digital de Regalo': 0 };

    (Array.isArray(apartados) ? apartados : []).forEach((apt) => {
      if (!apt || apt.status === 'completed' || apt.status === 'cancelled') return;
      const breakdown = getApartadoPaymentsSalonBreakdown(apt);
      const heldSalon = roundMoney(breakdown.reduce((sum, e) => sum + e.salonAmount, 0));
      const heldGross = roundMoney(breakdown.reduce((sum, e) => sum + e.grossAmount, 0));
      temporarilyHeld = roundMoney(temporarilyHeld + heldSalon);
      temporarilyHeldGross = roundMoney(temporarilyHeldGross + heldGross);
      temporarilyHeldCount += 1;
      breakdown.forEach((e) => {
        const m = (e.payment && e.payment.method) || 'Efectivo';
        const key = byMethod[m] !== undefined ? m : 'Efectivo';
        byMethod[key] = roundMoney(byMethod[key] + e.salonAmount);
      });
    });

    let cancelledRetainedTotal = 0;
    let pastWeeksCancelledTotal = 0;
    let currentWeekCancelledTotal = 0;
    const pendingCancelledList = [];
    const eligibleEvents = [];

    (Array.isArray(events) ? events : []).forEach((ev) => {
      if (!ev || ev.status !== 'cancelled' || ev.transferredToProductos) return;
      if (ev.id && transferredEventIds.has(String(ev.id))) return;

      const rawRetained = ev.retainedAmountSalon !== undefined && ev.retainedAmountSalon !== null
        ? Number(ev.retainedAmountSalon)
        : (ev.retainedAmountGross !== undefined && ev.retainedAmountGross !== null ? Number(ev.retainedAmountGross) : 0);
      const retained = roundMoney(Math.max(0, Number.isFinite(rawRetained) ? rawRetained : 0));
      if (retained <= 0) return;

      const evDateKey = parseRecordDateKey(ev.cancelledDateKey || ev.date, ev.cancelledAt) || curWeek.weekStartKey;
      const evBounds = getWeekBounds(evDateKey);
      const item = {
        id: ev.id,
        folioLabel: ev.folioLabel || (ev.folio != null ? `APT-${String(ev.folio).padStart(4, '0')}` : 'Apartado Cancelado'),
        client: ev.client || 'Clienta',
        retained,
        cancelledDateKey: evDateKey,
        weekStartKey: evBounds.weekStartKey,
        weekEndKey: evBounds.weekEndKey,
      };
      pendingCancelledList.push(item);
      cancelledRetainedTotal = roundMoney(cancelledRetainedTotal + retained);

      if (evBounds.weekEndKey < curWeek.weekStartKey) {
        pastWeeksCancelledTotal = roundMoney(pastWeeksCancelledTotal + retained);
        eligibleEvents.push(item);
      } else if (evBounds.weekStartKey === curWeek.weekStartKey) {
        currentWeekCancelledTotal = roundMoney(currentWeekCancelledTotal + retained);
        if (isEndOfWeek) eligibleEvents.push(item);
      }
    });

    const endOfWeekTransferAmount = roundMoney(
      pastWeeksCancelledTotal + (isEndOfWeek ? currentWeekCancelledTotal : 0)
    );

    return {
      temporarilyHeld,
      temporarilyHeldGross,
      temporarilyHeldCount,
      cancelledRetainedTotal,
      cancelledRetainedCount: pendingCancelledList.length,
      totalInApartadosBox: roundMoney(temporarilyHeld + cancelledRetainedTotal),
      pastWeeksCancelledTotal,
      currentWeekCancelledTotal,
      isEndOfWeek,
      endOfWeekTransferAmount,
      eligibleEvents,
      pendingCancelledList,
      currentWeek: curWeek,
      transfersCount: transfers.length,
      byMethod,
    };
  }

  function transferCancelledApartadosToProductos(userObj, options = {}) {
    const forceAllPending = Boolean(options && options.forceAllPending);
    const refDate = options && options.refDate ? options.refDate : new Date();
    const box = computeApartadosBoxSummary(refDate);
    const itemsToTransfer = forceAllPending ? box.pendingCancelledList : box.eligibleEvents;
    const amount = roundMoney(itemsToTransfer.reduce((sum, i) => sum + Number(i.retained || 0), 0));

    if (amount <= 0 || itemsToTransfer.length === 0) {
      return { ok: false, error: 'No hay dinero retenido de cancelaciones pendiente para pasar a Caja de Productos.' };
    }

    const now = new Date();
    const todayKey = getLocalDateKey(now);
    const moveId = `pmove_aptcanc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const transferId = `aptwtr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const foliosLabel = itemsToTransfer.map((i) => i.folioLabel).join(', ');

    // 1. Ingresar a Caja de Productos (tb_prod_cash_moves) para gastos
    let moves = [];
    try {
      const rawMoves = safeParse(localStorage.getItem('tb_prod_cash_moves'));
      if (Array.isArray(rawMoves)) moves = rawMoves;
    } catch {
      moves = [];
    }

    const prodMove = {
      id: moveId,
      type: 'ingreso',
      amount,
      dateKey: todayKey,
      timestamp: now.toISOString(),
      concept: 'Traspaso semanal Caja de Apartados (cancelaciones para gastos)',
      notes: `Citas canceladas: ${foliosLabel}`,
      registeredByUsername: (userObj && userObj.username) || 'sistema',
      registeredByName: (userObj && (userObj.name || userObj.username)) || 'Sistema',
      registeredByRole: (userObj && userObj.role) || 'Gerente',
      source: 'apartados_weekly_transfer',
      transferId,
    };
    moves.unshift(prodMove);
    try {
      localStorage.setItem('tb_prod_cash_moves', JSON.stringify(moves));
    } catch {
      return { ok: false, error: 'No se pudo guardar el ingreso en Caja de Productos.' };
    }

    // 2. Marcar eventos cancelados como transferidos en tb_calendar_events
    const transferredSet = new Set(itemsToTransfer.map((i) => String(i.id)));
    const events = safeParse(localStorage.getItem('tb_calendar_events')) || [];
    const updatedEvents = (Array.isArray(events) ? events : []).map((ev) => {
      if (ev && ev.id && transferredSet.has(String(ev.id))) {
        return {
          ...ev,
          transferredToProductos: true,
          transferredAt: now.toISOString(),
          transferId,
        };
      }
      return ev;
    });
    try {
      localStorage.setItem('tb_calendar_events', JSON.stringify(updatedEvents));
    } catch { /* ignore */ }

    // 3. Registrar historial de traspaso semanal
    const transferRecord = {
      id: transferId,
      weekStartKey: box.currentWeek.weekStartKey,
      weekEndKey: box.currentWeek.weekEndKey,
      dateKey: todayKey,
      transferredAt: now.toISOString(),
      amount,
      cancelledIds: [...transferredSet],
      foliosLabel,
      prodMoveId: moveId,
      transferredByUsername: (userObj && userObj.username) || '',
      transferredByName: (userObj && (userObj.name || userObj.username)) || '',
      transferredByRole: (userObj && userObj.role) || '',
    };
    const transfers = readApartadosWeeklyTransfers();
    transfers.unshift(transferRecord);
    saveApartadosWeeklyTransfers(transfers);

    return { ok: true, amount, transferRecord, prodMove };
  }

  // Resumen unificado de las 3 Cajas Separadas
  function computeThreeBoxesOverview(refDateOrKey) {
    const weeklySalesBox = computeWeeklySalesBox(refDateOrKey);
    const apartadosBox = computeApartadosBoxSummary(refDateOrKey);

    const prodSales = safeParse(localStorage.getItem('tb_prod_sales')) || [];
    const prodExpenses = safeParse(localStorage.getItem('tb_prod_expenses')) || [];
    const prodMoves = safeParse(localStorage.getItem('tb_prod_cash_moves')) || [];

    const prodIngresos = roundMoney(
      (Array.isArray(prodSales) ? prodSales : []).reduce((s, x) => s + (Number((x && x.totalSale) || 0)), 0) +
      (Array.isArray(prodMoves) ? prodMoves : [])
        .filter((m) => m && m.type === 'ingreso')
        .reduce((s, m) => s + (Number(m.amount || 0)), 0)
    );
    const prodEgresos = roundMoney(
      (Array.isArray(prodExpenses) ? prodExpenses : []).reduce((s, e) => s + (Number((e && e.amount) || 0)), 0) +
      (Array.isArray(prodMoves) ? prodMoves : [])
        .filter((m) => m && m.type === 'salida')
        .reduce((s, m) => s + (Number(m.amount || 0)), 0)
    );

    return {
      weeklySalesBox,
      apartadosBox,
      productosBox: {
        totalIngresos: prodIngresos,
        totalEgresos: prodEgresos,
        saldoActual: roundMoney(prodIngresos - prodEgresos),
      },
    };
  }

  window.TBCashLedger = {
    SANTANDER_CARD,
    SANTANDER_CARD_FORMATTED,
    roundMoney,
    getSaleSalonAmount,
    getApartadoPaymentSalonAmount,
    getApartadoPaymentsSalonBreakdown,
    getWeekBounds,
    computeWeeklySalesBox,
    computeApartadosBoxSummary,
    transferCancelledApartadosToProductos,
    computeThreeBoxesOverview,
    readApartadosWeeklyTransfers,
    readCashLedger,
    reconcileCashLedger,
    writeCashLedger,
    readCashDeposits,
    saveCashDeposits,
    readCashAudits,
    saveCashAudits,
    readSalonEntregas,
    saveSalonEntregas,
    computeSalonTotalBalance,
    computeShiftCashBreakdown: computeAutoCashSummary,
    applyClosedShiftToLedger,
    getPendingDepositContext,
    registerSantanderDeposit,
  };

  window.TBSessionManager = {
    SECTION_CATALOG,
    ALL_SECTION_KEYS,
    DEFAULT_NON_ADMIN_SECTIONS,
    PAGE_TO_SECTION,
    resolveAllowedSections,
    setSecurityPolicy(policyObj) {
      setStoredPolicy(policyObj);
    },
    getSecurityPolicy() {
      return getStoredPolicy();
    },
    hasSectionAccess(sectionKey) {
      return hasSectionAccess(sectionKey);
    },
    startSession(userObj, downloadedPolicy = null) {
      if (!userObj || !userObj.username) return null;
      isManualLogoutInProgress = false;
      const now = new Date();
      const record = {
        username: userObj.username,
        name: userObj.name || userObj.username,
        role: userObj.role || 'Usuario',
        greetingGender: userObj.greetingGender === 'o' ? 'o' : 'a',
        loginAt: now.toISOString(),
        loginDateKey: getLocalDateKey(now),
        expiresAtMs: computeNextElevenPmMs(now),
      };
      localStorage.removeItem(NOTICE_KEY);
      localStorage.removeItem(IDLE_LOCK_KEY);
      localStorage.removeItem('tb_monthly_theme_choice');
      localStorage.setItem(PERSISTENT_KEY, JSON.stringify(record));
      writeLastActivityMs(Date.now());
      syncActiveUserSessionStorage(record);
      if (downloadedPolicy) {
        setStoredPolicy(downloadedPolicy);
      } else {
        ensureActivePolicyForUser(userObj);
      }
      scheduleElevenPmWatchdog(record);
      scheduleIdleWatchdog();
      return record;
    },
    updateActiveUser(updatedObj) {
      if (!updatedObj || !updatedObj.username) return;
      const current = readPersistentSession();
      if (current && String(current.username).toLowerCase() === String(updatedObj.username).toLowerCase()) {
        current.name = updatedObj.name || current.name;
        current.role = updatedObj.role || current.role;
        current.greetingGender = updatedObj.greetingGender === 'o' ? 'o' : 'a';
        localStorage.setItem(PERSISTENT_KEY, JSON.stringify(current));
      }
      syncActiveUserSessionStorage(updatedObj);
      setStoredPolicy({
        username: updatedObj.username,
        role: updatedObj.role,
        allowedSections: updatedObj.allowedSections,
      });
    },
    manualLogout(redirectTo = 'index.html', options = {}) {
      if (!options || options.skipCashCheck !== true) {
        const block = checkLogoutCashBlockers();
        if (block.blocked) {
          renderLogoutBlockedModal(block);
          return false;
        }
      }
      if (isManualLogoutInProgress) return true;
      isManualLogoutInProgress = true;
      if (typeof stopDeviceWatchFn === 'function') {
        try { stopDeviceWatchFn(); } catch { /* ignore */ }
        stopDeviceWatchFn = null;
      }
      const prevSess = readPersistentSession() || safeParse(sessionStorage.getItem(ACTIVE_KEY));
      if (expiryTimerId) clearTimeout(expiryTimerId);
      if (idleTimerId) clearTimeout(idleTimerId);
      localStorage.removeItem(PERSISTENT_KEY);
      localStorage.removeItem(NOTICE_KEY);
      localStorage.removeItem(LAST_ACTIVITY_KEY);
      localStorage.removeItem(IDLE_LOCK_KEY);
      localStorage.removeItem('tb_monthly_theme_choice');
      clearStoredPolicy();
      sessionStorage.removeItem(ACTIVE_KEY);

      const hasCloud = Boolean(
        window.TBFirebaseSync &&
        (typeof window.TBFirebaseSync.releaseUserDeviceSession === 'function' ||
         typeof window.TBFirebaseSync.flushNow === 'function')
      );
      if (!hasCloud) {
        window.location.replace(redirectTo);
        return true;
      }

      const tasks = [];
      if (prevSess && prevSess.username && typeof window.TBFirebaseSync.releaseUserDeviceSession === 'function') {
        tasks.push(window.TBFirebaseSync.releaseUserDeviceSession(prevSess.username, getDeviceId(), true).catch(() => false));
      }
      if (typeof window.TBFirebaseSync.flushNow === 'function') {
        tasks.push(window.TBFirebaseSync.flushNow().catch(() => false));
      }
      return Promise.race([
        Promise.all(tasks),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]).then(() => {
        window.location.replace(redirectTo);
        return true;
      });
    },
    getDeviceId,
    computeNextElevenPmMs,
    checkLogoutCashBlockers,
    inactivityLimitMs: INACTIVITY_LIMIT_MS,
    checkInactivityNow,
    getSessionInfo() {
      const sess = readPersistentSession();
      if (!sess) return null;
      return {
        ...sess,
        expiresLabel: '11:00 p.m.',
      };
    },
    mountVideoLeftMenu,
  };

  function getInitials(nameStr) {
    const parts = String(nameStr || 'U').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(parts[0] || 'U').slice(0, 2).toUpperCase();
  }

  function mountVideoLeftMenu() {
    if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;
    if (typeof window.getComputedStyle !== 'function') return; // Skip headless minimal mocks unless explicitly enabled
    const pathLower = String((window.location && window.location.pathname) || '').toLowerCase();
    const currentPage = getCurrentPageFile();
    const isMobilePath = pathLower.includes('/movil/');
    if (isMobilePath && currentPage !== 'menu.html') return;

    const skipPages = new Set(['index.html', 'calendario.html', 'tarjetas.html']);
    if (skipPages.has(currentPage)) return;

    const active = safeParse(sessionStorage.getItem(ACTIVE_KEY)) || readPersistentSession();
    if (!active || !active.username) return;
    if (document.getElementById('tb-master-rail')) return;

    const searchStr = String((window.location && window.location.search) || '');
    let urlTab = '';
    try {
      if (typeof URLSearchParams === 'function') {
        urlTab = String(new URLSearchParams(searchStr).get('tab') || '').toLowerCase();
      }
    } catch {
      urlTab = '';
    }

    const navItems = [
      { key: 'menu', label: 'Menú Principal', href: 'menu.html', icon: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>', section: null, match: () => currentPage === 'menu.html' },
      { key: 'pv', label: 'Punto de Venta', href: 'pv.html', icon: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>', section: 'pv', match: () => currentPage === 'pv.html' && urlTab !== 'apartados' && urlTab !== 'dia' },
      { key: 'apartados', label: 'Apartados y Citas', href: 'pv.html?tab=apartados', icon: '<path d="M8 2v4"/><path d="M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/>', section: 'pv', match: () => currentPage === 'pv.html' && urlTab === 'apartados' },
      { key: 'ventas-dia', label: 'Ventas del Día', href: 'pv.html?tab=dia', icon: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/>', section: 'pv', match: () => currentPage === 'pv.html' && urlTab === 'dia' },
      { key: 'cotizacion', label: 'Cotizaciones', href: 'cotizacion.html', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M9 13h6"/>', section: 'cotizacion', match: () => currentPage === 'cotizacion.html' },
      { key: 'prod', label: 'Productos', href: 'prod.html', icon: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/>', section: 'prod', match: () => currentPage === 'prod.html' },
      { key: 'checador', label: 'Checador', href: 'checador.html', icon: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', section: 'checador', match: () => currentPage === 'checador.html' },
      { key: 'resdia', label: 'Resumen del Día', href: 'resdia.html', icon: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', section: 'resdia', match: () => currentPage === 'resdia.html' },
      { key: 'resgen', label: 'Resumen General', href: 'resgen.html', icon: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h8"/><path d="M8 18h5"/>', section: 'resgen', match: () => currentPage === 'resgen.html' },
      { key: 'tdl', label: 'Tarjetas Regalo', href: 'tdl.html', icon: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>', section: 'tdl', match: () => currentPage === 'tdl.html' },
      { key: 'academia', label: 'Academia', href: 'academia.html', icon: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>', section: 'academia', match: () => currentPage === 'academia.html' },
      { key: 'depositos', label: 'Depósito Santander', href: 'depositos.html', icon: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>', section: 'depositos', match: () => currentPage === 'depositos.html' },
      { key: 'entregar', label: 'Entregar Dinero', href: 'entregar.html', icon: '<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>', section: 'entregar', match: () => currentPage === 'entregar.html' },
      { key: 'dashboard', label: 'Dashboard', href: 'dasboard.html', icon: '<path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7"/><rect x="12" y="6" width="3" height="11"/><rect x="17" y="13" width="3" height="4"/>', section: 'dashboard', match: () => currentPage === 'dasboard.html' },
      { key: 'auditoria', label: 'Auditoría', href: 'auditoria.html', icon: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', section: 'auditoria', match: () => currentPage === 'auditoria.html' },
      { key: 'ad', label: 'Administración', href: 'ad.html', icon: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>', section: 'ad', match: () => currentPage === 'ad.html' },
      { key: 'manual', label: 'Manual', href: 'manual.html', icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>', section: 'manual', match: () => currentPage === 'manual.html' },
    ];

    const firstName = String(active.name || active.username || 'Equipo').trim().split(/\s+/)[0];
    const initials = getInitials(active.name || active.username);

    const rail = document.createElement('aside');
    rail.id = 'tb-master-rail';
    rail.className = 'tb-master-rail';
    rail.setAttribute('aria-label', 'Menú Lateral Kubo');

    const visibleLinksHtml = navItems
      .filter((item) => !item.section || hasSectionAccess(item.section))
      .map((item) => {
        const isActive = item.match();
        return `<a href="${item.href}" class="tb-rail-link ${isActive ? 'active' : ''}" data-rail-key="${item.key}" ${isActive ? 'aria-current="page" aria-disabled="true" tabindex="-1"' : ''} title="${escapeHtmlSimple(item.label)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${item.icon}</svg>
          <span>${escapeHtmlSimple(item.label)}</span>
        </a>`;
      })
      .join('');

    rail.innerHTML = `
      <div class="tb-rail-profile">
        <div class="tb-rail-avatar-wrap">
          <div class="tb-rail-avatar">${escapeHtmlSimple(initials)}</div>
          <span class="tb-rail-status-dot" title="Sesión activa"></span>
        </div>
        <div class="tb-rail-hello">¡Hola, ${escapeHtmlSimple(firstName)}! 👋</div>
        <div class="tb-rail-role">${escapeHtmlSimple(active.role || 'Equipo')}</div>
      </div>
      <nav class="tb-rail-nav">${visibleLinksHtml}</nav>
      <div class="tb-rail-footer">
        <button type="button" class="tb-rail-logout-btn" id="tb-rail-logout-btn" title="Cerrar Sesión">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          <span>Cerrar Sesión</span>
        </button>
      </div>
    `;

    document.body.appendChild(rail);
    if (typeof rail.addEventListener === 'function') {
      rail.addEventListener('mouseenter', () => {
        if (rail.classList) rail.classList.add('is-expanded');
      });
      rail.addEventListener('mouseleave', () => {
        if (rail.classList) rail.classList.remove('is-expanded');
      });
      // Block clicks and page reload on the already-open active section
      rail.addEventListener('click', (e) => {
        const lnk = e.target && typeof e.target.closest === 'function' ? e.target.closest('.tb-rail-link') : null;
        if (!lnk) return;
        if (lnk.classList && lnk.classList.contains('active')) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (typeof e.stopPropagation === 'function') e.stopPropagation();
        }
      }, true);
    }
    if (document.body.classList) {
      document.body.classList.add('tb-video-shell-active');
      if (isMobilePath) document.body.classList.add('tb-mobile-drawer-mode');
    }

    const mobToggle = document.getElementById('btn-mob-menu-rail-toggle');
    if (mobToggle && document.body.classList) {
      const backdrop = document.createElement('div');
      backdrop.id = 'tb-mobile-rail-backdrop';
      backdrop.className = 'tb-mobile-rail-backdrop';
      document.body.appendChild(backdrop);
      mobToggle.addEventListener('click', () => {
        document.body.classList.toggle('tb-mobile-rail-open');
      });
      backdrop.addEventListener('click', () => {
        document.body.classList.remove('tb-mobile-rail-open');
      });
    }

    const logoutBtn = document.getElementById('tb-rail-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        if (window.TBSessionManager && typeof window.TBSessionManager.manualLogout === 'function') {
          window.TBSessionManager.manualLogout('index.html');
        } else {
          sessionStorage.removeItem(ACTIVE_KEY);
          window.location.replace('index.html');
        }
      });
    }

    // If current module only placed its internal sub-tabs inside <aside class="sidebar"> (e.g. ad, dasboard, academia),
    // mirror those sub-tabs as a clean pastel pill bar inside .workspace-content so nothing is ever lost.
    const workspace = document.querySelector('.workspace-content');
    const legacySidebarBtns = [...document.querySelectorAll('aside.sidebar .nav-btn[data-tab]')];
    const hasExistingSubtabs = Boolean(
      document.querySelector('.workspace-content .segmented-btn[data-tab], .workspace-content .ret-seg-btn[data-tab]')
    );
    if (workspace && legacySidebarBtns.length > 0 && !hasExistingSubtabs && !document.getElementById('tb-auto-subtabs')) {
      const subBar = document.createElement('div');
      subBar.id = 'tb-auto-subtabs';
      subBar.className = 'tb-auto-subtabs';
      legacySidebarBtns.forEach((origBtn) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `tb-auto-subtab-pill ${origBtn.classList && origBtn.classList.contains('active') ? 'active' : ''}`;
        const tabKey = origBtn.getAttribute('data-tab') || '';
        pill.setAttribute('data-mirror-tab', tabKey);
        const spanEl = typeof origBtn.querySelector === 'function' ? origBtn.querySelector('span') : null;
        pill.textContent = (spanEl ? spanEl.textContent : origBtn.textContent || '').trim();
        pill.addEventListener('click', () => {
          origBtn.click();
          subBar.querySelectorAll('.tb-auto-subtab-pill').forEach((b) => {
            b.classList.toggle('active', b === pill);
          });
        });
        origBtn.addEventListener('click', () => {
          subBar.querySelectorAll('.tb-auto-subtab-pill').forEach((b) => {
            b.classList.toggle('active', b.getAttribute('data-mirror-tab') === tabKey);
          });
        });
        subBar.appendChild(pill);
      });
      if (workspace.firstChild) {
        workspace.insertBefore(subBar, workspace.firstChild);
      } else {
        workspace.appendChild(subBar);
      }
    }

    // In pv.html, add horizontal pill switcher for Vender / Apartados / Ventas del Día right in workspace top & sync left rail active pill
    if (currentPage === 'pvn.html' && workspace && !document.getElementById('tb-pv-quick-bar')) {
      const pvTabs = [
        { tab: 'vender', label: 'Punto de Venta' },
        { tab: 'apartados', label: 'Apartados y Citas' },
        { tab: 'dia', label: 'Ventas del Día' },
      ];
      const pvBar = document.createElement('div');
      pvBar.id = 'tb-pv-quick-bar';
      pvBar.className = 'tb-auto-subtabs';
      const syncPvRail = (activeTab) => {
        rail.querySelectorAll('.tb-rail-link').forEach((lnk) => {
          const rk = lnk.getAttribute('data-rail-key');
          const match =
            (activeTab === 'apartados' && rk === 'apartados') ||
            (activeTab === 'dia' && rk === 'ventas-dia') ||
            ((activeTab === 'vender' || !activeTab) && rk === 'pv');
          lnk.classList.toggle('active', match);
          if (match) {
            lnk.setAttribute('aria-current', 'page');
            lnk.setAttribute('aria-disabled', 'true');
            lnk.setAttribute('tabindex', '-1');
          } else {
            lnk.removeAttribute('aria-current');
            lnk.removeAttribute('aria-disabled');
            lnk.removeAttribute('tabindex');
          }
        });
        pvBar.querySelectorAll('.tb-auto-subtab-pill').forEach((p) => {
          p.classList.toggle('active', p.getAttribute('data-pv-tab') === activeTab);
        });
      };
      pvTabs.forEach((item) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `tb-auto-subtab-pill ${((urlTab || 'vender') === item.tab) ? 'active' : ''}`;
        pill.setAttribute('data-pv-tab', item.tab);
        pill.textContent = item.label;
        pill.addEventListener('click', () => {
          if (typeof window.__TB_PV_SWITCH_TAB === 'function') {
            window.__TB_PV_SWITCH_TAB(item.tab);
            syncPvRail(item.tab);
            return;
          }
          window.location.href = item.tab === 'vender' ? 'pv.html' : `pv.html?tab=${item.tab}`;
        });
        pvBar.appendChild(pill);
      });
      rail.addEventListener('click', (e) => {
        const a = e.target && typeof e.target.closest === 'function' ? e.target.closest('.tb-rail-link') : null;
        if (!a || typeof window.__TB_PV_SWITCH_TAB !== 'function') return;
        const rk = a.getAttribute('data-rail-key');
        const mapTab = rk === 'apartados' ? 'apartados' : rk === 'ventas-dia' ? 'dia' : rk === 'pv' ? 'vender' : '';
        if (mapTab) {
          e.preventDefault();
          window.__TB_PV_SWITCH_TAB(mapTab);
          syncPvRail(mapTab);
        }
      });
      if (workspace.firstChild) {
        workspace.insertBefore(pvBar, workspace.firstChild);
      } else {
        workspace.appendChild(pvBar);
      }
      syncPvRail(urlTab || 'vender');
    }
  }

  function mountChristmasLoaderAndGlobalCorners() {
    if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;

    // 1. Decorar pantalla de carga (#page-loader) en estilo navideño de lujo
    const loader = document.getElementById('page-loader');
    if (loader && !document.getElementById('tb-xmas-loader-snow')) {
      if (loader.classList) loader.classList.add('xmas-page-loader');
      const snowLayer = document.createElement('div');
      snowLayer.id = 'tb-xmas-loader-snow';
      snowLayer.className = 'xmas-loader-snow';
      snowLayer.setAttribute('aria-hidden', 'true');
      const snowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17"/></svg>';
      const starSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c1 6.8 3.2 9 10 10-6.8 1-9 3.2-10 10-1-6.8-3.2-9-10-10 6.8-1 9-3.2 10-10Z"/></svg>';
      for (let i = 0; i < 18; i += 1) {
        const flake = document.createElement('span');
        const isStar = i % 3 === 0;
        const size = isStar ? 13 + (i % 3) * 3 : 15 + (i % 4) * 4;
        flake.className = `xmas-loader-flake${isStar ? ' is-star' : ''}`;
        flake.innerHTML = isStar ? starSvg : snowSvg;
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.left = `${(i * 5.7 + 2) % 96}%`;
        flake.style.setProperty('--xmas-dur', `${7 + (i % 5) * 1.4}s`);
        flake.style.setProperty('--xmas-delay', `${-((i * 0.9) % 7)}s`);
        snowLayer.appendChild(flake);
      }
      loader.appendChild(snowLayer);

      const crest = typeof loader.querySelector === 'function' ? loader.querySelector('.loader-crest') : null;
      if (crest && !document.getElementById('tb-xmas-loader-crown')) {
        const crown = document.createElement('div');
        crown.id = 'tb-xmas-loader-crown';
        crown.className = 'xmas-loader-crown';
        crown.setAttribute('aria-hidden', 'true');
        crown.innerHTML = '<svg viewBox="0 0 80 42"><path d="M16,32 C22,18 32,14 40,22 C48,14 58,18 64,32" stroke="#16a34a" stroke-width="4.5" stroke-linecap="round" fill="none"/><polygon points="40,2 43.2,10.5 52.2,11 45.2,16.5 47.6,25 40,20 32.4,25 34.8,16.5 27.8,11 36.8,10.5" fill="#fde047" stroke="#b45309" stroke-width="1"/><circle cx="29" cy="25" r="3.6" fill="#ef4444"/><circle cx="51" cy="25" r="3.6" fill="#ef4444"/><circle cx="40" cy="26" r="3.8" fill="#dc2626"/></svg>';
        crest.appendChild(crown);
      }

      const stage = typeof loader.querySelector === 'function' ? loader.querySelector('.loader-stage') : null;
      const track = typeof loader.querySelector === 'function' ? loader.querySelector('.loader-bar-track') : null;
      if (stage && !document.getElementById('tb-xmas-loader-badge')) {
        const badge = document.createElement('div');
        badge.id = 'tb-xmas-loader-badge';
        badge.className = 'xmas-loader-badge';
        badge.textContent = '🎄 Felices Fiestas ✨';
        if (track && typeof stage.insertBefore === 'function') {
          stage.insertBefore(badge, track);
        } else {
          stage.appendChild(badge);
        }
      }
    }

    // 2. Decorar las 4 esquinas de toda la pantalla del sistema
    if (!document.getElementById('tb-global-xmas-corners')) {
      const cornersWrap = document.createElement('div');
      cornersWrap.id = 'tb-global-xmas-corners';
      cornersWrap.className = 'tb-global-xmas-corners';
      cornersWrap.setAttribute('aria-hidden', 'true');
      cornersWrap.innerHTML = `
        <svg class="tb-xmas-corner corner-tl" viewBox="0 0 120 120">
          <path d="M6,96 C14,48 44,18 96,8" stroke="#15803d" stroke-width="4" stroke-linecap="round" fill="none"/>
          <path d="M18,74 C8,62 12,48 26,46 C28,58 24,68 18,74 Z" fill="#166534"/>
          <path d="M40,48 C30,34 36,20 50,22 C52,34 46,42 40,48 Z" fill="#15803d"/>
          <path d="M68,26 C62,12 72,4 84,10 C82,20 75,25 68,26 Z" fill="#16a34a"/>
          <circle cx="34" cy="40" r="5" fill="#dc2626"/>
          <circle cx="44" cy="34" r="4.2" fill="#ef4444"/>
          <circle cx="37" cy="29" r="3.6" fill="#fbbf24"/>
          <circle cx="20" cy="64" r="3.5" fill="#dc2626"/>
          <polygon points="78,12 79.8,16.5 84.5,16.8 80.8,19.8 82,24.4 78,21.8 74,24.4 75.2,19.8 71.5,16.8 76.2,16.5" fill="#fde047"/>
        </svg>
        <svg class="tb-xmas-corner corner-tr" viewBox="0 0 120 120">
          <path d="M114,96 C106,48 76,18 24,8" stroke="#15803d" stroke-width="4" stroke-linecap="round" fill="none"/>
          <path d="M102,74 C112,62 108,48 94,46 C92,58 96,68 102,74 Z" fill="#166534"/>
          <path d="M80,48 C90,34 84,20 70,22 C68,34 74,42 80,48 Z" fill="#15803d"/>
          <path d="M52,26 C58,12 48,4 36,10 C38,20 45,25 52,26 Z" fill="#16a34a"/>
          <circle cx="86" cy="40" r="5" fill="#dc2626"/>
          <circle cx="76" cy="34" r="4.2" fill="#ef4444"/>
          <circle cx="83" cy="29" r="3.6" fill="#fbbf24"/>
          <circle cx="100" cy="64" r="3.5" fill="#dc2626"/>
          <polygon points="42,12 43.8,16.5 48.5,16.8 44.8,19.8 46,24.4 42,21.8 38,24.4 39.2,19.8 35.5,16.8 40.2,16.5" fill="#fde047"/>
        </svg>
        <svg class="tb-xmas-corner corner-bl" viewBox="0 0 120 120">
          <path d="M6,24 C14,72 44,102 96,112" stroke="#15803d" stroke-width="4" stroke-linecap="round" fill="none"/>
          <path d="M18,46 C8,58 12,72 26,74 C28,62 24,52 18,46 Z" fill="#166534"/>
          <path d="M40,72 C30,86 36,100 50,98 C52,86 46,78 40,72 Z" fill="#15803d"/>
          <path d="M68,94 C62,108 72,116 84,110 C82,100 75,95 68,94 Z" fill="#16a34a"/>
          <circle cx="34" cy="80" r="5" fill="#dc2626"/>
          <circle cx="44" cy="86" r="4.2" fill="#ef4444"/>
          <circle cx="37" cy="91" r="3.6" fill="#fbbf24"/>
          <circle cx="20" cy="56" r="3.5" fill="#dc2626"/>
          <polygon points="78,96 79.8,100.5 84.5,100.8 80.8,103.8 82,108.4 78,105.8 74,108.4 75.2,103.8 71.5,100.8 76.2,100.5" fill="#fde047"/>
        </svg>
        <svg class="tb-xmas-corner corner-br" viewBox="0 0 120 120">
          <path d="M114,24 C106,72 76,102 24,112" stroke="#15803d" stroke-width="4" stroke-linecap="round" fill="none"/>
          <path d="M102,46 C112,58 108,72 94,74 C92,62 96,52 102,46 Z" fill="#166534"/>
          <path d="M80,72 C90,86 84,100 70,98 C68,86 74,78 80,72 Z" fill="#15803d"/>
          <path d="M52,94 C58,108 48,116 36,110 C38,100 45,95 52,94 Z" fill="#16a34a"/>
          <circle cx="86" cy="80" r="5" fill="#dc2626"/>
          <circle cx="76" cy="86" r="4.2" fill="#ef4444"/>
          <circle cx="83" cy="91" r="3.6" fill="#fbbf24"/>
          <circle cx="100" cy="56" r="3.5" fill="#dc2626"/>
          <polygon points="42,96 43.8,100.5 48.5,100.8 44.8,103.8 46,108.4 42,105.8 38,108.4 39.2,103.8 35.5,100.8 40.2,100.5" fill="#fde047"/>
        </svg>
      `;
      document.body.appendChild(cornersWrap);
    }
  }

  function escapeHtmlSimple(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function mountGlobalPriceApprovalWatcher() {
    if (typeof document === 'undefined' || !document.body) return;
    if (document.getElementById('menu-price-auth-container')) return; // Handled directly on menu.html
    const user = resolveFreshDisplayUser(safeParse(sessionStorage.getItem(ACTIVE_KEY)) || readPersistentSession());
    const isPriv = Boolean(user && (user.role === 'Administrador' || user.role === 'Gerente'));
    if (!isPriv) return;
    if (!window.TBFirebaseSync || typeof window.TBFirebaseSync.watchPriceAuthRequests !== 'function') return;

    let wrap = document.getElementById('tb-global-price-auth-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'tb-global-price-auth-wrap';
      wrap.style.cssText = 'position:fixed; top:16px; right:16px; z-index:9998; display:none; flex-direction:column; gap:10px; max-width:420px; width:calc(100vw - 32px);';
      document.body.appendChild(wrap);
    }

    let pendingList = [];
    const renderGlobalPriceRequests = () => {
      const nowMs = Date.now();
      const active = (pendingList || []).filter((c) => c && (c.status === 'pending' || !c.status) && Number(c.expiresAtMs || 0) > nowMs);
      if (active.length === 0) {
        wrap.style.display = 'none';
        wrap.innerHTML = '';
        return;
      }
      wrap.style.display = 'flex';
      wrap.innerHTML = active.map((item) => `
        <div style="display:flex; flex-direction:column; gap:8px; padding:14px 16px; border-radius:16px; background:linear-gradient(135deg,#1d1624 0%,#2d1e29 100%); border:1.5px solid rgba(244,211,139,0.65); box-shadow:0 16px 34px rgba(18,12,22,0.34); color:#f8f4ed;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span style="padding:2px 9px; border-radius:999px; background:rgba(244,211,139,0.2); color:#f4d38b; font-size:10.5px; font-weight:800; letter-spacing:0.05em; text-transform:uppercase;">🔔 Solicitud de Precio</span>
          </div>
          <div style="font-size:13.5px; font-weight:700; color:#ffffff; line-height:1.35;">
            ${escapeHtmlSimple(item.requestedByName || item.requestedByUsername || 'Trabajador')} solicita cambiar precio (${escapeHtmlSimple(item.targetLabel || 'Ticket / Apartado')})
          </div>
          <div style="display:flex; gap:8px; justify-content:flex-end;">
            <button type="button" data-global-reject-price="${escapeHtmlSimple(item.id)}" style="padding:7px 12px; border-radius:9px; background:rgba(220,38,38,0.2); border:1px solid rgba(248,113,113,0.5); color:#fecaca; font-size:12px; font-weight:700; cursor:pointer;">Rechazar</button>
            <button type="button" data-global-approve-price="${escapeHtmlSimple(item.id)}" style="padding:7px 15px; border-radius:9px; border:none; background:linear-gradient(135deg,#22c55e,#16a34a); color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer;">✓ Aceptar</button>
          </div>
        </div>
      `).join('');
    };

    wrap.addEventListener('click', async (e) => {
      const appBtn = e.target.closest('[data-global-approve-price]');
      if (appBtn) {
        const reqId = appBtn.getAttribute('data-global-approve-price');
        appBtn.disabled = true;
        appBtn.textContent = 'Autorizando...';
        if (typeof window.TBFirebaseSync.approvePriceAuthRequest === 'function') {
          await window.TBFirebaseSync.approvePriceAuthRequest(reqId, user);
        }
        pendingList = pendingList.filter((c) => String(c.id) !== String(reqId));
        renderGlobalPriceRequests();
        return;
      }
      const rejBtn = e.target.closest('[data-global-reject-price]');
      if (rejBtn) {
        const reqId = rejBtn.getAttribute('data-global-reject-price');
        rejBtn.disabled = true;
        if (typeof window.TBFirebaseSync.rejectPriceAuthRequest === 'function') {
          await window.TBFirebaseSync.rejectPriceAuthRequest(reqId, user);
        }
        pendingList = pendingList.filter((c) => String(c.id) !== String(reqId));
        renderGlobalPriceRequests();
      }
    });

    window.TBFirebaseSync.watchPriceAuthRequests((nextState) => {
      pendingList = (nextState && nextState.pendingCodes) || [];
      renderGlobalPriceRequests();
    });
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    const bootGlobalDecor = () => {
      mountChristmasLoaderAndGlobalCorners();
      mountVideoLeftMenu();
      mountGlobalPriceApprovalWatcher();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootGlobalDecor);
    } else {
      bootGlobalDecor();
    }
  }
})();
