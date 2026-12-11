(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const views = {
    welcome: document.getElementById('view-welcome'),
    user: document.getElementById('view-step-user'),
    pass: document.getElementById('view-step-pass'),
    validating: document.getElementById('view-validating'),
    forcePass: document.getElementById('view-force-password'),
  };

  const userInput = document.getElementById('login-user');
  const passInput = document.getElementById('login-password');
  const errorUser = document.getElementById('error-user');
  const errorPass = document.getElementById('error-pass');
  const forceNewPassInput = document.getElementById('force-new-pass');
  const forceConfirmPassInput = document.getElementById('force-confirm-pass');
  const errorForcePass = document.getElementById('error-force-pass');
  const chipAvatar = document.getElementById('chip-avatar');
  const chipUsername = document.getElementById('chip-username');

  const DEFAULT_TEMP_PASSWORD = 'TotalB26';
  let enteredUsername = '';
  let pendingForceUser = null;
  let pendingDownloadedPolicy = null;

  function spawnGoldParticles() {
    const container = document.getElementById('gold-particles');
    if (!container) return;

    const count = 38;
    for (let i = 0; i < count; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'particle';
      const size = 4 + (i % 6) * 2.6;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.left = `${(i * 3.9 + (i % 4) * 3) % 100}%`;
      dot.style.top = `${10 + ((i * 9.5) % 82)}%`;
      dot.style.setProperty('--dur', `${4.5 + (i % 5) * 1.4}s`);
      dot.style.setProperty('--delay', `${(i % 8) * 0.45}s`);
      container.appendChild(dot);
    }
  }

  function showView(key) {
    Object.entries(views).forEach(([name, el]) => {
      el.classList.toggle('active', name === key);
    });
    if (window.TBPageState && key !== 'validating' && key !== 'forcePass') {
      window.TBPageState.saveDraft('login_ui', { view: key, enteredUsername });
    }
  }

  function triggerShake(el) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function goToUserStep() {
    errorUser.textContent = '';
    showView('user');
    setTimeout(() => userInput.focus(), 80);
  }

  function handleUserSubmit(e) {
    e.preventDefault();
    const val = userInput.value.trim();
    if (!val) {
      errorUser.textContent = 'Por favor ingresa tu usuario.';
      triggerShake(userInput);
      userInput.focus();
      return;
    }

    enteredUsername = val;
    errorUser.textContent = '';
    chipUsername.textContent = val;
    chipAvatar.textContent = val.charAt(0).toUpperCase();
    passInput.value = '';
    errorPass.textContent = '';
    showView('pass');
    setTimeout(() => passInput.focus(), 80);
  }

  const USERS_STORAGE_KEY = 'tb_users';

  function loadConfiguredUsers() {
    try {
      const raw = localStorage.getItem(USERS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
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

  function verifyCredentials(username, password) {
    const users = loadConfiguredUsers();
    if (users.length === 0) {
      return { ok: false, reason: 'No hay usuarios configurados. Crea un usuario en ad.html.' };
    }
    const found = users.find((u) => String(u.username || '').toLowerCase() === username.toLowerCase());
    if (!found) {
      return { ok: false, reason: 'Usuario o contraseña incorrectos.' };
    }
    if (found.canLogin === false || found.role === 'Instructora') {
      return { ok: false, reason: 'El rol Instructora no inicia sesión en Plataforma Kubo.' };
    }
    if (found.passwordHash !== hashCredential(password)) {
      return { ok: false, reason: 'Usuario o contraseña incorrectos.' };
    }
    if (!found.active) {
      return { ok: false, reason: 'Este usuario está desactivado.' };
    }
    return { ok: true, user: found };
  }

  function handlePassSubmit(e) {
    e.preventDefault();
    const passVal = passInput.value;
    if (!passVal || !passVal.trim()) {
      errorPass.textContent = 'Por favor ingresa tu contraseña.';
      triggerShake(passInput);
      passInput.focus();
      return;
    }

    errorPass.textContent = '';
    startThreeSecondValidation(passVal);
  }

  function completeLoginRedirect(userRecord, policyObj) {
    if (window.TBSessionManager) {
      window.TBSessionManager.startSession(userRecord, policyObj);
    } else {
      sessionStorage.setItem(
        'tb_active_user',
        JSON.stringify({
          username: userRecord.username,
          name: userRecord.name,
          role: userRecord.role,
          greetingGender: userRecord.greetingGender === 'o' ? 'o' : 'a',
        })
      );
    }
    setTimeout(() => {
      if (window.TBPageState) window.TBPageState.clearDraft('login_ui');
      window.location.href = 'menu.html';
    }, 420);
  }

  function startThreeSecondValidation(passVal) {
    showView('validating');

    const crest = document.getElementById('validation-crest');
    const fill = document.getElementById('val-progress-fill');
    const statusText = document.getElementById('val-status-text');
    const timerText = document.getElementById('val-timer-text');

    crest.classList.remove('done');
    fill.classList.remove('running');
    void fill.offsetWidth;
    fill.classList.add('running');

    statusText.textContent = 'Verificando credenciales...';
    timerText.textContent = '3s';

    // Descargar política de seguridad desde Firebase para este usuario durante la animación
    const policyPromise =
      window.TBFirebaseSync && typeof window.TBFirebaseSync.fetchUserSecurityPolicy === 'function'
        ? window.TBFirebaseSync.fetchUserSecurityPolicy(enteredUsername).catch(() => null)
        : Promise.resolve(null);

    setTimeout(() => {
      statusText.textContent = 'Descargando política de seguridad...';
      timerText.textContent = '2s';
    }, 1000);

    setTimeout(() => {
      statusText.textContent = 'Preparando entorno Plataforma Kubo...';
      timerText.textContent = '1s';
    }, 2000);

    setTimeout(async () => {
      const downloadedPolicy = await policyPromise;
      const result = verifyCredentials(enteredUsername, passVal);
      if (!result.ok) {
        fill.classList.remove('running');
        showView('pass');
        passInput.value = '';
        errorPass.textContent = result.reason;
        triggerShake(passInput);
        passInput.focus();
        return;
      }

      const deviceId = window.TBSessionManager && typeof window.TBSessionManager.getDeviceId === 'function'
        ? window.TBSessionManager.getDeviceId()
        : undefined;
      const expiresAtMs = window.TBSessionManager && typeof window.TBSessionManager.computeNextElevenPmMs === 'function'
        ? window.TBSessionManager.computeNextElevenPmMs(new Date())
        : (Date.now() + 12 * 3600 * 1000);

      const mustChange = passVal === DEFAULT_TEMP_PASSWORD || Boolean(result.user.mustChangePassword);

      // Verificar sesión única por computadora en Firestore
      if (window.TBFirebaseSync) {
        statusText.textContent = 'Verificando sesión única por equipo...';
        const lockCheck = mustChange
          ? (typeof window.TBFirebaseSync.checkUserDeviceSessionAvailable === 'function'
              ? await window.TBFirebaseSync.checkUserDeviceSessionAvailable(result.user.username, deviceId)
              : { ok: true })
          : (typeof window.TBFirebaseSync.claimUserDeviceSession === 'function'
              ? await window.TBFirebaseSync.claimUserDeviceSession({
                  username: result.user.username,
                  name: result.user.name,
                  role: result.user.role,
                  deviceId,
                  expiresAtMs,
                })
              : { ok: true });

        if (!lockCheck.ok) {
          fill.classList.remove('running');
          showView('pass');
          passInput.value = '';
          errorPass.textContent = lockCheck.reason || 'Este usuario ya inició sesión en otra computadora.';
          triggerShake(passInput);
          passInput.focus();
          return;
        }
      }

      if (mustChange) {
        fill.classList.remove('running');
        pendingForceUser = result.user;
        pendingDownloadedPolicy = downloadedPolicy;
        forceNewPassInput.value = '';
        forceConfirmPassInput.value = '';
        errorForcePass.textContent = '';
        showView('forcePass');
        setTimeout(() => forceNewPassInput.focus(), 80);
        return;
      }

      crest.classList.add('done');
      statusText.textContent = '¡Acceso confirmado!';
      timerText.textContent = 'Listo';
      completeLoginRedirect(result.user, downloadedPolicy);
    }, 3000);
  }

  async function handleForcePasswordSubmit(e) {
    e.preventDefault();
    if (!pendingForceUser) {
      showView('user');
      return;
    }

    const newPass = forceNewPassInput.value;
    const confirmPass = forceConfirmPassInput.value;

    if (!newPass || newPass.length < 6) {
      errorForcePass.textContent = 'La nueva contraseña debe tener al menos 6 caracteres.';
      triggerShake(forceNewPassInput);
      forceNewPassInput.focus();
      return;
    }
    if (newPass === DEFAULT_TEMP_PASSWORD) {
      errorForcePass.textContent = 'Debes elegir una contraseña distinta a TotalB26.';
      triggerShake(forceNewPassInput);
      forceNewPassInput.focus();
      return;
    }
    if (newPass !== confirmPass) {
      errorForcePass.textContent = 'Las contraseñas no coinciden.';
      triggerShake(forceConfirmPassInput);
      forceConfirmPassInput.focus();
      return;
    }

    if (window.TBFirebaseSync && typeof window.TBFirebaseSync.claimUserDeviceSession === 'function') {
      const deviceId = window.TBSessionManager && typeof window.TBSessionManager.getDeviceId === 'function'
        ? window.TBSessionManager.getDeviceId()
        : undefined;
      const expiresAtMs = window.TBSessionManager && typeof window.TBSessionManager.computeNextElevenPmMs === 'function'
        ? window.TBSessionManager.computeNextElevenPmMs(new Date())
        : (Date.now() + 12 * 3600 * 1000);
      const claim = await window.TBFirebaseSync.claimUserDeviceSession({
        username: pendingForceUser.username,
        name: pendingForceUser.name,
        role: pendingForceUser.role,
        deviceId,
        expiresAtMs,
      });
      if (!claim.ok) {
        errorForcePass.textContent = claim.reason || 'Este usuario ya inició sesión en otra computadora.';
        return;
      }
    }

    const users = loadConfiguredUsers();
    const target = users.find((u) => String(u.username || '').toLowerCase() === String(pendingForceUser.username || '').toLowerCase());
    if (target) {
      target.passwordHash = hashCredential(newPass);
      target.mustChangePassword = false;
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
      pendingForceUser = target;
    }

    errorForcePass.textContent = '';
    completeLoginRedirect(pendingForceUser, pendingDownloadedPolicy);
  }

  function bindEvents() {
    document.getElementById('btn-show-login').addEventListener('click', goToUserStep);
    document.getElementById('btn-user-back').addEventListener('click', () => showView('welcome'));
    views.user.addEventListener('submit', handleUserSubmit);

    document.getElementById('btn-pass-back').addEventListener('click', goToUserStep);
    document.getElementById('btn-change-user').addEventListener('click', goToUserStep);
    views.pass.addEventListener('submit', handlePassSubmit);

    document.getElementById('btn-toggle-pass').addEventListener('click', () => {
      const isPassword = passInput.type === 'password';
      passInput.type = isPassword ? 'text' : 'password';
    });

    const pulseInputWrap = (inputEl) => {
      const wrap = inputEl.closest('.gold-input-wrap');
      if (!wrap) return;
      wrap.classList.add('is-typing');
      clearTimeout(wrap._typingTimer);
      wrap._typingTimer = setTimeout(() => {
        wrap.classList.remove('is-typing');
      }, 150);
    };

    userInput.addEventListener('input', () => {
      if (errorUser.textContent) errorUser.textContent = '';
      pulseInputWrap(userInput);
    });

    passInput.addEventListener('input', () => {
      if (errorPass.textContent) errorPass.textContent = '';
      pulseInputWrap(passInput);
    });

    views.forcePass.addEventListener('submit', handleForcePasswordSubmit);
    document.getElementById('btn-force-cancel').addEventListener('click', () => {
      pendingForceUser = null;
      pendingDownloadedPolicy = null;
      showView('pass');
    });
    forceNewPassInput.addEventListener('input', () => {
      if (errorForcePass.textContent) errorForcePass.textContent = '';
      pulseInputWrap(forceNewPassInput);
    });
    forceConfirmPassInput.addEventListener('input', () => {
      if (errorForcePass.textContent) errorForcePass.textContent = '';
      pulseInputWrap(forceConfirmPassInput);
    });
  }

  function restoreLoginDraft() {
    if (!window.TBPageState) return;
    window.TBPageState.restoreInputs();
    const draft = window.TBPageState.loadDraft('login_ui', null);
    if (!draft) return;
    if (draft.enteredUsername) {
      enteredUsername = draft.enteredUsername;
      chipUsername.textContent = enteredUsername;
      chipAvatar.textContent = enteredUsername.charAt(0).toUpperCase();
    }
    if (draft.view === 'pass' && enteredUsername) {
      showView('pass');
    } else if (draft.view === 'user') {
      showView('user');
    }
  }

  spawnGoldParticles();
  bindEvents();
  restoreLoginDraft();
  if (new URLSearchParams(window.location.search).get('kicked') === '1') {
    showView('user');
    errorUser.textContent = 'Tu sesión anterior se cerró en otro equipo.';
  }
})();
