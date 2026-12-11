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

  if (SessionMgr && !SessionMgr.hasSectionAccess('depositos', activeUser)) {
    window.location.replace('menu.html');
    return;
  }

  const state = {
    activeTab: 'registrar',
    sidebarCollapsed: true,
    receiptPhotoDataUrl: '',
    receiptPhotoName: '',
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

  function compressReceiptImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Selecciona una imagen válida para el comprobante.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('No se pudo procesar la imagen del comprobante.'));
        img.onload = () => {
          const maxDim = 1200;
          let width = img.naturalWidth || img.width || 800;
          let height = img.naturalHeight || img.height || 800;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderExpectedSummary() {
    const ctx = Ledger.getPendingDepositContext();
    const expected = Ledger.roundMoney(ctx.expectedAvailable);
    const shortage = Ledger.roundMoney(ctx.pendingShortage);

    document.getElementById('dep-expected-amount').textContent = formatCurrency(expected);
    document.getElementById('dep-side-expected').textContent = formatCurrency(expected);

    const statusPill = document.getElementById('dep-status-pill');
    const expectedSub = document.getElementById('dep-expected-sub');
    if (ctx.mode === 'open') {
      const ss = ctx.shiftSummary || {};
      statusPill.textContent = 'Turno en curso';
      expectedSub.textContent = `Desglose: Apertura ${formatCurrency(ss.expectedOpening)} + Ventas efec. ${formatCurrency(ss.salesEfectivo || 0)} + Apartados efec. ${formatCurrency(ss.apartadosEfectivo || 0)} − Egresos ${formatCurrency(ss.egresosShift || 0)} − Depósitos turno ${formatCurrency(ss.depositsShift || 0)}.`;
    } else if (!ctx.ledger.initialized) {
      statusPill.textContent = 'Día 1 · Fondo inicial $0.00';
      expectedSub.textContent = 'Inicio en $0.00. Cuando realices ventas y cortes en efectivo, aquí aparecerá el monto disponible para depositar.';
    } else {
      statusPill.textContent = ctx.ledger.lastClosedDateKey ? `Último cierre: ${ctx.ledger.lastClosedDateKey}` : 'Caja cerrada';
      expectedSub.textContent = `Desglose: Último cierre ${formatCurrency(ctx.ledger.lastCloseExpectedCash || 0)} − Depósitos posteriores ${formatCurrency(ctx.ledger.depositsSinceLastClose || 0)}.`;
    }

    const shortageAlert = document.getElementById('dep-shortage-alert');
    const shortageDetail = document.getElementById('dep-shortage-detail');
    if (Math.abs(shortage) >= 0.01) {
      shortageAlert.style.display = 'flex';
      const label = shortage > 0
        ? `Faltante acumulado de ${formatCurrency(shortage)} (físico estimado: ${formatCurrency(ctx.physicalEstimate)})`
        : `Sobrante acumulado de ${formatCurrency(Math.abs(shortage))} (físico estimado: ${formatCurrency(ctx.physicalEstimate)})`;
      shortageDetail.textContent = label;
    } else {
      shortageAlert.style.display = 'none';
    }

    // Suggest bills-only multiple of $20 MXN
    const suggestBtn = document.getElementById('btn-suggest-bills');
    const billsMultiple = Math.floor(Math.max(0, expected) / 20) * 20;
    if (billsMultiple >= 20) {
      suggestBtn.style.display = 'inline-flex';
      suggestBtn.dataset.amount = String(billsMultiple);
      suggestBtn.textContent = `Sugerido billetes: ${formatCurrency(billsMultiple)}`;
    } else {
      suggestBtn.style.display = 'none';
    }

    updateLiveRemainingPreview();
  }

  function updateLiveRemainingPreview() {
    const ctx = Ledger.getPendingDepositContext();
    const expected = Ledger.roundMoney(ctx.expectedAvailable);
    const inputVal = Number(document.getElementById('dep-amount').value);
    const depositAmt = Number.isFinite(inputVal) && inputVal > 0 ? Ledger.roundMoney(inputVal) : 0;
    const remaining = Ledger.roundMoney(expected - depositAmt);

    document.getElementById('calc-expected').textContent = formatCurrency(expected);
    document.getElementById('calc-deposit').textContent = formatCurrency(depositAmt);
    const remEl = document.getElementById('calc-remaining');
    remEl.textContent = formatCurrency(remaining);
    remEl.style.color = remaining < 0 ? 'var(--danger, #b91c1c)' : 'var(--ink)';

    const noteEl = document.getElementById('calc-remaining-note');
    if (depositAmt > expected + 0.009) {
      noteEl.textContent = 'Atención: el depósito supera el efectivo esperado registrado en caja.';
      noteEl.style.color = 'var(--danger, #b91c1c)';
    } else {
      noteEl.textContent = `Este restante (${formatCurrency(remaining)}) quedará registrado como fondo esperado para la siguiente apertura.`;
      noteEl.style.color = 'var(--muted)';
    }
  }

  function renderDepositRows(deposits, container, emptyText) {
    if (!deposits.length) {
      container.innerHTML = `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
      return;
    }

    const rowsHtml = deposits.map((dep) => `
      <tr>
        <td class="tabular">${escapeHtml(dep.dateKey || '—')}</td>
        <td class="tabular"><strong>${formatCurrency(dep.amount)}</strong></td>
        <td><span class="badge badge-neutral tabular">${escapeHtml(dep.folio || '—')}</span></td>
        <td class="tabular">${formatCurrency(dep.remainingAsFund)}</td>
        <td>
          <strong>${escapeHtml(dep.registeredByName || '—')}</strong>
          <div style="font-size:0.75rem;color:var(--muted);">${escapeHtml(dep.registeredByRole || '')}</div>
        </td>
        <td>
          ${dep.receiptPhoto
            ? `<button type="button" class="btn btn-secondary btn-sm" data-view-receipt="${escapeHtml(dep.id)}">Ver foto</button>`
            : '<span style="color:var(--muted);font-size:0.78rem;">Sin foto</span>'}
        </td>
      </tr>
    `).join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Depositado</th>
            <th>Folio</th>
            <th>Fondo restante</th>
            <th>Registró</th>
            <th>Comprobante</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  function renderAll() {
    renderExpectedSummary();

    const deposits = Ledger.readCashDeposits();
    const todayKey = getLocalDateKey(new Date());
    const todayDeposits = deposits.filter((d) => d.dateKey === todayKey);
    const todaySum = todayDeposits.reduce((acc, d) => acc + (Number(d.amount) || 0), 0);

    document.getElementById('dep-side-today-count').textContent = String(todayDeposits.length);
    document.getElementById('dep-side-today-total').textContent = formatCurrency(todaySum);

    const recent = deposits.slice(0, 12);
    document.getElementById('dep-recent-badge').textContent = `${recent.length} registros`;
    renderDepositRows(recent, document.getElementById('dep-recent-container'), 'Aún no hay depósitos registrados.');

    // History filter
    const fromKey = state.histFrom || '';
    const toKey = state.histTo || '';
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = deposits.filter((d) => {
      if (fromKey && d.dateKey < fromKey) return false;
      if (toKey && d.dateKey > toKey) return false;
      if (q) {
        const hay = `${d.folio || ''} ${d.registeredByName || ''} ${d.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalRange = filtered.reduce((acc, d) => acc + (Number(d.amount) || 0), 0);
    const ctx = Ledger.getPendingDepositContext();
    document.getElementById('hist-total-badge').textContent = `${filtered.length} depósitos`;
    document.getElementById('hist-kpi-count').textContent = String(filtered.length);
    document.getElementById('hist-kpi-total').textContent = formatCurrency(totalRange);
    document.getElementById('hist-kpi-fund').textContent = formatCurrency(ctx.expectedAvailable);
    document.getElementById('hist-table-badge').textContent = `${filtered.length} registros`;
    renderDepositRows(filtered, document.getElementById('dep-history-container'), 'No hay depósitos en el filtro seleccionado.');
  }

  function openReceiptViewer(depositId) {
    const dep = Ledger.readCashDeposits().find((d) => String(d.id) === String(depositId));
    if (!dep || !dep.receiptPhoto) return;
    document.getElementById('viewer-receipt-meta').textContent =
      `Fecha: ${dep.dateKey} · Monto: ${formatCurrency(dep.amount)} · Folio: ${dep.folio} · Registró: ${dep.registeredByName}`;
    document.getElementById('viewer-receipt-img').src = dep.receiptPhoto;
    document.getElementById('viewer-receipt-notes').textContent = dep.notes ? `Notas: ${dep.notes}` : '';
    document.getElementById('modal-receipt-viewer').style.display = 'flex';
  }

  function closeReceiptViewer() {
    document.getElementById('modal-receipt-viewer').style.display = 'none';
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

  function handleDepositSubmit(e) {
    e.preventDefault();
    const dateKey = document.getElementById('dep-date').value || getLocalDateKey(new Date());
    const amount = Number(document.getElementById('dep-amount').value);
    const folio = document.getElementById('dep-folio').value.trim();
    const notes = document.getElementById('dep-notes').value.trim();

    if (!dateKey) {
      showToast('Selecciona la fecha del depósito.', 'error');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Ingresa la cantidad depositada mayor a $0.00.', 'error');
      return;
    }
    if (!folio) {
      showToast('Ingresa el folio o referencia del comprobante.', 'error');
      return;
    }
    if (!state.receiptPhotoDataUrl) {
      showToast('Adjunta la foto del comprobante de depósito.', 'error');
      return;
    }

    const ctx = Ledger.getPendingDepositContext();
    if (amount > ctx.expectedAvailable + 0.01) {
      const ok = window.confirm(
        `El depósito (${formatCurrency(amount)}) supera el efectivo esperado en caja (${formatCurrency(ctx.expectedAvailable)}). ¿Deseas registrarlo de todas formas?`
      );
      if (!ok) return;
    }

    const res = Ledger.registerSantanderDeposit({
      dateKey,
      amount,
      folio,
      notes,
      receiptPhoto: state.receiptPhotoDataUrl,
      userObj: activeUser,
    });

    if (!res || !res.ok) {
      showToast((res && res.error) || 'No se pudo registrar el depósito.', 'error');
      return;
    }

    document.getElementById('dep-amount').value = '';
    document.getElementById('dep-folio').value = '';
    document.getElementById('dep-notes').value = '';
    clearReceiptPhoto();
    renderAll();
    showToast(
      `Depósito de ${formatCurrency(res.record.amount)} registrado. Fondo restante en caja: ${formatCurrency(res.remainingFund)}.`,
      'success'
    );
  }

  function clearReceiptPhoto() {
    state.receiptPhotoDataUrl = '';
    state.receiptPhotoName = '';
    const input = document.getElementById('dep-photo-input');
    if (input) input.value = '';
    document.getElementById('dep-upload-placeholder').style.display = 'flex';
    document.getElementById('dep-upload-preview').style.display = 'none';
    document.getElementById('dep-preview-img').removeAttribute('src');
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

    document.querySelectorAll('.nav-btn[data-tab], .dep-quick-tabs .segmented-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('btn-dep-logout').addEventListener('click', () => {
      if (SessionMgr) SessionMgr.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.getElementById('btn-copy-santander').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(Ledger.SANTANDER_CARD);
        showToast(`Tarjeta Santander ${Ledger.SANTANDER_CARD} copiada.`, 'success');
      } catch {
        showToast(`Tarjeta Santander: ${Ledger.SANTANDER_CARD_FORMATTED}`, 'info');
      }
    });

    document.getElementById('dep-amount').addEventListener('input', updateLiveRemainingPreview);

    document.getElementById('btn-suggest-bills').addEventListener('click', (e) => {
      const val = e.currentTarget.dataset.amount;
      if (val) {
        document.getElementById('dep-amount').value = Number(val).toFixed(2);
        updateLiveRemainingPreview();
      }
    });

    document.getElementById('dep-photo-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressReceiptImage(file);
        state.receiptPhotoDataUrl = dataUrl;
        state.receiptPhotoName = file.name || 'Comprobante';
        document.getElementById('dep-preview-img').src = dataUrl;
        document.getElementById('dep-preview-name').textContent = state.receiptPhotoName;
        document.getElementById('dep-upload-placeholder').style.display = 'none';
        document.getElementById('dep-upload-preview').style.display = 'flex';
      } catch (err) {
        showToast(err.message || 'Error al cargar comprobante.', 'error');
        clearReceiptPhoto();
      }
    });

    document.getElementById('btn-remove-photo').addEventListener('click', clearReceiptPhoto);
    document.getElementById('form-register-deposit').addEventListener('submit', handleDepositSubmit);

    document.addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view-receipt]');
      if (viewBtn) openReceiptViewer(viewBtn.dataset.viewReceipt);
    });

    document.getElementById('btn-close-viewer').addEventListener('click', closeReceiptViewer);
    document.getElementById('btn-close-viewer-footer').addEventListener('click', closeReceiptViewer);
    document.getElementById('modal-receipt-viewer').addEventListener('click', (e) => {
      if (e.target.id === 'modal-receipt-viewer') closeReceiptViewer();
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
    document.getElementById('btn-hist-month').addEventListener('click', () => {
      const now = new Date();
      state.histFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      state.histTo = getLocalDateKey(now);
      document.getElementById('hist-from').value = state.histFrom;
      document.getElementById('hist-to').value = state.histTo;
      renderAll();
    });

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
    document.getElementById('dep-user-badge').textContent = `${activeUser.name} · ${activeUser.role}`;
    const todayKey = getLocalDateKey(new Date());
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    document.getElementById('dep-date').value = todayKey;
    state.histFrom = monthStart;
    state.histTo = todayKey;
    document.getElementById('hist-from').value = monthStart;
    document.getElementById('hist-to').value = todayKey;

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
