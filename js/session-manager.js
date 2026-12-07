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
    return policy.allowedSections.includes(sectionKey);
  }

  function readPersistentSession() {
    const data = safeParse(localStorage.getItem(PERSISTENT_KEY));
    if (!data || !data.username) return null;
    return data;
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

  function readCashLedger() {
    const raw = safeParse(localStorage.getItem(CASH_LEDGER_KEY));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return createDefaultLedger();
    }
    return { ...createDefaultLedger(), ...raw };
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
    let transferencia = 0;
    let tarjeta = 0;
    let aplazo = 0;

    const addAmount = (method, amount) => {
      const val = Number(amount || 0);
      if (!Number.isFinite(val) || val <= 0) return;
      if (method === 'Transferencia') transferencia += val;
      else if (method === 'Tarjeta') tarjeta += val;
      else if (method === 'Aplazo') aplazo += val;
      else efectivo += val;
    };

    (Array.isArray(sales) ? sales : []).forEach((sale) => {
      const ts = new Date((sale && sale.timestamp) || 0).getTime();
      if (ts >= openedMs) {
        addAmount(sale.paymentMethod || 'Efectivo', sale.totalSale);
      }
    });

    (Array.isArray(apartados) ? apartados : []).forEach((apt) => {
      (Array.isArray(apt && apt.payments) ? apt.payments : []).forEach((p) => {
        const ts = new Date((p && p.timestamp) || 0).getTime();
        if (ts >= openedMs) {
          addAmount(p.method || 'Efectivo', p.amount);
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
        .filter((d) => !d.appliedToClosedLedger && new Date((d && d.timestamp) || 0).getTime() >= openedMs)
        .reduce((sum, d) => sum + Number(d.amount || 0), 0)
    );

    const opening = roundMoney((cashReg && cashReg.openingAmount) || 0);
    const hasExpected = cashReg && cashReg.expectedOpeningAmount !== undefined && cashReg.expectedOpeningAmount !== null;
    const expectedOpening = roundMoney(hasExpected ? cashReg.expectedOpeningAmount : opening);
    const openingDiscrepancy = roundMoney(opening - expectedOpening);
    const openingShortage = roundMoney(expectedOpening - opening);

    const efectivoNeto = roundMoney(efectivo - egresosShift);
    const totalCobrado = roundMoney(efectivo + transferencia + tarjeta + aplazo - egresosShift);
    const drawerCashTotal = roundMoney(opening + efectivoNeto - depositsShift);
    const drawerCashExpectedTotal = roundMoney(expectedOpening + efectivoNeto - depositsShift);

    return {
      opening,
      expectedOpening,
      openingDiscrepancy,
      openingShortage,
      efectivo: efectivoNeto,
      efectivoBruto: roundMoney(efectivo),
      egresosShift,
      depositsShift,
      transferencia: roundMoney(transferencia),
      tarjeta: roundMoney(tarjeta),
      aplazo: roundMoney(aplazo),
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
          Por seguridad tras 20 minutos sin actividad en Kubo, ingresa tu contraseña para continuar.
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

  window.TBCashLedger = {
    SANTANDER_CARD,
    SANTANDER_CARD_FORMATTED,
    roundMoney,
    readCashLedger,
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
    manualLogout(redirectTo = 'index.html') {
      if (expiryTimerId) clearTimeout(expiryTimerId);
      if (idleTimerId) clearTimeout(idleTimerId);
      localStorage.removeItem(PERSISTENT_KEY);
      localStorage.removeItem(NOTICE_KEY);
      localStorage.removeItem(LAST_ACTIVITY_KEY);
      localStorage.removeItem(IDLE_LOCK_KEY);
      clearStoredPolicy();
      sessionStorage.removeItem(ACTIVE_KEY);
      window.location.replace(redirectTo);
    },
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
