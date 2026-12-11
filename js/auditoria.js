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
        const record = users.find((u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase());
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
  if (!isPrivilegedRole && (!SessionMgr || !SessionMgr.hasSectionAccess('auditoria', activeUser))) {
    window.location.replace('menu.html?denied=section');
    return;
  }

  const state = {
    activeTab: 'reportes',
    auditFilter: 'pending',
    logTab: 'cortes',
    logFrom: '',
    logTo: '',
    sidebarCollapsed: true,
    resolvingAuditId: null,
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function getLocalDateKey(dateObj) {
    const d = dateObj || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function dateKeyFromTimestamp(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return getLocalDateKey(d);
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

  function escapeHtml(val) {
    return String(val == null ? '' : val)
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

  function renderKpis() {
    const audits = Ledger.readCashAudits();
    const ledger = Ledger.readCashLedger();
    const pending = audits.filter((a) => a.status !== 'resolved');
    const resolved = audits.filter((a) => a.status === 'resolved');
    const shortage = Ledger.roundMoney(ledger.pendingShortage || 0);

    document.getElementById('aud-kpi-pending').textContent = String(pending.length);
    document.getElementById('aud-kpi-expected').textContent = formatCurrency(ledger.expectedDrawerCash || 0);
    document.getElementById('aud-kpi-shortage').textContent = formatCurrency(shortage);
    document.getElementById('aud-kpi-shortage').style.color = shortage > 0 ? 'var(--danger, #b91c1c)' : 'var(--ink)';
    document.getElementById('aud-kpi-shortage-sub').textContent = shortage > 0
      ? 'Faltante contemplado para próximo corte'
      : (shortage < 0 ? 'Sobrante registrado en apertura' : 'Sin faltante pendiente');
    document.getElementById('aud-kpi-resolved').textContent = String(resolved.length);

    document.getElementById('aud-side-pending').textContent = String(pending.length);
    document.getElementById('aud-side-expected').textContent = formatCurrency(ledger.expectedDrawerCash || 0);
    document.getElementById('aud-side-shortage').textContent = formatCurrency(shortage);
  }

  function renderAuditCards() {
    const audits = Ledger.readCashAudits();
    const filtered = audits.filter((a) => {
      if (state.auditFilter === 'pending') return a.status !== 'resolved';
      if (state.auditFilter === 'resolved') return a.status === 'resolved';
      return true;
    });

    document.getElementById('aud-list-badge').textContent = `${filtered.length} reportes`;
    const container = document.getElementById('aud-cards-container');

    if (!filtered.length) {
      container.innerHTML = `<div class="card" style="padding:28px;text-align:center;color:var(--muted);">No hay reportes de auditoría en esta vista.</div>`;
      return;
    }

    container.innerHTML = filtered.map((audit) => {
      const isResolved = audit.status === 'resolved';
      const diff = Number(audit.discrepancy || 0);
      const diffLabel = diff < 0
        ? `Faltante: ${formatCurrency(Math.abs(diff))}`
        : `Sobrante: ${formatCurrency(diff)}`;
      const diffColor = diff < 0 ? 'var(--danger, #b91c1c)' : '#15803d';

      return `
        <article class="card aud-card ${isResolved ? 'resolved' : ''}">
          <div class="aud-card-head">
            <div class="aud-card-title">
              <strong>Descuadre en Apertura · ${escapeHtml(audit.dateKey || '—')}</strong>
              <span>Registrado el ${escapeHtml(formatDateTime(audit.createdAt))} · Abrió: ${escapeHtml(audit.openedByName || '—')} (${escapeHtml(audit.openedByRole || '')})</span>
            </div>
            <span class="aud-status-pill ${isResolved ? 'resolved' : 'pending'}">
              ${isResolved ? 'Resuelta' : 'Pendiente de revisión'}
            </span>
          </div>

          <div class="aud-metrics-grid">
            <div class="aud-metric-box">
              <span>Esperado en Sistema</span>
              <strong class="tabular">${formatCurrency(audit.expectedAmount)}</strong>
            </div>
            <div class="aud-metric-box">
              <span>Reportado en Apertura</span>
              <strong class="tabular">${formatCurrency(audit.reportedAmount)}</strong>
            </div>
            <div class="aud-metric-box">
              <span>Diferencia</span>
              <strong class="tabular" style="color:${diffColor};">${diffLabel}</strong>
            </div>
            <div class="aud-metric-box">
              <span>Depósitos Tras Cierre</span>
              <strong class="tabular">${formatCurrency(audit.depositsSinceLastClose)}</strong>
            </div>
          </div>

          <div class="aud-meta-strip">
            <span>Cierre previo: <strong>${escapeHtml(audit.lastClosedDateKey || 'Día 1')}</strong> (${escapeHtml(audit.lastClosedByName || '—')})</span>
            <span>Esperado al cierre previo: <strong>${formatCurrency(audit.lastCloseExpectedCash)}</strong></span>
            ${audit.openingNotes ? `<span>Obs. apertura: <strong>${escapeHtml(audit.openingNotes)}</strong></span>` : ''}
          </div>

          ${isResolved ? `
            <div class="aud-resolution-box">
              <strong>Dictamen (${escapeHtml(formatDateTime(audit.resolvedAt))} · ${escapeHtml(audit.resolvedByName || '—')}):</strong>
              ${escapeHtml(audit.resolutionNote || 'Sin notas')}
            </div>
          ` : ''}

          <div class="aud-card-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-inspect-audit="${escapeHtml(audit.id)}">
              Inspeccionar Registros del Periodo
            </button>
            ${!isResolved ? `
              <button type="button" class="btn btn-primary btn-sm" data-resolve-audit="${escapeHtml(audit.id)}">
                Dictaminar / Resolver
              </button>
            ` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  function inRange(dateKey) {
    if (!dateKey) return false;
    if (state.logFrom && dateKey < state.logFrom) return false;
    if (state.logTo && dateKey > state.logTo) return false;
    return true;
  }

  function renderLogsTable() {
    const titleEl = document.getElementById('log-table-title');
    const badgeEl = document.getElementById('log-table-badge');
    const container = document.getElementById('log-table-container');

    if (state.logTab === 'cortes') {
      const history = loadJson('tb_pv_cash_history', []);
      const rows = history.filter((h) => inRange(h.closedDateKey || dateKeyFromTimestamp(h.closedAt)));
      titleEl.textContent = 'Cortes y Aperturas de Caja';
      badgeEl.textContent = `${rows.length} cortes`;
      if (!rows.length) {
        container.innerHTML = '<div class="empty-state">No hay cortes registrados en este rango.</div>';
        return;
      }
      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha cierre</th>
              <th>Abrió / Cerró</th>
              <th>Apertura Rep.</th>
              <th>Esperado Ap.</th>
              <th>Ventas Efec. Neto</th>
              <th>Esperado Depósito</th>
              <th>Nota / Tipo</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => {
              const s = r.summary || {};
              const expectedOpen = s.expectedOpening !== undefined ? s.expectedOpening : r.openingAmount;
              const expectedClose = s.drawerCashExpectedTotal !== undefined ? s.drawerCashExpectedTotal : s.drawerCashTotal;
              return `
                <tr>
                  <td class="tabular">${escapeHtml(r.closedDateKey || '—')}</td>
                  <td>
                    <div>Ap: <strong>${escapeHtml(r.openedByName || '—')}</strong></div>
                    <div style="font-size:0.76rem;color:var(--muted);">Ci: ${escapeHtml(r.closedByName || '—')}</div>
                  </td>
                  <td class="tabular">${formatCurrency(r.openingAmount)}</td>
                  <td class="tabular">${formatCurrency(expectedOpen)}</td>
                  <td class="tabular">${formatCurrency(s.efectivo)}</td>
                  <td class="tabular"><strong>${formatCurrency(expectedClose)}</strong></td>
                  <td>${r.autoClosedAt11Pm ? '<span class="badge badge-neutral">Auto 11pm</span>' : 'Manual'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (state.logTab === 'depositos') {
      const deposits = Ledger.readCashDeposits().filter((d) => inRange(d.dateKey || dateKeyFromTimestamp(d.timestamp)));
      titleEl.textContent = 'Depósitos Registrados a Tarjeta Santander';
      badgeEl.textContent = `${deposits.length} depósitos`;
      if (!deposits.length) {
        container.innerHTML = '<div class="empty-state">No hay depósitos en este rango.</div>';
        return;
      }
      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Monto Depositado</th>
              <th>Folio</th>
              <th>Esperado Previo</th>
              <th>Fondo Restante</th>
              <th>Registró</th>
              <th>Foto</th>
            </tr>
          </thead>
          <tbody>
            ${deposits.map((d) => `
              <tr>
                <td class="tabular">${escapeHtml(d.dateKey || '—')}</td>
                <td class="tabular"><strong>${formatCurrency(d.amount)}</strong></td>
                <td><span class="badge badge-neutral tabular">${escapeHtml(d.folio || '—')}</span></td>
                <td class="tabular">${formatCurrency(d.expectedBeforeDeposit)}</td>
                <td class="tabular">${formatCurrency(d.remainingAsFund)}</td>
                <td>${escapeHtml(d.registeredByName || '—')}</td>
                <td>${d.receiptPhoto ? `<button type="button" class="btn btn-secondary btn-sm" data-view-aud-receipt="${escapeHtml(d.id)}">Ver foto</button>` : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (state.logTab === 'ventas') {
      const sales = loadJson('tb_pv_sales', []).filter((s) => inRange(s.dateKey || dateKeyFromTimestamp(s.timestamp)));
      titleEl.textContent = 'Ventas POS en el Rango';
      badgeEl.textContent = `${sales.length} ventas`;
      if (!sales.length) {
        container.innerHTML = '<div class="empty-state">No hay ventas en este rango.</div>';
        return;
      }
      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha / Hora</th>
              <th>Folio</th>
              <th>Cliente</th>
              <th>Método Pago</th>
              <th>Precio Salón (Caja)</th>
              <th>Total Venta</th>
              <th>Registró</th>
            </tr>
          </thead>
          <tbody>
            ${sales.map((s) => `
              <tr>
                <td class="tabular">${escapeHtml(formatDateTime(s.timestamp))}</td>
                <td class="tabular">${escapeHtml(s.folio || '—')}</td>
                <td>${escapeHtml(s.client || s.clientName || 'Público general')}</td>
                <td><span class="badge badge-neutral">${escapeHtml(s.paymentMethod || 'Efectivo')}</span></td>
                <td class="tabular"><strong>${formatCurrency(Ledger && Ledger.getSaleSalonAmount ? Ledger.getSaleSalonAmount(s) : (s.totalSalon != null ? s.totalSalon : s.totalSale))}</strong></td>
                <td class="tabular">${formatCurrency(s.totalSale)}</td>
                <td>${escapeHtml(s.cashierName || s.attendedByName || '—')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (state.logTab === 'apartados') {
      const apartados = loadJson('tb_pv_apartados', []);
      const payments = [];
      apartados.forEach((apt) => {
        (apt.payments || []).forEach((p) => {
          const dk = p.dateKey || dateKeyFromTimestamp(p.timestamp);
          if (inRange(dk)) {
            payments.push({
              timestamp: p.timestamp,
              folio: apt.folio,
              clientName: apt.clientName,
              method: p.method || 'Efectivo',
              amount: p.amount || 0,
              cashierName: p.cashierName || apt.cashierName || '—',
            });
          }
        });
      });
      titleEl.textContent = 'Abonos de Apartados en el Rango';
      badgeEl.textContent = `${payments.length} abonos`;
      if (!payments.length) {
        container.innerHTML = '<div class="empty-state">No hay abonos de apartados en este rango.</div>';
        return;
      }
      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha / Hora</th>
              <th>Folio Apartado</th>
              <th>Cliente</th>
              <th>Método</th>
              <th>Monto</th>
              <th>Registró</th>
            </tr>
          </thead>
          <tbody>
            ${payments.map((p) => `
              <tr>
                <td class="tabular">${escapeHtml(formatDateTime(p.timestamp))}</td>
                <td class="tabular">${escapeHtml(p.folio || '—')}</td>
                <td>${escapeHtml(p.clientName || '—')}</td>
                <td><span class="badge badge-neutral">${escapeHtml(p.method)}</span></td>
                <td class="tabular"><strong>${formatCurrency(p.amount)}</strong></td>
                <td>${escapeHtml(p.cashierName)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      return;
    }

    const egresos = loadJson('tb_egresos', []).filter((e) => inRange(e.dateKey || dateKeyFromTimestamp(e.timestamp)));
    titleEl.textContent = 'Egresos / Gastos en el Rango';
    badgeEl.textContent = `${egresos.length} egresos`;
    if (!egresos.length) {
      container.innerHTML = '<div class="empty-state">No hay egresos en este rango.</div>';
      return;
    }
    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha / Hora</th>
            <th>Motivo</th>
            <th>Monto</th>
            <th>Registró</th>
          </tr>
        </thead>
        <tbody>
          ${egresos.map((e) => `
            <tr>
              <td class="tabular">${escapeHtml(formatDateTime(e.timestamp))}</td>
              <td>${escapeHtml(e.reason || e.description || '—')}</td>
              <td class="tabular" style="color:var(--danger);"><strong>-${formatCurrency(e.amount)}</strong></td>
              <td>${escapeHtml(e.registeredByName || e.authorizedBy || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.nav-btn[data-tab], .aud-quick-tabs .segmented-btn[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
  }

  function openResolveModal(auditId) {
    const audit = Ledger.readCashAudits().find((a) => String(a.id) === String(auditId));
    if (!audit) return;
    state.resolvingAuditId = audit.id;
    document.getElementById('resolve-audit-meta').textContent =
      `Fecha ${audit.dateKey} · Abrió ${audit.openedByName}`;
    document.getElementById('resolve-audit-summary').innerHTML = `
      <div><span>Esperado</span><br><strong class="tabular">${formatCurrency(audit.expectedAmount)}</strong></div>
      <div><span>Reportado</span><br><strong class="tabular">${formatCurrency(audit.reportedAmount)}</strong></div>
      <div><span>Diferencia</span><br><strong class="tabular">${formatCurrency(audit.discrepancy)}</strong></div>
    `;
    document.getElementById('resolve-action').value = 'keep_shortage';
    document.getElementById('resolve-note').value = '';
    document.getElementById('modal-resolve-audit').style.display = 'flex';
  }

  function closeResolveModal() {
    state.resolvingAuditId = null;
    document.getElementById('modal-resolve-audit').style.display = 'none';
  }

  function handleResolveSubmit(e) {
    e.preventDefault();
    if (!state.resolvingAuditId) return;
    const action = document.getElementById('resolve-action').value;
    const note = document.getElementById('resolve-note').value.trim();
    if (!note) {
      showToast('Escribe qué se encontró al validar los registros.', 'error');
      return;
    }

    const audits = Ledger.readCashAudits();
    const idx = audits.findIndex((a) => String(a.id) === String(state.resolvingAuditId));
    if (idx === -1) return;

    const targetAudit = audits[idx];
    const ledger = Ledger.readCashLedger();
    const auditShortage = Ledger.roundMoney(targetAudit.shortage !== undefined ? targetAudit.shortage : -Number(targetAudit.discrepancy || 0));

    if (action === 'repaid') {
      ledger.pendingShortage = Ledger.roundMoney(Math.max(0, (ledger.pendingShortage || 0) - auditShortage));
      Ledger.writeCashLedger(ledger);
    } else if (action === 'adjust_expected') {
      ledger.expectedDrawerCash = Ledger.roundMoney((ledger.expectedDrawerCash || 0) - auditShortage);
      ledger.pendingShortage = Ledger.roundMoney(Math.max(0, (ledger.pendingShortage || 0) - auditShortage));
      Ledger.writeCashLedger(ledger);
    }

    audits[idx] = {
      ...targetAudit,
      status: 'resolved',
      resolutionAction: action,
      resolutionNote: note,
      resolvedAt: new Date().toISOString(),
      resolvedByName: activeUser.name || activeUser.username,
      resolvedByUsername: activeUser.username,
    };
    Ledger.saveCashAudits(audits);

    closeResolveModal();
    renderAll();
    showToast('Auditoría dictaminada y registrada correctamente.', 'success');
  }

  function renderAll() {
    renderKpis();
    renderAuditCards();
    renderLogsTable();
  }

  function bindEvents() {
    const shell = document.getElementById('app-shell');
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      state.sidebarCollapsed = !state.sidebarCollapsed;
      shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      state.sidebarCollapsed = true;
      shell.classList.add('sidebar-collapsed');
    });

    document.getElementById('btn-aud-logout').addEventListener('click', () => {
      if (SessionMgr) SessionMgr.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.querySelectorAll('.nav-btn[data-tab], .aud-quick-tabs .segmented-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll('[data-audit-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.auditFilter = btn.dataset.auditFilter;
        document.querySelectorAll('[data-audit-filter]').forEach((b) => {
          b.classList.toggle('active', b.dataset.auditFilter === state.auditFilter);
        });
        renderAuditCards();
      });
    });

    document.querySelectorAll('[data-log-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.logTab = btn.dataset.logTab;
        document.querySelectorAll('[data-log-tab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.logTab === state.logTab);
        });
        renderLogsTable();
      });
    });

    document.getElementById('log-from').addEventListener('change', (e) => {
      state.logFrom = e.target.value;
      renderLogsTable();
    });
    document.getElementById('log-to').addEventListener('change', (e) => {
      state.logTo = e.target.value;
      renderLogsTable();
    });
    document.getElementById('btn-log-today').addEventListener('click', () => {
      const today = getLocalDateKey(new Date());
      state.logFrom = today;
      state.logTo = today;
      document.getElementById('log-from').value = today;
      document.getElementById('log-to').value = today;
      renderLogsTable();
    });
    document.getElementById('btn-log-week').addEventListener('click', () => {
      const end = new Date();
      const start = new Date(end.getTime() - 6 * 86400000);
      state.logFrom = getLocalDateKey(start);
      state.logTo = getLocalDateKey(end);
      document.getElementById('log-from').value = state.logFrom;
      document.getElementById('log-to').value = state.logTo;
      renderLogsTable();
    });

    document.addEventListener('click', (e) => {
      const inspectBtn = e.target.closest('[data-inspect-audit]');
      if (inspectBtn) {
        const audit = Ledger.readCashAudits().find((a) => String(a.id) === String(inspectBtn.dataset.inspectAudit));
        if (audit) {
          state.logFrom = audit.lastClosedDateKey || audit.dateKey;
          state.logTo = audit.dateKey;
          document.getElementById('log-from').value = state.logFrom;
          document.getElementById('log-to').value = state.logTo;
          document.getElementById('log-context-badge').textContent = `Periodo ${state.logFrom} a ${state.logTo}`;
          switchTab('registros');
          renderLogsTable();
        }
        return;
      }

      const resolveBtn = e.target.closest('[data-resolve-audit]');
      if (resolveBtn) {
        openResolveModal(resolveBtn.dataset.resolveAudit);
        return;
      }

      const recBtn = e.target.closest('[data-view-aud-receipt]');
      if (recBtn) {
        const dep = Ledger.readCashDeposits().find((d) => String(d.id) === String(recBtn.dataset.viewAudReceipt));
        if (dep && dep.receiptPhoto) {
          document.getElementById('aud-receipt-meta').textContent =
            `Fecha: ${dep.dateKey} · Folio: ${dep.folio} · Monto: ${formatCurrency(dep.amount)}`;
          document.getElementById('aud-receipt-img').src = dep.receiptPhoto;
          document.getElementById('modal-aud-receipt').style.display = 'flex';
        }
      }
    });

    document.getElementById('btn-close-resolve').addEventListener('click', closeResolveModal);
    document.getElementById('btn-cancel-resolve').addEventListener('click', closeResolveModal);
    document.getElementById('form-resolve-audit').addEventListener('submit', handleResolveSubmit);

    const closeRecModal = () => {
      document.getElementById('modal-aud-receipt').style.display = 'none';
    };
    document.getElementById('btn-close-aud-receipt').addEventListener('click', closeRecModal);
    document.getElementById('btn-close-aud-receipt-footer').addEventListener('click', closeRecModal);

    window.addEventListener('storage', () => renderAll());
  }

  function startClock() {
    const update = () => {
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
    };
    update();
    setInterval(update, 1000);
  }

  function init() {
    document.getElementById('aud-user-badge').textContent = `${activeUser.name} · ${activeUser.role}`;
    const end = new Date();
    const start = new Date(end.getTime() - 6 * 86400000);
    state.logFrom = getLocalDateKey(start);
    state.logTo = getLocalDateKey(end);
    document.getElementById('log-from').value = state.logFrom;
    document.getElementById('log-to').value = state.logTo;

    bindEvents();
    startClock();
    renderAll();

    const loader = document.getElementById('page-loader');
    if (loader) {
      setTimeout(() => {
        loader.classList.add('hidden');
        setTimeout(() => loader.remove(), 350);
      }, 220);
    }
  }

  init();
})();
