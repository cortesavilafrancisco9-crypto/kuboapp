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
  let pendingForceTakeover = false;
  let pendingTakeoverData = null;

  function hideSessionConflictBox() {
    pendingTakeoverData = null;
    const box = document.getElementById('session-conflict-box');
    const btn = document.getElementById('btn-force-takeover-session');
    if (box) box.style.display = 'none';
    if (btn) {
      btn.disabled = false;
      const span = btn.querySelector('span');
      if (span) span.textContent = 'Cerrar sesión en la otra PC y entrar aquí';
    }
  }

  function showSessionConflictBox(reasonText, holder) {
    const box = document.getElementById('session-conflict-box');
    const textEl = document.getElementById('session-conflict-text');
    if (textEl) {
      const devLabel = holder && holder.deviceLabel ? ` (${holder.deviceLabel})` : '';
      textEl.textContent = `${reasonText || `Este usuario ya tiene una sesión activa en otro equipo${devLabel}.`} Puedes cerrarla automáticamente allá y abrirla aquí.`;
    }
    if (box) {
      box.style.display = 'block';
    }
  }

  function spawnGoldParticles() {
    const container = document.getElementById('gold-particles');
    if (!container) return;

    const isXmas = Boolean(document.body && document.body.classList.contains('xmas-login-theme'));
    if (!isXmas) {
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
      return;
    }

    const snowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17"/><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/></svg>';
    const starSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5c1.1 7.2 3.3 9.4 10.5 10.5-7.2 1.1-9.4 3.3-10.5 10.5C10.9 15.3 8.7 13.1 1.5 12c7.2-1.1 9.4-3.3 10.5-10.5Z"/></svg>';
    const bokehColors = ['#fde047', '#ffffff', '#ef4444', '#34d399', '#fbbf24'];

    // Crisp falling SVG snowflakes & champagne gold sparkles
    const motifCount = 26;
    for (let i = 0; i < motifCount; i += 1) {
      const item = document.createElement('span');
      const isStar = i % 4 === 0;
      const size = isStar ? 14 + (i % 3) * 4 : 16 + (i % 4) * 5;
      item.className = `xmas-float-motif${isStar ? ' is-star' : ' is-snow'}`;
      item.innerHTML = isStar ? starSvg : snowSvg;
      item.style.width = `${size}px`;
      item.style.height = `${size}px`;
      item.style.left = `${(i * 4.1 + (i % 5) * 2.7) % 98}%`;
      item.style.setProperty('--xmas-dur', `${10 + (i % 6) * 2.2}s`);
      item.style.setProperty('--xmas-delay', `${-((i * 1.45) % 14)}s`);
      item.style.setProperty('--xmas-sway', `${(i % 2 === 0 ? 1 : -1) * (18 + (i % 4) * 9)}px`);
      item.style.setProperty('--xmas-rot', `${(i % 2 === 0 ? 1 : -1) * (20 + (i % 3) * 18)}deg`);
      item.style.setProperty('--xmas-opacity', String(isStar ? 0.88 : (0.55 + (i % 3) * 0.14)));
      container.appendChild(item);
    }

    // Soft glowing warm Christmas bokeh lights
    const bokehCount = 24;
    for (let j = 0; j < bokehCount; j += 1) {
      const orb = document.createElement('span');
      const size = 5 + (j % 5) * 3;
      const color = bokehColors[j % bokehColors.length];
      orb.className = 'xmas-bokeh-orb';
      orb.style.width = `${size}px`;
      orb.style.height = `${size}px`;
      orb.style.left = `${(j * 4.4 + 2) % 96}%`;
      orb.style.top = `${6 + ((j * 11.7) % 86)}%`;
      orb.style.background = color;
      orb.style.boxShadow = `0 0 ${10 + (j % 3) * 6}px ${color}`;
      orb.style.setProperty('--dur', `${3.6 + (j % 4) * 1.1}s`);
      orb.style.setProperty('--delay', `${(j % 7) * 0.45}s`);
      container.appendChild(orb);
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
    hideSessionConflictBox();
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
    hideSessionConflictBox();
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
          pendingTakeoverData = {
            user: result.user,
            policy: downloadedPolicy,
            mustChange,
            holder: lockCheck.holder || null,
          };
          errorPass.textContent = lockCheck.reason || 'Este usuario ya inició sesión en otra computadora.';
          showSessionConflictBox(errorPass.textContent, lockCheck.holder);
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
        forceTakeover: pendingForceTakeover,
      });
      if (!claim.ok) {
        errorForcePass.textContent = claim.reason || 'Este usuario ya inició sesión en otra computadora.';
        return;
      }
    }
    pendingForceTakeover = false;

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

    document.getElementById('btn-pass-back').addEventListener('click', () => {
      hideSessionConflictBox();
      goToUserStep();
    });
    document.getElementById('btn-change-user').addEventListener('click', () => {
      hideSessionConflictBox();
      goToUserStep();
    });
    views.pass.addEventListener('submit', handlePassSubmit);

    const takeoverBtn = document.getElementById('btn-force-takeover-session');
    if (takeoverBtn) {
      takeoverBtn.addEventListener('click', async () => {
        if (!pendingTakeoverData || !pendingTakeoverData.user) return;
        const { user, policy, mustChange } = pendingTakeoverData;
        if (mustChange) {
          pendingForceUser = user;
          pendingDownloadedPolicy = policy;
          pendingForceTakeover = true;
          hideSessionConflictBox();
          forceNewPassInput.value = '';
          forceConfirmPassInput.value = '';
          errorForcePass.textContent = '';
          showView('forcePass');
          setTimeout(() => forceNewPassInput.focus(), 80);
          return;
        }

        takeoverBtn.disabled = true;
        const btnSpan = takeoverBtn.querySelector('span');
        if (btnSpan) btnSpan.textContent = 'Cerrando sesión en la otra PC...';

        if (window.TBFirebaseSync && typeof window.TBFirebaseSync.claimUserDeviceSession === 'function') {
          const deviceId = window.TBSessionManager && typeof window.TBSessionManager.getDeviceId === 'function'
            ? window.TBSessionManager.getDeviceId()
            : undefined;
          const expiresAtMs = window.TBSessionManager && typeof window.TBSessionManager.computeNextElevenPmMs === 'function'
            ? window.TBSessionManager.computeNextElevenPmMs(new Date())
            : (Date.now() + 12 * 3600 * 1000);
          const res = await window.TBFirebaseSync.claimUserDeviceSession({
            username: user.username,
            name: user.name,
            role: user.role,
            deviceId,
            expiresAtMs,
            forceTakeover: true,
          });
          if (!res.ok) {
            takeoverBtn.disabled = false;
            if (btnSpan) btnSpan.textContent = 'Cerrar sesión en la otra PC y entrar aquí';
            errorPass.textContent = res.reason || 'No se pudo cerrar la sesión anterior. Intenta de nuevo.';
            return;
          }
        }

        errorPass.textContent = '';
        hideSessionConflictBox();
        completeLoginRedirect(user, policy);
      });
    }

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
      hideSessionConflictBox();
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
  const loginParams = new URLSearchParams(window.location.search);
  if (loginParams.get('kicked') === '1') {
    showView('user');
    errorUser.textContent = 'Tu sesión anterior se cerró en otro equipo.';
  }
  const absentNoticeBox = document.getElementById('absent-accounts-notice');
  if (absentNoticeBox) {
    try {
      const rawAbsent = localStorage.getItem('tb_prev_user_accounts_notice');
      const parsedAbsent = rawAbsent ? JSON.parse(rawAbsent) : null;
      if (parsedAbsent && (parsedAbsent.prevName || parsedAbsent.prevUsername)) {
        const who = parsedAbsent.prevName || parsedAbsent.prevUsername;
        showView('user');
        absentNoticeBox.style.display = 'block';
        absentNoticeBox.textContent = `Cambio de usuario sin ${who}: al entrar debes pedir las cuentas al usuario anterior (${who}).`;
      } else if (loginParams.get('switched_absent') === '1') {
        showView('user');
        absentNoticeBox.style.display = 'block';
        absentNoticeBox.textContent = 'Cambio de usuario sin usuario anterior: al entrar debes pedir las cuentas al usuario anterior.';
      }
    } catch { /* ignore */ }
  }
})();
