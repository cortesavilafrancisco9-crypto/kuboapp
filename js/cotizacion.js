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
          role: record.role || 'Usuario',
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

  const STORAGE_KEYS = {
    services: 'tb_pv_services',
    stations: 'tb_pv_stations',
    products: 'tb_prod_items',
    quotes: 'tb_quotes',
    nextFolio: 'tb_quote_next_folio',
    sidebarCollapsed: 'tb_cot_sidebar_collapsed',
  };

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

  function loadNumber(key, fallback) {
    const num = Number(localStorage.getItem(key));
    return Number.isFinite(num) && num > 0 ? num : fallback;
  }

  const state = {
    sidebarCollapsed: localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) !== 'false',
    activeTab: 'cotizar',
    catalogFilter: 'all',
    searchQuery: '',
    services: loadJson(STORAGE_KEYS.services, []),
    stations: loadJson(STORAGE_KEYS.stations, []),
    products: loadJson(STORAGE_KEYS.products, []),
    quotes: loadJson(STORAGE_KEYS.quotes, []),
    nextFolio: loadNumber(STORAGE_KEYS.nextFolio, 1),
    draftItems: [],
    currentPreviewQuote: null,
    currentPreviewBlob: null,
  };

  function roundMoney(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  function formatMoney(v) {
    return `$${roundMoney(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatQuoteFolio(folioNum) {
    return `COT-${String(Number(folioNum) || 1).padStart(4, '0')}`;
  }

  function escapeHtml(val) {
    return String(val ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDateDMY(dateKey) {
    const clean = String(dateKey || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean || '—';
    const [y, m, d] = clean.split('-');
    return `${d}/${m}/${y}`;
  }

  function addDaysToDateKey(dateKey, days) {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))
      ? new Date(`${dateKey}T12:00:00`)
      : new Date();
    base.setDate(base.getDate() + Number(days || 0));
    return getLocalDateKey(base);
  }

  function normalizeWhatsappNumber(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    if (digits.length === 10) return `52${digits}`;
    return digits;
  }

  function showToast(message, type = 'info', duration = 3800) {
    const container = document.getElementById('toast-container');
    if (!container) return;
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

  function saveQuotesState() {
    localStorage.setItem(STORAGE_KEYS.quotes, JSON.stringify(state.quotes));
    localStorage.setItem(STORAGE_KEYS.nextFolio, String(state.nextFolio));
  }

  function getStationName(stationId) {
    const st = state.stations.find((s) => s && s.id === stationId);
    return st ? st.name : 'Salón';
  }

  function getCatalogEntries() {
    const entries = [];
    (state.services || []).forEach((s) => {
      if (!s) return;
      entries.push({
        uid: `srv:${s.id}`,
        kind: 'service',
        category: s.stationName || getStationName(s.stationId) || 'Servicio',
        name: s.name || 'Servicio',
        defaultPrice: roundMoney(s.salePrice || 0),
      });
    });
    (state.products || []).forEach((p) => {
      if (!p || p.active === false) return;
      entries.push({
        uid: `prod:${p.id}`,
        kind: 'product',
        category: p.category ? `Producto · ${p.category}` : 'Producto Boutique',
        name: p.name || 'Producto',
        defaultPrice: roundMoney(p.price || 0),
      });
    });
    return entries;
  }

  function normalizeQuoteItemPrices(item) {
    const qty = Math.max(1, Number(item.qty) || 1);
    const basePrice = roundMoney(item.basePrice != null ? item.basePrice : (item.originalPrice != null ? item.originalPrice : item.unitPrice));
    const discountPrice = roundMoney(item.discountPrice != null ? item.discountPrice : (item.unitPrice != null ? item.unitPrice : basePrice));
    const unitSavings = Math.max(0, roundMoney(basePrice - discountPrice));
    const totalNormal = roundMoney(basePrice * qty);
    const totalFinal = roundMoney(discountPrice * qty);
    const totalSavings = Math.max(0, roundMoney(totalNormal - totalFinal));
    return {
      qty,
      basePrice,
      discountPrice,
      unitSavings,
      hasDiscount: unitSavings >= 0.01,
      totalNormal,
      totalFinal,
      totalSavings,
      discountReason: String(item.discountReason || '').trim(),
    };
  }

  function getQuoteTotals() {
    let subtotalNormal = 0;
    let subtotalAfterItems = 0;
    let itemsSavings = 0;

    state.draftItems.forEach((item) => {
      const p = normalizeQuoteItemPrices(item);
      subtotalNormal += p.totalNormal;
      subtotalAfterItems += p.totalFinal;
      itemsSavings += p.totalSavings;
    });

    subtotalNormal = roundMoney(subtotalNormal);
    subtotalAfterItems = roundMoney(subtotalAfterItems);
    itemsSavings = roundMoney(itemsSavings);

    const discEl = document.getElementById('cot-discount-input');
    const rawDisc = discEl ? roundMoney(discEl.value) : 0;
    const extraDiscount = Number.isFinite(rawDisc) && rawDisc > 0 ? Math.min(subtotalAfterItems, rawDisc) : 0;
    const totalDiscount = roundMoney(itemsSavings + extraDiscount);
    const total = roundMoney(Math.max(0, subtotalAfterItems - extraDiscount));
    const displayBase = roundMoney(Math.max(subtotalNormal, subtotalAfterItems));

    return {
      subtotal: displayBase,
      subtotalAfterItems,
      itemsSavings,
      extraDiscount,
      discount: totalDiscount,
      total,
    };
  }

  function renderCatalog() {
    const allEntries = getCatalogEntries();
    const cats = ['all', 'service', 'product'];
    const pillsEl = document.getElementById('cot-cat-pills');
    if (pillsEl) {
      const labels = { all: 'Todos', service: 'Servicios', product: 'Productos' };
      pillsEl.innerHTML = cats
        .map(
          (k) =>
            `<button type="button" class="pill-btn ${state.catalogFilter === k ? 'active' : ''}" data-cot-cat="${k}">${labels[k]}</button>`
        )
        .join('');
    }

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = allEntries.filter((entry) => {
      if (state.catalogFilter !== 'all' && entry.kind !== state.catalogFilter) return false;
      if (q) {
        const hay = `${entry.name} ${entry.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = document.getElementById('cot-catalog-list');
    if (!container) return;
    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <h3>Sin elementos que mostrar</h3>
          <p>Usa la barra de arriba para agregar cualquier concepto y precio personalizado.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered
      .map(
        (entry) => `
        <button type="button" class="cot-service-card" data-add-quote-uid="${escapeHtml(entry.uid)}">
          <div class="cot-service-card-top">
            <span class="cot-service-cat">${escapeHtml(entry.category)}</span>
          </div>
          <span class="cot-service-name">${escapeHtml(entry.name)}</span>
          <div class="cot-service-bottom">
            <span class="cot-service-price tabular">${formatMoney(entry.defaultPrice)}</span>
            <span class="cot-service-add">+ Agregar</span>
          </div>
        </button>
      `
      )
      .join('');
  }

  function addCatalogEntryToQuote(uid) {
    const entry = getCatalogEntries().find((e) => e.uid === uid);
    if (!entry) return;
    const existing = state.draftItems.find((d) => d.uid === uid);
    if (existing) {
      existing.qty += 1;
    } else {
      state.draftItems.push({
        rowId: `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        uid: entry.uid,
        name: entry.name,
        category: entry.category,
        originalPrice: entry.defaultPrice,
        basePrice: entry.defaultPrice,
        discountPrice: entry.defaultPrice,
        unitPrice: entry.defaultPrice,
        discountReason: '',
        customDiscountEdited: false,
        qty: 1,
      });
    }
    renderQuoteBuilder();
  }

  function addCustomConceptToQuote() {
    const nameEl = document.getElementById('cot-custom-name');
    const priceEl = document.getElementById('cot-custom-price');
    const discPriceEl = document.getElementById('cot-custom-disc-price');
    const reasonEl = document.getElementById('cot-custom-reason');

    const name = nameEl ? nameEl.value.trim() : '';
    const basePrice = roundMoney(priceEl ? priceEl.value : 0);
    const rawDiscStr = discPriceEl ? String(discPriceEl.value || '').trim() : '';
    const discountPrice = rawDiscStr === '' ? basePrice : roundMoney(rawDiscStr);
    const discountReason = reasonEl ? reasonEl.value.trim() : '';

    if (!name) {
      showToast('Escribe el nombre del servicio o concepto personalizado.', 'error');
      if (nameEl) nameEl.focus();
      return;
    }
    if (!Number.isFinite(basePrice) || basePrice < 0) {
      showToast('Ingresa un precio normal válido mayor o igual a $0.00.', 'error');
      if (priceEl) priceEl.focus();
      return;
    }
    if (!Number.isFinite(discountPrice) || discountPrice < 0) {
      showToast('Ingresa un precio con descuento válido mayor o igual a $0.00.', 'error');
      if (discPriceEl) discPriceEl.focus();
      return;
    }

    state.draftItems.push({
      rowId: `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      uid: `custom:${Date.now()}`,
      name,
      category: 'Personalizado',
      originalPrice: basePrice,
      basePrice,
      discountPrice,
      unitPrice: discountPrice,
      discountReason,
      customDiscountEdited: rawDiscStr !== '',
      qty: 1,
    });
    if (nameEl) nameEl.value = '';
    if (priceEl) priceEl.value = '';
    if (discPriceEl) discPriceEl.value = '';
    if (reasonEl) reasonEl.value = '';
    renderQuoteBuilder();
    showToast(`"${name}" agregado a la cotización.`, 'success');
  }

  function renderQuoteBuilder() {
    const folioLabel = document.getElementById('cot-folio-label');
    if (folioLabel) folioLabel.textContent = formatQuoteFolio(state.nextFolio);

    const listEl = document.getElementById('cot-items-list');
    if (listEl) {
      if (state.draftItems.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state">
            <h3>Tu cotización está vacía</h3>
            <p>Toca servicios del catálogo o agrega un concepto libre. Puedes colocar precio normal, precio con descuento y motivo sin autorización.</p>
          </div>
        `;
      } else {
        listEl.innerHTML = state.draftItems
          .map((item) => {
            const p = normalizeQuoteItemPrices(item);
            return `
              <div class="cot-item-row" data-row-id="${escapeHtml(item.rowId)}">
                <div class="cot-item-top">
                  <div class="cot-item-title-wrap">
                    <strong>${escapeHtml(item.name)}</strong>
                    <small>${escapeHtml(item.category)}</small>
                  </div>
                  <div style="display:flex; align-items:center; gap:6px;">
                    ${
                      p.hasDiscount
                        ? `<span class="cot-savings-pill tabular" data-row-savings="${escapeHtml(item.rowId)}">Ahorro -${formatMoney(p.totalSavings)}</span>`
                        : `<span class="cot-savings-pill tabular" data-row-savings="${escapeHtml(item.rowId)}" style="display:none;"></span>`
                    }
                    <button type="button" class="btn-danger-ghost" data-remove-row="${escapeHtml(item.rowId)}" style="padding:2px 7px; font-size:11px;">Quitar</button>
                  </div>
                </div>

                <div class="cot-item-prices-grid">
                  <label class="cot-price-field">
                    <span class="cot-price-field-label">Precio normal</span>
                    <span class="cot-price-edit-wrap">
                      <span>$</span>
                      <input type="number" class="cot-price-input tabular" min="0" step="0.01" value="${p.basePrice.toFixed(2)}" data-quote-base-price="${escapeHtml(item.rowId)}" />
                    </span>
                  </label>
                  <label class="cot-price-field">
                    <span class="cot-price-field-label">Precio con descuento</span>
                    <span class="cot-price-edit-wrap ${p.hasDiscount ? 'is-discount' : ''}">
                      <span>$</span>
                      <input type="number" class="cot-price-input tabular" min="0" step="0.01" value="${p.discountPrice.toFixed(2)}" data-quote-disc-price="${escapeHtml(item.rowId)}" />
                    </span>
                  </label>
                </div>

                <input type="text" class="cot-reason-input" placeholder="Motivo del descuento (ej. Promoción / Paquete / Clienta frecuente)" value="${escapeHtml(p.discountReason)}" data-quote-reason="${escapeHtml(item.rowId)}" autocomplete="off" />

                <div class="cot-item-controls">
                  <div class="cot-qty-group">
                    <button type="button" class="cot-qty-btn" data-qty-dec="${escapeHtml(item.rowId)}">−</button>
                    <strong class="tabular" style="min-width:20px;text-align:center;">${p.qty}</strong>
                    <button type="button" class="cot-qty-btn" data-qty-inc="${escapeHtml(item.rowId)}">+</button>
                  </div>
                  <strong class="cot-item-sub tabular" data-row-sub="${escapeHtml(item.rowId)}">${formatMoney(p.totalFinal)}</strong>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    syncQuoteTotalsDisplay();
  }

  function syncQuoteTotalsDisplay() {
    const { subtotal, discount, total } = getQuoteTotals();
    const subEl = document.getElementById('cot-subtotal-display');
    const discRow = document.getElementById('cot-discount-row');
    const discEl = document.getElementById('cot-discount-display');
    const grandEl = document.getElementById('cot-grand-total-display');
    if (subEl) subEl.textContent = formatMoney(subtotal);
    if (discRow) discRow.style.display = discount > 0 ? 'flex' : 'none';
    if (discEl) discEl.textContent = `-${formatMoney(discount)}`;
    if (grandEl) grandEl.textContent = formatMoney(total);

    const sideCount = document.getElementById('sidebar-quotes-count');
    if (sideCount) sideCount.textContent = String(state.quotes.length);
    const histBadge = document.getElementById('cot-history-badge');
    if (histBadge) histBadge.textContent = `${state.quotes.length} ${state.quotes.length === 1 ? 'cotización' : 'cotizaciones'}`;
  }

  function buildQuoteWhatsappMessage(quote) {
    const lines = [
      `✨ *Total Beauty Salon* · Cotización *${formatQuoteFolio(quote.folio)}*`,
      `Hola *${quote.clientName}*, te compartimos tu cotización personalizada:`,
      '',
      ...(quote.items || []).map((it) => {
        const p = normalizeQuoteItemPrices(it);
        if (p.hasDiscount) {
          const reasonTxt = p.discountReason ? ` · Motivo: ${p.discountReason}` : '';
          return `• ${p.qty}× ${it.name}: ~${formatMoney(p.totalNormal)}~ → *${formatMoney(p.totalFinal)}* (Descuento: -${formatMoney(p.totalSavings)}${reasonTxt})`;
        }
        const reasonTxt = p.discountReason ? ` (${p.discountReason})` : '';
        return `• ${p.qty}× ${it.name}: *${formatMoney(p.totalFinal)}*${reasonTxt}`;
      }),
    ];
    if (Number(quote.discount || 0) > 0) {
      const genReason = quote.discountReason ? ` · Motivo: ${quote.discountReason}` : '';
      lines.push('');
      lines.push(`🎁 *Descuento total:* -${formatMoney(quote.discount)}${genReason}`);
    }
    lines.push('');
    if (Number(quote.discount || 0) > 0 && Number(quote.subtotal || 0) > Number(quote.total || 0)) {
      lines.push(`Precio normal: ~${formatMoney(quote.subtotal)}~`);
    }
    lines.push(`💎 *Total Cotizado:* ${formatMoney(quote.total)}`);
    lines.push(`📅 *Vigencia hasta:* ${formatDateDMY(quote.validUntilDateKey)}`);
    if (quote.notes) {
      lines.push(`📝 *Notas:* ${quote.notes}`);
    }
    lines.push('');
    lines.push('¡Cuando gustes te ayudamos a apartar tu cita! También puedes pagar a quincenas con *Aplazo*. 💖');
    return lines.join('\n');
  }

  function buildQuoteWhatsappUrl(quote) {
    const waDigits = normalizeWhatsappNumber(quote.whatsapp);
    const msg = buildQuoteWhatsappMessage(quote);
    return waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }

  function renderQuotePreviewHtml(quote) {
    const itemsHtml = (quote.items || [])
      .map((it) => {
        const p = normalizeQuoteItemPrices(it);
        const priceRight = p.hasDiscount
          ? `<div style="text-align:right;"><span class="cot-price-old tabular">${formatMoney(p.totalNormal)}</span><strong class="tabular" style="color:var(--success);">${formatMoney(p.totalFinal)}</strong></div>`
          : `<strong class="tabular">${formatMoney(p.totalFinal)}</strong>`;
        const metaLines = [
          p.hasDiscount ? `<span style="color:var(--success); font-weight:700;">Descuento: -${formatMoney(p.totalSavings)}</span>` : '',
          p.discountReason ? `<span>Motivo: <strong>${escapeHtml(p.discountReason)}</strong></span>` : '',
        ].filter(Boolean);
        return `
          <div class="confirm-row" style="align-items:flex-start;">
            <div>
              <div>${p.qty}× ${escapeHtml(it.name)} <small style="color:var(--text-muted);">(${formatMoney(p.discountPrice)} c/u)</small></div>
              ${metaLines.length ? `<div style="font-size:11px; color:var(--text-secondary); margin-top:2px;">${metaLines.join(' · ')}</div>` : ''}
            </div>
            ${priceRight}
          </div>
        `;
      })
      .join('');

    const extraDisc = Number(quote.extraDiscount || 0);
    const totalDisc = Number(quote.discount || 0);
    const hasTotalDisc = totalDisc > 0;

    return `
      <div class="cot-preview-sheet">
        <div class="cot-preview-banner">
          <span>Cotización Total Beauty</span>
          <h4>${formatQuoteFolio(quote.folio)} · ${escapeHtml(quote.clientName)}</h4>
          <p>Fecha: ${escapeHtml(formatDateDMY(quote.createdDateKey))} · Vigencia: ${escapeHtml(formatDateDMY(quote.validUntilDateKey))}</p>
        </div>
        <div class="cot-preview-body">
          <div class="confirm-card" style="margin:0;">
            <div class="confirm-row">
              <span>Clienta</span>
              <strong>${escapeHtml(quote.clientName)}</strong>
            </div>
            <div class="confirm-row">
              <span>WhatsApp</span>
              <strong class="tabular">${escapeHtml(quote.whatsapp || 'Por definir')}</strong>
            </div>
            <div class="confirm-row">
              <span>Asesoró</span>
              <span>${escapeHtml(quote.createdByName || 'Total Beauty')}</span>
            </div>
          </div>

          <div class="confirm-card" style="margin:0;">
            ${itemsHtml}
            ${
              hasTotalDisc
                ? `<div class="confirm-row" style="color:var(--success); border-top:1px dashed var(--border-subtle); padding-top:8px; margin-top:4px;">
                     <div>
                       <span>Total de descuento aplicado</span>
                       ${quote.discountReason ? `<div style="font-size:11px;">Motivo: <strong>${escapeHtml(quote.discountReason)}</strong></div>` : (extraDisc > 0 ? '<div style="font-size:11px;">Incluye descuento adicional</div>' : '')}
                     </div>
                     <strong class="tabular">-${formatMoney(totalDisc)}</strong>
                   </div>`
                : ''
            }
          </div>

          <div class="receipt-total-banner" style="margin:0;">
            <div>
              <span>Total Cotizado</span>
              ${hasTotalDisc && Number(quote.subtotal || 0) > Number(quote.total || 0) ? `<div style="font-size:11px; color:var(--text-muted); text-decoration:line-through;">Precio normal: ${formatMoney(quote.subtotal)}</div>` : ''}
            </div>
            <strong class="tabular">${formatMoney(quote.total)}</strong>
          </div>

          ${
            quote.notes
              ? `<div style="padding:10px 12px; border-radius:10px; background:#faf6ef; border:1px solid #e4d6c1; font-size:12px; color:#4f4656;"><strong>Notas:</strong> ${escapeHtml(quote.notes)}</div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function loadLogoImage(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function buildQuoteCanvas(quote, logoImg) {
    const items = Array.isArray(quote && quote.items) ? quote.items : [];
    const width = 460;
    const scale = 2;
    const padX = 24;
    const contentW = width - padX * 2;
    const itemHeights = items.map((it) => {
      const p = normalizeQuoteItemPrices(it);
      return p.hasDiscount || p.discountReason ? 58 : 44;
    });
    const itemsTotalH = itemHeights.reduce((a, b) => a + b, 0);
    const notesH = quote && quote.notes ? 56 : 0;
    const discH = quote && quote.discount > 0 ? (quote.discountReason ? 44 : 30) : 0;
    const totalH = 165 + 18 + 86 + 14 + itemsTotalH + discH + 14 + 62 + notesH + 64;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalH * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, totalH);

    const heroGrad = ctx.createLinearGradient(0, 0, width, 165);
    heroGrad.addColorStop(0, '#16111b');
    heroGrad.addColorStop(1, '#2d1c31');
    ctx.fillStyle = heroGrad;
    ctx.fillRect(0, 0, width, 165);

    ctx.fillStyle = '#c89b54';
    ctx.fillRect(0, 162, width, 3);

    const cx = width / 2;
    if (logoImg) {
      const w = logoImg.naturalWidth || logoImg.width || 72;
      const h = logoImg.naturalHeight || logoImg.height || 72;
      const ratio = Math.min(72 / w, 72 / h);
      const lw = w * ratio;
      const lh = h * ratio;
      ctx.drawImage(logoImg, cx - lw / 2, 16, lw, lh);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4d99b';
    ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`COTIZACIÓN PERSONALIZADA · ${formatQuoteFolio(quote.folio)}`, cx, 114);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Total Beauty Salon', cx, 138);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Emitida: ${formatDateDMY(quote.createdDateKey)}  ·  Válida hasta: ${formatDateDMY(quote.validUntilDateKey)}`, cx, 154);

    let y = 183;
    drawRoundedRect(ctx, padX, y, contentW, 82, 10);
    ctx.fillStyle = '#fbf8f3';
    ctx.fill();
    ctx.strokeStyle = '#e6dac8';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8b7f92';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CLIENTA', padX + 14, y + 22);
    ctx.fillText('WHATSAPP', padX + contentW / 2 + 8, y + 22);
    ctx.fillText('ASESORA', padX + 14, y + 58);

    ctx.fillStyle = '#1b1420';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(String(quote.clientName || '').slice(0, 22), padX + 14, y + 39);
    ctx.fillText(String(quote.whatsapp || '—').slice(0, 18), padX + contentW / 2 + 8, y + 39);
    ctx.fillText(String(quote.createdByName || 'Total Beauty').slice(0, 26), padX + 14, y + 74);

    y += 100;
    items.forEach((it) => {
      const p = normalizeQuoteItemPrices(it);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1b1420';
      ctx.font = '600 13.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${p.qty}× ${String(it.name || '').slice(0, 30)}`, padX, y + 14);

      ctx.fillStyle = p.hasDiscount ? '#15803d' : '#6c6173';
      ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
      const subParts = [];
      if (p.hasDiscount) {
        subParts.push(`Normal: ${formatMoney(p.totalNormal)} · Ahorro: -${formatMoney(p.totalSavings)}`);
      } else {
        subParts.push(`${it.category || 'Servicio'} · ${formatMoney(p.discountPrice)} c/u`);
      }
      ctx.fillText(subParts.join(' · '), padX, y + 30);

      if (p.discountReason) {
        ctx.fillStyle = '#8a5e2b';
        ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`Motivo: ${String(p.discountReason).slice(0, 46)}`, padX, y + 45);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = p.hasDiscount ? '#15803d' : '#1b1420';
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(formatMoney(p.totalFinal), width - padX, y + 18);
      y += p.hasDiscount || p.discountReason ? 58 : 44;
    });

    if (quote.discount > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#15803d';
      ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Descuento total aplicado', padX, y + 14);
      ctx.textAlign = 'right';
      ctx.fillText(`-${formatMoney(quote.discount)}`, width - padX, y + 14);
      if (quote.discountReason) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#8a5e2b';
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`Motivo: ${String(quote.discountReason).slice(0, 50)}`, padX, y + 31);
        y += 44;
      } else {
        y += 30;
      }
    }

    y += 6;
    drawRoundedRect(ctx, padX, y, contentW, 56, 12);
    ctx.fillStyle = '#17121c';
    ctx.fill();
    ctx.strokeStyle = '#c89b54';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4d99b';
    ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TOTAL COTIZADO', padX + 16, y + 33);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formatMoney(quote.total), width - padX - 16, y + 36);
    y += 68;

    if (quote.notes) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#5a5060';
      ctx.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`Nota: ${String(quote.notes).slice(0, 58)}`, padX, y + 14);
      y += 44;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7b6f83';
    ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('¡Te esperamos en Total Beauty! Aparta tu lugar por WhatsApp.', cx, y + 18);
    return canvas;
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  function exportCanvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (typeof canvas.toBlob === 'function') {
        try {
          canvas.toBlob((blob) => {
            if (blob) {
              resolve(blob);
              return;
            }
            try {
              if (typeof canvas.toDataURL === 'function') {
                const fallbackBlob = dataUrlToBlob(canvas.toDataURL('image/png'));
                if (fallbackBlob) return resolve(fallbackBlob);
              }
            } catch { /* ignore */ }
            reject(new Error('No se pudo exportar imagen'));
          }, 'image/png');
          return;
        } catch (err) {
          reject(err);
          return;
        }
      }
      try {
        const dataUrl = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : '';
        const fallbackBlob = dataUrlToBlob(dataUrl);
        if (fallbackBlob) resolve(fallbackBlob);
        else reject(new Error('Canvas sin soporte toBlob'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async function renderQuoteToCanvasBlob(quote) {
    const assets = window.TB_ASSETS || {};
    // Prefer embedded base64 asset first so <canvas> never gets tainted on file:// origins.
    let logoImg = assets.logo ? await loadLogoImage(assets.logo) : null;
    if (!logoImg && typeof window !== 'undefined' && window.location && window.location.protocol !== 'file:') {
      logoImg = await loadLogoImage('imagenes/logo.png');
    }

    try {
      const canvas = buildQuoteCanvas(quote, logoImg);
      return await exportCanvasToPngBlob(canvas);
    } catch {
      // Retry without external image in case the canvas became tainted.
      const cleanCanvas = buildQuoteCanvas(quote, null);
      return exportCanvasToPngBlob(cleanCanvas);
    }
  }

  async function copyBlobToClipboard(blobOrPromise) {
    if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
      return { ok: false };
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobOrPromise })]);
      return { ok: true };
    } catch {
      try {
        const resolved = await blobOrPromise;
        if (!resolved) return { ok: false };
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': resolved })]);
        return { ok: true };
      } catch {
        return { ok: false };
      }
    }
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      if (typeof FileReader === 'undefined') {
        reject(new Error('FileReader no disponible'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
      reader.readAsDataURL(blob);
    });
  }

  async function triggerQuotePngDownload(quote, blob) {
    const filename = `cotizacion-${formatQuoteFolio(quote && quote.folio)}.png`;
    let href = '';
    let shouldRevoke = false;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        href = URL.createObjectURL(blob);
        shouldRevoke = true;
      } catch {
        href = '';
      }
    }
    if (!href) {
      href = await blobToDataUrl(blob);
    }
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (shouldRevoke && typeof URL.revokeObjectURL === 'function') {
      setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
    return filename;
  }

  async function openQuotePreviewModal(quote) {
    state.currentPreviewQuote = quote;
    state.currentPreviewBlob = null;

    const bodyEl = document.getElementById('cot-preview-area');
    if (bodyEl) bodyEl.innerHTML = renderQuotePreviewHtml(quote);
    const statusEl = document.getElementById('cot-clipboard-status');
    if (statusEl) {
      statusEl.className = 'receipt-status-pill';
      statusEl.textContent = 'Generando tarjeta de cotización...';
    }
    const modal = document.getElementById('cot-preview-modal');
    if (modal) modal.classList.add('open');

    try {
      const blob = await renderQuoteToCanvasBlob(quote);
      state.currentPreviewBlob = blob;
      const copyRes = await copyBlobToClipboard(blob);
      if (statusEl) {
        statusEl.className = copyRes.ok ? 'receipt-status-pill' : 'receipt-status-pill warning';
        statusEl.textContent = copyRes.ok
          ? '✓ Imagen de cotización copiada. En WhatsApp puedes pegar con Ctrl+V o enviar el texto detallado.'
          : 'Usa "Enviar por WhatsApp" para mandar el detalle o "Descargar PNG" para adjuntar la imagen.';
      }
    } catch {
      if (statusEl) {
        statusEl.className = 'receipt-status-pill warning';
        statusEl.textContent = 'Usa "Enviar por WhatsApp" o "Copiar Texto" para compartir la cotización.';
      }
    }
  }

  function closeQuotePreviewModal() {
    const modal = document.getElementById('cot-preview-modal');
    if (modal) modal.classList.remove('open');
  }

  function handleGenerateQuote() {
    if (state.draftItems.length === 0) {
      showToast('Agrega al menos un servicio, producto o concepto antes de generar la cotización.', 'error');
      return;
    }

    const clientEl = document.getElementById('cot-client-name');
    const waEl = document.getElementById('cot-client-wa');
    const daysEl = document.getElementById('cot-valid-days');
    const notesEl = document.getElementById('cot-notes');
    const discReasonEl = document.getElementById('cot-discount-reason');

    const clientName = clientEl ? clientEl.value.trim() : '';
    if (!clientName) {
      showToast('Ingresa el nombre de la clienta para personalizar la cotización.', 'error');
      if (clientEl) clientEl.focus();
      return;
    }

    const now = new Date();
    const createdDateKey = getLocalDateKey(now);
    const validDays = Math.max(1, Math.min(90, Number((daysEl && daysEl.value) || 15)));
    const validUntilDateKey = addDaysToDateKey(createdDateKey, validDays);
    const totals = getQuoteTotals();

    const quote = {
      id: `cot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      folio: state.nextFolio,
      createdAt: now.toISOString(),
      createdDateKey,
      validDays,
      validUntilDateKey,
      clientName,
      whatsapp: waEl ? waEl.value.trim() : '',
      notes: notesEl ? notesEl.value.trim() : '',
      items: state.draftItems.map((it) => {
        const p = normalizeQuoteItemPrices(it);
        return {
          uid: it.uid,
          name: it.name,
          category: it.category,
          originalPrice: p.basePrice,
          basePrice: p.basePrice,
          discountPrice: p.discountPrice,
          unitPrice: p.discountPrice,
          discountAmount: p.totalSavings,
          discountReason: p.discountReason,
          qty: p.qty,
        };
      }),
      subtotal: totals.subtotal,
      itemsSavings: totals.itemsSavings,
      extraDiscount: totals.extraDiscount,
      discount: totals.discount,
      discountReason: discReasonEl ? discReasonEl.value.trim() : '',
      total: totals.total,
      createdByUsername: activeUser.username,
      createdByName: activeUser.name || activeUser.username,
    };

    state.quotes.unshift(quote);
    state.nextFolio += 1;
    saveQuotesState();
    renderQuotesHistory();
    syncQuoteTotalsDisplay();
    openQuotePreviewModal(quote);
    showToast(`Cotización ${formatQuoteFolio(quote.folio)} lista para enviar a ${quote.clientName}.`, 'success');
  }

  function renderQuotesHistory() {
    const container = document.getElementById('cot-history-container');
    if (!container) return;
    const q = String((document.getElementById('cot-history-search') && document.getElementById('cot-history-search').value) || '')
      .trim()
      .toLowerCase();

    const filtered = state.quotes.filter((qt) => {
      if (!q) return true;
      const hay = `${formatQuoteFolio(qt.folio)} ${qt.clientName} ${qt.whatsapp} ${qt.createdByName}`.toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Sin cotizaciones guardadas</h3>
          <p>Las cotizaciones que generes aparecerán aquí para reenviar o duplicar.</p>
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
            <th>Servicios cotizados</th>
            <th>Vigencia</th>
            <th class="text-right">Total</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map(
              (qt) => `
              <tr>
                <td><strong class="tabular">${formatQuoteFolio(qt.folio)}</strong></td>
                <td class="tabular">${escapeHtml(formatDateDMY(qt.createdDateKey))}</td>
                <td>
                  <div><strong>${escapeHtml(qt.clientName)}</strong></div>
                  <small style="color:var(--text-muted);">${escapeHtml(qt.whatsapp || 'Sin WhatsApp')}</small>
                </td>
                <td>${(qt.items || []).map((i) => `${i.qty}× ${escapeHtml(i.name)}`).join(', ')}</td>
                <td class="tabular">${escapeHtml(formatDateDMY(qt.validUntilDateKey))}</td>
                <td class="text-right tabular"><strong>${formatMoney(qt.total)}</strong></td>
                <td class="text-right">
                  <button type="button" class="btn-edit-ghost" data-view-quote="${escapeHtml(qt.id)}">Ver / Enviar</button>
                  <button type="button" class="btn-edit-ghost" data-load-quote="${escapeHtml(qt.id)}">Editar</button>
                  <button type="button" class="btn-danger-ghost" data-del-quote="${escapeHtml(qt.id)}">Eliminar</button>
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  function switchTab(tabName) {
    state.activeTab = tabName === 'historial' ? 'historial' : 'cotizar';
    document.querySelectorAll('.cot-hero-strip [data-cot-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cotTab === state.activeTab);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${state.activeTab}`);
    });
    if (state.activeTab === 'historial') renderQuotesHistory();
  }

  function updateClock() {
    const now = new Date();
    const dEl = document.getElementById('clock-date');
    const tEl = document.getElementById('clock-time');
    if (dEl) {
      dEl.textContent = now.toLocaleDateString('es-MX', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    }
    if (tEl) {
      tEl.textContent = now.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
  }

  function applySidebarState() {
    const shell = document.getElementById('app-shell');
    if (shell) shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function setupPageLoader() {
    const loader = document.getElementById('page-loader');
    if (!loader) return;
    const hide = () => {
      loader.classList.add('hidden');
      setTimeout(() => { loader.style.display = 'none'; }, 350);
    };
    if (document.readyState === 'complete') setTimeout(hide, 220);
    else {
      window.addEventListener('load', () => setTimeout(hide, 220), { once: true });
      setTimeout(hide, 1800);
    }
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      state.sidebarCollapsed = !state.sidebarCollapsed;
      localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, String(state.sidebarCollapsed));
      applySidebarState();
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      state.sidebarCollapsed = true;
      applySidebarState();
    });
    document.getElementById('btn-cot-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    document.querySelectorAll('.cot-hero-strip [data-cot-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.cotTab));
    });

    document.getElementById('cot-cat-pills').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cot-cat]');
      if (!b) return;
      state.catalogFilter = b.dataset.cotCat || 'all';
      renderCatalog();
    });

    document.getElementById('cot-search').addEventListener('input', (e) => {
      state.searchQuery = e.target.value || '';
      renderCatalog();
    });

    document.getElementById('cot-catalog-list').addEventListener('click', (e) => {
      const card = e.target.closest('[data-add-quote-uid]');
      if (!card) return;
      addCatalogEntryToQuote(card.dataset.addQuoteUid);
    });

    document.getElementById('btn-cot-add-custom').addEventListener('click', addCustomConceptToQuote);

    const itemsList = document.getElementById('cot-items-list');
    itemsList.addEventListener('input', (e) => {
      const baseInput = e.target.closest('[data-quote-base-price]');
      const discInput = e.target.closest('[data-quote-disc-price]');
      const reasonInput = e.target.closest('[data-quote-reason]');
      const activeTarget = baseInput || discInput || reasonInput;
      if (!activeTarget) return;

      const rowId = baseInput
        ? baseInput.dataset.quoteBasePrice
        : discInput
          ? discInput.dataset.quoteDiscPrice
          : reasonInput.dataset.quoteReason;
      const row = state.draftItems.find((r) => r.rowId === rowId);
      if (!row) return;

      if (baseInput) {
        const val = Number(baseInput.value);
        const cleanBase = Number.isFinite(val) && val >= 0 ? roundMoney(val) : 0;
        row.basePrice = cleanBase;
        row.originalPrice = cleanBase;
        if (!row.customDiscountEdited) {
          row.discountPrice = cleanBase;
          row.unitPrice = cleanBase;
          const siblingDisc = itemsList.querySelector(`[data-quote-disc-price="${rowId}"]`);
          if (siblingDisc) siblingDisc.value = cleanBase.toFixed(2);
        }
      } else if (discInput) {
        const val = Number(discInput.value);
        const cleanDisc = Number.isFinite(val) && val >= 0 ? roundMoney(val) : 0;
        row.discountPrice = cleanDisc;
        row.unitPrice = cleanDisc;
        row.customDiscountEdited = true;
      } else if (reasonInput) {
        row.discountReason = String(reasonInput.value || '');
      }

      const p = normalizeQuoteItemPrices(row);
      const subEl = itemsList.querySelector(`[data-row-sub="${rowId}"]`);
      if (subEl) subEl.textContent = formatMoney(p.totalFinal);
      const savEl = itemsList.querySelector(`[data-row-savings="${rowId}"]`);
      if (savEl) {
        savEl.style.display = p.hasDiscount ? 'inline-flex' : 'none';
        savEl.textContent = p.hasDiscount ? `Ahorro -${formatMoney(p.totalSavings)}` : '';
      }
      syncQuoteTotalsDisplay();
    });

    itemsList.addEventListener('click', (e) => {
      const decBtn = e.target.closest('[data-qty-dec]');
      if (decBtn) {
        const idx = state.draftItems.findIndex((r) => r.rowId === decBtn.dataset.qtyDec);
        if (idx >= 0) {
          state.draftItems[idx].qty -= 1;
          if (state.draftItems[idx].qty <= 0) state.draftItems.splice(idx, 1);
          renderQuoteBuilder();
        }
        return;
      }
      const incBtn = e.target.closest('[data-qty-inc]');
      if (incBtn) {
        const row = state.draftItems.find((r) => r.rowId === incBtn.dataset.qtyInc);
        if (row) {
          row.qty += 1;
          renderQuoteBuilder();
        }
        return;
      }
      const remBtn = e.target.closest('[data-remove-row]');
      if (remBtn) {
        state.draftItems = state.draftItems.filter((r) => r.rowId !== remBtn.dataset.removeRow);
        renderQuoteBuilder();
      }
    });

    document.getElementById('cot-discount-input').addEventListener('input', syncQuoteTotalsDisplay);

    document.getElementById('btn-cot-clear').addEventListener('click', () => {
      state.draftItems = [];
      const discEl = document.getElementById('cot-discount-input');
      if (discEl) discEl.value = '0';
      const discReasonEl = document.getElementById('cot-discount-reason');
      if (discReasonEl) discReasonEl.value = '';
      renderQuoteBuilder();
    });

    document.getElementById('btn-cot-generate').addEventListener('click', handleGenerateQuote);

    document.getElementById('cot-history-search').addEventListener('input', renderQuotesHistory);

    document.getElementById('cot-history-container').addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view-quote]');
      if (viewBtn) {
        const qt = state.quotes.find((q) => q.id === viewBtn.dataset.viewQuote);
        if (qt) openQuotePreviewModal(qt);
        return;
      }
      const loadBtn = e.target.closest('[data-load-quote]');
      if (loadBtn) {
        const qt = state.quotes.find((q) => q.id === loadBtn.dataset.loadQuote);
        if (!qt) return;
        document.getElementById('cot-client-name').value = qt.clientName || '';
        document.getElementById('cot-client-wa').value = qt.whatsapp || '';
        document.getElementById('cot-valid-days').value = String(qt.validDays || 15);
        document.getElementById('cot-notes').value = qt.notes || '';
        document.getElementById('cot-discount-input').value = String(qt.extraDiscount != null ? qt.extraDiscount : (qt.itemsSavings ? 0 : qt.discount || 0));
        const discReasonEl = document.getElementById('cot-discount-reason');
        if (discReasonEl) discReasonEl.value = qt.discountReason || '';
        state.draftItems = (qt.items || []).map((it) => {
          const p = normalizeQuoteItemPrices(it);
          return {
            rowId: `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            uid: it.uid || `custom:${Date.now()}`,
            name: it.name,
            category: it.category || 'Servicio',
            originalPrice: p.basePrice,
            basePrice: p.basePrice,
            discountPrice: p.discountPrice,
            unitPrice: p.discountPrice,
            discountReason: p.discountReason,
            customDiscountEdited: p.hasDiscount,
            qty: p.qty,
          };
        });
        switchTab('cotizar');
        renderQuoteBuilder();
        showToast('Cotización cargada en el editor para ajustar precios libremente.', 'success');
        return;
      }
      const delBtn = e.target.closest('[data-del-quote]');
      if (delBtn) {
        state.quotes = state.quotes.filter((q) => q.id !== delBtn.dataset.delQuote);
        saveQuotesState();
        renderQuotesHistory();
        syncQuoteTotalsDisplay();
        showToast('Cotización eliminada.', 'info');
      }
    });

    document.getElementById('btn-cot-modal-close').addEventListener('click', closeQuotePreviewModal);
    document.getElementById('btn-cot-send-wa').addEventListener('click', () => {
      if (!state.currentPreviewQuote) return;
      window.open(buildQuoteWhatsappUrl(state.currentPreviewQuote), '_blank', 'noopener,noreferrer');
    });
    document.getElementById('btn-cot-copy-text').addEventListener('click', async () => {
      if (!state.currentPreviewQuote) return;
      try {
        await navigator.clipboard.writeText(buildQuoteWhatsappMessage(state.currentPreviewQuote));
        showToast('Texto de la cotización copiado al portapapeles.', 'success');
      } catch {
        showToast('No se pudo copiar automáticamente el texto.', 'error');
      }
    });
    document.getElementById('btn-cot-copy-img').addEventListener('click', async () => {
      if (!state.currentPreviewQuote) return;
      const quote = state.currentPreviewQuote;
      const statusEl = document.getElementById('cot-clipboard-status');
      try {
        const blobOrPromise = state.currentPreviewBlob || renderQuoteToCanvasBlob(quote).then((b) => {
          state.currentPreviewBlob = b;
          return b;
        });
        const res = await copyBlobToClipboard(blobOrPromise);
        if (!state.currentPreviewBlob && res.ok) {
          state.currentPreviewBlob = await blobOrPromise;
        }
        if (statusEl) {
          statusEl.className = res.ok ? 'receipt-status-pill' : 'receipt-status-pill warning';
          statusEl.textContent = res.ok
            ? '✓ Imagen de cotización copiada. Pégala en WhatsApp con Ctrl+V.'
            : 'Tu navegador bloqueó copiar imagen directo; usa "Descargar PNG" para enviarla.';
        }
        showToast(
          res.ok ? 'Imagen de cotización copiada.' : 'Usa "Descargar PNG" para guardar la imagen.',
          res.ok ? 'success' : 'info'
        );
      } catch {
        if (statusEl) {
          statusEl.className = 'receipt-status-pill warning';
          statusEl.textContent = 'No se pudo generar la imagen. Intenta con "Copiar Texto".';
        }
        showToast('No se pudo copiar la imagen.', 'error');
      }
    });
    document.getElementById('btn-cot-download-img').addEventListener('click', async () => {
      if (!state.currentPreviewQuote) return;
      const quote = state.currentPreviewQuote;
      const statusEl = document.getElementById('cot-clipboard-status');
      try {
        const blob = state.currentPreviewBlob || (await renderQuoteToCanvasBlob(quote));
        state.currentPreviewBlob = blob;
        await triggerQuotePngDownload(quote, blob);
        if (statusEl) {
          statusEl.className = 'receipt-status-pill';
          statusEl.textContent = '✓ Imagen PNG descargada correctamente.';
        }
        showToast('Cotización descargada en PNG.', 'success');
      } catch {
        if (statusEl) {
          statusEl.className = 'receipt-status-pill warning';
          statusEl.textContent = 'No se pudo descargar el PNG. Usa "Copiar Texto" o "Enviar por WhatsApp".';
        }
        showToast('No se pudo descargar la imagen PNG.', 'error');
      }
    });

    window.addEventListener('storage', (ev) => {
      if (ev.key === STORAGE_KEYS.services || ev.key === STORAGE_KEYS.products || ev.key === STORAGE_KEYS.stations) {
        state.services = loadJson(STORAGE_KEYS.services, []);
        state.stations = loadJson(STORAGE_KEYS.stations, []);
        state.products = loadJson(STORAGE_KEYS.products, []);
        renderCatalog();
      }
      if (ev.key === STORAGE_KEYS.quotes) {
        state.quotes = loadJson(STORAGE_KEYS.quotes, []);
        renderQuotesHistory();
        syncQuoteTotalsDisplay();
      }
    });
  }

  function init() {
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    renderCatalog();
    renderQuoteBuilder();
    renderQuotesHistory();
    setupPageLoader();
  }

  init();
})();
