(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  function getActiveSessionUser() {
    try {
      const rawSession = sessionStorage.getItem('tb_active_user');
      if (!rawSession) return null;
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.username) return null;

      const usersRaw = localStorage.getItem('tb_users');
      const users = usersRaw ? JSON.parse(usersRaw) : [];
      if (Array.isArray(users) && users.length > 0) {
        const record = users.find((u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase());
        if (!record || !record.active) return null;
        return {
          username: record.username,
          name: record.name || record.username,
          role: record.role,
          greetingGender: record.greetingGender === 'o' ? 'o' : 'a',
        };
      }
      return parsed;
    } catch {
      return null;
    }
  }

  const activeUser = getActiveSessionUser();
  if (!activeUser) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  function showToast(message, type = 'info', duration = 3800) {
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

  function updateClock() {
    const now = new Date();
    document.getElementById('menu-clock-date').textContent = now.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    document.getElementById('menu-clock-time').textContent = now.toLocaleTimeString('es-MX', {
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
    const minDisplayMs = 750;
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

  function renderUserContext() {
    const displayName = activeUser.name || activeUser.username;
    const greetingWord = activeUser.greetingGender === 'o' ? 'Bienvenido' : 'Bienvenida';
    document.getElementById('menu-user-avatar').textContent = displayName.charAt(0).toUpperCase();
    document.getElementById('menu-user-name').textContent = displayName;
    document.getElementById('menu-user-role').textContent = activeUser.role || 'Usuario';
    document.getElementById('menu-greeting').textContent = `${greetingWord}, ${displayName}`;

    const isAdmin = activeUser.role === 'Administrador';
    const adminCard = document.getElementById('card-admin');
    const adminCardd = document.getElementById('card-dashboard');

    
    const adminBadge = document.getElementById('badge-admin-access');
    const adminFooter = document.getElementById('footer-admin-label');

    if (!isAdmin) {
      adminCard.classList.add('locked');
      adminCardd.classList.add('locked');
      adminBadge.className = 'badge badge-danger';
      adminBadge.textContent = 'Restringido';
      adminFooter.textContent = 'Requiere rol Administrador';
      adminCard.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('No tienes autorizacion nivel 5 para acceder.', 'error', 4000);
      });
       adminCardd.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('No tienes autorizacion nivel 5 para acceder..', 'error', 4000);
      });
    } else {
      adminBadge.className = 'badge badge-success';
      adminBadge.textContent = 'Autorizado';
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function getCurrentMonthBounds(now = new Date()) {
    const year = now.getFullYear();
    const monthIdx = now.getMonth();
    const monthStr = String(monthIdx + 1).padStart(2, '0');
    const lastDayNum = new Date(year, monthIdx + 1, 0).getDate();
    const startKey = `${year}-${monthStr}-01`;
    const endKey = `${year}-${monthStr}-${String(lastDayNum).padStart(2, '0')}`;
    const monthName = now.toLocaleDateString('es-MX', { month: 'long' });
    return { year, monthStr, lastDayNum, startKey, endKey, monthName };
  }

  function renderMonthlyServiceCounters() {
    const badgeEl = document.getElementById('menu-svc-period-badge');
    const subEl = document.getElementById('menu-svc-period-sub');
    const listEl = document.getElementById('menu-svc-counter-list');
    const totalEl = document.getElementById('menu-svc-total-badge');
    if (!badgeEl || !listEl || !totalEl) return;

    const bounds = getCurrentMonthBounds(new Date());
    badgeEl.textContent = `01 al ${bounds.lastDayNum} ${bounds.monthName}`;
    if (subEl) {
      subEl.textContent = `Periodo mensual (${bounds.startKey} al ${bounds.endKey})`;
    }

    let users = [];
    let sales = [];
    try {
      const rawU = localStorage.getItem('tb_users');
      users = rawU ? JSON.parse(rawU) : [];
    } catch {
      users = [];
    }
    try {
      const rawS = localStorage.getItem('tb_pv_sales');
      sales = rawS ? JSON.parse(rawS) : [];
    } catch {
      sales = [];
    }

    const performers = (Array.isArray(users) ? users : []).filter(
      (u) => u && u.active && u.performsServices === true
    );

    if (performers.length === 0) {
      totalEl.textContent = '0 servicios';
      listEl.innerHTML = `
        <div class="service-counter-empty">
          No hay usuarias marcadas con <strong>"Realiza servicios de salón"</strong> en Administración (<strong>ad.html</strong>).
        </div>
      `;
      return;
    }

    const counts = new Map();
    performers.forEach((u) => {
      counts.set(u.id, {
        id: u.id,
        username: String(u.username || '').toLowerCase(),
        displayName: u.name || u.username,
        count: 0,
      });
    });

    const addCount = (userId, username, qty) => {
      const inc = Math.max(1, Number(qty || 1));
      if (userId && counts.has(userId)) {
        counts.get(userId).count += inc;
        return;
      }
      if (username) {
        const target = [...counts.values()].find((c) => c.username === String(username).toLowerCase());
        if (target) target.count += inc;
      }
    };

    (Array.isArray(sales) ? sales : []).forEach((sale) => {
      const dk = String(sale && sale.dateKey ? sale.dateKey : '');
      if (dk < bounds.startKey || dk > bounds.endKey) return;

      (sale.items || []).forEach((item) => {
        if (item.performedByUserId || item.performedByUsername) {
          addCount(item.performedByUserId, item.performedByUsername, item.qty);
        }
      });

      if (sale.redeemedCouponCode && (sale.couponPerformedByUserId || sale.couponPerformedByUsername)) {
        addCount(sale.couponPerformedByUserId, sale.couponPerformedByUsername, 1);
      }
    });

    const rows = [...counts.values()].sort(
      (a, b) => b.count - a.count || a.displayName.localeCompare(b.displayName, 'es')
    );
    const totalServices = rows.reduce((sum, r) => sum + r.count, 0);

    totalEl.textContent = `${totalServices} ${totalServices === 1 ? 'servicio' : 'servicios'}`;
    listEl.innerHTML = rows
      .map(
        (row) => `
          <div class="service-counter-row">
            <div class="service-counter-person">
              <span class="service-counter-avatar">${escapeHtml(row.displayName.charAt(0))}</span>
              <span class="service-counter-name" title="${escapeHtml(row.displayName)}">${escapeHtml(row.displayName)}</span>
            </div>
            <span class="badge ${row.count > 0 ? 'badge-station' : 'badge-neutral'} tabular">
              ${row.count} ${row.count === 1 ? 'servicio' : 'servicios'}
            </span>
          </div>
        `
      )
      .join('');
  }

  function formatMoney(val) {
    return (Number(val) || 0).toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function renderDailySummaryInMenu() {
    // Resumen completo vive ahora en resdia.html (#card-resdia)
  }

  document.getElementById('btn-menu-logout').addEventListener('click', () => {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
  });

  if (new URLSearchParams(window.location.search).get('denied') === 'admin') {
    showToast('Acceso denegado: solo el rol Administrador puede ingresar a ad.html.', 'error', 4500);
  }

  window.addEventListener('storage', (ev) => {
    if (ev.key === 'tb_pv_sales' || ev.key === 'tb_users') {
      renderMonthlyServiceCounters();
    }
    if (
      ev.key === 'tb_pv_sales' ||
      ev.key === 'tb_pv_apartados' ||
      ev.key === 'tb_aca_students' ||
      ev.key === 'tb_egresos'
    ) {
      renderDailySummaryInMenu();
    }
  });

  renderUserContext();
  renderDailySummaryInMenu();
  renderMonthlyServiceCounters();
  updateClock();
  setInterval(updateClock, 1000);
  setupPageLoader();
})();
