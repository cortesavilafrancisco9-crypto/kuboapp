(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const ACTIVE_KEY = 'tb_active_user';
  const PERSISTENT_KEY = 'tb_persistent_session';
  const NOTICE_KEY = 'tb_forced_logout_notice';
  const POLICY_KEY = 'tb_active_security_policy';
  const LAST_ACTIVITY_KEY = 'tb_last_activity_at';
  const IDLE_LOCK_KEY = 'tb_idle_lock_state';
  const INACTIVITY_LIMIT_MS = 20 * 60 * 1000; // 20 minutos sin actividad

  const CASH_REGISTER_KEY = 'tb_pv_cash_register';
  const CASH_HISTORY_KEY = 'tb_pv_cash_history';
  const PROD_CASH_REGISTER_KEY = 'tb_prod_cash_register';
  const PROD_CASH_HISTORY_KEY = 'tb_prod_cash_history';
  const PROD_SALES_KEY = 'tb_prod_sales';
  const CASH_LEDGER_KEY = 'tb_cash_ledger';
  const CASH_DEPOSITS_KEY = 'tb_cash_deposits';
  const CASH_AUDITS_KEY = 'tb_cash_audits';
  const SANTANDER_CARD = '5579087021910739';
  const SANTANDER_CARD_FORMATTED = '5579 0870 2191 0739';

  const SECTION_CATALOG = [
    { key: 'pv', label: 'Punto de Venta', defaultNonAdmin: true },
    { key: 'retoque', label: 'Seguimiento de Retoques', defaultNonAdmin: true },
    { key: 'checador', label: 'Checador de Asistencia', defaultNonAdmin: true },
    { key: 'academia', label: 'Gestión de Academia', defaultNonAdmin: true },
    { key: 'egresos', label: 'Egresos y Gastos', defaultNonAdmin: true },
    { key: 'resdia', label: 'Resumen del Día', defaultNonAdmin: true },
    { key: 'depositos', label: 'Registrar Depósito', defaultNonAdmin: true },
    { key: 'prod', label: 'Productos (POS Independiente)', defaultNonAdmin: true },
    { key: 'tdl', label: 'Tarjeta Digital de Regalo', defaultNonAdmin: true },
    { key: 'cupon', label: 'Generador de Cupones', defaultNonAdmin: true },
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
    'depositos.html': 'depositos',
    'prod.html': 'prod',
    'tdl.html': 'tdl',
    'cupon.html': 'cupon',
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
    if (role === 'Gerente') return [...new Set([...DEFAULT_NON_ADMIN_SECTIONS, 'auditoria'])];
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
    if (sectionKey === 'auditoria' && (role === 'Administrador' || role === 'Gerente')) {
      return true;
    }
    const policy = ensureActivePolicyForUser(active);
    if (!policy || !Array.isArray(policy.allowedSections)) return false;
    if (sectionKey === 'depositos' && policy.allowedSections.includes('pv') && !policy.allowedSections.includes('depositos')) {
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
      if (ts >= openedMs && !sale.fromApartadoFolio) {
        addAmount(sale.paymentMethod || 'Efectivo', getSaleSalonAmount(sale), 'sale');
      }
    });

    (Array.isArray(apartados) ? apartados : []).forEach((apt) => {
      (Array.isArray(apt && apt.payments) ? apt.payments : []).forEach((p) => {
        const ts = new Date((p && p.timestamp) || 0).getTime();
        if (ts >= openedMs) {
          addAmount(p.method || 'Efectivo', getApartadoPaymentSalonAmount(apt, p), 'apartado');
        }
      });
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
      </form>
    `;

    document.body.appendChild(overlay);

    const passEl = document.getElementById('tb-idle-lock-password');
    const toggleBtn = document.getElementById('btn-tb-idle-toggle-pass');
    const errEl = document.getElementById('tb-idle-lock-error');
    const switchBtn = document.getElementById('btn-tb-idle-switch-user');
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

  window.TBCashLedger = {
    SANTANDER_CARD,
    SANTANDER_CARD_FORMATTED,
    roundMoney,
    getSaleSalonAmount,
    getApartadoPaymentSalonAmount,
    readCashLedger,
    reconcileCashLedger,
    writeCashLedger,
    readCashDeposits,
    saveCashDeposits,
    readCashAudits,
    saveCashAudits,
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
  };
})();
