(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const views = {
    welcome: document.getElementById('view-welcome'),
    user: document.getElementById('view-step-user'),
    pass: document.getElementById('view-step-pass'),
    validating: document.getElementById('view-validating'),
  };

  const userInput = document.getElementById('login-user');
  const passInput = document.getElementById('login-password');
  const errorUser = document.getElementById('error-user');
  const errorPass = document.getElementById('error-pass');
  const chipAvatar = document.getElementById('chip-avatar');
  const chipUsername = document.getElementById('chip-username');

  let enteredUsername = '';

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
    if (window.TBPageState && key !== 'validating') {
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
    if (!found || found.passwordHash !== hashCredential(password)) {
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

    setTimeout(() => {
      statusText.textContent = 'Validando sesión segura...';
      timerText.textContent = '2s';
    }, 1000);

    setTimeout(() => {
      statusText.textContent = 'Preparando entorno Plataforma Kubo...';
      timerText.textContent = '1s';
    }, 2000);

    setTimeout(async () => {
      if (window.TBFirebaseSync && window.TBFirebaseSync.ready) {
        try {
          await Promise.race([
            window.TBFirebaseSync.ready,
            new Promise((resolve) => setTimeout(resolve, 2500)),
          ]);
        } catch {
          // Fallback to localStorage cache
        }
      }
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

      crest.classList.add('done');
      statusText.textContent = '¡Acceso confirmado!';
      timerText.textContent = 'Listo';
      sessionStorage.setItem(
        'tb_active_user',
        JSON.stringify({
          username: result.user.username,
          name: result.user.name,
          role: result.user.role,
          greetingGender: result.user.greetingGender === 'o' ? 'o' : 'a',
        })
      );

      setTimeout(() => {
        if (window.TBPageState) window.TBPageState.clearDraft('login_ui');
        window.location.href = 'menu.html';
      }, 420);
    }, 3000);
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
})();
