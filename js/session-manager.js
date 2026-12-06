(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const ACTIVE_KEY = 'tb_active_user';
  const PERSISTENT_KEY = 'tb_persistent_session';
  const NOTICE_KEY = 'tb_forced_logout_notice';
  const POLICY_KEY = 'tb_active_security_policy';

  const CASH_REGISTER_KEY = 'tb_pv_cash_register';
  const CASH_HISTORY_KEY = 'tb_pv_cash_history';

  const SECTION_CATALOG = [
    { key: 'pv', label: 'Punto de Venta', defaultNonAdmin: true },
    { key: 'retoque', label: 'Seguimiento de Retoques', defaultNonAdmin: true },
    { key: 'checador', label: 'Checador de Asistencia', defaultNonAdmin: true },
    { key: 'academia', label: 'Gestión de Academia', defaultNonAdmin: true },
    { key: 'egresos', label: 'Egresos y Gastos', defaultNonAdmin: true },
    { key: 'resdia', label: 'Resumen del Día', defaultNonAdmin: true },
    { key: 'cupon', label: 'Generador de Cupones', defaultNonAdmin: true },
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
    'cupon.html': 'cupon',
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

  function resolveAllowedSections(userLike, policyLike) {
    if (policyLike && Array.isArray(policyLike.allowedSections)) {
      return [...policyLike.allowedSections];
    }
    if (userLike && Array.isArray(userLike.allowedSections)) {
      return [...userLike.allowedSections];
    }
    const role = (policyLike && policyLike.role) || (userLike && userLike.role) || 'Usuario';
    return role === 'Administrador' ? [...ALL_SECTION_KEYS] : [...DEFAULT_NON_ADMIN_SECTIONS];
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
    const policy = ensureActivePolicyForUser(active);
    if (!policy || !Array.isArray(policy.allowedSections)) return false;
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
      sessionStorage.removeItem(ACTIVE_KEY);
    } catch {
      // Ignore storage errors
    }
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

  function computeAutoCashSummary(cashReg) {
    const openedMs = cashReg && cashReg.openedAt ? new Date(cashReg.openedAt).getTime() : 0;
    const sales = safeParse(localStorage.getItem('tb_pv_sales'));
    const apartados = safeParse(localStorage.getItem('tb_pv_apartados'));
    const egresos = safeParse(localStorage.getItem('tb_egresos'));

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

    const egresosShift = (Array.isArray(egresos) ? egresos : [])
      .filter((e) => new Date((e && e.timestamp) || 0).getTime() >= openedMs)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const opening = Number((cashReg && cashReg.openingAmount) || 0);
    const totalCobrado = efectivo + transferencia + tarjeta + aplazo - egresosShift;
    const efectivoNeto = efectivo - egresosShift;
    const drawerCashTotal = opening + efectivoNeto;

    return {
      opening,
      efectivo: efectivoNeto,
      efectivoBruto: efectivo,
      egresosShift,
      transferencia,
      tarjeta,
      aplazo,
      totalCobrado,
      drawerCashTotal,
    };
  }

  let cashTimerId = null;

  function checkCashRegisterAutoClose() {
    const cashReg = safeParse(localStorage.getItem(CASH_REGISTER_KEY));
    if (!cashReg || !cashReg.openedAt || cashReg.closedAt) return false;

    const deadlineMs = computeCashElevenPmMs(cashReg.openedAt, cashReg.openedDateKey);
    if (Date.now() < deadlineMs) {
      if (cashTimerId) clearTimeout(cashTimerId);
      const waitMs = Math.max(250, deadlineMs - Date.now() + 150);
      cashTimerId = setTimeout(checkCashRegisterAutoClose, Math.min(waitMs, 86400000));
      return false;
    }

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

  function checkExpiryNow() {
    checkCashRegisterAutoClose();

    const sess = readPersistentSession();
    if (!sess) return;
    if (!isUserStillActive(sess.username) || Date.now() >= Number(sess.expiresAtMs || 0)) {
      if (Date.now() >= Number(sess.expiresAtMs || 0)) {
        triggerForcedLogout(sess);
      } else {
        localStorage.removeItem(PERSISTENT_KEY);
        clearStoredPolicy();
        sessionStorage.removeItem(ACTIVE_KEY);
      }
      if (!isLoginPage()) {
        window.location.replace('index.html');
      } else {
        renderForcedLogoutOverlay();
      }
    }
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
  });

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
      localStorage.setItem(PERSISTENT_KEY, JSON.stringify(record));
      syncActiveUserSessionStorage(record);
      if (downloadedPolicy) {
        setStoredPolicy(downloadedPolicy);
      } else {
        ensureActivePolicyForUser(userObj);
      }
      scheduleElevenPmWatchdog(record);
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
      localStorage.removeItem(PERSISTENT_KEY);
      localStorage.removeItem(NOTICE_KEY);
      clearStoredPolicy();
      sessionStorage.removeItem(ACTIVE_KEY);
      window.location.replace(redirectTo);
    },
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
