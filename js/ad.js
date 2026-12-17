(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  function checkAdminAccess() {
    try {
      const usersRaw = localStorage.getItem('tb_users');
      const users = usersRaw ? JSON.parse(usersRaw) : [];
      // Bootstrap: allow initial setup only while 0 users exist
      if (!Array.isArray(users) || users.length === 0) {
        return { allowed: true, bootstrap: true };
      }

      const rawSession = sessionStorage.getItem('tb_active_user');
      if (!rawSession) return { allowed: false, redirect: 'index.html' };
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.username) return { allowed: false, redirect: 'index.html' };

      const record = users.find((u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase());
      if (!record || !record.active) return { allowed: false, redirect: 'index.html' };

      if (window.TBSessionManager) {
        const allowed = window.TBSessionManager.hasSectionAccess('ad') || record.role === 'Administrador';
        if (!allowed) return { allowed: false, redirect: 'menu.html?denied=admin' };
      } else if (record.role !== 'Administrador') {
        return { allowed: false, redirect: 'menu.html?denied=admin' };
      }

      return { allowed: true, bootstrap: false };
    } catch {
      return { allowed: false, redirect: 'index.html' };
    }
  }

  const accessCheck = checkAdminAccess();
  if (!accessCheck.allowed) {
    if (accessCheck.redirect === 'index.html') {
      sessionStorage.removeItem('tb_active_user');
    }
    window.location.replace(accessCheck.redirect);
    return;
  }

  const DEFAULT_TEMP_PASSWORD = 'TotalB26';

  const SECTION_CATALOG = (window.TBSessionManager && window.TBSessionManager.SECTION_CATALOG) || [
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
    { key: 'cupon', label: 'Generador de Cupones', defaultNonAdmin: true },
    { key: 'cotizacion', label: 'Cotizaciones', defaultNonAdmin: true },
    { key: 'auditoria', label: 'Auditoría de Caja', defaultNonAdmin: false },
    { key: 'dashboard', label: 'Dashboard Ejecutivo', defaultNonAdmin: false },
    { key: 'ad', label: 'Panel de Administración', defaultNonAdmin: false },
    { key: 'manual', label: 'Manual de Usuario', defaultNonAdmin: true },
  ];

  const ALL_SECTION_KEYS = SECTION_CATALOG.map((s) => s.key);
  const OPS_SECTION_KEYS = SECTION_CATALOG.filter((s) => s.defaultNonAdmin).map((s) => s.key);

  const STORAGE_KEYS = {
    users: 'tb_users',
    securityPolicies: 'tb_security_policies',
    stations: 'tb_pv_stations',
    services: 'tb_pv_services',
    sales: 'tb_pv_sales',
    apartados: 'tb_pv_apartados',
    coupons: 'tb_pv_coupons',
    courses: 'tb_aca_courses',
  };

  const TAB_META = {
    usuarios: {
      title: 'Gestión de Usuarios',
      subtitle: 'Configura el usuario y contraseña de acceso al sistema.',
    },
    resumen: {
      title: 'Control de Caja',
      subtitle: 'Resumen general de ventas, apartados y catálogo del salón.',
    },
    cupones: {
      title: 'Cupones de Lealtad',
      subtitle: 'Historial de cupones generados a las 10, 17, 28 y 35 visitas y su estado de canje.',
    },
    temas: {
      title: 'Animaciones por Mes (12 Meses)',
      subtitle: 'Activación automática cada día 1 del mes. Aquí puedes activar cualquier mes solo como vista previa temporal.',
    },
  };

  const state = {
    activeTab: 'usuarios',
    sidebarCollapsed: true,
    users: loadJson(STORAGE_KEYS.users, []),
    stations: loadJson(STORAGE_KEYS.stations, []),
    services: loadJson(STORAGE_KEYS.services, []),
    sales: loadJson(STORAGE_KEYS.sales, []),
    apartados: loadJson(STORAGE_KEYS.apartados, []),
    coupons: loadJson(STORAGE_KEYS.coupons, []),
    courses: loadJson(STORAGE_KEYS.courses, []),
    userSearch: '',
  };
  let addSignaturePad = null;
  let addCoursesManager = null;

  // =========================================================================
  // Utilities & Hashing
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

  function formatNameAndOneSurname(fullName) {
    const words = String(fullName || '').trim().split(/\s+/).filter(Boolean);
    if (words.length <= 2) return words.join(' ');
    const particles = new Set(['de', 'del', 'la', 'las', 'los', 'y']);
    let endIdx = words.length - 1;
    while (endIdx > 2 && particles.has(words[endIdx - 1].toLowerCase())) {
      endIdx -= 1;
    }
    return words.slice(0, Math.max(2, endIdx)).join(' ');
  }

  function syncPublicRecognitionsFromUsers() {
    try {
      const stuRaw = localStorage.getItem('tb_aca_students');
      const students = stuRaw ? JSON.parse(stuRaw) : [];
      if (!Array.isArray(students)) return;
      const activeUsers = state.users.filter((u) => u && u.active !== false);
      const norm = (val) =>
        String(val || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();

      const instructors = activeUsers.filter((u) => u.role === 'Instructora');
      const managers = activeUsers.filter((u) => u.role === 'Gerente');
      const admins = activeUsers.filter((u) => u.role === 'Administrador');
      const mgr =
        managers.find((u) => u.signatureDataUrl) ||
        managers[0] ||
        admins.find((u) => u.signatureDataUrl) ||
        admins[0] ||
        null;

      const normalizeStr = (val) =>
        String(val || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();

      const publicList = students
        .filter((s) => Boolean(s.showRecognitionOnWeb))
        .map((s) => {
          const cid = String(s.courseId || '');
          const cname = normalizeStr(s.courseName);
          const inst =
            instructors.find((u) => doesInstructorMatchCourse(u, cid, cname, normalizeStr)) ||
            instructors.find((u) => getUserAssignedCourses(u).some((c) => c.id === '__ALL__')) ||
            instructors[0] ||
            null;
          return {
            id: s.id,
            studentId: s.id,
            name: formatNameAndOneSurname(s.name),
            fullName: s.name,
            matricula: s.matricula,
            courseName: s.courseName,
            durationDays: Number(s.durationDays || 1),
            modality: s.modality || '',
            startDate: s.startDate || '',
            endDate: s.endDate || '',
            recognitionDate: s.recognitionDate || s.endDate || getLocalDateKey(new Date()),
            recognitionMention:
              s.recognitionMention ||
              'Por haber concluido satisfactoriamente su curso con dedicación, práctica y estilo.',
            instructorName: formatNameAndOneSurname(
              inst ? String(inst.name || inst.username || 'Instructora') : 'Instructora por asignar'
            ),
            instructorSignature: inst && inst.signatureDataUrl ? inst.signatureDataUrl : '',
            managerName: formatNameAndOneSurname(
              mgr ? String(mgr.name || mgr.username || 'Gerente') : 'Gerente por asignar'
            ),
            managerSignature: mgr && mgr.signatureDataUrl ? mgr.signatureDataUrl : '',
            publishedAt: s.recognitionPublishedAt || s.createdAt || new Date().toISOString(),
          };
        });

      localStorage.setItem('tb_public_recognitions', JSON.stringify(publicList));
    } catch (_) {}
  }

  function saveUsers() {
    const policies = state.users.map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role || 'Usuario',
      allowedSections: getUserAllowedSections(u),
      updatedAt: new Date().toISOString(),
    }));
    localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(state.users));
    localStorage.setItem(STORAGE_KEYS.securityPolicies, JSON.stringify(policies));
    syncPublicRecognitionsFromUsers();
  }

  function getDefaultSectionsForRole(role) {
    if (role === 'Administrador') return [...ALL_SECTION_KEYS];
    if (role === 'Gerente') return [...new Set([...OPS_SECTION_KEYS, 'auditoria', 'entregar'])];
    return [...OPS_SECTION_KEYS];
  }

  function getUserAllowedSections(user) {
    if (user && Array.isArray(user.allowedSections)) {
      return [...user.allowedSections];
    }
    return getDefaultSectionsForRole(user && user.role);
  }

  function isSignatureRole(role) {
    return role === 'Instructora' || role === 'Gerente';
  }

  function getUserAssignedCourses(user) {
    if (!user) return [];
    if (Array.isArray(user.assignedCourses) && user.assignedCourses.length > 0) {
      return user.assignedCourses
        .filter((c) => c && (c.id || c.name))
        .map((c) => ({ id: String(c.id || ''), name: String(c.name || '') }));
    }
    if (user.assignedCourseId || user.assignedCourseName) {
      return [{ id: String(user.assignedCourseId || ''), name: String(user.assignedCourseName || '') }];
    }
    return [];
  }

  function doesInstructorMatchCourse(user, courseId, courseNameNormalized, normalizeFn) {
    const list = getUserAssignedCourses(user);
    return list.some(
      (c) =>
        (courseId && c.id === courseId) ||
        (courseNameNormalized && normalizeFn(c.name) === courseNameNormalized)
    );
  }

  function populateCourseSelectOptions(selectEl) {
    if (!selectEl) return;
    state.courses = loadJson(STORAGE_KEYS.courses, []);
    const opts = [
      '<option value="">Selecciona un curso...</option>',
      '<option value="__ALL__">Todos los cursos de Academia</option>',
      ...state.courses.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`),
    ];
    selectEl.innerHTML = opts.join('');
  }

  function createAssignedCoursesManager(selectEl, addBtnEl, chipsContainerEl, initialCourses = []) {
    let selected = [];
    if (Array.isArray(initialCourses)) {
      initialCourses.forEach((c) => {
        if (c && (c.id || c.name) && !selected.some((x) => x.id === c.id && x.name === c.name)) {
          selected.push({ id: String(c.id || ''), name: String(c.name || '') });
        }
      });
    }

    const renderChips = () => {
      if (!chipsContainerEl) return;
      if (selected.length === 0) {
        chipsContainerEl.innerHTML = '';
        return;
      }
      chipsContainerEl.innerHTML = selected
        .map(
          (c, idx) => `
            <span class="assigned-course-chip">
              <span>${escapeHtml(c.name)}</span>
              <button type="button" data-remove-course-idx="${idx}" aria-label="Quitar curso">&times;</button>
            </span>
          `
        )
        .join('');
    };

    const resolveSelectedCourseObj = () => {
      if (!selectEl || !selectEl.value) return null;
      const cid = selectEl.value;
      if (cid === '__ALL__') return { id: '__ALL__', name: 'Todos los cursos' };
      const matched = state.courses.find((c) => c.id === cid);
      return matched ? { id: matched.id, name: matched.name } : null;
    };

    const addCurrentSelection = (silentDuplicate = false) => {
      const courseObj = resolveSelectedCourseObj();
      if (!courseObj) {
        if (!silentDuplicate) showToast('Selecciona un curso de la lista antes de pulsar +.', 'info');
        return false;
      }
      if (courseObj.id === '__ALL__') {
        selected = [courseObj];
      } else {
        selected = selected.filter((c) => c.id !== '__ALL__');
        const exists = selected.some((c) => c.id === courseObj.id);
        if (exists) {
          if (!silentDuplicate) showToast(`"${courseObj.name}" ya está agregado.`, 'info');
          return false;
        }
        selected.push(courseObj);
      }
      if (selectEl) selectEl.value = '';
      renderChips();
      return true;
    };

    if (addBtnEl) {
      addBtnEl.addEventListener('click', () => addCurrentSelection(false));
    }

    if (chipsContainerEl) {
      chipsContainerEl.addEventListener('click', (ev) => {
        const remBtn = ev.target.closest('[data-remove-course-idx]');
        if (!remBtn) return;
        const idx = Number(remBtn.dataset.removeCourseIdx);
        if (Number.isInteger(idx) && idx >= 0 && idx < selected.length) {
          selected.splice(idx, 1);
          renderChips();
        }
      });
    }

    populateCourseSelectOptions(selectEl);
    renderChips();

    return {
      refreshOptions: () => populateCourseSelectOptions(selectEl),
      getCourses: () => {
        // Si seleccionó un curso en el combo pero olvidó pulsar +, lo incluimos automáticamente
        const pending = resolveSelectedCourseObj();
        if (pending) {
          const out = pending.id === '__ALL__' ? [pending] : [...selected.filter((c) => c.id !== '__ALL__')];
          if (pending.id !== '__ALL__' && !out.some((c) => c.id === pending.id)) {
            out.push(pending);
          }
          return out;
        }
        return [...selected];
      },
      reset: () => {
        selected = [];
        if (selectEl) selectEl.value = '';
        renderChips();
      },
    };
  }

  function createSignaturePadController(canvasEl, clearBtnEl, initialDataUrl, guideEl) {
    if (!canvasEl) {
      return {
        hasSignature: () => Boolean(initialDataUrl),
        getDataUrl: () => initialDataUrl || '',
        clear: () => {},
        load: () => {},
      };
    }

    const ctx = canvasEl.getContext('2d');
    let drawing = false;
    let hasInk = false;

    const updateGuide = () => {
      if (guideEl) guideEl.style.display = hasInk ? 'none' : '';
    };

    const clear = () => {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      hasInk = false;
      updateGuide();
    };

    const loadDataUrl = (dataUrl) => {
      clear();
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        const ratio = Math.min(canvasEl.width / img.width, canvasEl.height / img.height);
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, (canvasEl.width - dw) / 2, (canvasEl.height - dh) / 2, dw, dh);
        hasInk = true;
        updateGuide();
      };
      img.src = dataUrl;
    };

    const getPoint = (e) => {
      const rect = canvasEl.getBoundingClientRect();
      const scaleX = canvasEl.width / Math.max(1, rect.width);
      const scaleY = canvasEl.height / Math.max(1, rect.height);
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      };
    };

    canvasEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (canvasEl.setPointerCapture) {
        try { canvasEl.setPointerCapture(e.pointerId); } catch (_) {}
      }
      drawing = true;
      const p = getPoint(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1b141e';
      ctx.lineWidth = Math.max(2.6, canvasEl.width / 135);
      ctx.lineTo(p.x + 0.1, p.y + 0.1);
      ctx.stroke();
      hasInk = true;
      updateGuide();
    });

    canvasEl.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPoint(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      hasInk = true;
    });

    const endStroke = () => {
      drawing = false;
    };
    canvasEl.addEventListener('pointerup', endStroke);
    canvasEl.addEventListener('pointercancel', endStroke);

    if (clearBtnEl) {
      clearBtnEl.addEventListener('click', clear);
    }

    if (initialDataUrl) loadDataUrl(initialDataUrl);
    else updateGuide();

    return {
      hasSignature: () => hasInk,
      getDataUrl: () => (hasInk ? canvasEl.toDataURL('image/png') : ''),
      clear,
      load: loadDataUrl,
    };
  }

  function syncAddFormRoleFields() {
    const roleSel = document.getElementById('usr-role');
    const nameLabel = document.getElementById('usr-name-label');
    const nameInput = document.getElementById('usr-name');
    const extraCard = document.getElementById('usr-role-extra-card');
    const courseGroup = document.getElementById('usr-assigned-course-group');
    const kuboFields = document.getElementById('usr-kubo-auth-fields');
    const infoNote = document.getElementById('usr-form-info-note');
    if (!roleSel || !extraCard) return;

    const role = roleSel.value;
    const isInst = role === 'Instructora';
    const needsSig = isSignatureRole(role);

    extraCard.style.display = needsSig ? 'flex' : 'none';
    if (courseGroup) courseGroup.style.display = isInst ? 'block' : 'none';
    if (kuboFields) kuboFields.style.display = isInst ? 'none' : 'flex';
    if (nameLabel) {
      nameLabel.textContent = needsSig ? 'Nombre completo (para Reconocimientos)' : 'Nombre (opcional)';
    }
    if (nameInput) {
      nameInput.placeholder = needsSig ? 'Nombre y apellidos completos' : 'Ej. Dayana';
    }
    if (infoNote) {
      infoNote.textContent = isInst
        ? 'Las instructoras no inician sesión en Plataforma Kubo; su curso asignado y firma se aplican automáticamente en los Reconocimientos.'
        : 'Los usuarios configurados y sus políticas de acceso se guardan en Firebase y se descargan al iniciar sesión.';
    }
    if (isInst && addCoursesManager) {
      addCoursesManager.refreshOptions();
    }
  }

  function renderSectionsCheckboxes(containerEl, selectedKeys) {
    if (!containerEl) return;
    const selSet = new Set(Array.isArray(selectedKeys) ? selectedKeys : ALL_SECTION_KEYS);
    containerEl.innerHTML = SECTION_CATALOG.map(
      (sec) => `
        <label class="admin-section-pill">
          <input type="checkbox" value="${escapeHtml(sec.key)}" ${selSet.has(sec.key) ? 'checked' : ''} />
          <span>${escapeHtml(sec.label)}</span>
        </label>
      `
    ).join('');
  }

  function readSectionsFromContainer(containerEl) {
    if (!containerEl) return [...OPS_SECTION_KEYS];
    return [...containerEl.querySelectorAll('input[type="checkbox"]:checked')].map((cb) => cb.value);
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

  // =========================================================================
  // Modal
  // =========================================================================

  const modalEl = document.getElementById('app-modal');
  const modalTitleEl = document.getElementById('modal-title');
  const modalBodyEl = document.getElementById('modal-body');
  const modalFooterEl = document.getElementById('modal-footer');

  function openModal({ title, bodyHtml, buttons = [] }) {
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
  }

  document.getElementById('modal-close-x').addEventListener('click', closeModal);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  // =========================================================================
  // Clock, Loader & Hamburger Sidebar
  // =========================================================================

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

    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    document.getElementById('topbar-title').textContent = TAB_META[tabName].title;
    document.getElementById('topbar-subtitle').textContent = TAB_META[tabName].subtitle;

    if (window.TBPageState) {
      window.TBPageState.saveDraft('ad_ui', {
        activeTab: state.activeTab,
        userSearch: state.userSearch,
      });
    }

    renderActiveTab();
  }

  function updateSidebarStats() {
    const activeUsers = state.users.filter((u) => u.active).length;
    document.getElementById('ad-sidebar-users-count').textContent = String(activeUsers);
    document.getElementById('ad-sidebar-sales-count').textContent = String(state.sales.length);
    document.getElementById('ad-sidebar-coupons-count').textContent = String(state.coupons.length);
  }

  function renderActiveTab() {
    updateSidebarStats();
    if (state.activeTab === 'usuarios') renderUsersTable();
    if (state.activeTab === 'resumen') renderOverviewTab();
    if (state.activeTab === 'cupones') renderCouponsTab();
    if (state.activeTab === 'temas') renderMonthlyThemesTab();
  }

  function renderAll() {
    updateSidebarStats();
    renderUsersTable();
    renderOverviewTab();
    renderCouponsTab();
    renderMonthlyThemesTab();
  }

  function renderMonthlyThemesTab() {
    const themeMgr = window.TBMonthlyTheme;
    const grid = document.getElementById('ad-themes-grid');
    if (!themeMgr || !grid) return;

    const autoKey = themeMgr.getAutoMonthKey();
    const autoPreset = themeMgr.presets[autoKey];
    const previewKey = themeMgr.getPreviewThemeKey();
    const previewPreset = previewKey ? themeMgr.presets[previewKey] : null;
    const clearBtn = document.getElementById('btn-ad-clear-theme-preview');
    const modeBadge = document.getElementById('ad-theme-mode-badge');
    const currentTitle = document.getElementById('ad-theme-current-title');
    const currentDesc = document.getElementById('ad-theme-current-desc');

    if (previewPreset) {
      if (modeBadge) {
        modeBadge.className = 'badge badge-danger';
        modeBadge.textContent = 'Vista previa temporal activa';
      }
      if (currentTitle) {
        currentTitle.textContent = `Viendo: ${previewPreset.monthName} — ${previewPreset.title}`;
      }
      if (currentDesc) {
        currentDesc.textContent = `Solo es vista previa en esta pantalla y no se guarda. El mes automático real del sistema hoy es ${autoPreset.monthName} (${autoPreset.title}).`;
      }
      if (clearBtn) clearBtn.style.display = '';
    } else {
      if (modeBadge) {
        modeBadge.className = 'badge badge-success';
        modeBadge.textContent = 'Automático activo hoy (día 1 de cada mes)';
      }
      if (currentTitle) {
        currentTitle.textContent = `${autoPreset.monthName} — ${autoPreset.title}`;
      }
      if (currentDesc) {
        currentDesc.textContent = 'Cada mes cambia automáticamente el día 1 a las 00:00 h. Haz clic en "Vista Previa" en cualquier mes para probarlo sin dejarlo activo.';
      }
      if (clearBtn) clearBtn.style.display = 'none';
    }

    const presets = themeMgr.getAllMonthlyPresets();
    grid.innerHTML = presets.map((p) => {
      const isAuto = p.key === autoKey;
      const isPreview = p.key === previewKey;
      const statusBadge = isPreview
        ? '<span class="badge badge-danger">En vista previa</span>'
        : (isAuto ? '<span class="badge badge-success">Activo este mes</span>' : '<span class="badge badge-neutral">Automático día 1</span>');

      return `
        <article class="card ad-theme-card ${isAuto ? 'is-auto' : ''} ${isPreview ? 'is-preview' : ''}">
          <div class="ad-theme-stage" style="background:${escapeHtml(p.stageBg || '#18141d')};">
            <div class="ad-theme-card-top">
              <span class="ad-theme-month-tag">${String(p.month).padStart(2, '0')} · ${escapeHtml(p.monthName)}</span>
              ${statusBadge}
            </div>
            <div class="ad-theme-stage-icons">
              ${(p.motifs || []).slice(0, 5).map((mId, idx) => `<span class="ad-theme-stage-icon" style="--bob-delay:${(idx * 0.35).toFixed(2)}s;">${themeMgr.getMotifSvg(mId)}</span>`).join('')}
            </div>
          </div>
          <div class="ad-theme-card-body">
            <h4 class="ad-theme-title">${escapeHtml(p.title)}</h4>
            <p class="ad-theme-desc">${escapeHtml(p.description)}</p>
            <div class="ad-theme-meta-row">
              <div class="ad-theme-swatches">
                ${(p.swatches || []).map((hex) => `<span class="ad-theme-swatch" style="background:${escapeHtml(hex)};"></span>`).join('')}
              </div>
              <span style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(p.motion === 'float' ? 'Flotante ascendente' : (p.motion === 'celebrate' ? 'Destellos festivos' : 'Caída suave'))}</span>
            </div>
            <div class="ad-theme-actions">
              ${isPreview
                ? '<button type="button" class="btn btn-secondary btn-sm" style="width:100%;" data-clear-theme-preview="1">Quitar vista previa</button>'
                : `<button type="button" class="btn btn-primary btn-sm" style="width:100%;" data-preview-theme="${escapeHtml(p.key)}">Vista Previa (${escapeHtml(p.monthName)})</button>`}
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  // =========================================================================
  // TAB 1: USUARIOS
  // =========================================================================

  function generateInstructorInternalKey(fullName) {
    const slug = String(fullName || 'instructora')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18);
    let candidate = `inst_${slug || 'docente'}`;
    let counter = 2;
    while (state.users.some((u) => String(u.username || '').toLowerCase() === candidate)) {
      candidate = `inst_${slug || 'docente'}_${counter}`;
      counter += 1;
    }
    return candidate;
  }

  function handleAddUser(e) {
    e.preventDefault();
    const nameInput = document.getElementById('usr-name');
    const usernameInput = document.getElementById('usr-username');
    const passInput = document.getElementById('usr-password');
    const confirmInput = document.getElementById('usr-confirm-password');
    const roleSelect = document.getElementById('usr-role');
    const greetingSelect = document.getElementById('usr-greeting');
    const performsServicesCheck = document.getElementById('usr-performs-services');

    const name = nameInput.value.trim();
    const role = roleSelect.value || 'Administrador';
    const isInstructorOnly = role === 'Instructora';
    const now = new Date();

    let assignedCourses = [];
    let assignedCourseId = '';
    let assignedCourseName = '';
    let signatureDataUrl = '';

    if (isSignatureRole(role)) {
      if (!name) {
        showToast(`Ingresa el nombre completo para el rol ${role}.`, 'error');
        nameInput.focus();
        return;
      }
      if (isInstructorOnly) {
        assignedCourses = addCoursesManager ? addCoursesManager.getCourses() : [];
        if (assignedCourses.length === 0) {
          showToast('Selecciona al menos un curso asignado para impartir (puedes agregar varios con +).', 'error');
          document.getElementById('usr-assigned-course')?.focus();
          return;
        }
        assignedCourseId = assignedCourses[0].id;
        assignedCourseName = assignedCourses.map((c) => c.name).join(', ');
      }
      if (!addSignaturePad || !addSignaturePad.hasSignature()) {
        showToast(`Traza la firma en el recuadro para ${role}.`, 'error');
        return;
      }
      signatureDataUrl = addSignaturePad.getDataUrl();
    }

    if (isInstructorOnly) {
      state.users.unshift({
        id: generateId('usr'),
        name,
        username: generateInstructorInternalKey(name),
        passwordHash: '',
        mustChangePassword: false,
        canLogin: false,
        role: 'Instructora',
        greetingGender: 'a',
        performsServices: false,
        allowedSections: [],
        assignedCourses,
        assignedCourseId,
        assignedCourseName,
        signatureDataUrl,
        active: true,
        createdAt: now.toISOString(),
        createdDateKey: getLocalDateKey(now),
      });

      saveUsers();
      nameInput.value = '';
      if (addSignaturePad) addSignaturePad.clear();
      if (addCoursesManager) addCoursesManager.reset();
      syncAddFormRoleFields();
      renderAll();
      showToast(`Instructora "${name}" guardada para Reconocimientos.`, 'success');
      return;
    }

    const username = usernameInput.value.trim();
    const password = passInput.value;
    const confirmPassword = confirmInput.value;
    const greetingGender = greetingSelect.value === 'o' ? 'o' : 'a';
    const performsServices = Boolean(performsServicesCheck && performsServicesCheck.checked);

    if (!username) {
      showToast('Ingresa el nombre de usuario.', 'error');
      usernameInput.focus();
      return;
    }

    if (/\s/.test(username)) {
      showToast('El usuario no debe contener espacios.', 'error');
      usernameInput.focus();
      return;
    }

    const exists = state.users.some((u) => u.username.toLowerCase() === username.toLowerCase());
    if (exists) {
      showToast('Ya existe un usuario registrado con ese nombre.', 'error');
      usernameInput.focus();
      return;
    }

    if (!password || password.length < 4) {
      showToast('La contraseña debe tener al menos 4 caracteres.', 'error');
      passInput.focus();
      return;
    }

    if (password !== confirmPassword) {
      showToast('Las contraseñas no coinciden.', 'error');
      confirmInput.focus();
      return;
    }

    const sectionsContainer = document.getElementById('usr-sections-grid');
    const allowedSections = readSectionsFromContainer(sectionsContainer);
    const mustChangePassword = password === DEFAULT_TEMP_PASSWORD;

    state.users.unshift({
      id: generateId('usr'),
      name: name || username,
      username,
      passwordHash: hashCredential(password),
      mustChangePassword,
      canLogin: true,
      role,
      greetingGender,
      performsServices,
      allowedSections,
      assignedCourseId: '',
      assignedCourseName: '',
      signatureDataUrl,
      active: true,
      createdAt: now.toISOString(),
      createdDateKey: getLocalDateKey(now),
    });

    saveUsers();
    nameInput.value = '';
    usernameInput.value = '';
    passInput.value = DEFAULT_TEMP_PASSWORD;
    confirmInput.value = DEFAULT_TEMP_PASSWORD;
    greetingSelect.value = 'a';
    if (performsServicesCheck) performsServicesCheck.checked = false;
    if (addSignaturePad) addSignaturePad.clear();
    syncAddFormRoleFields();
    renderSectionsCheckboxes(sectionsContainer, getDefaultSectionsForRole(roleSelect.value));
    renderAll();
    showToast(`Usuario "${username}" configurado${mustChangePassword ? ' con clave inicial TotalB26' : ''}.`, 'success');
  }

  function renderUsersTable() {
    const query = state.userSearch.trim().toLowerCase();
    const filtered = state.users.filter((u) => {
      if (!query) return true;
      return (
        u.username.toLowerCase().includes(query) ||
        (u.name || '').toLowerCase().includes(query) ||
        (u.role || '').toLowerCase().includes(query)
      );
    });

    document.getElementById('users-count-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'usuario' : 'usuarios'}`;
    const container = document.getElementById('users-table-container');

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>${state.users.length === 0 ? 'Aún no hay usuarios configurados' : 'Sin coincidencias'}</h3>
          <p>${
            state.users.length === 0
              ? 'Configura a la izquierda el primer usuario y contraseña para iniciar sesión en index.html.'
              : 'No se encontraron usuarios con ese criterio.'
          }</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Usuario</th>
            <th>Nombre</th>
            <th>Rol</th>
            <th>Permisos</th>
            <th>Servicios</th>
            <th>Estado</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((u) => {
              const isNoLogin = u.canLogin === false || u.role === 'Instructora';
              const allowed = isNoLogin ? [] : getUserAllowedSections(u);
              const permBadges = isNoLogin
                ? '<span class="badge badge-neutral">Solo Reconocimientos</span>'
                : allowed.length === ALL_SECTION_KEYS.length
                  ? '<span class="badge badge-success">Todas (10/10)</span>'
                  : allowed.length === 0
                    ? '<span class="badge badge-danger">Sin secciones</span>'
                    : allowed
                        .map((k) => {
                          const found = SECTION_CATALOG.find((s) => s.key === k);
                          const shortLabel = found ? found.label.split(' ')[0] : k;
                          return `<span class="admin-perm-mini" title="${escapeHtml(found ? found.label : k)}">${escapeHtml(shortLabel)}</span>`;
                        })
                        .join('');
              return `
                <tr>
                  <td>
                    ${
                      isNoLogin
                        ? '<span class="badge badge-neutral">Sin acceso Kubo</span>'
                        : `<strong>${escapeHtml(u.username)}</strong>${
                            u.mustChangePassword
                              ? '<div><span class="badge badge-station" style="margin-top:3px;">Clave inicial TotalB26</span></div>'
                              : ''
                          }`
                    }
                  </td>
                  <td>${escapeHtml(u.name || u.username)}</td>
                  <td>
                    <span class="badge badge-station">${escapeHtml(u.role)}</span>
                    ${
                      u.role === 'Instructora' && getUserAssignedCourses(u).length > 0
                        ? `<div style="font-size:10.5px; color:var(--text-secondary); margin-top:3px;">Cursos: <strong>${escapeHtml(
                            getUserAssignedCourses(u).map((c) => c.name).join(' · ')
                          )}</strong></div>`
                        : ''
                    }
                    ${
                      isSignatureRole(u.role)
                        ? `<div style="margin-top:3px;"><span class="badge ${u.signatureDataUrl ? 'badge-success' : 'badge-neutral'}">${u.signatureDataUrl ? 'Firma guardada' : 'Sin firma'}</span></div>`
                        : ''
                    }
                  </td>
                  <td><div class="admin-perm-badges">${permBadges}</div></td>
                  <td>
                    <span class="badge ${u.performsServices ? 'badge-success' : 'badge-neutral'}">
                      ${u.performsServices ? 'Sí realiza' : 'No'}
                    </span>
                  </td>
                  <td>
                    <span class="badge ${u.active ? 'badge-success' : 'badge-danger'}">
                      ${u.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-edit-user="${escapeHtml(u.id)}">Editar</button>
                    ${isNoLogin ? '' : `<button type="button" class="btn-edit-ghost" data-change-pass="${escapeHtml(u.id)}">Cambiar clave</button>`}
                    <button type="button" class="btn-edit-ghost" data-toggle-user="${escapeHtml(u.id)}">${u.active ? 'Desactivar' : 'Activar'}</button>
                    <button type="button" class="btn-danger-ghost" data-delete-user="${escapeHtml(u.id)}">Eliminar</button>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function openEditUserModal(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    const prevUsername = user.username;
    const currentGreeting = user.greetingGender === 'o' ? 'o' : 'a';
    const initiallyInst = user.role === 'Instructora';
    let modalSignaturePad = null;
    let modalCoursesManager = null;

    openModal({
      title: `Editar · ${initiallyInst ? (user.name || 'Instructora') : user.username}`,
      bodyHtml: `
        <div class="form-group">
          <label class="form-label" for="modal-edit-role">Rol en el salón</label>
          <select class="form-control" id="modal-edit-role">
            <option value="Administrador" ${user.role === 'Administrador' ? 'selected' : ''}>Administrador</option>
            <option value="Gerente" ${user.role === 'Gerente' ? 'selected' : ''}>Gerente</option>
            <option value="Instructora" ${user.role === 'Instructora' ? 'selected' : ''}>Instructora</option>
            <option value="Recepción / Caja" ${user.role === 'Recepción / Caja' ? 'selected' : ''}>Recepción / Caja</option>
            <option value="Estilista" ${user.role === 'Estilista' ? 'selected' : ''}>Estilista</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="modal-edit-name" id="modal-edit-name-label">${isSignatureRole(user.role) ? 'Nombre completo (para Reconocimientos)' : 'Nombre'}</label>
          <input type="text" class="form-control" id="modal-edit-name" value="${escapeHtml(user.name || user.username)}" autocomplete="off" />
        </div>
        <div class="admin-role-extra-card" id="modal-edit-role-extra-card" style="display:${isSignatureRole(user.role) ? 'flex' : 'none'};">
          <div class="form-group" id="modal-edit-course-group" style="display:${initiallyInst ? 'block' : 'none'};">
            <label class="form-label" for="modal-edit-assigned-course">Curso asignado para impartir</label>
            <div class="course-assign-row">
              <select class="form-control" id="modal-edit-assigned-course"></select>
              <button type="button" class="btn btn-secondary btn-sm btn-add-course-chip" id="btn-add-modal-course" title="Agregar otro curso a esta instructora">+</button>
            </div>
            <div class="assigned-courses-chips" id="modal-edit-assigned-courses-chips"></div>
          </div>
          <div class="form-group">
            <div class="admin-sections-header">
              <label class="form-label" style="margin:0;">Cuadro para firma (Reconocimientos)</label>
              <button type="button" class="btn-edit-ghost" id="btn-clear-modal-signature">Limpiar firma</button>
            </div>
            <div class="signature-pad-wrap">
              <canvas id="modal-edit-signature-pad" class="signature-pad-canvas" width="1080" height="345"></canvas>
              <span class="signature-pad-guide" id="modal-signature-guide">Traza aquí la firma autógrafa</span>
            </div>
          </div>
        </div>
        <div id="modal-edit-kubo-fields" style="display:${initiallyInst ? 'none' : 'flex'}; flex-direction:column; gap:10px;">
          <div class="form-group">
            <label class="form-label" for="modal-edit-username">Usuario</label>
            <input type="text" class="form-control" id="modal-edit-username" value="${escapeHtml(initiallyInst ? '' : user.username)}" autocomplete="off" />
          </div>
          <div class="form-group">
            <label class="form-label" for="modal-edit-greeting">Saludo en Menú (a / o)</label>
            <select class="form-control" id="modal-edit-greeting">
              <option value="a" ${currentGreeting === 'a' ? 'selected' : ''}>a — Mostrar "Bienvenida"</option>
              <option value="o" ${currentGreeting === 'o' ? 'selected' : ''}>o — Mostrar "Bienvenido"</option>
            </select>
          </div>
          <div class="form-group">
            <label class="admin-check-tile" for="modal-edit-performs-services">
              <input type="checkbox" id="modal-edit-performs-services" ${user.performsServices ? 'checked' : ''} />
              <div>
                <strong>Realiza servicios de salón</strong>
                <span>Permite seleccionarla en el Paso 2 del Ticket Actual y contar sus servicios del mes.</span>
              </div>
            </label>
          </div>
          <div class="form-group">
            <div class="admin-sections-header">
              <label class="form-label" style="margin:0;">Secciones donde puede entrar</label>
              <div class="admin-sections-actions">
                <button type="button" class="btn-edit-ghost" id="btn-modal-sec-all">Todas</button>
                <button type="button" class="btn-edit-ghost" id="btn-modal-sec-ops">Operación</button>
              </div>
            </div>
            <div class="admin-sections-grid" id="modal-edit-sections-grid"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="modal-edit-pass">Nueva contraseña (opcional · ej. TotalB26)</label>
            <input type="text" class="form-control" id="modal-edit-pass" placeholder="Dejar vacío para conservar la actual" autocomplete="new-password" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="modal-edit-active">Estado</label>
          <select class="form-control" id="modal-edit-active">
            <option value="true" ${user.active ? 'selected' : ''}>Activo</option>
            <option value="false" ${!user.active ? 'selected' : ''}>Inactivo</option>
          </select>
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Guardar Cambios',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const newName = document.getElementById('modal-edit-name').value.trim();
            const newRole = document.getElementById('modal-edit-role').value || 'Administrador';
            const newIsInst = newRole === 'Instructora';
            const newActive = document.getElementById('modal-edit-active').value === 'true';

            let newAssignedCourses = [];
            let newAssignedCourseId = '';
            let newAssignedCourseName = '';
            let newSignatureDataUrl = user.signatureDataUrl || '';

            if (isSignatureRole(newRole)) {
              if (!newName) {
                showToast(`Ingresa el nombre completo para ${newRole}.`, 'error');
                return;
              }
              if (newIsInst) {
                newAssignedCourses = modalCoursesManager ? modalCoursesManager.getCourses() : [];
                if (newAssignedCourses.length === 0) {
                  showToast('Selecciona al menos un curso asignado para impartir.', 'error');
                  return;
                }
                newAssignedCourseId = newAssignedCourses[0].id;
                newAssignedCourseName = newAssignedCourses.map((c) => c.name).join(', ');
              }
              if (!modalSignaturePad || !modalSignaturePad.hasSignature()) {
                showToast(`Traza la firma en el recuadro para ${newRole}.`, 'error');
                return;
              }
              newSignatureDataUrl = modalSignaturePad.getDataUrl();
            } else {
              newSignatureDataUrl = '';
            }

            if (newIsInst) {
              user.name = newName;
              user.username =
                user.role === 'Instructora' && user.username ? user.username : generateInstructorInternalKey(newName);
              user.passwordHash = '';
              user.mustChangePassword = false;
              user.canLogin = false;
              user.role = 'Instructora';
              user.greetingGender = 'a';
              user.performsServices = false;
              user.allowedSections = [];
              user.assignedCourses = newAssignedCourses;
              user.assignedCourseId = newAssignedCourseId;
              user.assignedCourseName = newAssignedCourseName;
              user.signatureDataUrl = newSignatureDataUrl;
              user.active = newActive;

              saveUsers();
              closeModal();
              renderAll();
              showToast(`Datos actualizados para instructora "${user.name}".`, 'success');
              return;
            }

            const newUsername = document.getElementById('modal-edit-username').value.trim();
            const newGreeting = document.getElementById('modal-edit-greeting').value === 'o' ? 'o' : 'a';
            const newPerformsServices = Boolean(document.getElementById('modal-edit-performs-services').checked);
            const newAllowedSections = readSectionsFromContainer(document.getElementById('modal-edit-sections-grid'));
            const newPass = document.getElementById('modal-edit-pass').value;

            if (!newUsername) {
              showToast('Ingresa el nombre de usuario.', 'error');
              return;
            }
            if (/\s/.test(newUsername)) {
              showToast('El usuario no debe contener espacios.', 'error');
              return;
            }
            const dup = state.users.some(
              (u) => u.id !== user.id && String(u.username || '').toLowerCase() === newUsername.toLowerCase()
            );
            if (dup) {
              showToast('Ya existe otro usuario con ese nombre.', 'error');
              return;
            }
            if (!user.passwordHash && !newPass) {
              showToast('Ingresa una contraseña para habilitar el acceso de este usuario.', 'error');
              return;
            }
            if (newPass && newPass.length < 4) {
              showToast('La nueva contraseña debe tener al menos 4 caracteres.', 'error');
              return;
            }

            user.name = newName || newUsername;
            user.username = newUsername;
            user.canLogin = true;
            user.role = newRole;
            user.greetingGender = newGreeting;
            user.performsServices = newPerformsServices;
            user.allowedSections = newAllowedSections;
            user.assignedCourses = [];
            user.assignedCourseId = '';
            user.assignedCourseName = '';
            user.signatureDataUrl = newSignatureDataUrl;
            user.active = newActive;
            if (newPass) {
              user.passwordHash = hashCredential(newPass);
              user.mustChangePassword = newPass === DEFAULT_TEMP_PASSWORD;
            }

            saveUsers();

            try {
              const rawSess = sessionStorage.getItem('tb_active_user');
              if (rawSess) {
                const sess = JSON.parse(rawSess);
                if (sess && String(sess.username || '').toLowerCase() === String(prevUsername || '').toLowerCase()) {
                  if (window.TBSessionManager) {
                    window.TBSessionManager.updateActiveUser(user);
                  } else {
                    sessionStorage.setItem(
                      'tb_active_user',
                      JSON.stringify({
                        username: user.username,
                        name: user.name,
                        role: user.role,
                        greetingGender: user.greetingGender,
                      })
                    );
                  }
                }
              }
            } catch (_) {}

            closeModal();
            renderAll();
            showToast(`Datos actualizados para "${user.username}".`, 'success');
          },
        },
      ],
    });

    const modalGrid = document.getElementById('modal-edit-sections-grid');
    renderSectionsCheckboxes(modalGrid, getUserAllowedSections(user));
    const btnAll = document.getElementById('btn-modal-sec-all');
    const btnOps = document.getElementById('btn-modal-sec-ops');
    if (btnAll) btnAll.addEventListener('click', () => renderSectionsCheckboxes(modalGrid, ALL_SECTION_KEYS));
    if (btnOps) btnOps.addEventListener('click', () => renderSectionsCheckboxes(modalGrid, OPS_SECTION_KEYS));

    modalCoursesManager = createAssignedCoursesManager(
      document.getElementById('modal-edit-assigned-course'),
      document.getElementById('btn-add-modal-course'),
      document.getElementById('modal-edit-assigned-courses-chips'),
      getUserAssignedCourses(user)
    );
    modalSignaturePad = createSignaturePadController(
      document.getElementById('modal-edit-signature-pad'),
      document.getElementById('btn-clear-modal-signature'),
      user.signatureDataUrl || '',
      document.getElementById('modal-signature-guide')
    );

    const modalRoleSel = document.getElementById('modal-edit-role');
    if (modalRoleSel) {
      modalRoleSel.addEventListener('change', (ev) => {
        const r = ev.target.value;
        const isInst = r === 'Instructora';
        const extra = document.getElementById('modal-edit-role-extra-card');
        const cGrp = document.getElementById('modal-edit-course-group');
        const nLbl = document.getElementById('modal-edit-name-label');
        const kuboGrp = document.getElementById('modal-edit-kubo-fields');
        if (extra) extra.style.display = isSignatureRole(r) ? 'flex' : 'none';
        if (cGrp) cGrp.style.display = isInst ? 'block' : 'none';
        if (kuboGrp) kuboGrp.style.display = isInst ? 'none' : 'flex';
        if (nLbl) nLbl.textContent = isSignatureRole(r) ? 'Nombre completo (para Reconocimientos)' : 'Nombre';
      });
    }
  }

  function openChangePasswordModal(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;

    openModal({
      title: `Cambiar Contraseña · ${user.username}`,
      bodyHtml: `
        <div class="form-group">
          <label class="form-label" for="modal-new-pass">Nueva contraseña</label>
          <input type="password" class="form-control" id="modal-new-pass" placeholder="Mínimo 4 caracteres" autocomplete="new-password" />
        </div>
        <div class="form-group">
          <label class="form-label" for="modal-confirm-pass">Confirmar contraseña</label>
          <input type="password" class="form-control" id="modal-confirm-pass" placeholder="Repite la nueva contraseña" autocomplete="new-password" />
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Actualizar',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const p1 = document.getElementById('modal-new-pass').value;
            const p2 = document.getElementById('modal-confirm-pass').value;
            if (!p1 || p1.length < 4) {
              showToast('La contraseña debe tener al menos 4 caracteres.', 'error');
              return;
            }
            if (p1 !== p2) {
              showToast('Las contraseñas no coinciden.', 'error');
              return;
            }
            user.passwordHash = hashCredential(p1);
            user.mustChangePassword = p1 === DEFAULT_TEMP_PASSWORD;
            saveUsers();
            closeModal();
            renderUsersTable();
            showToast(`Contraseña actualizada para "${user.username}".`, 'success');
          },
        },
      ],
    });
  }

  function toggleUserStatus(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    user.active = !user.active;
    saveUsers();
    renderAll();
    showToast(`Usuario "${user.username}" ${user.active ? 'activado' : 'desactivado'}.`, 'info');
  }

  function confirmDeleteUser(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;

    openModal({
      title: 'Eliminar Usuario',
      bodyHtml: `<p>¿Seguro que deseas eliminar al usuario <strong>${escapeHtml(user.username)}</strong>?</p>`,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Eliminar',
          className: 'btn btn-primary',
          onClick: () => {
            state.users = state.users.filter((u) => u.id !== userId);
            saveUsers();
            renderAll();
            showToast(`Usuario "${user.username}" eliminado.`, 'info');
          },
        },
      ],
    });
  }

  // =========================================================================
  // TAB 2: CONTROL DE CAJA (Real data from pv.html)
  // =========================================================================

  function renderOverviewTab() {
    state.sales = loadJson(STORAGE_KEYS.sales, []);
    state.apartados = loadJson(STORAGE_KEYS.apartados, []);
    state.stations = loadJson(STORAGE_KEYS.stations, []);
    state.services = loadJson(STORAGE_KEYS.services, []);

    const totalSales = state.sales.reduce((sum, s) => sum + Number(s.totalSale || 0), 0);
    const totalSalon = state.sales.reduce((sum, s) => sum + Number(s.totalSalon || 0), 0);
    const activeApartados = state.apartados.filter((a) => a.status !== 'completed');
    const pendingRemaining = activeApartados.reduce((sum, a) => sum + Number(a.remaining || 0), 0);

    document.getElementById('ad-kpi-sales').textContent = formatMoney(totalSales);
    document.getElementById('ad-kpi-sales-sub').textContent = `${state.sales.length} ${state.sales.length === 1 ? 'ticket' : 'tickets'} registrados`;
    document.getElementById('ad-kpi-salon').textContent = formatMoney(totalSalon);
    document.getElementById('ad-kpi-apartados').textContent = String(activeApartados.length);
    document.getElementById('ad-kpi-apartados-sub').textContent = `Por liquidar: ${formatMoney(pendingRemaining)}`;
    document.getElementById('ad-kpi-catalog').textContent = String(state.services.length);
    document.getElementById('ad-kpi-catalog-sub').textContent = `${state.stations.length} ${state.stations.length === 1 ? 'estación' : 'estaciones'}`;

    const recent = [...state.sales].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    document.getElementById('ad-recent-sales-badge').textContent = `${recent.length} ${recent.length === 1 ? 'registro' : 'registros'}`;

    const container = document.getElementById('ad-recent-sales-container');
    if (recent.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin ventas registradas todavía</h3>
          <p>Las ventas cobradas en Punto de Venta aparecerán aquí automáticamente.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Folio</th>
            <th>Fecha</th>
            <th>Clienta</th>
            <th>Servicios</th>
            <th>Método</th>
            <th class="text-right">Total Salón</th>
            <th class="text-right">Total Venta</th>
          </tr>
        </thead>
        <tbody>
          ${recent
            .map((sale) => {
              const summary = (sale.items || []).map((i) => `${i.qty}× ${escapeHtml(i.name)}`).join(', ');
              return `
                <tr>
                  <td><strong class="tabular">#${String(sale.folio).padStart(4, '0')}</strong></td>
                  <td class="tabular">${escapeHtml(sale.dateKey || '—')}</td>
                  <td>${escapeHtml(sale.client || '—')}</td>
                  <td>${summary}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(sale.paymentMethod || '—')}</span></td>
                  <td class="text-right tabular">${formatMoney(sale.totalSalon)}</td>
                  <td class="text-right tabular"><strong>${formatMoney(sale.totalSale)}</strong></td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  // =========================================================================
  // TAB 3: CUPONES
  // =========================================================================

  function renderCouponsTab() {
    state.coupons = loadJson(STORAGE_KEYS.coupons, []);
    document.getElementById('ad-coupons-badge').textContent = `${state.coupons.length} ${state.coupons.length === 1 ? 'cupón' : 'cupones'}`;
    const container = document.getElementById('ad-coupons-container');

    if (state.coupons.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin cupones generados</h3>
          <p>Los cupones se crean automáticamente al cumplir 10 (Laminado gratis), 17 (Gel gratis), 28 (Lifting 80% OFF) y 35 visitas (Uñas acrílicas 80% OFF).</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Otorgado a</th>
            <th>Fecha generado</th>
            <th>Premio</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          ${state.coupons
            .map((c) => {
              const todayKey = getLocalDateKey(new Date());
              const isExpired = Boolean(c.expiryDateKey && todayKey > c.expiryDateKey && !c.used);
              const originText = c.visitNumber
                ? `${escapeHtml(c.clientName || '—')} (Visita #${c.visitNumber})`
                : `${escapeHtml(c.clientName || '—')}${c.expiryDateKey ? ` · Vigencia ${escapeHtml(c.expiryDateKey)}` : ''}`;
              const statusHtml = c.used
                ? `<span style="color:var(--danger); font-weight:600;">Usado el día: ${escapeHtml(c.usedDateKey || '—')} por: ${escapeHtml(c.usedByName || '—')}</span>`
                : isExpired
                  ? `<span class="badge badge-danger">Vencido (${escapeHtml(c.expiryDateKey)})</span>`
                  : '<span class="badge badge-success">Disponible</span>';
              return `
                <tr>
                  <td><strong class="tabular">${escapeHtml(c.code)}</strong></td>
                  <td>${originText}</td>
                  <td class="tabular">${escapeHtml(c.issueDateKey || c.createdDateKey || '—')}</td>
                  <td>${escapeHtml(c.reward || 'Laminado de cejas gratis')}</td>
                  <td>${statusHtml}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  // =========================================================================
  // Events & Init
  // =========================================================================

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });

    document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);

    document.addEventListener('click', (e) => {
      if (state.sidebarCollapsed) return;
      if (!e.target.closest('#sidebar') && !e.target.closest('#btn-toggle-sidebar')) {
        closeSidebar();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });

    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        closeSidebar();
      });
    });

    document.getElementById('btn-ad-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.getElementById('form-add-user').addEventListener('submit', handleAddUser);

    document.getElementById('btn-toggle-usr-pass').addEventListener('click', () => {
      const p = document.getElementById('usr-password');
      p.type = p.type === 'password' ? 'text' : 'password';
    });

    const addGrid = document.getElementById('usr-sections-grid');
    document.getElementById('btn-usr-sec-all').addEventListener('click', () => {
      renderSectionsCheckboxes(addGrid, ALL_SECTION_KEYS);
    });
    document.getElementById('btn-usr-sec-ops').addEventListener('click', () => {
      renderSectionsCheckboxes(addGrid, OPS_SECTION_KEYS);
    });
    document.getElementById('usr-role').addEventListener('change', (e) => {
      renderSectionsCheckboxes(addGrid, getDefaultSectionsForRole(e.target.value));
      syncAddFormRoleFields();
    });

    document.getElementById('usr-search').addEventListener('input', (e) => {
      state.userSearch = e.target.value;
      if (window.TBPageState) {
        window.TBPageState.saveDraft('ad_ui', { activeTab: state.activeTab, userSearch: state.userSearch });
      }
      renderUsersTable();
    });

    document.getElementById('users-table-container').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-user]');
      if (editBtn) return openEditUserModal(editBtn.dataset.editUser);

      const passBtn = e.target.closest('[data-change-pass]');
      if (passBtn) return openChangePasswordModal(passBtn.dataset.changePass);

      const toggleBtn = e.target.closest('[data-toggle-user]');
      if (toggleBtn) return toggleUserStatus(toggleBtn.dataset.toggleUser);

      const delBtn = e.target.closest('[data-delete-user]');
      if (delBtn) return confirmDeleteUser(delBtn.dataset.deleteUser);
    });

    const themesGrid = document.getElementById('ad-themes-grid');
    if (themesGrid) {
      themesGrid.addEventListener('click', (e) => {
        const prevBtn = e.target.closest('[data-preview-theme]');
        if (prevBtn && window.TBMonthlyTheme) {
          const preset = window.TBMonthlyTheme.previewMonth(prevBtn.dataset.previewTheme);
          if (preset) {
            showToast(`Vista previa activada: ${preset.monthName} (${preset.title}). Solo es temporal en esta pantalla.`, 'info');
          }
          renderMonthlyThemesTab();
          return;
        }
        const clearBtn = e.target.closest('[data-clear-theme-preview]');
        if (clearBtn && window.TBMonthlyTheme) {
          window.TBMonthlyTheme.clearPreview();
          renderMonthlyThemesTab();
          showToast('Se restauró la animación automática del mes actual.', 'success');
        }
      });
    }

    const clearThemeBannerBtn = document.getElementById('btn-ad-clear-theme-preview');
    if (clearThemeBannerBtn) {
      clearThemeBannerBtn.addEventListener('click', () => {
        if (!window.TBMonthlyTheme) return;
        window.TBMonthlyTheme.clearPreview();
        renderMonthlyThemesTab();
        showToast('Se restauró la animación automática del mes actual.', 'success');
      });
    }

    if (window.TBMonthlyTheme && typeof window.TBMonthlyTheme.subscribe === 'function') {
      window.TBMonthlyTheme.subscribe(() => {
        if (state.activeTab === 'temas') renderMonthlyThemesTab();
      });
    }

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (!Object.values(STORAGE_KEYS).includes(ev.key)) return;
      state.users = loadJson(STORAGE_KEYS.users, []);
      state.stations = loadJson(STORAGE_KEYS.stations, []);
      state.services = loadJson(STORAGE_KEYS.services, []);
      state.sales = loadJson(STORAGE_KEYS.sales, []);
      state.apartados = loadJson(STORAGE_KEYS.apartados, []);
      state.coupons = loadJson(STORAGE_KEYS.coupons, []);
      state.courses = loadJson(STORAGE_KEYS.courses, []);
      syncAddFormRoleFields();
      renderAll();
    });
  }

  function init() {
    if (window.TBPageState) {
      const draft = window.TBPageState.loadDraft('ad_ui', null);
      if (draft) {
        if (draft.activeTab && TAB_META[draft.activeTab]) state.activeTab = draft.activeTab;
        if (typeof draft.userSearch === 'string') state.userSearch = draft.userSearch;
      }
    }
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    addCoursesManager = createAssignedCoursesManager(
      document.getElementById('usr-assigned-course'),
      document.getElementById('btn-add-usr-course'),
      document.getElementById('usr-assigned-courses-chips'),
      []
    );
    addSignaturePad = createSignaturePadController(
      document.getElementById('usr-signature-pad'),
      document.getElementById('btn-clear-usr-signature'),
      '',
      document.getElementById('usr-signature-guide')
    );
    syncAddFormRoleFields();
    bindEvents();
    const roleSel = document.getElementById('usr-role');
    renderSectionsCheckboxes(
      document.getElementById('usr-sections-grid'),
      getDefaultSectionsForRole(roleSel && roleSel.value)
    );
    renderAll();
    if (window.TBPageState) window.TBPageState.restoreInputs();
    const pEl = document.getElementById('usr-password');
    const cEl = document.getElementById('usr-confirm-password');
    if (pEl && !pEl.value) pEl.value = DEFAULT_TEMP_PASSWORD;
    if (cEl && !cEl.value) cEl.value = DEFAULT_TEMP_PASSWORD;
    if (state.activeTab !== 'usuarios') switchTab(state.activeTab);
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
