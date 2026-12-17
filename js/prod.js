(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const SessionMgr = window.TBSessionManager;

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

  if (SessionMgr && !SessionMgr.hasSectionAccess('prod', activeUser)) {
    window.location.replace('menu.html?denied=section');
    return;
  }

  // Claves 100% aisladas de Servicios (pv.html)
  const STORAGE_KEYS = {
    products: 'tb_prod_items',
    sales: 'tb_prod_sales',
    expenses: 'tb_prod_expenses',
    cashMoves: 'tb_prod_cash_moves',
    stockMoves: 'tb_prod_stock_moves',
    cashRegister: 'tb_prod_cash_register',
    cashHistory: 'tb_prod_cash_history',
    nextFolio: 'tb_prod_next_folio',
  };

  const PROD_CONFIG_ACCESS_DIGEST = '94607e41:c8695f3d';

  function hashAccessKey(str) {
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

  function verifyProdConfigKey(rawInput) {
    return hashAccessKey(String(rawInput || '').trim()) === PROD_CONFIG_ACCESS_DIGEST;
  }

  function isPrivilegedProdConfigRole() {
    const role = String((activeUser && activeUser.role) || '');
    return role === 'Administrador' || role === 'Gerente';
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function loadJsonObject(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  function roundMoney(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  function formatMoney(v) {
    const n = Number(v) || 0;
    const sign = n < 0 ? '-' : '';
    return `${sign}$${Math.abs(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

  function getLocalDateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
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

  const state = {
    activeTab: 'vender',
    histTab: 'ventas',
    invFilter: 'all',
    invSearch: '',
    posSearch: '',
    posCategory: 'Todas',
    sidebarCollapsed: true,
    products: loadJson(STORAGE_KEYS.products, []),
    sales: loadJson(STORAGE_KEYS.sales, []),
    expenses: loadJson(STORAGE_KEYS.expenses, []),
    cashMoves: loadJson(STORAGE_KEYS.cashMoves, []),
    stockMoves: loadJson(STORAGE_KEYS.stockMoves, []),
    cashRegister: loadJsonObject(STORAGE_KEYS.cashRegister, null),
    cashHistory: loadJson(STORAGE_KEYS.cashHistory, []),
    nextFolio: Number(localStorage.getItem(STORAGE_KEYS.nextFolio) || 1) || 1,
    cart: [],
    configUnlocked: false,
    editingProductId: null,
    restockingProductId: null,
  };

  function reloadFromStorage() {
    state.products = loadJson(STORAGE_KEYS.products, []);
    state.sales = loadJson(STORAGE_KEYS.sales, []);
    state.expenses = loadJson(STORAGE_KEYS.expenses, []);
    state.cashMoves = loadJson(STORAGE_KEYS.cashMoves, []);
    state.stockMoves = loadJson(STORAGE_KEYS.stockMoves, []);
    state.cashRegister = loadJsonObject(STORAGE_KEYS.cashRegister, null);
    state.cashHistory = loadJson(STORAGE_KEYS.cashHistory, []);
    state.nextFolio = Number(localStorage.getItem(STORAGE_KEYS.nextFolio) || 1) || 1;
  }

  function isProductRegisterOpen() {
    return Boolean(state.cashRegister && state.cashRegister.openedAt && !state.cashRegister.closedAt);
  }

  function formatFolio(num) {
    return `PRD-${String(num || 1).padStart(4, '0')}`;
  }

  function getLastCutMs() {
    return state.cashHistory.reduce((mx, h) => {
      const t = new Date((h && h.closedAt) || 0).getTime();
      return Number.isFinite(t) ? Math.max(mx, t) : mx;
    }, 0);
  }

  function getUnclosedSales() {
    const lastCutMs = getLastCutMs();
    return state.sales.filter((s) => {
      if (!s || s.closedInCutId) return false;
      if (lastCutMs === 0) return true;
      const ts = new Date(s.timestamp || 0).getTime();
      return !Number.isFinite(ts) || ts > lastCutMs;
    });
  }

  function getUnclosedExpenses() {
    const lastCutMs = getLastCutMs();
    return state.expenses.filter((e) => {
      if (!e || e.closedInCutId) return false;
      if (lastCutMs === 0) return true;
      const ts = new Date(e.timestamp || 0).getTime();
      return !Number.isFinite(ts) || ts > lastCutMs;
    });
  }

  function getUnclosedManualCashMoves() {
    return state.cashMoves.filter((m) => m && !m.closedInCutId);
  }

  function computeProductCurrentBalance() {
    const totalSalesIngresos = roundMoney(
      state.sales.reduce((sum, s) => sum + (Number((s && s.totalSale) || 0)), 0)
    );
    const totalManualIngresos = roundMoney(
      state.cashMoves
        .filter((m) => m && m.type === 'ingreso')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
    );
    const totalIngresos = roundMoney(totalSalesIngresos + totalManualIngresos);

    const totalExpenses = roundMoney(
      state.expenses.reduce((sum, e) => sum + (Number((e && e.amount) || 0)), 0)
    );
    const totalManualSalidas = roundMoney(
      state.cashMoves
        .filter((m) => m && m.type === 'salida')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
    );
    const totalEgresos = roundMoney(totalExpenses + totalManualSalidas);
    const saldoActual = roundMoney(totalIngresos - totalEgresos);

    return {
      totalSalesIngresos,
      totalManualIngresos,
      totalIngresos,
      totalExpenses,
      totalManualSalidas,
      totalEgresos,
      saldoActual,
    };
  }

  function computeProductCutSummary() {
    const unclosedSales = getUnclosedSales();
    const unclosedExpenses = getUnclosedExpenses();
    const unclosedManualMoves = getUnclosedManualCashMoves();

    let efectivo = 0;
    let tarjeta = 0;
    let transferencia = 0;
    let aplazo = 0;
    unclosedSales.forEach((s) => {
      const amt = roundMoney(s.totalSale);
      if (s.paymentMethod === 'Tarjeta') tarjeta += amt;
      else if (s.paymentMethod === 'Transferencia') transferencia += amt;
      else if (s.paymentMethod === 'Aplazo') aplazo += amt;
      else efectivo += amt;
    });

    const manualIngresos = roundMoney(
      unclosedManualMoves
        .filter((m) => m.type === 'ingreso')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
    );
    const manualIngresosCount = unclosedManualMoves.filter((m) => m.type === 'ingreso').length;
    const manualSalidas = roundMoney(
      unclosedManualMoves
        .filter((m) => m.type === 'salida')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
    );
    const manualSalidasCount = unclosedManualMoves.filter((m) => m.type === 'salida').length;

    const regularExpensesSum = roundMoney(
      unclosedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    );
    const gastosProductos = roundMoney(regularExpensesSum + manualSalidas);
    const opening = isProductRegisterOpen() ? roundMoney(state.cashRegister.openingAmount || 0) : 0;
    const totalVendido = roundMoney(efectivo + tarjeta + transferencia + aplazo);
    const efectivoNetoGaveta = roundMoney(opening + efectivo + manualIngresos - gastosProductos);

    return {
      opening,
      salesCount: unclosedSales.length,
      expensesCount: unclosedExpenses.length + manualSalidasCount,
      regularExpensesCount: unclosedExpenses.length,
      manualIngresosCount,
      manualSalidasCount,
      manualMovesCount: unclosedManualMoves.length,
      efectivo: roundMoney(efectivo),
      tarjeta: roundMoney(tarjeta),
      transferencia: roundMoney(transferencia),
      aplazo: roundMoney(aplazo),
      manualIngresos,
      manualSalidas,
      regularExpensesSum,
      gastosProductos,
      efectivoNetoGaveta,
      totalVendido,
      unclosedSales,
      unclosedExpenses,
      unclosedManualMoves,
    };
  }

  function setModalOpen(modalId, isOpen) {
    const el = document.getElementById(modalId);
    if (!el) return;
    el.classList.toggle('open', Boolean(isOpen));
  }

  function logStockMovement({ product, type, qtyDelta, previousStock, newStock, note }) {
    state.stockMoves.unshift({
      id: generateId('mv'),
      productId: product.id,
      sku: product.sku || '',
      productName: product.name,
      type,
      qtyDelta: Number(qtyDelta) || 0,
      previousStock: Number(previousStock) || 0,
      newStock: Number(newStock) || 0,
      note: String(note || '').trim(),
      timestamp: new Date().toISOString(),
      dateKey: getLocalDateKey(new Date()),
      byUsername: activeUser.username,
      byName: activeUser.name || activeUser.username,
    });
    saveJson(STORAGE_KEYS.stockMoves, state.stockMoves);
  }

  // =========================================================================
  // RENDERING
  // =========================================================================

  function renderTopAndSidebar() {
    const activeProds = state.products.filter((p) => p.active !== false);
    const lowCount = activeProds.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= Number(p.minStock || 0)).length;
    const outCount = activeProds.filter((p) => Number(p.stock) <= 0).length;
    const cutSum = computeProductCutSummary();
    const bal = computeProductCurrentBalance();

    document.getElementById('prod-side-count').textContent = String(activeProds.length);
    document.getElementById('prod-side-low').textContent = String(lowCount + outCount);
    document.getElementById('prod-side-unclosed').textContent = formatMoney(cutSum.totalVendido);
    const sideSaldoEl = document.getElementById('prod-side-saldo');
    if (sideSaldoEl) {
      sideSaldoEl.textContent = formatMoney(bal.saldoActual);
      sideSaldoEl.style.color = bal.saldoActual < 0 ? 'var(--danger, #b91c1c)' : '#15803d';
    }
    const stripSaldoEl = document.getElementById('prod-saldo-actual-badge');
    if (stripSaldoEl) {
      stripSaldoEl.textContent = formatMoney(bal.saldoActual);
      stripSaldoEl.style.color = bal.saldoActual < 0 ? 'var(--danger, #b91c1c)' : '#15803d';
    }

    const open = isProductRegisterOpen();
    const pill = document.getElementById('prod-cash-status-pill');
    const dot = document.getElementById('prod-cash-dot');
    const openBtn = document.getElementById('btn-prod-open-register');
    const gate = document.getElementById('pos-register-gate');
    if (pill) {
      pill.textContent = open
        ? `Caja Productos · Fondo ${formatMoney(state.cashRegister.openingAmount)}`
        : 'Caja Productos Cerrada';
    }
    if (dot) dot.classList.toggle('closed', !open);
    if (openBtn) openBtn.style.display = open ? 'none' : 'none';
    if (gate) gate.style.display = open ? 'none' : 'flex';

    const reminder = document.getElementById('prod-cut-reminder');
    if (reminder) {
      if (cutSum.salesCount > 0 && cutSum.totalVendido > 0) {
        reminder.style.display = 'flex';
        document.getElementById('prod-reminder-amount').textContent = formatMoney(cutSum.totalVendido);
        document.getElementById('prod-reminder-detail').textContent = `${cutSum.salesCount} venta(s)`;
      } else {
        reminder.style.display = 'none';
      }
    }
  }

  function renderPosCatalog() {
    const activeProds = state.products.filter((p) => p.active !== false);
    const categories = ['Todas', ...new Set(activeProds.map((p) => p.category || 'General'))];
    if (!categories.includes(state.posCategory)) state.posCategory = 'Todas';

    document.getElementById('pos-prod-cat-pills').innerHTML = categories.map((cat) => `
      <button type="button" class="pill-btn ${state.posCategory === cat ? 'active' : ''}" data-pos-cat="${escapeHtml(cat)}">
        ${escapeHtml(cat)}
      </button>
    `).join('');

    const q = state.posSearch.trim().toLowerCase();
    const filtered = activeProds.filter((p) => {
      if (state.posCategory !== 'Todas' && (p.category || 'General') !== state.posCategory) return false;
      if (q) {
        const hay = `${p.name || ''} ${p.sku || ''} ${p.brand || ''} ${p.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = document.getElementById('pos-prod-catalog-list');
    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3>Sin productos aún</h3><p>Agrega tu primer producto usando el botón "+ Producto" o desde Inventario &amp; Stock.</p></div>`;
      return;
    }

    container.innerHTML = filtered.map((p) => {
      const stk = Number(p.stock) || 0;
      const minStk = Number(p.minStock || 0);
      const isOut = stk <= 0;
      const isLow = !isOut && stk <= minStk;
      const badgeCls = isOut ? 'out' : (isLow ? 'low' : 'ok');
      const badgeTxt = isOut ? 'Agotado' : (isLow ? `Stock bajo: ${stk}` : `Stock: ${stk}`);
      const inCartItem = state.cart.find((c) => c.productId === p.id);
      const inCartQty = inCartItem ? Number(inCartItem.qty || 0) : 0;
      const initials = String(p.name || 'TB').trim().slice(0, 2).toUpperCase();

      return `
        <button type="button" class="prod-item-card ${isOut ? 'out-of-stock' : ''} ${inCartQty > 0 ? 'in-cart' : ''}" data-add-prod="${escapeHtml(p.id)}" ${isOut ? 'disabled' : ''}>
          <div class="prod-item-card-top">
            <span class="prod-item-cat">${escapeHtml(p.category || 'General')}</span>
            <span class="prod-stock-badge ${badgeCls} tabular">${badgeTxt}</span>
          </div>
          <div class="prod-item-mid">
            <span class="prod-item-monogram" aria-hidden="true">${escapeHtml(initials)}</span>
            <div class="prod-item-titles">
              <span class="prod-item-name">${escapeHtml(p.name)}</span>
              ${p.brand || p.sku ? `<span class="prod-item-brand">${escapeHtml([p.brand, p.sku].filter(Boolean).join(' · '))}</span>` : ''}
            </div>
          </div>
          <div class="prod-item-bottom">
            <span class="prod-item-price tabular">${formatMoney(p.price)}</span>
            <span class="prod-item-add-chip">${isOut ? 'Agotado' : (inCartQty > 0 ? `✓ ${inCartQty} en ticket` : '+ Agregar')}</span>
          </div>
        </button>
      `;
    }).join('');
  }

  function getCartTotals() {
    const subtotal = roundMoney(state.cart.reduce((s, it) => s + it.price * it.qty, 0));
    const discEl = document.getElementById('pos-discount');
    const rawDisc = discEl ? Number(discEl.value) : 0;
    const discount = Number.isFinite(rawDisc) && rawDisc > 0 ? Math.min(subtotal, roundMoney(rawDisc)) : 0;
    const total = roundMoney(Math.max(0, subtotal - discount));
    return { subtotal, discount, total };
  }

  function setPaymentMethod(method) {
    const allowed = ['Efectivo', 'Tarjeta', 'Transferencia', 'Aplazo'];
    const target = allowed.includes(method) ? method : 'Efectivo';
    const hidden = document.getElementById('pos-payment-method');
    if (hidden) hidden.value = target;
    document.querySelectorAll('#pos-pay-pills .prod-pay-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.payMethod === target);
    });
  }

  function renderCart() {
    document.getElementById('pos-ticket-folio-label').textContent = `Folio ${formatFolio(state.nextFolio)}`;
    const container = document.getElementById('pos-ticket-items');

    if (!state.cart.length) {
      container.innerHTML = `<div class="empty-state">Toca un producto del catálogo para agregarlo al ticket.</div>`;
    } else {
      container.innerHTML = state.cart.map((item) => `
        <div class="prod-cart-row">
          <div class="prod-cart-info">
            <strong>${escapeHtml(item.name)}</strong>
            <span class="tabular">${formatMoney(item.price)} c/u · Subt: ${formatMoney(item.price * item.qty)}</span>
          </div>
          <div class="prod-qty-ctrl">
            <button type="button" class="prod-qty-btn" data-cart-dec="${escapeHtml(item.productId)}">−</button>
            <strong class="tabular" style="min-width:20px;text-align:center;">${item.qty}</strong>
            <button type="button" class="prod-qty-btn" data-cart-inc="${escapeHtml(item.productId)}">+</button>
          </div>
        </div>
      `).join('');
    }

    const { subtotal, discount, total } = getCartTotals();

    document.getElementById('pos-subtotal').textContent = formatMoney(subtotal);
    const discRow = document.getElementById('pos-discount-row');
    discRow.style.display = discount > 0 ? 'flex' : 'none';
    document.getElementById('pos-discount-display').textContent = `-${formatMoney(discount)}`;
    document.getElementById('pos-grand-total').textContent = formatMoney(total);
    if (document.getElementById('pos-prod-catalog-list')) {
      renderPosCatalog();
    }
  }

  function renderInventoryTab() {
    const prods = state.products.filter((p) => p.active !== false);
    const totalUnits = prods.reduce((s, p) => s + Math.max(0, Number(p.stock) || 0), 0);
    const lowList = prods.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= Number(p.minStock || 0));
    const outList = prods.filter((p) => Number(p.stock) <= 0);
    const invValue = roundMoney(prods.reduce((s, p) => s + Math.max(0, Number(p.stock) || 0) * (Number(p.price) || 0), 0));

    document.getElementById('inv-kpi-total').textContent = String(prods.length);
    document.getElementById('inv-kpi-units').textContent = String(totalUnits);
    document.getElementById('inv-kpi-low').textContent = String(lowList.length);
    document.getElementById('inv-kpi-out').textContent = String(outList.length);
    document.getElementById('inv-kpi-value').textContent = formatMoney(invValue);

    const q = state.invSearch.trim().toLowerCase();
    const filtered = prods.filter((p) => {
      const stk = Number(p.stock) || 0;
      const minStk = Number(p.minStock || 0);
      if (state.invFilter === 'low' && !(stk > 0 && stk <= minStk)) return false;
      if (state.invFilter === 'out' && !(stk <= 0)) return false;
      if (q) {
        const hay = `${p.name || ''} ${p.sku || ''} ${p.brand || ''} ${p.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    document.getElementById('inv-table-badge').textContent = `${filtered.length} productos`;
    const container = document.getElementById('inv-table-container');
    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state">No hay productos registrados en este filtro.</div>`;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Categoría</th>
            <th>Precio Venta</th>
            <th>Costo</th>
            <th>Stock</th>
            <th>Estado Stock</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((p) => {
            const stk = Number(p.stock) || 0;
            const minStk = Number(p.minStock || 0);
            let statusHtml = '<span class="prod-stock-badge ok">Óptimo</span>';
            if (stk <= 0) statusHtml = '<span class="prod-stock-badge out">Agotado</span>';
            else if (stk <= minStk) statusHtml = `<span class="prod-stock-badge low">Stock bajo (mín. ${minStk})</span>`;

            return `
              <tr>
                <td>
                  <strong>${escapeHtml(p.name)}</strong>
                  <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(p.sku ? `SKU: ${p.sku}` : '')} ${escapeHtml(p.brand ? `· ${p.brand}` : '')}</div>
                </td>
                <td><span class="badge badge-neutral">${escapeHtml(p.category || 'General')}</span></td>
                <td class="tabular"><strong>${formatMoney(p.price)}</strong></td>
                <td class="tabular">${formatMoney(p.cost || 0)}</td>
                <td class="tabular"><strong>${stk}</strong></td>
                <td>${statusHtml}</td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm" data-restock-prod="${escapeHtml(p.id)}">+ Stock</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${escapeHtml(p.id)}">Editar</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-del-prod="${escapeHtml(p.id)}">Quitar</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function renderExpectedCashBanner(cashElId, breakdownElId, badgeElId) {
    const cutSum = computeProductCutSummary();
    const bal = computeProductCurrentBalance();
    const open = isProductRegisterOpen();
    const cashEl = document.getElementById(cashElId);
    const breakdownEl = document.getElementById(breakdownElId);
    const badgeEl = badgeElId ? document.getElementById(badgeElId) : null;

    if (cashEl) {
      cashEl.textContent = formatMoney(cutSum.efectivoNetoGaveta);
      cashEl.style.color = cutSum.efectivoNetoGaveta < 0 ? 'var(--danger, #b91c1c)' : 'var(--ink, #17131a)';
    }
    if (badgeEl) {
      badgeEl.className = open ? 'badge badge-station' : 'badge badge-neutral';
      badgeEl.textContent = open
        ? `Caja abierta · Apertura ${formatMoney(cutSum.opening)}`
        : 'Caja Productos cerrada';
    }
    if (breakdownEl) {
      breakdownEl.textContent = `Apertura ${formatMoney(cutSum.opening)} + Ventas efec. ${formatMoney(cutSum.efectivo)} + Ingresos manuales ${formatMoney(cutSum.manualIngresos)} − Salidas ${formatMoney(cutSum.gastosProductos)}`;
    }

    const saldoMappings = [
      { valId: 'prod-saldo-actual-exp', subId: 'prod-saldo-actual-exp-breakdown' },
      { valId: 'prod-saldo-actual-cfg', subId: 'prod-saldo-actual-cfg-breakdown' },
    ];
    saldoMappings.forEach(({ valId, subId }) => {
      const valEl = document.getElementById(valId);
      const subEl = document.getElementById(subId);
      if (valEl) {
        valEl.textContent = formatMoney(bal.saldoActual);
        valEl.style.color = bal.saldoActual < 0 ? 'var(--danger, #b91c1c)' : '#15803d';
      }
      if (subEl) {
        subEl.textContent = `+ Ingresos totales ${formatMoney(bal.totalIngresos)} (Ventas ${formatMoney(bal.totalSalesIngresos)} + Manuales ${formatMoney(bal.totalManualIngresos)}) − Egresos totales ${formatMoney(bal.totalEgresos)}`;
      }
    });
  }

  function renderExpensesTab() {
    renderExpectedCashBanner('exp-expected-cash', 'exp-expected-breakdown', 'exp-cash-status-badge');

    const manualOuts = state.cashMoves
      .filter((m) => m && m.type === 'salida')
      .map((m) => ({
        ...m,
        category: 'Manual (Configuración)',
        isManualMove: true,
      }));
    const combinedExpenses = [...state.expenses, ...manualOuts].sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );

    document.getElementById('exp-table-badge').textContent = `${combinedExpenses.length} salidas`;
    const container = document.getElementById('exp-table-container');
    if (!combinedExpenses.length) {
      container.innerHTML = `<div class="empty-state">No hay salidas de dinero registradas en productos.</div>`;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha / Hora</th>
            <th>Categoría</th>
            <th>Concepto</th>
            <th>Monto</th>
            <th>Estado Corte</th>
            <th>Registró</th>
          </tr>
        </thead>
        <tbody>
          ${combinedExpenses.map((ex) => `
            <tr>
              <td class="tabular">${escapeHtml(ex.isManualMove ? `${ex.dateKey || ''} · ${formatDateTime(ex.timestamp)}` : formatDateTime(ex.timestamp))}</td>
              <td><span class="badge ${ex.isManualMove ? 'badge-station' : 'badge-neutral'}">${escapeHtml(ex.category || 'Gasto')}</span></td>
              <td>
                <strong>${escapeHtml(ex.reason)}</strong>
                ${ex.notes ? `<div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(ex.notes)}</div>` : ''}
              </td>
              <td class="tabular" style="color:var(--danger);"><strong>-${formatMoney(ex.amount)}</strong></td>
              <td>${ex.closedInCutId ? '<span class="badge badge-success">Con corte</span>' : '<span class="badge badge-station">Turno actual</span>'}</td>
              <td>${escapeHtml(ex.registeredByName || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function renderConfigTab() {
    renderExpectedCashBanner('cfg-expected-cash', 'cfg-expected-breakdown', null);

    const canEdit = isPrivilegedProdConfigRole();
    const lockBanner = document.getElementById('prod-config-role-lock');
    const submitBtn = document.getElementById('btn-pm-submit');
    if (lockBanner) lockBanner.style.display = canEdit ? 'none' : 'block';
    if (submitBtn) submitBtn.disabled = !canEdit;

    const sorted = [...state.cashMoves].sort(
      (a, b) => new Date(b.timestamp || b.dateKey || 0).getTime() - new Date(a.timestamp || a.dateKey || 0).getTime()
    );
    const badgeEl = document.getElementById('pm-table-badge');
    const container = document.getElementById('pm-table-container');
    if (badgeEl) badgeEl.textContent = `${sorted.length} movimientos`;
    if (!container) return;

    if (!sorted.length) {
      container.innerHTML = '<div class="empty-state">Aún no hay ingresos o salidas manuales registrados en Productos.</div>';
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha Movimiento</th>
            <th>Tipo</th>
            <th>Concepto</th>
            <th>Monto</th>
            <th>Estado</th>
            <th>Registró</th>
            <th style="text-align:right;">Acción</th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map((m) => {
            const isIngreso = m.type === 'ingreso';
            return `
              <tr>
                <td class="tabular"><strong>${escapeHtml(m.dateKey || '—')}</strong><div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(formatDateTime(m.timestamp))}</div></td>
                <td><span class="badge ${isIngreso ? 'badge-success' : 'badge-danger'}">${isIngreso ? 'Ingreso (+)' : 'Salida (−)'}</span></td>
                <td>
                  <strong>${escapeHtml(m.reason || '—')}</strong>
                  ${m.notes ? `<div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(m.notes)}</div>` : ''}
                </td>
                <td class="tabular" style="color:${isIngreso ? '#15803d' : 'var(--danger)'};">
                  <strong>${isIngreso ? '+' : '-'}${formatMoney(m.amount)}</strong>
                </td>
                <td>${m.closedInCutId ? '<span class="badge badge-success">Con corte</span>' : '<span class="badge badge-station">Turno actual</span>'}</td>
                <td>${escapeHtml(m.registeredByName || '—')} <span style="font-size:0.72rem;color:var(--text-muted);">(${escapeHtml(m.registeredByRole || '')})</span></td>
                <td style="text-align:right;">
                  ${canEdit && !m.closedInCutId ? `<button type="button" class="btn-danger-ghost" data-delete-pm="${escapeHtml(m.id)}">Eliminar</button>` : '—'}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function renderHistoryTab() {
    const titleEl = document.getElementById('hist-table-title');
    const badgeEl = document.getElementById('hist-table-badge');
    const container = document.getElementById('hist-table-container');

    if (state.histTab === 'ventas') {
      titleEl.textContent = 'Bitácora de Ventas de Productos';
      badgeEl.textContent = `${state.sales.length} ventas`;
      if (!state.sales.length) {
        container.innerHTML = '<div class="empty-state">Aún no se han registrado ventas de productos.</div>';
        return;
      }
      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha / Hora</th>
              <th>Folio</th>
              <th>Productos</th>
              <th>Método</th>
              <th>Total</th>
              <th>Corte</th>
              <th>Cajero</th>
            </tr>
          </thead>
          <tbody>
            ${state.sales.map((s) => `
              <tr>
                <td class="tabular">${escapeHtml(formatDateTime(s.timestamp))}</td>
                <td class="tabular"><strong>${escapeHtml(s.folio)}</strong></td>
                <td>${(s.items || []).map((i) => `${escapeHtml(i.qty)}x ${escapeHtml(i.name)}`).join(', ')}</td>
                <td><span class="badge badge-neutral">${escapeHtml(s.paymentMethod)}</span></td>
                <td class="tabular"><strong>${formatMoney(s.totalSale)}</strong></td>
                <td>${s.closedInCutId ? '<span class="badge badge-success">Cerrada</span>' : '<span class="badge badge-danger">Pendiente corte</span>'}</td>
                <td>${escapeHtml(s.cashierName || '—')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (state.histTab === 'stock') {
      titleEl.textContent = 'Seguimiento de Stock (Entradas, Ventas y Ajustes)';
      badgeEl.textContent = `${state.stockMoves.length} movimientos`;
      if (!state.stockMoves.length) {
        container.innerHTML = '<div class="empty-state">Sin movimientos de inventario aún.</div>';
        return;
      }
      container.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha / Hora</th>
              <th>Producto</th>
              <th>Tipo</th>
              <th>Cantidad</th>
              <th>Stock Antes → Después</th>
              <th>Nota</th>
              <th>Usuario</th>
            </tr>
          </thead>
          <tbody>
            ${state.stockMoves.map((m) => `
              <tr>
                <td class="tabular">${escapeHtml(formatDateTime(m.timestamp))}</td>
                <td><strong>${escapeHtml(m.productName)}</strong></td>
                <td><span class="badge badge-neutral">${escapeHtml(m.type)}</span></td>
                <td class="tabular" style="color:${m.qtyDelta >= 0 ? '#15803d' : 'var(--danger)'};">
                  <strong>${m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}</strong>
                </td>
                <td class="tabular">${m.previousStock} → <strong>${m.newStock}</strong></td>
                <td>${escapeHtml(m.note || '—')}</td>
                <td>${escapeHtml(m.byName || '—')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      return;
    }

    titleEl.textContent = 'Cortes de Caja Realizados (Productos)';
    badgeEl.textContent = `${state.cashHistory.length} cortes`;
    if (!state.cashHistory.length) {
      container.innerHTML = '<div class="empty-state">Aún no se han realizado cortes de caja de productos.</div>';
      return;
    }
    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha / Hora Corte</th>
            <th>Apertura</th>
            <th>Efectivo</th>
            <th>Tarjeta</th>
            <th>Transferencia</th>
            <th>Aplazo</th>
            <th>Salidas (-)</th>
            <th>Efectivo Gaveta</th>
            <th>Total Vendido</th>
            <th>Cerró</th>
          </tr>
        </thead>
        <tbody>
          ${state.cashHistory.map((h) => `
            <tr>
              <td class="tabular">${escapeHtml(formatDateTime(h.closedAt))}</td>
              <td class="tabular">${formatMoney(h.openingAmount)}</td>
              <td class="tabular">${formatMoney(h.efectivo)}</td>
              <td class="tabular">${formatMoney(h.tarjeta)}</td>
              <td class="tabular">${formatMoney(h.transferencia)}</td>
              <td class="tabular">${formatMoney(h.aplazo || 0)}</td>
              <td class="tabular" style="color:var(--danger);">-${formatMoney(h.gastosProductos)}</td>
              <td class="tabular"><strong>${formatMoney(h.efectivoNetoGaveta)}</strong></td>
              <td class="tabular"><strong>${formatMoney(h.totalVendido)}</strong></td>
              <td>${escapeHtml(h.closedByName || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function renderAll() {
    renderTopAndSidebar();
    renderPosCatalog();
    renderCart();
    renderInventoryTab();
    renderExpensesTab();
    renderHistoryTab();
    renderConfigTab();
  }

  // =========================================================================
  // ACTIONS & MODALS
  // =========================================================================

  function addToCart(productId) {
    if (!isProductRegisterOpen()) {
      openRegisterModal();
      showToast('Primero abre la Caja de Productos para poder vender.', 'info');
      return;
    }
    const prod = state.products.find((p) => String(p.id) === String(productId) && p.active !== false);
    if (!prod || Number(prod.stock) <= 0) {
      showToast('Producto sin existencias en stock.', 'error');
      return;
    }
    const existing = state.cart.find((c) => String(c.productId) === String(prod.id));
    if (existing) {
      if (existing.qty + 1 > Number(prod.stock)) {
        showToast(`Solo hay ${prod.stock} unidad(es) disponibles de "${prod.name}".`, 'error');
        return;
      }
      existing.qty += 1;
    } else {
      state.cart.push({
        productId: prod.id,
        sku: prod.sku || '',
        name: prod.name,
        price: roundMoney(prod.price),
        cost: roundMoney(prod.cost || 0),
        qty: 1,
      });
    }
    renderCart();
  }

  function handleCheckout() {
    if (!isProductRegisterOpen()) {
      openRegisterModal();
      return;
    }
    if (!state.cart.length) {
      showToast('Agrega al menos un producto al ticket.', 'error');
      return;
    }

    // Re-validate stock live before committing
    for (const item of state.cart) {
      const prod = state.products.find((p) => String(p.id) === String(item.productId));
      if (!prod || Number(prod.stock) < item.qty) {
        showToast(`Stock insuficiente para "${item.name}".`, 'error');
        return;
      }
    }

    const subtotal = roundMoney(state.cart.reduce((s, it) => s + it.price * it.qty, 0));
    const rawDisc = Number(document.getElementById('pos-discount').value);
    const discount = Number.isFinite(rawDisc) && rawDisc > 0 ? Math.min(subtotal, roundMoney(rawDisc)) : 0;
    const totalSale = roundMoney(Math.max(0, subtotal - discount));
    const paymentMethod = document.getElementById('pos-payment-method').value || 'Efectivo';
    const clientName = (document.getElementById('pos-client-name').value || '').trim() || 'Público general';
    const now = new Date();
    const folio = formatFolio(state.nextFolio);

    // Deduct stock + log movements
    state.cart.forEach((item) => {
      const prod = state.products.find((p) => String(p.id) === String(item.productId));
      if (prod) {
        const prev = Number(prod.stock) || 0;
        const next = Math.max(0, prev - item.qty);
        prod.stock = next;
        prod.updatedAt = now.toISOString();
        logStockMovement({
          product: prod,
          type: 'venta',
          qtyDelta: -item.qty,
          previousStock: prev,
          newStock: next,
          note: `Venta productos ${folio}`,
        });
      }
    });
    saveJson(STORAGE_KEYS.products, state.products);

    const saleRecord = {
      id: generateId('psale'),
      folio,
      dateKey: getLocalDateKey(now),
      timestamp: now.toISOString(),
      items: state.cart.map((it) => ({
        ...it,
        subtotal: roundMoney(it.price * it.qty),
      })),
      subtotal,
      discount,
      totalSale,
      paymentMethod,
      clientName,
      cashierUsername: activeUser.username,
      cashierName: activeUser.name || activeUser.username,
      shiftId: state.cashRegister ? state.cashRegister.id : '',
      closedInCutId: null,
    };

    state.sales.unshift(saleRecord);
    saveJson(STORAGE_KEYS.sales, state.sales);
    state.nextFolio += 1;
    localStorage.setItem(STORAGE_KEYS.nextFolio, String(state.nextFolio));

    state.cart = [];
    document.getElementById('pos-discount').value = '0';
    document.getElementById('pos-client-name').value = '';
    renderAll();

    showReceiptModal(saleRecord);
    showToast(`Venta de productos ${folio} cobrada (${formatMoney(totalSale)}).`, 'success');
  }

  function showReceiptModal(sale) {
    document.getElementById('prod-rec-meta').textContent =
      `Folio ${sale.folio} · ${sale.paymentMethod} · ${sale.clientName}`;
    document.getElementById('prod-rec-body').innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;font-size:0.88rem;">
        ${(sale.items || []).map((it) => `
          <div style="display:flex;justify-content:space-between;gap:10px;">
            <span>${it.qty}x ${escapeHtml(it.name)}</span>
            <strong class="tabular">${formatMoney(it.subtotal)}</strong>
          </div>
        `).join('')}
        ${sale.discount > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--danger);"><span>Descuento</span><strong>-${formatMoney(sale.discount)}</strong></div>` : ''}
        <div style="height:1px;background:var(--border);margin:4px 0;"></div>
        <div style="display:flex;justify-content:space-between;font-size:1.05rem;font-weight:800;">
          <span>Total Pagado</span>
          <strong class="tabular">${formatMoney(sale.totalSale)}</strong>
        </div>
      </div>
    `;
    setModalOpen('modal-prod-receipt', true);
  }

  function openRegisterModal() {
    document.getElementById('prod-open-amount').value = '0';
    document.getElementById('prod-open-notes').value = '';
    setModalOpen('modal-prod-open-cash', true);
  }

  function handleOpenProductRegister(e) {
    e.preventDefault();
    const amt = roundMoney(document.getElementById('prod-open-amount').value);
    if (!Number.isFinite(amt) || amt < 0) {
      showToast('Ingresa un monto de apertura válido.', 'error');
      return;
    }
    const now = new Date();
    state.cashRegister = {
      id: generateId('pcash'),
      openedAt: now.toISOString(),
      openedDateKey: getLocalDateKey(now),
      openedByUsername: activeUser.username,
      openedByName: activeUser.name || activeUser.username,
      openingAmount: amt,
      notes: (document.getElementById('prod-open-notes').value || '').trim(),
      closedAt: null,
    };
    saveJson(STORAGE_KEYS.cashRegister, state.cashRegister);
    setModalOpen('modal-prod-open-cash', false);
    renderAll();
    showToast(`Caja de Productos aperturada con ${formatMoney(amt)}.`, 'success');
  }

  function openProductFormModal(productId = null) {
    state.editingProductId = productId;
    const prod = productId ? state.products.find((p) => String(p.id) === String(productId)) : null;
    document.getElementById('prod-form-title').textContent = prod ? 'Editar Producto' : 'Ingresar Producto Nuevo';
    document.getElementById('pf-name').value = prod ? prod.name : '';
    document.getElementById('pf-sku').value = prod ? (prod.sku || '') : '';
    document.getElementById('pf-category').value = prod ? (prod.category || 'General') : 'General';
    document.getElementById('pf-brand').value = prod ? (prod.brand || '') : '';
    document.getElementById('pf-price').value = prod ? String(prod.price) : '';
    document.getElementById('pf-cost').value = prod ? String(prod.cost || 0) : '0';
    document.getElementById('pf-stock').value = prod ? String(prod.stock || 0) : '0';
    document.getElementById('pf-min-stock').value = prod ? String(prod.minStock != null ? prod.minStock : 3) : '3';
    setModalOpen('modal-prod-form', true);
  }

  function handleSaveProductForm(e) {
    e.preventDefault();
    const name = document.getElementById('pf-name').value.trim();
    const sku = document.getElementById('pf-sku').value.trim();
    const category = document.getElementById('pf-category').value.trim() || 'General';
    const brand = document.getElementById('pf-brand').value.trim();
    const price = roundMoney(document.getElementById('pf-price').value);
    const cost = Math.max(0, roundMoney(document.getElementById('pf-cost').value));
    const stock = Math.max(0, Math.floor(Number(document.getElementById('pf-stock').value) || 0));
    const minStock = Math.max(0, Math.floor(Number(document.getElementById('pf-min-stock').value) || 0));

    if (!name) {
      showToast('Escribe el nombre del producto.', 'error');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      showToast('Ingresa un precio de venta mayor a $0.00.', 'error');
      return;
    }

    const now = new Date().toISOString();
    if (state.editingProductId) {
      const existing = state.products.find((p) => String(p.id) === String(state.editingProductId));
      if (!existing) return;
      const prevStock = Number(existing.stock) || 0;
      existing.name = name;
      existing.sku = sku;
      existing.category = category;
      existing.brand = brand;
      existing.price = price;
      existing.cost = cost;
      existing.stock = stock;
      existing.minStock = minStock;
      existing.updatedAt = now;
      if (stock !== prevStock) {
        logStockMovement({
          product: existing,
          type: 'ajuste',
          qtyDelta: stock - prevStock,
          previousStock: prevStock,
          newStock: stock,
          note: 'Ajuste manual al editar producto',
        });
      }
      saveJson(STORAGE_KEYS.products, state.products);
      showToast(`Producto "${name}" actualizado.`, 'success');
    } else {
      const newProd = {
        id: generateId('prd'),
        name,
        sku,
        category,
        brand,
        price,
        cost,
        stock,
        minStock,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      state.products.unshift(newProd);
      saveJson(STORAGE_KEYS.products, state.products);
      if (stock > 0) {
        logStockMovement({
          product: newProd,
          type: 'nuevo',
          qtyDelta: stock,
          previousStock: 0,
          newStock: stock,
          note: 'Ingreso inicial de producto nuevo',
        });
      }
      showToast(`Producto "${name}" agregado al inventario.`, 'success');
    }

    setModalOpen('modal-prod-form', false);
    renderAll();
  }

  function openRestockModal(productId) {
    const prod = state.products.find((p) => String(p.id) === String(productId));
    if (!prod) return;
    state.restockingProductId = prod.id;
    document.getElementById('restock-prod-meta').textContent = `${prod.name} · Stock actual: ${prod.stock}`;
    document.getElementById('restock-qty').value = '1';
    document.getElementById('restock-note').value = '';
    setModalOpen('modal-prod-restock', true);
  }

  function handleRestockSubmit(e) {
    e.preventDefault();
    const prod = state.products.find((p) => String(p.id) === String(state.restockingProductId));
    if (!prod) return;
    const qty = Math.floor(Number(document.getElementById('restock-qty').value));
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('Ingresa una cantidad mayor a 0.', 'error');
      return;
    }
    const prev = Number(prod.stock) || 0;
    prod.stock = prev + qty;
    prod.updatedAt = new Date().toISOString();
    saveJson(STORAGE_KEYS.products, state.products);
    logStockMovement({
      product: prod,
      type: 'ingreso',
      qtyDelta: qty,
      previousStock: prev,
      newStock: prod.stock,
      note: document.getElementById('restock-note').value.trim() || 'Reabasto de inventario',
    });
    setModalOpen('modal-prod-restock', false);
    renderAll();
    showToast(`+${qty} unidades agregadas a "${prod.name}". Stock actual: ${prod.stock}.`, 'success');
  }

  function handleExpenseSubmit(e) {
    e.preventDefault();
    const category = document.getElementById('exp-category').value;
    const reason = document.getElementById('exp-reason').value.trim();
    const amount = roundMoney(document.getElementById('exp-amount').value);
    const notes = document.getElementById('exp-notes').value.trim();

    if (!reason) {
      showToast('Escribe el concepto de la salida de dinero.', 'error');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Ingresa un monto mayor a $0.00.', 'error');
      return;
    }

    const now = new Date();
    state.expenses.unshift({
      id: generateId('pexp'),
      dateKey: getLocalDateKey(now),
      timestamp: now.toISOString(),
      category,
      reason,
      amount,
      notes,
      registeredByUsername: activeUser.username,
      registeredByName: activeUser.name || activeUser.username,
      shiftId: isProductRegisterOpen() ? state.cashRegister.id : '',
      closedInCutId: null,
    });
    saveJson(STORAGE_KEYS.expenses, state.expenses);

    document.getElementById('exp-reason').value = '';
    document.getElementById('exp-amount').value = '';
    document.getElementById('exp-notes').value = '';
    renderAll();
    showToast(`Salida de ${formatMoney(amount)} registrada en Caja Productos.`, 'success');
  }

  function handleManualCashMoveSubmit(e) {
    e.preventDefault();
    if (!isPrivilegedProdConfigRole()) {
      showToast('Solo Administrador o Gerente puede registrar movimientos manuales en caja.', 'error');
      return;
    }

    const type = document.getElementById('pm-type').value === 'salida' ? 'salida' : 'ingreso';
    const dateKey = String(document.getElementById('pm-date').value || '').trim();
    const timeVal = String(document.getElementById('pm-time').value || '').trim() || '12:00';
    const amount = roundMoney(document.getElementById('pm-amount').value);
    const reason = document.getElementById('pm-reason').value.trim();
    const notes = document.getElementById('pm-notes').value.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      showToast('Selecciona una fecha válida para el movimiento.', 'error');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Ingresa un monto mayor a $0.00.', 'error');
      return;
    }
    if (!reason) {
      showToast('Escribe el concepto o motivo del movimiento.', 'error');
      return;
    }

    const parsedTs = new Date(`${dateKey}T${timeVal}:00`);
    const isoTs = Number.isNaN(parsedTs.getTime()) ? new Date().toISOString() : parsedTs.toISOString();

    state.cashMoves.unshift({
      id: generateId('pmov'),
      type,
      dateKey,
      timestamp: isoTs,
      createdAt: new Date().toISOString(),
      amount,
      reason,
      notes,
      registeredByUsername: activeUser.username,
      registeredByName: activeUser.name || activeUser.username,
      registeredByRole: activeUser.role || 'Usuario',
      shiftId: isProductRegisterOpen() ? state.cashRegister.id : '',
      closedInCutId: null,
    });
    saveJson(STORAGE_KEYS.cashMoves, state.cashMoves);

    document.getElementById('pm-amount').value = '';
    document.getElementById('pm-reason').value = '';
    document.getElementById('pm-notes').value = '';
    renderAll();
    showToast(
      `${type === 'ingreso' ? 'Ingreso' : 'Salida'} de ${formatMoney(amount)} (${dateKey}) registrado en Caja Productos.`,
      'success'
    );
  }

  function deleteManualCashMove(moveId) {
    if (!isPrivilegedProdConfigRole()) {
      showToast('Solo Administrador o Gerente puede eliminar movimientos manuales.', 'error');
      return;
    }
    const target = state.cashMoves.find((m) => String(m.id) === String(moveId));
    if (!target || target.closedInCutId) return;
    state.cashMoves = state.cashMoves.filter((m) => String(m.id) !== String(moveId));
    saveJson(STORAGE_KEYS.cashMoves, state.cashMoves);
    renderAll();
    showToast('Movimiento manual eliminado.', 'info');
  }

  function openCutModal() {
    const sum = computeProductCutSummary();
    document.getElementById('cut-date-badge').textContent = getLocalDateKey(new Date());
    document.getElementById('cut-opening').textContent = formatMoney(sum.opening);
    document.getElementById('cut-sales-count').textContent = String(sum.salesCount);
    document.getElementById('cut-cash').textContent = formatMoney(sum.efectivo);
    document.getElementById('cut-card').textContent = formatMoney(sum.tarjeta);
    document.getElementById('cut-transfer').textContent = formatMoney(sum.transferencia);
    document.getElementById('cut-aplazo').textContent = formatMoney(sum.aplazo);
    const manInCountEl = document.getElementById('cut-manual-in-count');
    const manInEl = document.getElementById('cut-manual-in');
    if (manInCountEl) manInCountEl.textContent = String(sum.manualIngresosCount || 0);
    if (manInEl) manInEl.textContent = `+${formatMoney(sum.manualIngresos || 0)}`;
    document.getElementById('cut-expenses-count').textContent = String(sum.expensesCount);
    document.getElementById('cut-expenses').textContent = `-${formatMoney(sum.gastosProductos)}`;
    document.getElementById('cut-drawer-net').textContent = formatMoney(sum.efectivoNetoGaveta);
    document.getElementById('cut-grand-total').textContent = formatMoney(sum.totalVendido);
    document.getElementById('cut-notes').value = '';
    setModalOpen('modal-prod-cut', true);
  }

  function handleConfirmProductCut() {
    const sum = computeProductCutSummary();
    if (!isProductRegisterOpen() && sum.salesCount === 0 && sum.expensesCount === 0 && sum.manualMovesCount === 0) {
      showToast('No hay caja abierta ni movimientos pendientes de corte en productos.', 'info');
      setModalOpen('modal-prod-cut', false);
      return;
    }

    const now = new Date();
    const cutId = generateId('pcut');
    const cutRecord = {
      id: cutId,
      openedAt: state.cashRegister ? state.cashRegister.openedAt : now.toISOString(),
      closedAt: now.toISOString(),
      closedDateKey: getLocalDateKey(now),
      openedByName: (state.cashRegister && state.cashRegister.openedByName) || activeUser.name || activeUser.username,
      closedByName: activeUser.name || activeUser.username,
      closedByUsername: activeUser.username,
      openingAmount: sum.opening,
      salesCount: sum.salesCount,
      expensesCount: sum.expensesCount,
      manualMovesCount: sum.manualMovesCount,
      manualIngresos: sum.manualIngresos,
      manualSalidas: sum.manualSalidas,
      efectivo: sum.efectivo,
      tarjeta: sum.tarjeta,
      transferencia: sum.transferencia,
      aplazo: sum.aplazo,
      gastosProductos: sum.gastosProductos,
      efectivoNetoGaveta: sum.efectivoNetoGaveta,
      totalVendido: sum.totalVendido,
      notes: document.getElementById('cut-notes').value.trim(),
    };

    const closedSaleIds = new Set(sum.unclosedSales.map((s) => s.id));
    state.sales = state.sales.map((s) => (closedSaleIds.has(s.id) ? { ...s, closedInCutId: cutId } : s));
    saveJson(STORAGE_KEYS.sales, state.sales);

    const closedExpIds = new Set(sum.unclosedExpenses.map((e) => e.id));
    state.expenses = state.expenses.map((ex) => (closedExpIds.has(ex.id) ? { ...ex, closedInCutId: cutId } : ex));
    saveJson(STORAGE_KEYS.expenses, state.expenses);

    const closedMoveIds = new Set(sum.unclosedManualMoves.map((m) => m.id));
    state.cashMoves = state.cashMoves.map((mv) => (closedMoveIds.has(mv.id) ? { ...mv, closedInCutId: cutId } : mv));
    saveJson(STORAGE_KEYS.cashMoves, state.cashMoves);

    const prevRegId = state.cashRegister ? state.cashRegister.id : '';
    if (prevRegId && window.TBFirebaseSync && typeof window.TBFirebaseSync.markRegisterClosed === 'function') {
      window.TBFirebaseSync.markRegisterClosed(prevRegId);
    }

    state.cashHistory.unshift(cutRecord);
    saveJson(STORAGE_KEYS.cashHistory, state.cashHistory);
    state.cashRegister = null;
    localStorage.removeItem(STORAGE_KEYS.cashRegister);
    if (window.TBFirebaseSync && typeof window.TBFirebaseSync.flushNow === 'function') {
      window.TBFirebaseSync.flushNow();
    }

    setModalOpen('modal-prod-cut', false);
    renderAll();
    showToast(`Corte de Productos completado (${formatMoney(sum.totalVendido)}). Ya puedes cerrar sesión si terminaste tu turno.`, 'success');
  }

  function downloadCutPng() {
    const sum = computeProductCutSummary();
    const w = 520;
    const h = 525;
    const canvas = document.createElement('canvas');
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#17131a';
    ctx.fillRect(0, 0, w, 74);
    ctx.fillStyle = '#f4d99b';
    ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PLATAFORMA KUBO · CORTE INDEPENDIENTE', 22, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Corte de Caja — Productos', 22, 54);

    const rows = [
      ['Fecha / Responsable', `${getLocalDateKey(new Date())} · ${activeUser.name}`],
      ['Fondo Apertura Productos', formatMoney(sum.opening)],
      [`Ventas Efectivo (${sum.salesCount} ventas total)`, formatMoney(sum.efectivo)],
      ['Pagos con Tarjeta (Productos)', formatMoney(sum.tarjeta)],
      ['Transferencias (Productos)', formatMoney(sum.transferencia)],
      ['Aplazo (Productos)', formatMoney(sum.aplazo)],
      [`Ingresos Manuales Config. (${sum.manualIngresosCount})`, `+${formatMoney(sum.manualIngresos)}`],
      [`Salidas / Gastos Productos (${sum.expensesCount})`, `-${formatMoney(sum.gastosProductos)}`],
      ['Efectivo Neto en Gaveta Productos', formatMoney(sum.efectivoNetoGaveta)],
      ['TOTAL VENDIDO EN PRODUCTOS', formatMoney(sum.totalVendido)],
    ];

    let y = 108;
    rows.forEach(([lbl, val], idx) => {
      const isLast = idx === rows.length - 1;
      const isNet = idx === rows.length - 2;
      if (isLast) {
        ctx.fillStyle = '#17131a';
        ctx.fillRect(20, y - 22, w - 40, 38);
      }
      ctx.fillStyle = isLast ? '#ffffff' : '#3b3340';
      ctx.font = `${isLast || isNet ? '700' : '500'} 13px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(lbl, 30, y);
      ctx.fillStyle = isLast ? '#f4d99b' : '#161219';
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(val, w - 30, y);
      y += 40;
    });

    const link = document.createElement('a');
    link.download = `corte-productos-${getLocalDateKey(new Date())}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  function openProdConfigAuthModal() {
    const keyInput = document.getElementById('prod-config-key-input');
    const errEl = document.getElementById('prod-config-auth-error');
    if (keyInput) keyInput.value = '';
    if (errEl) errEl.textContent = '';
    setModalOpen('modal-prod-config-auth', true);
    if (keyInput) setTimeout(() => keyInput.focus(), 40);
  }

  function switchTab(tabName) {
    if (tabName === 'config' && !state.configUnlocked) {
      openProdConfigAuthModal();
      return;
    }
    state.activeTab = tabName;
    document.querySelectorAll('.nav-btn[data-tab], .prod-quick-tabs .segmented-btn[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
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

    document.getElementById('btn-prod-logout').addEventListener('click', () => {
      if (SessionMgr) SessionMgr.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.querySelectorAll('.nav-btn[data-tab], .prod-quick-tabs .segmented-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('btn-prod-open-register').addEventListener('click', openRegisterModal);
    document.getElementById('btn-pos-gate-open').addEventListener('click', openRegisterModal);
    document.getElementById('btn-pos-quick-new').addEventListener('click', () => openProductFormModal(null));
    document.getElementById('btn-close-prod-open').addEventListener('click', () => setModalOpen('modal-prod-open-cash', false));
    document.getElementById('btn-cancel-prod-open').addEventListener('click', () => setModalOpen('modal-prod-open-cash', false));
    document.getElementById('form-prod-open-cash').addEventListener('submit', handleOpenProductRegister);

    document.getElementById('pos-pay-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pay-method]');
      if (!btn) return;
      setPaymentMethod(btn.dataset.payMethod);
    });

    // Aplazo POS iframe modal
    const APLAZO_POS_URL = 'https://posui.aplazo.mx/authorization/login';
    function openProdAplazoModal(selectMethod) {
      if (selectMethod) setPaymentMethod('Aplazo');
      const totalEl = document.getElementById('prod-aplazo-modal-ticket-total');
      if (totalEl) totalEl.textContent = formatMoney(getCartTotals().total);
      const iframe = document.getElementById('prod-aplazo-pos-iframe');
      if (iframe && !iframe.getAttribute('src')) iframe.src = APLAZO_POS_URL;
      setModalOpen('prod-aplazo-pos-modal', true);
    }
    function closeProdAplazoModal() {
      setModalOpen('prod-aplazo-pos-modal', false);
    }
    document.getElementById('btn-prod-open-aplazo-pos').addEventListener('click', () => openProdAplazoModal(false));
    document.getElementById('btn-prod-ticket-open-aplazo').addEventListener('click', () => openProdAplazoModal(true));
    document.getElementById('btn-prod-aplazo-close').addEventListener('click', closeProdAplazoModal);
    document.getElementById('btn-prod-aplazo-reload').addEventListener('click', () => {
      const iframe = document.getElementById('prod-aplazo-pos-iframe');
      if (iframe) iframe.src = APLAZO_POS_URL;
    });
    document.getElementById('btn-prod-aplazo-use-method').addEventListener('click', () => {
      setPaymentMethod('Aplazo');
      closeProdAplazoModal();
      switchTab('vender');
      showToast('Método de pago actualizado a Aplazo en el ticket de productos.', 'success');
    });

    document.getElementById('pos-prod-search').addEventListener('input', (e) => {
      state.posSearch = e.target.value;
      renderPosCatalog();
    });
    document.getElementById('pos-prod-cat-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pos-cat]');
      if (!btn) return;
      state.posCategory = btn.dataset.posCat;
      renderPosCatalog();
    });
    document.getElementById('pos-prod-catalog-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add-prod]');
      if (btn) addToCart(btn.dataset.addProd);
    });
    document.getElementById('pos-ticket-items').addEventListener('click', (e) => {
      const dec = e.target.closest('[data-cart-dec]');
      if (dec) {
        const idx = state.cart.findIndex((c) => String(c.productId) === String(dec.dataset.cartDec));
        if (idx !== -1) {
          state.cart[idx].qty -= 1;
          if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
          renderCart();
        }
        return;
      }
      const inc = e.target.closest('[data-cart-inc]');
      if (inc) addToCart(inc.dataset.cartInc);
    });
    document.getElementById('btn-pos-clear-cart').addEventListener('click', () => {
      state.cart = [];
      renderCart();
    });
    document.getElementById('pos-discount').addEventListener('input', renderCart);
    document.getElementById('btn-pos-checkout').addEventListener('click', handleCheckout);

    // Inventory
    document.querySelectorAll('[data-inv-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.invFilter = btn.dataset.invFilter;
        document.querySelectorAll('[data-inv-filter]').forEach((b) => {
          b.classList.toggle('active', b.dataset.invFilter === state.invFilter);
        });
        renderInventoryTab();
      });
    });
    document.getElementById('inv-search').addEventListener('input', (e) => {
      state.invSearch = e.target.value;
      renderInventoryTab();
    });
    document.getElementById('btn-inv-new-product').addEventListener('click', () => openProductFormModal(null));
    document.getElementById('btn-close-prod-form').addEventListener('click', () => setModalOpen('modal-prod-form', false));
    document.getElementById('btn-cancel-prod-form').addEventListener('click', () => setModalOpen('modal-prod-form', false));
    document.getElementById('form-prod-item').addEventListener('submit', handleSaveProductForm);

    document.getElementById('inv-table-container').addEventListener('click', (e) => {
      const restockBtn = e.target.closest('[data-restock-prod]');
      if (restockBtn) return openRestockModal(restockBtn.dataset.restockProd);
      const editBtn = e.target.closest('[data-edit-prod]');
      if (editBtn) return openProductFormModal(editBtn.dataset.editProd);
      const delBtn = e.target.closest('[data-del-prod]');
      if (delBtn) {
        const prod = state.products.find((p) => String(p.id) === String(delBtn.dataset.delProd));
        if (!prod) return;
        if (!window.confirm(`¿Quitar "${prod.name}" del catálogo activo de productos?`)) return;
        prod.active = false;
        saveJson(STORAGE_KEYS.products, state.products);
        renderAll();
        showToast(`"${prod.name}" retirado del catálogo.`, 'info');
      }
    });

    document.getElementById('btn-close-restock').addEventListener('click', () => setModalOpen('modal-prod-restock', false));
    document.getElementById('btn-cancel-restock').addEventListener('click', () => setModalOpen('modal-prod-restock', false));
    document.getElementById('form-prod-restock').addEventListener('submit', handleRestockSubmit);

    // Expenses
    document.getElementById('form-prod-expense').addEventListener('submit', handleExpenseSubmit);

    // Config access modal & manual cash moves
    document.getElementById('btn-close-prod-config-auth').addEventListener('click', () => setModalOpen('modal-prod-config-auth', false));
    document.getElementById('btn-cancel-prod-config-auth').addEventListener('click', () => setModalOpen('modal-prod-config-auth', false));
    document.getElementById('form-prod-config-auth').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('prod-config-key-input');
      const errEl = document.getElementById('prod-config-auth-error');
      if (!input) return;
      if (verifyProdConfigKey(input.value)) {
        state.configUnlocked = true;
        if (errEl) errEl.textContent = '';
        setModalOpen('modal-prod-config-auth', false);
        switchTab('config');
        renderConfigTab();
        showToast('Acceso concedido a Configuración de Productos.', 'success');
      } else {
        if (errEl) errEl.textContent = 'Clave incorrecta. Verifica e intenta de nuevo.';
        input.value = '';
        input.focus();
      }
    });
    document.getElementById('form-prod-manual-move').addEventListener('submit', handleManualCashMoveSubmit);
    document.getElementById('pm-table-container').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-pm]');
      if (delBtn) deleteManualCashMove(delBtn.dataset.deletePm);
    });

    // History tabs
    document.querySelectorAll('[data-hist-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.histTab = btn.dataset.histTab;
        document.querySelectorAll('[data-hist-tab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.histTab === state.histTab);
        });
        renderHistoryTab();
      });
    });

    // Cut modal
    document.getElementById('btn-prod-cut').addEventListener('click', openCutModal);
    document.getElementById('btn-prod-reminder-cut').addEventListener('click', openCutModal);
    document.getElementById('btn-close-prod-cut').addEventListener('click', () => setModalOpen('modal-prod-cut', false));
    document.getElementById('btn-cancel-prod-cut').addEventListener('click', () => setModalOpen('modal-prod-cut', false));
    document.getElementById('btn-confirm-prod-cut').addEventListener('click', handleConfirmProductCut);
    document.getElementById('btn-prod-cut-download').addEventListener('click', downloadCutPng);

    // Receipt modal
    const closeRec = () => setModalOpen('modal-prod-receipt', false);
    document.getElementById('btn-close-prod-rec').addEventListener('click', closeRec);
    document.getElementById('btn-close-prod-rec-footer').addEventListener('click', closeRec);

    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) bd.classList.remove('open');
      });
    });

    window.addEventListener('storage', () => {
      reloadFromStorage();
      renderAll();
    });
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
    bindEvents();
    startClock();
    const pmDateEl = document.getElementById('pm-date');
    const pmTimeEl = document.getElementById('pm-time');
    const now = new Date();
    if (pmDateEl && !pmDateEl.value) pmDateEl.value = getLocalDateKey(now);
    if (pmTimeEl && !pmTimeEl.value) {
      pmTimeEl.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    }
    renderAll();

    if (new URLSearchParams(window.location.search).get('corte') === '1') {
      openCutModal();
    }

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
