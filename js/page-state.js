(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const PAGE_KEY = ((window.location.pathname || '').split('/').pop() || 'index.html').toLowerCase();
  const INPUTS_KEY = `tb_ui_inputs_${PAGE_KEY}`;
  const SCROLL_KEY = `tb_ui_scroll_${PAGE_KEY}`;
  const DRAFT_PREFIX = `tb_draft_${PAGE_KEY}_`;

  // Never persist secret PIN or credential inputs
  const SKIP_IDS = new Set(['config-access-key-input', 'login-password', 'gate-password', 'usr-password', 'usr-confirm-password', 'modal-new-pass', 'modal-confirm-pass', 'modal-edit-pass', 'egr-password']);

  function safeParse(raw, fallback) {
    try {
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function isTrackableInput(el) {
    if (!el || !el.id || SKIP_IDS.has(el.id)) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const type = (el.type || 'text').toLowerCase();
      if (type === 'password' || type === 'file' || type === 'submit' || type === 'button' || type === 'reset') {
        return false;
      }
      return true;
    }
    return false;
  }

  function saveAllInputs() {
    try {
      const existing = safeParse(sessionStorage.getItem(INPUTS_KEY), {});
      const data = existing && typeof existing === 'object' ? { ...existing } : {};

      document.querySelectorAll('input[id], select[id], textarea[id]').forEach((el) => {
        if (!isTrackableInput(el)) return;
        const type = (el.type || '').toLowerCase();
        if (type === 'checkbox' || type === 'radio') {
          data[el.id] = { kind: 'checked', value: Boolean(el.checked) };
        } else {
          data[el.id] = { kind: 'value', value: el.value };
        }
      });

      sessionStorage.setItem(INPUTS_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  function restoreInputs(root = document) {
    try {
      const data = safeParse(sessionStorage.getItem(INPUTS_KEY), null);
      if (!data || typeof data !== 'object') return;

      Object.entries(data).forEach(([id, entry]) => {
        if (SKIP_IDS.has(id) || !entry) return;
        const el = root === document ? document.getElementById(id) : root.querySelector(`#${CSS.escape(id)}`);
        if (!el || !isTrackableInput(el)) return;

        if (entry.kind === 'checked') {
          el.checked = Boolean(entry.value);
        } else if (entry.kind === 'value' && entry.value !== undefined && entry.value !== null) {
          if (el.tagName === 'SELECT') {
            const hasOption = Array.from(el.options).some((opt) => opt.value === String(entry.value));
            if (hasOption) el.value = String(entry.value);
          } else {
            el.value = String(entry.value);
          }
        }
      });
    } catch {
      // Ignore storage errors
    }
  }

  const SCROLL_SELECTORS = [
    '.scroll-panel',
    '.table-scroll',
    '.services-grid-wrap',
    '.ticket-items',
    '.ticket-step-body',
    '.apartados-builder-body',
    '.menu-viewport',
    '.checador-reports-col',
    '.checador-clock-body',
    '.aca-form-body',
    '.admin-form-body',
    '.login-viewport',
  ];

  function getScrollKeyForEl(el, indexHint) {
    if (el.id) return `id:${el.id}`;
    const cls = Array.from(el.classList).sort().join('.');
    return `cls:${cls}#${indexHint}`;
  }

  function collectScrollables() {
    const seen = new Set();
    const list = [];
    SCROLL_SELECTORS.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        if (!seen.has(el)) {
          seen.add(el);
          list.push(el);
        }
      });
    });
    return list;
  }

  function saveScrolls() {
    try {
      const map = {};
      const list = collectScrollables();
      list.forEach((el, idx) => {
        const key = getScrollKeyForEl(el, idx);
        if (el.scrollTop > 0 || el.scrollLeft > 0) {
          map[key] = { top: el.scrollTop, left: el.scrollLeft };
        }
      });
      sessionStorage.setItem(SCROLL_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
  }

  function restoreScrolls() {
    try {
      const map = safeParse(sessionStorage.getItem(SCROLL_KEY), null);
      if (!map || typeof map !== 'object') return;
      const list = collectScrollables();
      list.forEach((el, idx) => {
        const key = getScrollKeyForEl(el, idx);
        const pos = map[key];
        if (pos) {
          el.scrollTop = Number(pos.top || 0);
          el.scrollLeft = Number(pos.left || 0);
        }
      });
    } catch {
      // Ignore
    }
  }

  function saveDraft(name, value) {
    try {
      sessionStorage.setItem(`${DRAFT_PREFIX}${name}`, JSON.stringify(value));
    } catch {
      // Ignore
    }
  }

  function loadDraft(name, fallback = null) {
    const raw = sessionStorage.getItem(`${DRAFT_PREFIX}${name}`);
    if (!raw) return fallback;
    const parsed = safeParse(raw, fallback);
    return parsed === null || parsed === undefined ? fallback : parsed;
  }

  function clearDraft(name) {
    try {
      sessionStorage.removeItem(`${DRAFT_PREFIX}${name}`);
    } catch {
      // Ignore
    }
  }

  function clearAllSessionState() {
    try {
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const k = sessionStorage.key(i);
        if (k && (k.startsWith('tb_ui_inputs_') || k.startsWith('tb_ui_scroll_') || k.startsWith('tb_draft_'))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // Ignore
    }
  }

  // Event wiring
  document.addEventListener(
    'input',
    (e) => {
      if (isTrackableInput(e.target)) saveAllInputs();
    },
    true
  );

  document.addEventListener(
    'change',
    (e) => {
      if (isTrackableInput(e.target)) saveAllInputs();
    },
    true
  );

  document.addEventListener(
    'submit',
    () => {
      setTimeout(saveAllInputs, 30);
    },
    true
  );

  let scrollTimer = null;
  document.addEventListener(
    'scroll',
    () => {
      if (scrollTimer) return;
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        saveScrolls();
      }, 120);
    },
    true
  );

  document.addEventListener(
    'click',
    (e) => {
      const logoutBtn = e.target.closest('[id*="logout"]');
      if (logoutBtn) {
        clearAllSessionState();
      }
    },
    true
  );

  window.addEventListener('pagehide', () => {
    saveAllInputs();
    saveScrolls();
  });

  window.addEventListener('beforeunload', () => {
    saveAllInputs();
    saveScrolls();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      restoreInputs();
      requestAnimationFrame(() => restoreScrolls());
      setTimeout(restoreScrolls, 90);
    });
  } else {
    restoreInputs();
    requestAnimationFrame(() => restoreScrolls());
    setTimeout(restoreScrolls, 90);
  }

  window.TBPageState = {
    getPageKey: () => PAGE_KEY,
    saveAllInputs,
    restoreInputs,
    saveScrolls,
    restoreScrolls,
    saveDraft,
    loadDraft,
    clearDraft,
    clearAllSessionState,
  };
})();
