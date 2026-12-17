(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const SessionMgr = window.TBSessionManager;
  const Ledger = window.TBCashLedger;

  function getActiveUser() {
    try {
      const rawSession = sessionStorage.getItem('tb_active_user');
      if (!rawSession) return null;
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.username) return null;

      const usersRaw = localStorage.getItem('tb_users');
      const users = usersRaw ? JSON.parse(usersRaw) : [];
      if (Array.isArray(users) && users.length > 0) {
        const record = users.find(
          (u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase()
        );
        if (!record || !record.active) return null;
        return {
          id: record.id,
          username: record.username,
          name: record.name || record.username,
          role: record.role || 'Usuario',
        };
      }
      return parsed;
    } catch {
      return null;
    }
  }

  const activeUser = getActiveUser();
  if (!activeUser) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  const isPrivilegedRole = activeUser.role === 'Administrador' || activeUser.role === 'Gerente';
  if (!isPrivilegedRole || (SessionMgr && !SessionMgr.hasSectionAccess('entregar', activeUser))) {
    window.location.replace('menu.html?denied=section');
    return;
  }

  const state = {
    activeTab: 'registrar',
    sidebarCollapsed: true,
    searchQuery: '',
    histFrom: '',
    histTo: '',
  };

  function getLocalDateKey(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatCurrency(val) {
    const num = Number(val) || 0;
    const sign = num < 0 ? '-' : '';
    return `${sign}$${Math.abs(num).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type || 'info'}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3400);
  }

  function getSalonBalance() {
    if (Ledger && typeof Ledger.computeSalonTotalBalance === 'function') {
      return Ledger.computeSalonTotalBalance();
    }
    return {
      posSalon: 0,
      aptSalon: 0,
      acaTotal: 0,
      totalIngresosSalon: 0,
      egresosSalon: 0,
      entregasTotal: 0,
      entregasCount: 0,
      totalDisponible: 0,
    };
  }

  function updateLivePreview() {
    const bal = getSalonBalance();
    const available = bal.totalDisponible;
    const rawAmt = Number(document.getElementById('ent-amount').value);
    const entregaAmt = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.round(rawAmt * 100) / 100 : 0;
    const after = Math.round((available - entregaAmt) * 100) / 100;

    document.getElementById('calc-ent-before').textContent = formatCurrency(available);
    document.getElementById('calc-ent-amount').textContent = entregaAmt > 0 ? `-${formatCurrency(entregaAmt)}` : '-$0.00';
    const afterEl = document.getElementById('calc-ent-after');
    afterEl.textContent = formatCurrency(after);
    afterEl.style.color = after < 0 ? 'var(--danger, #b91c1c)' : 'var(--ink)';

    const noteEl = document.getElementById('calc-ent-note');
    if (entregaAmt > available + 0.009) {
      noteEl.textContent = 'Atención: el monto a entregar supera el dinero total actual del salón.';
      noteEl.style.color = 'var(--danger, #b91c1c)';
    } else {
      noteEl.textContent = `Quedarán ${formatCurrency(after)} disponibles en el total general del salón (sin contar Productos).`;
      noteEl.style.color = 'var(--muted)';
    }
  }

  function renderEntregaRows(list, container, emptyText) {
    if (!list.length) {
      container.innerHTML = `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
      return;
    }

    const rowsHtml = list
      .map((ent) => `
        <tr>
          <td class="tabular">
            <strong>${escapeHtml(ent.dateKey || '—')}</strong>
            <div style="font-size:0.74rem;color:var(--muted);">${escapeHtml(formatDateTime(ent.timestamp))}</div>
          </td>
          <td>
            <strong>${escapeHtml(ent.concept || '—')}</strong>
            ${ent.notes ? `<div style="font-size:0.75rem;color:var(--muted);">${escapeHtml(ent.notes)}</div>` : ''}
          </td>
          <td class="tabular" style="color:var(--danger, #b91c1c);">
            <strong>-${formatCurrency(ent.amount)}</strong>
          </td>
          <td class="tabular">${formatCurrency(ent.balanceAfter)}</td>
          <td>
            <strong>${escapeHtml(ent.registeredByName || '—')}</strong>
            <div style="font-size:0.74rem;color:var(--muted);">${escapeHtml(ent.registeredByRole || '')}</div>
          </td>
          <td style="text-align:right;">
            <button type="button" class="btn-danger-ghost" data-delete-entrega="${escapeHtml(ent.id)}">Eliminar</button>
          </td>
        </tr>
      `)
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Concepto</th>
            <th>Monto Entregado</th>
            <th>Saldo Restante</th>
            <th>Autorizó</th>
            <th style="text-align:right;">Acción</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  function renderAll() {
    const bal = getSalonBalance();
    const entregas = Ledger && Ledger.readSalonEntregas ? Ledger.readSalonEntregas() : [];
    const sorted = [...entregas].sort(
      (a, b) => new Date((b && (b.timestamp || b.dateKey)) || 0).getTime() - new Date((a && (a.timestamp || a.dateKey)) || 0).getTime()
    );

    const availEl = document.getElementById('entregar-total-disponible');
    availEl.textContent = formatCurrency(bal.totalDisponible);
    availEl.style.color = bal.totalDisponible < 0 ? '#fda4af' : '#ffffff';

    document.getElementById('entregar-hero-breakdown').textContent =
      `Ingresos 100% Salón ${formatCurrency(bal.totalIngresosSalon)} − Egresos Salón ${formatCurrency(bal.egresosSalon)} − Entregas ${formatCurrency(bal.entregasTotal)} = Total Disponible ${formatCurrency(bal.totalDisponible)}`;

    document.getElementById('entregar-ingresos-100').textContent = formatCurrency(bal.totalIngresosSalon);
    document.getElementById('entregar-egresos-salon').textContent = `-${formatCurrency(bal.egresosSalon)}`;
    document.getElementById('entregar-entregas-sum').textContent = `-${formatCurrency(bal.entregasTotal)}`;
    document.getElementById('entregar-kpi-disponible').textContent = formatCurrency(bal.totalDisponible);

    const todayKey = getLocalDateKey(new Date());
    const todayCount = sorted.filter((e) => e && e.dateKey === todayKey).length;
    document.getElementById('ent-side-disponible').textContent = formatCurrency(bal.totalDisponible);
    document.getElementById('ent-side-entregado').textContent = formatCurrency(bal.entregasTotal);
    document.getElementById('ent-side-today-count').textContent = String(todayCount);

    const recent = sorted.slice(0, 12);
    document.getElementById('ent-recent-badge').textContent = `${recent.length} registros`;
    renderEntregaRows(recent, document.getElementById('ent-recent-container'), 'Aún no hay entregas registradas.');

    const fromKey = state.histFrom || '';
    const toKey = state.histTo || '';
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = sorted.filter((ent) => {
      if (fromKey && (ent.dateKey || '') < fromKey) return false;
      if (toKey && (ent.dateKey || '') > toKey) return false;
      if (q) {
        const hay = `${ent.concept || ''} ${ent.notes || ''} ${ent.registeredByName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalRange = filtered.reduce((sum, e) => sum + (Number(e && e.amount) || 0), 0);
    document.getElementById('hist-total-badge').textContent = `${filtered.length} entregas`;
    document.getElementById('hist-kpi-count').textContent = String(filtered.length);
    document.getElementById('hist-kpi-total').textContent = formatCurrency(totalRange);
    document.getElementById('hist-kpi-disponible').textContent = formatCurrency(bal.totalDisponible);
    document.getElementById('hist-table-badge').textContent = `${filtered.length} registros`;
    renderEntregaRows(filtered, document.getElementById('ent-history-container'), 'No hay entregas en el filtro seleccionado.');

    updateLivePreview();
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.nav-btn[data-tab], .dep-quick-tabs .segmented-btn[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
  }

  function handleEntregaSubmit(e) {
    e.preventDefault();
    if (activeUser.role !== 'Administrador' && activeUser.role !== 'Gerente') {
      showToast('Solo Administrador o Gerente puede entregar dinero del salón.', 'error');
      return;
    }

    const dateKey = String(document.getElementById('ent-date').value || '').trim() || getLocalDateKey(new Date());
    const amount = Math.round((Number(document.getElementById('ent-amount').value) || 0) * 100) / 100;
    const concept = String(document.getElementById('ent-concept').value || '').trim();
    const notes = String(document.getElementById('ent-notes').value || '').trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Ingresa un monto válido mayor a $0.00.', 'error');
      return;
    }
    if (!concept) {
      showToast('Escribe el concepto o motivo de la entrega.', 'error');
      return;
    }

    const balBefore = getSalonBalance();
    const balanceAfter = Math.round((balBefore.totalDisponible - amount) * 100) / 100;

    const list = Ledger && Ledger.readSalonEntregas ? Ledger.readSalonEntregas() : [];
    list.unshift({
      id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      dateKey,
      timestamp: new Date().toISOString(),
      amount,
      concept,
      notes,
      balanceBefore: balBefore.totalDisponible,
      balanceAfter,
      registeredByUsername: activeUser.username,
      registeredByName: activeUser.name || activeUser.username,
      registeredByRole: activeUser.role,
    });

    if (Ledger && Ledger.saveSalonEntregas) {
      Ledger.saveSalonEntregas(list);
    }

    document.getElementById('ent-amount').value = '';
    document.getElementById('ent-concept').value = '';
    document.getElementById('ent-notes').value = '';
    renderAll();
    showToast(`Entrega de ${formatCurrency(amount)} registrada. Total disponible en salón: ${formatCurrency(balanceAfter)}.`, 'success');
  }

  function handleDeleteEntrega(entregaId) {
    if (activeUser.role !== 'Administrador' && activeUser.role !== 'Gerente') return;
    const list = Ledger && Ledger.readSalonEntregas ? Ledger.readSalonEntregas() : [];
    const next = list.filter((e) => String(e && e.id) !== String(entregaId));
    if (next.length === list.length) return;
    if (Ledger && Ledger.saveSalonEntregas) {
      Ledger.saveSalonEntregas(next);
    }
    renderAll();
    showToast('Entrega eliminada. El saldo del salón fue actualizado.', 'info');
  }

  function updateClock() {
    const now = new Date();
    const dateEl = document.getElementById('clock-date');
    const timeEl = document.getElementById('clock-time');
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('es-MX', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    if (timeEl) {
      timeEl.textContent = now.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
  }

  function setupLoader() {
    const loader = document.getElementById('page-loader');
    if (!loader) return;
    setTimeout(() => loader.classList.add('hidden'), 180);
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      document.getElementById('app-shell').classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      state.sidebarCollapsed = true;
      document.getElementById('app-shell').classList.add('sidebar-collapsed');
    });

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('btn-ent-logout').addEventListener('click', () => {
      if (SessionMgr && typeof SessionMgr.logoutWithRegisterGuard === 'function') {
        SessionMgr.logoutWithRegisterGuard({ fallbackHref: 'index.html' });
        return;
      }
      sessionStorage.removeItem('tb_active_user');
      window.location.href = 'index.html';
    });

    document.getElementById('ent-amount').addEventListener('input', updateLivePreview);
    document.getElementById('form-salon-entrega').addEventListener('submit', handleEntregaSubmit);

    document.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-entrega]');
      if (delBtn) {
        handleDeleteEntrega(delBtn.dataset.deleteEntrega);
      }
    });

    document.getElementById('hist-from').addEventListener('change', (e) => {
      state.histFrom = e.target.value;
      renderAll();
    });
    document.getElementById('hist-to').addEventListener('change', (e) => {
      state.histTo = e.target.value;
      renderAll();
    });
    document.getElementById('hist-search').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderAll();
    });
    document.getElementById('btn-hist-all').addEventListener('click', () => {
      state.histFrom = '';
      state.histTo = '';
      state.searchQuery = '';
      document.getElementById('hist-from').value = '';
      document.getElementById('hist-to').value = '';
      document.getElementById('hist-search').value = '';
      renderAll();
    });

    window.addEventListener('storage', (ev) => {
      if (
        !ev.key ||
        ev.key === 'tb_pv_sales' ||
        ev.key === 'tb_pv_apartados' ||
        ev.key === 'tb_aca_students' ||
        ev.key === 'tb_egresos' ||
        ev.key === 'tb_salon_entregas'
      ) {
        renderAll();
      }
    });
  }

  document.getElementById('ent-user-badge').textContent = `${activeUser.name || activeUser.username} · ${activeUser.role}`;
  document.getElementById('ent-date').value = getLocalDateKey(new Date());

  bindEvents();
  renderAll();
  updateClock();
  setInterval(updateClock, 1000);
  setupLoader();
})();
