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
      { elId: 'card-apartados', section: 'pv', label: 'Apartados y Citas' },
      { elId: 'card-ventas-dia', section: 'pv', label: 'Ventas del Día' },
      { elId: 'card-cotizacion', section: 'cotizacion', label: 'Cotizaciones' },
      { elId: 'card-productos', section: 'prod', label: 'Productos (POS Independiente)' },
      { elId: 'card-tdl', section: 'tdl', label: 'Tarjetas Digitales de Regalo' },
      { elId: 'btn-menu-retoques-more', section: 'retoque', label: 'Seguimiento de Retoques', containerId: 'card-retoques' },
      { elId: 'card-checador', section: 'checador', label: 'Checador' },
      { elId: 'card-academia', section: 'academia', label: 'Gestión de Academia' },
      { elId: 'card-resdia', section: 'resdia', label: 'Resumen del Día' },
      { elId: 'card-resgen', section: 'resgen', label: 'Resumen General' },
      { elId: 'card-depositos', section: 'depositos', label: 'Registrar Depósito' },
      { elId: 'card-entregar', section: 'entregar', label: 'Entregar Dinero' },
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
        cardEl.style.display = 'none';
        cardEl.hidden = true;
        cardEl.setAttribute('aria-hidden', 'true');
        targetEl.addEventListener('click', (e) => {
          e.preventDefault();
          showToast(`No tienes permiso en tu política de seguridad para entrar a ${cfg.label}.`, 'error', 4000);
        });
      } else {
        cardEl.classList.remove('locked');
        cardEl.style.display = '';
        cardEl.hidden = false;
        cardEl.removeAttribute('aria-hidden');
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
          <div class="retoques-empty-box" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
            <span>Sin retoques vencidos ni en los próximos 4 días. Tienes <strong>${allPending.length}</strong> clienta(s) programada(s) para después; toca <strong>Ver más</strong> para consultarlas.</span>
            <a href="retoque.html" class="btn btn-primary btn-sm" id="btn-menu-retoques-more" style="text-decoration:none;">Ver más</a>
          </div>
        `
        : `
          <div class="retoques-empty-box">
            No hay clientas pendientes de retoque por ahora. Cuando marques "Sí" en el Paso 3 del Punto de Venta, aparecerán aquí automáticamente.
          </div>
        `;
      return;
    }

    const cardsHtml = displayList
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

    const footerMoreHtml = allPending.length > 0
      ? `
        <div style="grid-column: 1 / -1; display:flex; justify-content:flex-end; margin-top:4px;">
          <a href="retoque.html" class="btn btn-secondary btn-sm" id="btn-menu-retoques-more" style="text-decoration:none;">Ver más</a>
        </div>
      `
      : '';

    listEl.innerHTML = cardsHtml + footerMoreHtml;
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
    const folioPill = document.getElementById('menu-deposit-folio-pill');
    if (folioPill) {
      const rawExpected = Math.max(0, Number(ctx.expectedAvailable) || 0);
      const rounded = Ledger.roundMoney(rawExpected);
      const numericStr = Math.abs(rounded - Math.round(rounded)) < 0.001
        ? String(Math.round(rounded))
        : rounded.toFixed(2);
      folioPill.textContent = `Folio:${numericStr}-TBSA`;
    }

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
    if (depSub) {
      if (Math.abs(ctx.pendingShortage) >= 0.01) {
        depSub.textContent = `Santander 5579 0870 2191 0739 · Esperado incluye faltante contemplado de ${formatMenuMoney(ctx.pendingShortage)}.`;
      } else {
        depSub.textContent = 'Registra depósitos de efectivo a tarjeta Santander y consulta el histórico con comprobante.';
      }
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

  function renderGiftCardsMenuBadge() {
    const badgeEl = document.getElementById('menu-tdl-badge');
    if (!badgeEl) return;
    try {
      const raw = localStorage.getItem('tb_gift_cards');
      const cards = raw ? JSON.parse(raw) : [];
      const activeCount = Array.isArray(cards) ? cards.filter((c) => c && Number(c.balance || 0) > 0).length : 0;
      if (activeCount > 0) {
        badgeEl.className = 'badge badge-success tabular';
        badgeEl.textContent = `${activeCount} activa${activeCount === 1 ? '' : 's'}`;
      } else {
        badgeEl.className = 'badge badge-station';
        badgeEl.textContent = 'Regalo Digital';
      }
    } catch {
      badgeEl.textContent = 'Regalo Digital';
    }
  }

  function renderApartadosMenuBadge() {
    const badgeEl = document.getElementById('menu-apartados-badge');
    if (!badgeEl) return;
    try {
      const raw = localStorage.getItem('tb_pv_apartados');
      const list = raw ? JSON.parse(raw) : [];
      const activeCount = Array.isArray(list) ? list.filter((a) => a && a.status !== 'completed').length : 0;
      if (activeCount > 0) {
        badgeEl.className = 'badge badge-success tabular';
        badgeEl.textContent = `${activeCount} activo${activeCount === 1 ? '' : 's'}`;
      } else {
        badgeEl.className = 'badge badge-station';
        badgeEl.textContent = 'Uso Diario';
      }
    } catch {
      badgeEl.textContent = 'Uso Diario';
    }
  }

  function renderCotizacionesMenuBadge() {
    const badgeEl = document.getElementById('menu-cotizacion-badge');
    if (!badgeEl) return;
    try {
      const raw = localStorage.getItem('tb_quotes');
      const list = raw ? JSON.parse(raw) : [];
      const count = Array.isArray(list) ? list.length : 0;
      badgeEl.className = 'badge badge-success tabular';
      badgeEl.textContent = count > 0 ? `${count} guardada${count === 1 ? '' : 's'}` : 'Precio Libre';
    } catch {
      badgeEl.textContent = 'Precio Libre';
    }
  }

  function renderEntregarMenuWidget() {
    const badgeEl = document.getElementById('menu-entregar-badge');
    const subEl = document.getElementById('menu-entregar-subtitle');
    if (!badgeEl) return;
    const Ledger = window.TBCashLedger;
    if (!Ledger || typeof Ledger.computeSalonTotalBalance !== 'function') return;
    const bal = Ledger.computeSalonTotalBalance();
    badgeEl.className = bal.totalDisponible < 0 ? 'badge badge-danger tabular' : 'badge badge-station tabular';
    badgeEl.textContent = `Total: ${formatMenuMoney(bal.totalDisponible)}`;
    if (subEl) {
      subEl.textContent = `Dinero 100% salón (sin productos): ${formatMenuMoney(bal.totalDisponible)}. Registra entregas con monto y concepto.`;
    }
  }

  function renderProductsMenuWidget() {
    const badgeEl = document.getElementById('menu-prod-badge');
    const subEl = document.getElementById('menu-prod-subtitle');
    if (!badgeEl) return;

    const SM = window.TBSessionManager;
    const block = SM && typeof SM.checkLogoutCashBlockers === 'function'
      ? SM.checkLogoutCashBlockers()
      : null;

    let items = [];
    try {
      const raw = localStorage.getItem('tb_prod_items');
      items = raw ? JSON.parse(raw) : [];
    } catch {
      items = [];
    }
    const activeItems = Array.isArray(items) ? items.filter((p) => p && p.active !== false) : [];
    const lowStockCount = activeItems.filter((p) => Number(p.stock) <= Number(p.minStock || 0)).length;

    if (block && block.hasProdIncomePending) {
      badgeEl.className = 'badge badge-danger tabular';
      badgeEl.textContent = `Corte pendiente: ${formatMenuMoney(block.unclosedSalesTotal)}`;
    } else if (lowStockCount > 0) {
      badgeEl.className = 'badge badge-station tabular';
      badgeEl.textContent = `${lowStockCount} stock bajo`;
    } else {
      badgeEl.className = 'badge badge-success';
      badgeEl.textContent = `${activeItems.length} productos`;
    }

    if (subEl && lowStockCount > 0) {
      subEl.textContent = `POS independiente · ${lowStockCount} producto(s) en stock bajo o agotados.`;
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
      ev.key === 'tb_pv_cash_history' ||
      ev.key === 'tb_pv_sales' ||
      ev.key === 'tb_pv_apartados' ||
      ev.key === 'tb_egresos'
    ) {
      renderDepositAndAuditWidgets(false);
    }
    if (
      ev.key === 'tb_calendar_events' ||
      ev.key === 'tb_pv_apartados' ||
      ev.key === 'tb_apartados_weekly_transfers' ||
      ev.key === 'tb_prod_cash_moves'
    ) {
      renderWeeklyApartadosTransferAlert();
    }
    if (ev.key === 'tb_gift_cards') {
      renderGiftCardsMenuBadge();
    }
    if (ev.key === 'tb_pv_apartados') {
      renderApartadosMenuBadge();
    }
    if (ev.key === 'tb_quotes') {
      renderCotizacionesMenuBadge();
    }
    if (ev.key && ev.key.startsWith('tb_prod_')) {
      renderProductsMenuWidget();
    }
    if (
      ev.key === 'tb_pv_sales' ||
      ev.key === 'tb_pv_apartados' ||
      ev.key === 'tb_aca_students' ||
      ev.key === 'tb_egresos'
    ) {
      renderDailySummaryInMenu();
      renderEntregarMenuWidget();
    }
    if (ev.key === 'tb_salon_entregas') {
      renderEntregarMenuWidget();
    }
  });

  let priceAuthState = { pendingCodes: [], usedNotices: [] };
  let priceAuthTimerId = null;

  function formatCountdownSeconds(msLeft) {
    const secs = Math.max(0, Math.ceil(msLeft / 1000));
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function renderPriceAuthBanners() {
    const container = document.getElementById('menu-price-auth-container');
    if (!container) return;

    const isPriv = activeUser.role === 'Administrador' || activeUser.role === 'Gerente';
    if (!isPriv) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    const nowMs = Date.now();
    const activePending = (priceAuthState.pendingCodes || []).filter((c) => c && (c.status === 'pending' || !c.status) && Number(c.expiresAtMs || 0) > nowMs);
    const activeNotices = (priceAuthState.usedNotices || []).filter((n) => n && n.status === 'used');

    if (activePending.length === 0 && activeNotices.length === 0) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    const pendingHtml = activePending
      .map((item) => {
        const leftMs = Number(item.expiresAtMs || 0) - nowMs;
        return `
          <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; padding:16px 20px; border-radius:16px; background:linear-gradient(135deg,#1d1624 0%,#2d1e29 100%); border:1.5px solid rgba(244,211,139,0.55); box-shadow:0 12px 28px rgba(18,12,22,0.22); color:#f8f4ed;">
            <div style="display:flex; flex-direction:column; gap:4px; min-width:220px; flex:1;">
              <div style="display:inline-flex; align-items:center; gap:8px;">
                <span style="padding:3px 10px; border-radius:999px; background:rgba(244,211,139,0.18); border:1px solid rgba(244,211,139,0.45); color:#f4d38b; font-size:11px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase;">🔔 Solicitud de Cambio de Precio</span>
                <span class="tabular" data-price-countdown="${escapeHtml(item.id)}" style="font-size:12px; font-weight:700; color:#fde68a;">Vigencia: ${formatCountdownSeconds(leftMs)}</span>
              </div>
              <div style="font-size:14.5px; font-weight:700; color:#ffffff;">
                ${escapeHtml(item.requestedByName || item.requestedByUsername || 'Trabajador')} solicita autorización para modificar precio (${escapeHtml(item.targetLabel || 'Ticket / Apartado')})
              </div>
              <div style="font-size:12.5px; color:rgba(248,244,237,0.82);">
                Presiona <strong>Aceptar</strong> para validar en su equipo en tiempo real y permitirle cambiar el precio de inmediato.
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <button type="button" data-reject-price-req="${escapeHtml(item.id)}" style="padding:10px 14px; border-radius:10px; background:rgba(220,38,38,0.18); border:1px solid rgba(248,113,113,0.5); color:#fecaca; font-size:13px; font-weight:700; cursor:pointer;">
                Rechazar
              </button>
              <button type="button" data-approve-price-req="${escapeHtml(item.id)}" style="padding:10px 18px; border-radius:10px; border:none; background:linear-gradient(135deg,#22c55e,#16a34a); color:#ffffff; font-size:13.5px; font-weight:800; cursor:pointer; box-shadow:0 6px 14px rgba(34,197,94,0.32);">
                ✓ Aceptar cambio de precio
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const noticesHtml = activeNotices
      .map((notice) => `
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; padding:14px 20px; border-radius:16px; background:linear-gradient(135deg,#0f2a1d 0%,#153827 100%); border:1.5px solid rgba(134,239,172,0.55); box-shadow:0 10px 24px rgba(10,30,18,0.18); color:#ecfdf5;">
          <div style="display:flex; flex-direction:column; gap:3px;">
            <span style="font-size:11.5px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; color:#86efac;">✓ Clave usada correctamente</span>
            <strong style="font-size:14.5px; color:#ffffff;">
              ${escapeHtml(notice.requestedByName || notice.requestedByUsername || 'Trabajador')} utilizó la clave correctamente para modificar precio (${escapeHtml(notice.targetLabel || 'Ticket / Apartado')}).
            </strong>
          </div>
          <button type="button" data-ack-price-notice="${escapeHtml(notice.id)}" style="padding:9px 18px; border-radius:10px; border:none; background:#22c55e; color:#052e16; font-size:13px; font-weight:800; cursor:pointer;">
            Aceptar
          </button>
        </div>
      `)
      .join('');

    container.style.display = 'flex';
    container.innerHTML = pendingHtml + noticesHtml;
  }

  function initPriceAuthBannerWatcher() {
    const isPriv = activeUser.role === 'Administrador' || activeUser.role === 'Gerente';
    const container = document.getElementById('menu-price-auth-container');
    if (!isPriv || !container) return;

    container.addEventListener('click', async (e) => {
      const approveBtn = e.target.closest('[data-approve-price-req]');
      if (approveBtn) {
        const reqId = approveBtn.dataset.approvePriceReq;
        approveBtn.disabled = true;
        approveBtn.textContent = 'Autorizando...';
        const res = window.TBFirebaseSync && typeof window.TBFirebaseSync.approvePriceAuthRequest === 'function'
          ? await window.TBFirebaseSync.approvePriceAuthRequest(reqId, activeUser)
          : { ok: false, error: 'Firebase Sync no disponible.' };
        if (res && res.ok) {
          priceAuthState.pendingCodes = (priceAuthState.pendingCodes || []).filter((c) => String(c.id) !== String(reqId));
          renderPriceAuthBanners();
          showToast('✓ Cambio de precio autorizado en tiempo real.', 'success');
        } else {
          approveBtn.disabled = false;
          approveBtn.textContent = '✓ Aceptar cambio de precio';
          showToast((res && res.error) || 'No se pudo autorizar.', 'error');
        }
        return;
      }

      const rejectBtn = e.target.closest('[data-reject-price-req]');
      if (rejectBtn) {
        const reqId = rejectBtn.dataset.rejectPriceReq;
        rejectBtn.disabled = true;
        if (window.TBFirebaseSync && typeof window.TBFirebaseSync.rejectPriceAuthRequest === 'function') {
          await window.TBFirebaseSync.rejectPriceAuthRequest(reqId, activeUser);
        }
        priceAuthState.pendingCodes = (priceAuthState.pendingCodes || []).filter((c) => String(c.id) !== String(reqId));
        renderPriceAuthBanners();
        showToast('Solicitud de cambio de precio rechazada.', 'info');
        return;
      }

      const copyBtn = e.target.closest('[data-copy-price-code]');
      if (copyBtn) {
        const code = copyBtn.dataset.copyPriceCode || '';
        try {
          await navigator.clipboard.writeText(code);
          showToast(`Clave ${code} copiada al portapapeles.`, 'success');
        } catch {
          showToast(`Clave de autorización: ${code}`, 'info');
        }
        return;
      }

      const ackBtn = e.target.closest('[data-ack-price-notice]');
      if (ackBtn) {
        const nid = ackBtn.dataset.ackPriceNotice;
        ackBtn.disabled = true;
        ackBtn.textContent = 'Cerrando...';
        priceAuthState.usedNotices = (priceAuthState.usedNotices || []).filter((n) => String(n.id) !== String(nid));
        renderPriceAuthBanners();
        if (window.TBFirebaseSync && typeof window.TBFirebaseSync.acknowledgePriceAuthNotice === 'function') {
          await window.TBFirebaseSync.acknowledgePriceAuthNotice(nid);
        }
      }
    });

    if (window.TBFirebaseSync && typeof window.TBFirebaseSync.watchPriceAuthRequests === 'function') {
      window.TBFirebaseSync.watchPriceAuthRequests((nextState) => {
        priceAuthState = nextState || { pendingCodes: [], usedNotices: [] };
        renderPriceAuthBanners();
        if (priceAuthTimerId) {
          clearInterval(priceAuthTimerId);
          priceAuthTimerId = null;
        }
        if ((priceAuthState.pendingCodes || []).length > 0) {
          priceAuthTimerId = setInterval(() => {
            const nowMs = Date.now();
            const stillActive = (priceAuthState.pendingCodes || []).some((c) => Number(c.expiresAtMs || 0) > nowMs);
            if (!stillActive) {
              clearInterval(priceAuthTimerId);
              priceAuthTimerId = null;
            }
            renderPriceAuthBanners();
          }, 1000);
        }
      });
    }
  }

  function setupMenuQuickFilters() {
    const searchInput = document.getElementById('menu-quick-search');
    const catButtons = document.querySelectorAll('[data-menu-cat]');
    if (!searchInput && !catButtons.length) return;

    const categoryMembership = {
      daily: new Set(['card-pv', 'card-apartados', 'card-ventas-dia', 'card-productos', 'card-resdia', 'card-resgen', 'card-daily-summary', 'card-service-counter']),
      clients: new Set(['card-retoques', 'card-apartados', 'card-cotizacion', 'card-calendario', 'card-tdl', 'card-academia']),
      admin: new Set(['card-checador', 'card-depositos', 'card-entregar', 'card-dashboard', 'card-auditoria', 'card-admin', 'card-manual']),
    };

    let activeCat = 'all';
    const applyFilter = () => {
      const q = (searchInput && searchInput.value ? searchInput.value : '').trim().toLowerCase();
      document.querySelectorAll('.menu-cards-grid > .module-card').forEach((card) => {
        if (card.classList && card.classList.contains('locked')) {
          card.style.display = 'none';
          return;
        }
        const cid = card.id || '';
        const catOk = activeCat === 'all' || (categoryMembership[activeCat] && categoryMembership[activeCat].has(cid));
        const text = (card.textContent || '').toLowerCase();
        const searchOk = !q || text.includes(q);
        card.style.display = catOk && searchOk ? '' : 'none';
      });
    };

    if (searchInput) {
      searchInput.addEventListener('input', applyFilter);
    }
    catButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCat = (btn.dataset && btn.dataset.menuCat) || 'all';
        catButtons.forEach((b) => b.classList.toggle('active', b === btn));
        applyFilter();
      });
    });
  }

  function renderWeeklyApartadosTransferAlert() {
    const container = document.getElementById('menu-weekly-apt-transfer-alert');
    if (!container) return;

    const isPriv = activeUser.role === 'Administrador' || activeUser.role === 'Gerente';
    const Ledger = window.TBCashLedger;
    if (!isPriv || !Ledger || typeof Ledger.computeApartadosBoxSummary !== 'function') {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    const refNow = window.__TB_DEBUG_NOW_DATE instanceof Date ? window.__TB_DEBUG_NOW_DATE : new Date();
    const box = Ledger.computeApartadosBoxSummary(refNow);
    const amount = Number(box.endOfWeekTransferAmount || 0);
    if (amount <= 0 || !Array.isArray(box.eligibleEvents) || box.eligibleEvents.length === 0) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    const amountTxt = formatMenuMoney(amount);
    const foliosTxt = box.eligibleEvents.map((i) => `${escapeHtml(i.folioLabel)} (${escapeHtml(i.client)})`).join(', ');
    container.style.display = 'flex';
    container.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; padding:16px 20px; border-radius:16px; background:linear-gradient(135deg,#fffbeb 0%,#fef3c7 100%); border:1.5px solid #f59e0b; box-shadow:0 10px 24px rgba(180,83,9,0.14); color:#78350f;">
        <div style="display:flex; flex-direction:column; gap:4px; min-width:220px; flex:1;">
          <span style="font-size:11.5px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; color:#b45309;">📦 Cierre Semanal · Caja de Apartados → Caja de Productos</span>
          <strong style="font-size:15.5px; color:#451a03;">
            Fin de semana: se deben pasar <span class="tabular">${escapeHtml(amountTxt)}</span> retenidos de citas canceladas a Caja de Productos para gastos.
          </strong>
          <span style="font-size:12px; color:#92400e;">Cancelaciones incluidas: ${foliosTxt}</span>
        </div>
        <button type="button" id="btn-menu-transfer-apt-cancelled" style="padding:10px 18px; border-radius:11px; border:none; background:linear-gradient(135deg,#d97706,#b45309); color:#ffffff; font-size:13px; font-weight:800; cursor:pointer; box-shadow:0 6px 14px rgba(180,83,9,0.28);">
          Pasar ${escapeHtml(amountTxt)} a Caja de Productos
        </button>
      </div>
    `;

    const transferBtn = document.getElementById('btn-menu-transfer-apt-cancelled');
    if (transferBtn) {
      transferBtn.addEventListener('click', () => {
        const res = Ledger.transferCancelledApartadosToProductos(activeUser, { refDate: refNow });
        if (!res.ok) {
          showToast(res.error || 'No se pudo realizar el traspaso.', 'error');
          return;
        }
        renderWeeklyApartadosTransferAlert();
        renderProductsMenuWidget();
        showToast(`Se pasaron ${formatMenuMoney(res.amount)} de Caja de Apartados a Caja de Productos para gastos.`, 'success', 5000);
      });
    }
  }

  renderUserContext();
  renderRetoquesPreview();
  renderDailySummaryInMenu();
  renderDepositAndAuditWidgets(true);
  renderWeeklyApartadosTransferAlert();
  renderProductsMenuWidget();
  renderGiftCardsMenuBadge();
  renderApartadosMenuBadge();
  renderCotizacionesMenuBadge();
  renderEntregarMenuWidget();
  renderMonthlyServiceCounters();
  setupMenuQuickFilters();
  initPriceAuthBannerWatcher();
  updateClock();
  setInterval(updateClock, 1000);
  setupPageLoader();
})();
