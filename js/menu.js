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

    const hasAccess = (secKey) => {
      if (window.TBSessionManager && typeof window.TBSessionManager.hasSectionAccess === 'function') {
        return window.TBSessionManager.hasSectionAccess(secKey);
      }
      if (secKey === 'ad' || secKey === 'dashboard') {
        return activeUser.role === 'Administrador';
      }
      return true;
    };

    const cardMap = [
      { elId: 'card-pv', section: 'pv', label: 'Punto de Venta' },
      { elId: 'btn-menu-retoques-more', section: 'retoque', label: 'Seguimiento de Retoques', containerId: 'card-retoques' },
      { elId: 'card-checador', section: 'checador', label: 'Checador' },
      { elId: 'card-academia', section: 'academia', label: 'Gestión de Academia' },
      { elId: 'card-egresos', section: 'egresos', label: 'Egresos' },
      { elId: 'card-resdia', section: 'resdia', label: 'Resumen del Día' },
      { elId: 'card-depositos', section: 'depositos', label: 'Registrar Depósito' },
      { elId: 'card-auditoria', section: 'auditoria', label: 'Auditoría de Caja' },
      { elId: 'card-dashboard', section: 'dashboard', label: 'Dashboard' },
      { elId: 'card-admin', section: 'ad', label: 'Administración' },
      { elId: 'card-manual', section: 'manual', label: 'Manual de Usuario' },
    ];

    cardMap.forEach((cfg) => {
      const targetEl = document.getElementById(cfg.elId);
      const cardEl = cfg.containerId ? document.getElementById(cfg.containerId) : targetEl;
      if (!targetEl || !cardEl) return;

      const allowed = hasAccess(cfg.section);
      if (!allowed) {
        cardEl.classList.add('locked');
        targetEl.addEventListener('click', (e) => {
          e.preventDefault();
          showToast(`No tienes permiso en tu política de seguridad para entrar a ${cfg.label}.`, 'error', 4000);
        });
      }
    });

    const adminBadge = document.getElementById('badge-admin-access');
    const adminFooter = document.getElementById('footer-admin-label');
    const adminAllowed = hasAccess('ad');
    if (adminBadge) {
      adminBadge.className = adminAllowed ? 'badge badge-success' : 'badge badge-danger';
      adminBadge.textContent = adminAllowed ? 'Autorizado' : 'Restringido';
    }
    if (adminFooter && !adminAllowed) {
      adminFooter.textContent = 'Sin permiso de acceso';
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

  function addDaysToDateKey(dateKey, days) {
    const base = dateKey ? new Date(`${dateKey}T12:00:00`) : new Date();
    base.setDate(base.getDate() + Number(days || 0));
    return getLocalDateKey(base);
  }

  function diffDaysBetweenKeys(fromKey, toKey) {
    const a = new Date(`${fromKey}T12:00:00`);
    const b = new Date(`${toKey}T12:00:00`);
    return Math.round((b - a) / 86400000);
  }

  function formatShortDateEs(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return '—';
    const d = new Date(`${dateKey}T12:00:00`);
    return d.toLocaleDateString('es-MX', { weekday: 'short', day: '2-digit', month: 'short' });
  }

  function renderRetoquesPreview() {
    const listEl = document.getElementById('menu-retoques-list');
    const badgeEl = document.getElementById('menu-retoques-count-badge');
    if (!listEl || !badgeEl) return;

    let retoques = [];
    try {
      const raw = localStorage.getItem('tb_retoques');
      const parsed = raw ? JSON.parse(raw) : [];
      retoques = Array.isArray(parsed) ? parsed : [];
    } catch {
      retoques = [];
    }

    const todayKey = getLocalDateKey(new Date());
    const windowEndKey = addDaysToDateKey(todayKey, 4);

    // Pendientes vencidos (ayer hacia atrás) o dentro de los próximos 4 días primero
    const allPending = retoques
      .filter((r) => r && r.status === 'pending' && r.retoqueDateKey)
      .sort((a, b) => String(a.retoqueDateKey).localeCompare(String(b.retoqueDateKey)));

    const priorityList = allPending.filter((r) => r.retoqueDateKey <= windowEndKey);
    const overdueCount = allPending.filter((r) => r.retoqueDateKey < todayKey).length;
    const dueCount = priorityList.length;

    const displayList = priorityList.slice(0, 3);

    if (overdueCount > 0) {
      badgeEl.className = 'badge badge-danger tabular';
      badgeEl.textContent = `${dueCount} por contactar · ${overdueCount} vencido${overdueCount === 1 ? '' : 's'}`;
    } else if (dueCount > 0) {
      badgeEl.className = 'badge badge-station tabular';
      badgeEl.textContent = `${dueCount} próximo${dueCount === 1 ? '' : 's'} (4 días)`;
    } else if (allPending.length > 0) {
      badgeEl.className = 'badge badge-neutral tabular';
      badgeEl.textContent = `${allPending.length} más adelante`;
    } else {
      badgeEl.className = 'badge badge-neutral tabular';
      badgeEl.textContent = '0 pendientes';
    }

    if (displayList.length === 0) {
      listEl.innerHTML = allPending.length > 0
        ? `
          <div class="retoques-empty-box">
            Sin retoques vencidos ni en los próximos 4 días. Tienes <strong>${allPending.length}</strong> clienta(s) programada(s) para después; toca <strong>Ver más</strong> para consultarlas.
          </div>
        `
        : `
          <div class="retoques-empty-box">
            No hay clientas pendientes de retoque por ahora. Cuando marques "Sí" en el Paso 3 del Punto de Venta, aparecerán aquí automáticamente.
          </div>
        `;
      return;
    }

    listEl.innerHTML = displayList
      .map((r) => {
        const diff = diffDaysBetweenKeys(todayKey, r.retoqueDateKey);
        let itemClass = 'retoque-mini-item';
        let statusBadge = '';
        if (diff < 0) {
          itemClass += ' overdue';
          const lateDays = Math.abs(diff);
          statusBadge = `<span class="badge badge-danger">Vencido hace ${lateDays}d</span>`;
        } else if (diff === 0) {
          itemClass += ' today';
          statusBadge = `<span class="badge badge-station">Toca hoy</span>`;
        } else if (diff === 1) {
          statusBadge = `<span class="badge badge-success">Mañana</span>`;
        } else {
          statusBadge = `<span class="badge badge-neutral">En ${diff} días</span>`;
        }

        return `
          <article class="${itemClass}">
            <div class="retoque-mini-top">
              <strong class="retoque-mini-name">${escapeHtml(r.clientName || 'Clienta')}</strong>
              ${statusBadge}
            </div>
            <div class="retoque-mini-service" title="${escapeHtml(r.servicesText || '')}">
              ${escapeHtml(r.servicesText || 'Servicio de salón')}
            </div>
            <div class="retoque-mini-foot">
              <span class="tabular">📅 ${escapeHtml(formatShortDateEs(r.retoqueDateKey))}</span>
              <span class="tabular">${escapeHtml(r.whatsapp || 'Sin teléfono')}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderDailySummaryInMenu() {
    // Resumen completo vive ahora en resdia.html (#card-resdia)
  }

  function formatMenuMoney(val) {
    const num = Number(val) || 0;
    const sign = num < 0 ? '-' : '';
    return `${sign}$${Math.abs(num).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function renderDepositAndAuditWidgets(showModalOnLogin) {
    const Ledger = window.TBCashLedger;
    if (!Ledger) return;

    const ctx = Ledger.getPendingDepositContext();
    const depBadge = document.getElementById('menu-deposit-status-badge');
    const depSub = document.getElementById('menu-deposit-subtitle');
    if (depBadge) {
      if (ctx.expectedAvailable > 0) {
        depBadge.className = 'badge badge-station tabular';
        depBadge.textContent = `Esperado: ${formatMenuMoney(ctx.expectedAvailable)}`;
      } else {
        depBadge.className = 'badge badge-neutral tabular';
        depBadge.textContent = 'Fondo $0.00';
      }
    }
    if (depSub && Math.abs(ctx.pendingShortage) >= 0.01) {
      depSub.textContent = `Santander 5579 0870 2191 0739 · Esperado incluye faltante contemplado de ${formatMenuMoney(ctx.pendingShortage)}.`;
    }

    const audits = Ledger.readCashAudits();
    const pendingAudits = audits.filter((a) => a.status !== 'resolved');
    const audBadge = document.getElementById('menu-audit-badge');
    if (audBadge) {
      if (pendingAudits.length > 0) {
        audBadge.className = 'badge badge-danger tabular';
        audBadge.textContent = `${pendingAudits.length} pendiente${pendingAudits.length > 1 ? 's' : ''}`;
      } else {
        audBadge.className = 'badge badge-success';
        audBadge.textContent = 'Sin pendientes';
      }
    }

    const isPriv = activeUser.role === 'Administrador' || activeUser.role === 'Gerente';
    const modal = document.getElementById('menu-audit-alert-modal');
    if (!modal || !isPriv || pendingAudits.length === 0) return;

    const latest = pendingAudits[0];
    const dismissKey = `tb_audit_alert_dismissed_${pendingAudits.length}_${latest.id}`;
    if (showModalOnLogin && sessionStorage.getItem(dismissKey) === '1') return;
    if (!showModalOnLogin) return;

    const descEl = document.getElementById('menu-audit-modal-desc');
    const sumEl = document.getElementById('menu-audit-modal-summary');
    if (descEl) {
      descEl.textContent = `Hay ${pendingAudits.length} reporte(s) de auditoría pendiente(s). La caja abrió normalmente, pero debes validar los registros del sistema para identificar el problema.`;
    }
    if (sumEl) {
      const diff = Number(latest.discrepancy || 0);
      const diffTxt = diff < 0
        ? `Faltante de ${formatMenuMoney(Math.abs(diff))}`
        : `Sobrante de ${formatMenuMoney(diff)}`;
      sumEl.innerHTML = `
        <div><strong>Último descuadre (${escapeHtml(latest.dateKey || '—')}):</strong> ${escapeHtml(diffTxt)}</div>
        <div><strong>Abrió caja:</strong> ${escapeHtml(latest.openedByName || '—')} (${escapeHtml(latest.openedByRole || '')})</div>
        <div><strong>Esperado:</strong> ${formatMenuMoney(latest.expectedAmount)} · <strong>Reportado:</strong> ${formatMenuMoney(latest.reportedAmount)}</div>
      `;
    }
    modal.style.display = 'flex';
    const laterBtn = document.getElementById('btn-menu-audit-later');
    if (laterBtn) {
      laterBtn.onclick = () => {
        sessionStorage.setItem(dismissKey, '1');
        modal.style.display = 'none';
      };
    }
  }

  document.getElementById('btn-menu-logout').addEventListener('click', () => {
    if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
    else {
      sessionStorage.removeItem('tb_active_user');
      window.location.replace('index.html');
    }
  });

  const deniedParam = new URLSearchParams(window.location.search).get('denied');
  if (deniedParam === 'admin' || deniedParam === 'section') {
    showToast('Acceso denegado: tu política de seguridad no tiene permiso para esa sección.', 'error', 4500);
  }

  window.addEventListener('storage', (ev) => {
    if (ev.key === 'tb_pv_sales' || ev.key === 'tb_users') {
      renderMonthlyServiceCounters();
    }
    if (ev.key === 'tb_retoques') {
      renderRetoquesPreview();
    }
    if (
      ev.key === 'tb_cash_ledger' ||
      ev.key === 'tb_cash_deposits' ||
      ev.key === 'tb_cash_audits' ||
      ev.key === 'tb_pv_cash_register' ||
      ev.key === 'tb_pv_cash_history'
    ) {
      renderDepositAndAuditWidgets(false);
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
  renderRetoquesPreview();
  renderDailySummaryInMenu();
  renderDepositAndAuditWidgets(true);
  renderMonthlyServiceCounters();
  updateClock();
  setInterval(updateClock, 1000);
  setupPageLoader();
})();
