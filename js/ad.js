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

      if (record.role !== 'Administrador') {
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

  const STORAGE_KEYS = {
    users: 'tb_users',
    stations: 'tb_pv_stations',
    services: 'tb_pv_services',
    sales: 'tb_pv_sales',
    apartados: 'tb_pv_apartados',
    coupons: 'tb_pv_coupons',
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
      subtitle: 'Historial de cupones generados al completar 10 visitas y su estado de canje.',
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
    userSearch: '',
  };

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

  function saveUsers() {
    localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(state.users));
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
  }

  function renderAll() {
    updateSidebarStats();
    renderUsersTable();
    renderOverviewTab();
    renderCouponsTab();
  }

  // =========================================================================
  // TAB 1: USUARIOS
  // =========================================================================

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
    const username = usernameInput.value.trim();
    const password = passInput.value;
    const confirmPassword = confirmInput.value;
    const role = roleSelect.value || 'Administrador';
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

    const now = new Date();
    state.users.unshift({
      id: generateId('usr'),
      name: name || username,
      username,
      passwordHash: hashCredential(password),
      role,
      greetingGender,
      performsServices,
      active: true,
      createdAt: now.toISOString(),
      createdDateKey: getLocalDateKey(now),
    });

    saveUsers();
    nameInput.value = '';
    usernameInput.value = '';
    passInput.value = '';
    confirmInput.value = '';
    greetingSelect.value = 'a';
    if (performsServicesCheck) performsServicesCheck.checked = false;
    renderAll();
    showToast(`Usuario "${username}" configurado correctamente.`, 'success');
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
            <th>Servicios</th>
            <th>Saludo</th>
            <th>Estado</th>
            <th>Creado</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map(
              (u) => `
                <tr>
                  <td><strong>${escapeHtml(u.username)}</strong></td>
                  <td>${escapeHtml(u.name || u.username)}</td>
                  <td><span class="badge badge-station">${escapeHtml(u.role)}</span></td>
                  <td>
                    <span class="badge ${u.performsServices ? 'badge-success' : 'badge-neutral'}">
                      ${u.performsServices ? 'Sí realiza' : 'No'}
                    </span>
                  </td>
                  <td><span class="badge badge-neutral">${u.greetingGender === 'o' ? 'o (Bienvenido)' : 'a (Bienvenida)'}</span></td>
                  <td>
                    <span class="badge ${u.active ? 'badge-success' : 'badge-danger'}">
                      ${u.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td class="tabular">${escapeHtml(u.createdDateKey || '—')}</td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-edit-user="${escapeHtml(u.id)}">Editar</button>
                    <button type="button" class="btn-edit-ghost" data-change-pass="${escapeHtml(u.id)}">Cambiar clave</button>
                    <button type="button" class="btn-edit-ghost" data-toggle-user="${escapeHtml(u.id)}">${u.active ? 'Desactivar' : 'Activar'}</button>
                    <button type="button" class="btn-danger-ghost" data-delete-user="${escapeHtml(u.id)}">Eliminar</button>
                  </td>
                </tr>
              `
            )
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

    openModal({
      title: `Editar Usuario · ${user.username}`,
      bodyHtml: `
        <div class="form-group">
          <label class="form-label" for="modal-edit-name">Nombre</label>
          <input type="text" class="form-control" id="modal-edit-name" value="${escapeHtml(user.name || user.username)}" autocomplete="off" />
        </div>
        <div class="form-group">
          <label class="form-label" for="modal-edit-username">Usuario</label>
          <input type="text" class="form-control" id="modal-edit-username" value="${escapeHtml(user.username)}" required autocomplete="off" />
        </div>
        <div class="form-group">
          <label class="form-label" for="modal-edit-role">Rol en el salón</label>
          <select class="form-control" id="modal-edit-role">
            <option value="Administrador" ${user.role === 'Administrador' ? 'selected' : ''}>Administrador</option>
            <option value="Recepción / Caja" ${user.role === 'Recepción / Caja' ? 'selected' : ''}>Recepción / Caja</option>
            <option value="Estilista" ${user.role === 'Estilista' ? 'selected' : ''}>Estilista</option>
          </select>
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
          <label class="form-label" for="modal-edit-active">Estado</label>
          <select class="form-control" id="modal-edit-active">
            <option value="true" ${user.active ? 'selected' : ''}>Activo</option>
            <option value="false" ${!user.active ? 'selected' : ''}>Inactivo</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="modal-edit-pass">Nueva contraseña (opcional)</label>
          <input type="password" class="form-control" id="modal-edit-pass" placeholder="Dejar vacío para conservar la actual" autocomplete="new-password" />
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
            const newUsername = document.getElementById('modal-edit-username').value.trim();
            const newRole = document.getElementById('modal-edit-role').value || 'Administrador';
            const newGreeting = document.getElementById('modal-edit-greeting').value === 'o' ? 'o' : 'a';
            const newPerformsServices = Boolean(document.getElementById('modal-edit-performs-services').checked);
            const newActive = document.getElementById('modal-edit-active').value === 'true';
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
            if (newPass && newPass.length < 4) {
              showToast('La nueva contraseña debe tener al menos 4 caracteres.', 'error');
              return;
            }

            user.name = newName || newUsername;
            user.username = newUsername;
            user.role = newRole;
            user.greetingGender = newGreeting;
            user.performsServices = newPerformsServices;
            user.active = newActive;
            if (newPass) {
              user.passwordHash = hashCredential(newPass);
            }

            saveUsers();

            try {
              const rawSess = sessionStorage.getItem('tb_active_user');
              if (rawSess) {
                const sess = JSON.parse(rawSess);
                if (sess && String(sess.username || '').toLowerCase() === String(prevUsername || '').toLowerCase()) {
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
            } catch (_) {}

            closeModal();
            renderAll();
            showToast(`Datos actualizados para "${user.username}".`, 'success');
          },
        },
      ],
    });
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
            saveUsers();
            closeModal();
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
          <p>Los cupones de Laminado de Cejas gratis se crean automáticamente cuando una clienta completa 10 visitas.</p>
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
            .map(
              (c) => `
                <tr>
                  <td><strong class="tabular">${escapeHtml(c.code)}</strong></td>
                  <td>${escapeHtml(c.clientName || '—')} (Visita #${c.visitNumber})</td>
                  <td class="tabular">${escapeHtml(c.createdDateKey || '—')}</td>
                  <td>${escapeHtml(c.reward || 'Laminado de cejas gratis')}</td>
                  <td>
                    ${
                      c.used
                        ? `<span style="color:var(--danger); font-weight:600;">Usado el día: ${escapeHtml(c.usedDateKey || '—')} por la clienta: ${escapeHtml(c.usedByName || '—')}</span>`
                        : '<span class="badge badge-success">Disponible</span>'
                    }
                  </td>
                </tr>
              `
            )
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
      sessionStorage.removeItem('tb_active_user');
      window.location.replace('index.html');
    });

    document.getElementById('form-add-user').addEventListener('submit', handleAddUser);

    document.getElementById('btn-toggle-usr-pass').addEventListener('click', () => {
      const p = document.getElementById('usr-password');
      p.type = p.type === 'password' ? 'text' : 'password';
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

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (!Object.values(STORAGE_KEYS).includes(ev.key)) return;
      state.users = loadJson(STORAGE_KEYS.users, []);
      state.stations = loadJson(STORAGE_KEYS.stations, []);
      state.services = loadJson(STORAGE_KEYS.services, []);
      state.sales = loadJson(STORAGE_KEYS.sales, []);
      state.apartados = loadJson(STORAGE_KEYS.apartados, []);
      state.coupons = loadJson(STORAGE_KEYS.coupons, []);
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
    bindEvents();
    renderAll();
    if (window.TBPageState) window.TBPageState.restoreInputs();
    if (state.activeTab !== 'usuarios') switchTab(state.activeTab);
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
