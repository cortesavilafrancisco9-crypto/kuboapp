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
    retoques: 'tb_retoques',
    stations: 'tb_pv_stations',
    services: 'tb_pv_services',
    apartados: 'tb_pv_apartados',
    nextApartadoFolio: 'tb_pv_next_apartado_folio',
  };
  const SIDEBAR_KEY = 'tb_ret_sidebar_collapsed';

  const APARTADO_GUESTS = [
    'cortesavilafrancisco9@gmail.com',
    'dayanagarcia8172@gmail.com',
    'totalbeautysalondebelleza@gmail.com',
  ];

  const TAB_META = {
    pendientes: {
      title: 'Seguimiento de Retoques',
      subtitle: 'Agenda por WhatsApp o desde Apartados y Citas a tus clientas vencidas y de esta semana.',
    },
    agendados: {
      title: 'Retoques Completados',
      subtitle: 'Clientas que ya confirmaron y tienen su cita agendada.',
    },
    negra: {
      title: 'Lista Negra de Retoques',
      subtitle: 'Clientas que indicaron no desear retoque por el momento.',
    },
  };

  function loadJsonArray(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function loadNumber(key, fallback) {
    try {
      const num = Number(localStorage.getItem(key));
      return Number.isFinite(num) && num >= 1 ? Math.floor(num) : fallback;
    } catch {
      return fallback;
    }
  }

  const state = {
    activeTab: 'pendientes',
    pendingFilter: 'all', // 'all' | 'overdue' | 'week' | 'unsent'
    sidebarCollapsed: true,
    search: '',
    retoques: loadJsonArray(STORAGE_KEYS.retoques),
    stations: loadJsonArray(STORAGE_KEYS.stations),
    services: loadJsonArray(STORAGE_KEYS.services),
    apartados: loadJsonArray(STORAGE_KEYS.apartados),
    nextApartadoFolio: loadNumber(STORAGE_KEYS.nextApartadoFolio, 1),
    aptRetoqueId: null,
    aptDraftItems: [],
  };

  function saveRetoques() {
    localStorage.setItem(STORAGE_KEYS.retoques, JSON.stringify(state.retoques));
    persistDraft();
  }

  function saveApartadosAndRetoques() {
    localStorage.setItem(STORAGE_KEYS.apartados, JSON.stringify(state.apartados));
    localStorage.setItem(STORAGE_KEYS.nextApartadoFolio, String(state.nextApartadoFolio));
    localStorage.setItem(STORAGE_KEYS.retoques, JSON.stringify(state.retoques));
    persistDraft();
  }

  function persistDraft() {
    if (!window.TBPageState) return;
    window.TBPageState.saveDraft('ret_ui', {
      activeTab: state.activeTab,
      pendingFilter: state.pendingFilter,
      search: state.search,
    });
  }

  function restoreDraft() {
    if (!window.TBPageState) return;
    const d = window.TBPageState.loadDraft('ret_ui', null);
    if (!d || typeof d !== 'object') return;
    if (d.activeTab && TAB_META[d.activeTab]) state.activeTab = d.activeTab;
    if (['all', 'overdue', 'week', 'unsent'].includes(d.pendingFilter)) state.pendingFilter = d.pendingFilter;
    if (typeof d.search === 'string') state.search = d.search;
  }

  function escapeHtml(val) {
    return String(val ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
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

  function formatApartadoFolio(folio) {
    return `APT-${String(folio).padStart(4, '0')}`;
  }

  function getStationName(stationId) {
    const st = state.stations.find((s) => s.id === stationId);
    return st ? st.name : 'General';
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

  function getUpcomingWindowBounds(date = new Date()) {
    const startKey = getLocalDateKey(date);
    const endKey = addDaysToDateKey(startKey, 4);
    return { startKey, endKey };
  }

  function diffDaysBetweenKeys(fromKey, toKey) {
    const a = new Date(`${fromKey}T12:00:00`);
    const b = new Date(`${toKey}T12:00:00`);
    return Math.round((b - a) / 86400000);
  }

  function formatDateEs(dateKey, includeWeekday = true) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return 'Fecha sin definir';
    const d = new Date(`${dateKey}T12:00:00`);
    return d.toLocaleDateString('es-MX', {
      ...(includeWeekday ? { weekday: 'long' } : {}),
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function formatShortDateEs(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return '—';
    const d = new Date(`${dateKey}T12:00:00`);
    return d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
  }

  function getDatePillParts(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) {
      return { month: '—', day: '?', weekday: '—' };
    }
    const d = new Date(`${dateKey}T12:00:00`);
    const month = d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '').toUpperCase();
    const day = String(d.getDate()).padStart(2, '0');
    const weekday = d.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '').toUpperCase();
    return { month, day, weekday };
  }

  function normalizeWhatsappNumber(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    return digits.length === 10 ? `52${digits}` : digits;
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

  function updateClock() {
    const now = new Date();
    document.getElementById('clock-date').textContent = now.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    document.getElementById('clock-time').textContent = now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function applySidebarState() {
    const shell = document.getElementById('app-shell');
    const saved = sessionStorage.getItem(SIDEBAR_KEY);
    if (saved === '0') state.sidebarCollapsed = false;
    shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    sessionStorage.setItem(SIDEBAR_KEY, state.sidebarCollapsed ? '1' : '0');
    document.getElementById('app-shell').classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function switchTab(tabKey) {
    if (!TAB_META[tabKey]) return;
    state.activeTab = tabKey;

    document.querySelectorAll('[data-tab]').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === tabKey);
    });

    Object.keys(TAB_META).forEach((key) => {
      const view = document.getElementById(`view-${key}`);
      if (view) view.classList.toggle('active', key === tabKey);
    });

    document.getElementById('topbar-title').textContent = TAB_META[tabKey].title;
    document.getElementById('topbar-subtitle').textContent = TAB_META[tabKey].subtitle;
    persistDraft();
  }

  function buildRetoqueWhatsappUrl(record) {
    const waNum = normalizeWhatsappNumber(record.whatsappNormalized || record.whatsapp);
    const clientName = String(record.clientName || '').trim();
    const firstName = clientName ? clientName.split(/\s+/)[0] : '';
    const greeting = firstName ? `¡Hola ${firstName}!` : '¡Hola!';
    const servicesText = record.servicesText || 'tu servicio';
    const dateLabel = formatDateEs(record.retoqueDateKey, true);
    const todayKey = getLocalDateKey(new Date());
    const diff = diffDaysBetweenKeys(todayKey, record.retoqueDateKey);

    let message = '';
    if (diff < 0) {
      message =
        `${greeting} Te saludamos con mucho cariño de Total Beauty · Plataforma Kubo. ` +
        `Notamos que tu retoque de *${servicesText}* correspondía al día *${dateLabel}* ` +
        `y queremos consentirte para que tu resultado siga impecable. ` +
        `¿Qué día y horario de esta semana te gustaría agendar tu cita de retoque?`;
    } else if (diff === 0) {
      message =
        `${greeting} Te saludamos de Total Beauty · Plataforma Kubo. ` +
        `Te recordamos que hoy *${dateLabel}* te toca tu retoque de *${servicesText}*. ` +
        `Escríbenos para confirmar tu horario y apartar tu lugar hoy o esta semana.`;
    } else {
      message =
        `${greeting} Te saludamos de Total Beauty · Plataforma Kubo. ` +
        `Te recordamos que tu retoque de *${servicesText}* te toca el día *${dateLabel}*. ` +
        `¿Nos confirmas qué horario te queda mejor para agendar tu cita?`;
    }

    if (waNum) {
      return `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`;
    }
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
  }

  function toCompactGcalDateTime(dateStr, timeStr) {
    const cleanDate = String(dateStr || '').replace(/-/g, '');
    const [hh = '10', mm = '00'] = String(timeStr || '10:00').split(':');
    return `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
  }

  function addMinutesToDateTime(dateStr, timeStr, minutesToAdd) {
    const base = new Date(`${dateStr}T12:00:00`);
    const [hh = 10, mm = 0] = String(timeStr || '10:00').split(':').map(Number);
    base.setHours(hh || 0, (mm || 0) + minutesToAdd, 0, 0);
    const y = base.getFullYear();
    const m = String(base.getMonth() + 1).padStart(2, '0');
    const d = String(base.getDate()).padStart(2, '0');
    const outH = String(base.getHours()).padStart(2, '0');
    const outM = String(base.getMinutes()).padStart(2, '0');
    return `${y}${m}${d}T${outH}${outM}00`;
  }

  function buildGoogleCalendarUrl(apartado) {
    const sorted = [...(apartado.items || [])].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    if (sorted.length === 0) return 'https://calendar.google.com/';
    const first = sorted[0];
    const lastSameDay = sorted.filter((i) => i.date === first.date).slice(-1)[0] || first;

    const startCompact = toCompactGcalDateTime(first.date, first.time);
    const endCompact = addMinutesToDateTime(lastSameDay.date, lastSameDay.time, 60);

    const servicesLines = sorted
      .map((i) => `• ${i.name} (${i.stationName}) — Día: ${i.date} · Hora: ${i.time} — ${formatMoney(i.salePrice)}`)
      .join('\n');

    const title = `Cita Total Beauty: ${apartado.client} (${formatApartadoFolio(apartado.folio)})`;
    const details = [
      `Clienta: ${apartado.client}`,
      `Teléfono / WhatsApp: ${apartado.phone}`,
      `Folio: ${formatApartadoFolio(apartado.folio)}`,
      '',
      'Servicios agendados:',
      servicesLines,
      '',
      `Total servicios: ${formatMoney(apartado.totalSale)}`,
      `Anticipo: ${formatMoney(apartado.deposit)}`,
      `Resta por pagar el día de la cita: ${formatMoney(apartado.remaining)}`,
    ].join('\n');

    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      dates: `${startCompact}/${endCompact}`,
      ctz: 'America/Mexico_City',
      details,
    });
    APARTADO_GUESTS.forEach((email) => params.append('add', email));
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  function buildApartadoWhatsappUrl(apartado) {
    const waNumber = normalizeWhatsappNumber(apartado.phone);
    const sorted = [...(apartado.items || [])].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const first = sorted[0];
    const fechaTexto = first ? formatDateEs(first.date, true) : 'la fecha acordada';
    const horaTexto = first ? first.time : '';
    const serviciosDetalle = sorted.map((i) => `${i.name} (${i.date} a las ${i.time})`).join(', ');

    const message = `¡Hola ${apartado.client}! Tu cita en Total Beauty se agendó para el día ${fechaTexto}${horaTexto ? ` a las ${horaTexto}` : ''} (${serviciosDetalle}). Tu anticipo fue de ${formatMoney(apartado.paidTotal)} y resta por pagar ${formatMoney(apartado.remaining)} el día de tu cita. Te esperamos.`;
    if (waNumber) {
      return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
    }
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
  }

  function matchesSearch(record, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      record.clientName,
      record.whatsapp,
      record.servicesText,
      record.retoqueDateKey,
      record.folio ? `#${record.folio}` : '',
      record.apartadoFolio ? formatApartadoFolio(record.apartadoFolio) : '',
      record.blacklistReason,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }

  const WA_ICON_SVG = `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .12 5.35.12 11.94c0 2.1.55 4.15 1.59 5.96L0 24l6.26-1.64a11.9 11.9 0 0 0 5.8 1.48h.01c6.59 0 11.94-5.35 11.94-11.94 0-3.19-1.24-6.19-3.49-8.42ZM12.07 21.8h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.22-3.71.97.99-3.62-.24-.37a9.87 9.87 0 0 1-1.52-5.24c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.9 6.99c0 5.45-4.44 9.9-9.9 9.9Zm5.42-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.65-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.05 1.02-1.05 2.5s1.07 2.9 1.22 3.1c.15.2 2.11 3.22 5.12 4.52.72.31 1.28.5 1.72.64.72.23 1.38.2 1.9.12.58-.09 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z"/>
    </svg>
  `;

  function renderDatePill(dateKey) {
    const p = getDatePillParts(dateKey);
    return `
      <div class="ret-date-pill">
        <div class="ret-date-pill-month">${escapeHtml(p.month)}</div>
        <div class="ret-date-pill-day tabular">${escapeHtml(p.day)}</div>
        <div class="ret-date-pill-weekday">${escapeHtml(p.weekday)}</div>
      </div>
    `;
  }

  function renderPendingCard(r, todayKey) {
    const diff = diffDaysBetweenKeys(todayKey, r.retoqueDateKey);
    let cardClass = 'ret-client-card';
    let urgencyBadge = '';
    if (diff < 0) {
      cardClass += ' overdue';
      const late = Math.abs(diff);
      urgencyBadge = `<span class="badge badge-danger">Vencido hace ${late} ${late === 1 ? 'día' : 'días'}</span>`;
    } else if (diff === 0) {
      cardClass += ' today';
      urgencyBadge = '<span class="badge badge-station">¡Toca hoy!</span>';
    } else if (diff === 1) {
      urgencyBadge = '<span class="badge badge-success">Mañana</span>';
    } else {
      urgencyBadge = `<span class="badge badge-neutral">En ${diff} días</span>`;
    }

    const waBadge =
      Number(r.whatsappSentCount || 0) > 0
        ? `<span class="badge badge-success" title="Enviado ${r.whatsappSentCount} vez/veces">✓ WhatsApp (${r.whatsappSentCount})</span>`
        : '';

    const folioLabel = r.folio ? `Folio #${String(r.folio).padStart(4, '0')}` : 'Venta';

    return `
      <article class="${cardClass}" data-ret-id="${escapeHtml(r.id)}">
        <div class="ret-card-top">
          ${renderDatePill(r.retoqueDateKey)}
          <div class="ret-card-info">
            <div class="ret-card-name-row">
              <strong class="ret-client-name">${escapeHtml(r.clientName || 'Clienta')}</strong>
              <div class="ret-card-badges">
                ${urgencyBadge}
                ${waBadge}
              </div>
            </div>
            <div class="ret-card-meta-row">
              <span class="tabular">📱 ${escapeHtml(r.whatsapp || 'Sin teléfono')}</span>
              <span>🧾 ${escapeHtml(folioLabel)} · Visita ${escapeHtml(formatShortDateEs(r.visitDateKey))}</span>
            </div>
            <div class="ret-card-service-box">
              <strong>Servicio:</strong> ${escapeHtml(r.servicesText || 'Servicio de salón')}
            </div>
          </div>
        </div>
        <div class="ret-card-actions">
          <button type="button" class="btn-ret-wa" data-action="wa" data-id="${escapeHtml(r.id)}">
            ${WA_ICON_SVG}
            <span>Enviar WhatsApp</span>
          </button>
          <button type="button" class="btn-ret-scheduled" data-action="agendar" data-id="${escapeHtml(r.id)}">
            📅 Agendar
          </button>
          <button type="button" class="btn-ret-blacklist" data-action="blacklist" data-id="${escapeHtml(r.id)}">
            No quiere
          </button>
          <button type="button" class="btn-ret-date" data-action="reschedule" data-id="${escapeHtml(r.id)}" title="Cambiar día de retoque">
            📅 Fecha
          </button>
        </div>
      </article>
    `;
  }

  function renderScheduledCard(r) {
    const confirmedDate = r.scheduledAt
      ? new Date(r.scheduledAt).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';

    const linkedApt = r.apartadoId ? state.apartados.find((a) => a.id === r.apartadoId) : null;
    const aptFolioBadge = r.apartadoFolio
      ? `<span class="badge badge-station tabular">${escapeHtml(formatApartadoFolio(r.apartadoFolio))}</span>`
      : '';

    const aptMoneyText = linkedApt
      ? `Total ${formatMoney(linkedApt.totalSale)} · Anticipo ${formatMoney(linkedApt.paidTotal)} · Resta ${formatMoney(linkedApt.remaining)}`
      : r.apartadoTotal !== undefined
        ? `Total ${formatMoney(r.apartadoTotal)} · Anticipo ${formatMoney(r.apartadoDeposit || 0)}`
        : '';

    const calBtnHtml = linkedApt
      ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(buildGoogleCalendarUrl(linkedApt))}" target="_blank" rel="noopener" style="text-decoration:none;">📅 Google Calendar</a>`
      : '';

    return `
      <article class="ret-client-card scheduled">
        <div class="ret-card-top">
          ${renderDatePill(r.retoqueDateKey)}
          <div class="ret-card-info">
            <div class="ret-card-name-row">
              <strong class="ret-client-name">${escapeHtml(r.clientName || 'Clienta')}</strong>
              <div class="ret-card-badges">
                <span class="badge badge-success">✓ Completado · Agendada</span>
                ${aptFolioBadge}
              </div>
            </div>
            <div class="ret-card-meta-row">
              <span class="tabular">📱 ${escapeHtml(r.whatsapp || 'Sin teléfono')}</span>
              <span>Agendado el ${escapeHtml(confirmedDate)} (${escapeHtml(r.scheduledBy || 'Equipo')})</span>
            </div>
            <div class="ret-card-service-box">
              <strong>Servicio:</strong> ${escapeHtml(linkedApt ? linkedApt.items.map((i) => `${i.name} (${i.date} ${i.time})`).join(', ') : r.servicesText || 'Servicio de salón')}
            </div>
            ${aptMoneyText ? `<div class="ret-card-note tabular">${escapeHtml(aptMoneyText)}</div>` : ''}
          </div>
        </div>
        <div class="ret-card-actions">
          <button type="button" class="btn-ret-wa" data-action="wa-apt" data-id="${escapeHtml(r.id)}">
            ${WA_ICON_SVG}
            <span>WhatsApp Cita</span>
          </button>
          ${calBtnHtml}
          <button type="button" class="btn btn-secondary btn-sm" data-action="reopen" data-id="${escapeHtml(r.id)}">
            Volver a pendientes
          </button>
        </div>
      </article>
    `;
  }

  function renderBlacklistCard(r) {
    const blockedDate = r.blacklistedAt
      ? new Date(r.blacklistedAt).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';
    return `
      <article class="ret-client-card blacklisted">
        <div class="ret-card-top">
          ${renderDatePill(r.retoqueDateKey)}
          <div class="ret-card-info">
            <div class="ret-card-name-row">
              <strong class="ret-client-name">${escapeHtml(r.clientName || 'Clienta')}</strong>
              <span class="badge badge-danger">Lista Negra</span>
            </div>
            <div class="ret-card-meta-row">
              <span class="tabular">📱 ${escapeHtml(r.whatsapp || 'Sin teléfono')}</span>
              <span>Registrado el ${escapeHtml(blockedDate)} (${escapeHtml(r.blacklistedBy || 'Equipo')})</span>
            </div>
            <div class="ret-card-service-box">
              <strong>Servicio:</strong> ${escapeHtml(r.servicesText || 'Servicio de salón')}
            </div>
            ${r.blacklistReason ? `<div class="ret-card-note">Motivo: ${escapeHtml(r.blacklistReason)}</div>` : ''}
          </div>
        </div>
        <div class="ret-card-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="reopen" data-id="${escapeHtml(r.id)}">
            Reactivar seguimiento
          </button>
        </div>
      </article>
    `;
  }

  function renderAll() {
    const todayKey = getLocalDateKey(new Date());
    const windowBounds = getUpcomingWindowBounds(new Date());

    document.querySelectorAll('[data-ret-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.retFilter === state.pendingFilter);
    });

    // Solo clientas pendientes aparecen en Vencidos / Esta semana (hoy a +4 días) / Próximas
    const pendingAll = state.retoques
      .filter((r) => r && r.status === 'pending' && matchesSearch(r, state.search))
      .filter((r) => (state.pendingFilter === 'unsent' ? Number(r.whatsappSentCount || 0) === 0 : true))
      .sort((a, b) => String(a.retoqueDateKey || '').localeCompare(String(b.retoqueDateKey || '')));

    const overdue = pendingAll.filter((r) => r.retoqueDateKey && r.retoqueDateKey < todayKey);
    const thisWeek = pendingAll.filter((r) => r.retoqueDateKey && r.retoqueDateKey >= todayKey && r.retoqueDateKey <= windowBounds.endKey);
    const upcoming = pendingAll.filter((r) => r.retoqueDateKey && r.retoqueDateKey > windowBounds.endKey);

    const scheduled = state.retoques
      .filter((r) => r && r.status === 'scheduled' && matchesSearch(r, state.search))
      .sort((a, b) => String(b.scheduledAt || '').localeCompare(String(a.scheduledAt || '')));

    const blacklisted = state.retoques
      .filter((r) => r && r.status === 'blacklisted' && matchesSearch(r, state.search))
      .sort((a, b) => String(b.blacklistedAt || '').localeCompare(String(a.blacklistedAt || '')));

    const rawPending = state.retoques.filter((r) => r && r.status === 'pending');
    const rawOverdueCount = rawPending.filter((r) => r.retoqueDateKey && r.retoqueDateKey < todayKey).length;
    const rawWeekCount = rawPending.filter((r) => r.retoqueDateKey && r.retoqueDateKey >= todayKey && r.retoqueDateKey <= windowBounds.endKey).length;
    const rawScheduledCount = state.retoques.filter((r) => r && r.status === 'scheduled').length;
    const rawBlacklistedCount = state.retoques.filter((r) => r && r.status === 'blacklisted').length;

    document.getElementById('kpi-ret-overdue').textContent = String(rawOverdueCount);
    document.getElementById('kpi-ret-week').textContent = String(rawWeekCount);
    document.getElementById('kpi-ret-week-range').textContent = `Hoy – ${formatShortDateEs(windowBounds.endKey)} (+4 días)`;
    document.getElementById('kpi-ret-scheduled').textContent = String(rawScheduledCount);
    document.getElementById('kpi-ret-blacklisted').textContent = String(rawBlacklistedCount);

    document.getElementById('ret-side-overdue').textContent = String(rawOverdueCount);
    document.getElementById('ret-side-week').textContent = String(rawWeekCount);
    document.getElementById('ret-side-scheduled').textContent = String(rawScheduledCount);

    document.getElementById('tab-badge-pendientes').textContent = String(rawOverdueCount + rawWeekCount);
    document.getElementById('tab-badge-agendados').textContent = String(rawScheduledCount);
    document.getElementById('tab-badge-negra').textContent = String(rawBlacklistedCount);

    document.getElementById('badge-overdue-section').textContent = `${overdue.length} ${overdue.length === 1 ? 'clienta' : 'clientas'}`;
    document.getElementById('badge-week-section').textContent = `${thisWeek.length} ${thisWeek.length === 1 ? 'clienta' : 'clientas'}`;
    document.getElementById('badge-upcoming-section').textContent = `${upcoming.length} ${upcoming.length === 1 ? 'clienta' : 'clientas'}`;
    document.getElementById('badge-agendados-count').textContent = `${scheduled.length} ${scheduled.length === 1 ? 'completado' : 'completados'}`;
    document.getElementById('badge-negra-count').textContent = `${blacklisted.length} ${blacklisted.length === 1 ? 'registro' : 'registros'}`;

    document.getElementById('ret-week-subtitle').textContent = `Mostrando desde hoy (${formatShortDateEs(windowBounds.startKey)}) hasta 4 días adelante (${formatShortDateEs(windowBounds.endKey)}).`;

    const secOverdue = document.getElementById('sec-overdue');
    const secWeek = document.getElementById('sec-week');
    const secUpcoming = document.getElementById('sec-upcoming');

    if (secOverdue) secOverdue.style.display = state.pendingFilter === 'week' ? 'none' : '';
    if (secWeek) secWeek.style.display = state.pendingFilter === 'overdue' ? 'none' : '';
    if (secUpcoming) {
      const hideUpcoming = state.pendingFilter === 'overdue' || state.pendingFilter === 'week' || upcoming.length === 0;
      secUpcoming.style.display = hideUpcoming ? 'none' : '';
    }

    document.getElementById('ret-overdue-list').innerHTML =
      overdue.length > 0
        ? overdue.map((r) => renderPendingCard(r, todayKey)).join('')
        : '<div class="ret-empty-compact">✓ Excelente: no tienes clientas con retoque vencido.</div>';

    document.getElementById('ret-week-list').innerHTML =
      thisWeek.length > 0
        ? thisWeek.map((r) => renderPendingCard(r, todayKey)).join('')
        : '<div class="ret-empty-compact">No hay clientas programadas para retoque en esta semana.</div>';

    document.getElementById('ret-upcoming-list').innerHTML =
      upcoming.length > 0
        ? upcoming.map((r) => renderPendingCard(r, todayKey)).join('')
        : '<div class="ret-empty-compact">No hay retoques programados para próximas semanas.</div>';

    document.getElementById('ret-agendados-list').innerHTML =
      scheduled.length > 0
        ? scheduled.map(renderScheduledCard).join('')
        : '<div class="ret-empty-compact">Aún no hay clientas agendadas en Completados.</div>';

    document.getElementById('ret-negra-list').innerHTML =
      blacklisted.length > 0
        ? blacklisted.map(renderBlacklistCard).join('')
        : '<div class="ret-empty-compact">La lista negra está vacía.</div>';
  }

  // =========================================================================
  // Modal Integrado: Apartados y Citas (sin salir de retoque.html)
  // =========================================================================

  function renderApartadoServiceSelect(preferredServiceNames = []) {
    const selectEl = document.getElementById('ret-apt-service-select');
    const searchEl = document.getElementById('ret-apt-service-search');
    if (!selectEl) return;

    const query = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const list = state.services.filter((srv) => {
      if (!query) return true;
      const stName = getStationName(srv.stationId).toLowerCase();
      return String(srv.name || '').toLowerCase().includes(query) || stName.includes(query);
    });

    if (list.length === 0) {
      selectEl.innerHTML = '<option value="">No hay servicios disponibles en catálogo</option>';
      return;
    }

    selectEl.innerHTML = list
      .map(
        (srv) =>
          `<option value="${escapeHtml(srv.id)}">${escapeHtml(srv.name)} (${escapeHtml(getStationName(srv.stationId))}) — ${formatMoney(srv.salePrice)}</option>`
      )
      .join('');

    if (preferredServiceNames.length > 0) {
      const loweredTargets = preferredServiceNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean);
      const match = list.find((srv) => loweredTargets.some((t) => String(srv.name || '').toLowerCase().includes(t) || t.includes(String(srv.name || '').toLowerCase())));
      if (match) selectEl.value = match.id;
    }
  }

  function renderApartadoDraftItems() {
    const container = document.getElementById('ret-apt-draft-items');
    if (!container) return;
    if (state.aptDraftItems.length === 0) {
      container.innerHTML = `
        <div class="ret-empty-compact" style="padding: 18px 12px;">
          Agrega uno o más servicios del catálogo indicando día y hora.
        </div>
      `;
      return;
    }

    container.innerHTML = state.aptDraftItems
      .map(
        (item) => `
          <div class="apt-draft-item">
            <div class="apt-draft-top">
              <div>
                <strong>${escapeHtml(item.name)}</strong>
                <span class="badge badge-station" style="margin-left:6px;">${escapeHtml(item.stationName)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <strong class="tabular">${formatMoney(item.salePrice)}</strong>
                <button type="button" class="btn-danger-ghost" data-remove-ret-apt-item="${escapeHtml(item.uid)}" style="padding:2px 6px;">×</button>
              </div>
            </div>
            <div class="apt-draft-schedule">
              <input type="date" class="form-control tabular" value="${escapeHtml(item.date)}" data-edit-ret-apt-date="${escapeHtml(item.uid)}" aria-label="Día de ${escapeHtml(item.name)}" />
              <input type="time" class="form-control tabular" value="${escapeHtml(item.time)}" data-edit-ret-apt-time="${escapeHtml(item.uid)}" aria-label="Hora de ${escapeHtml(item.name)}" />
            </div>
          </div>
        `
      )
      .join('');
  }

  function updateApartadoTotals() {
    const total = state.aptDraftItems.reduce((sum, item) => sum + Number(item.salePrice || 0), 0);
    const depositInput = document.getElementById('ret-apt-deposit');
    const depositRaw = Number(depositInput ? depositInput.value || 0 : 0);
    const deposit = Number.isFinite(depositRaw) && depositRaw > 0 ? depositRaw : 0;
    const remaining = Math.max(0, total - deposit);

    document.getElementById('ret-apt-total').textContent = formatMoney(total);
    document.getElementById('ret-apt-remaining').textContent = formatMoney(remaining);
    document.getElementById('btn-ret-apt-submit').disabled = state.aptDraftItems.length === 0;
  }

  function addServiceToRetoqueApartado() {
    const selectEl = document.getElementById('ret-apt-service-select');
    const dateVal = document.getElementById('ret-apt-service-date').value;
    const timeVal = document.getElementById('ret-apt-service-time').value;
    const service = state.services.find((s) => s.id === (selectEl ? selectEl.value : ''));

    if (!service) {
      showToast('Selecciona un servicio válido del catálogo (configúralos en Punto de Venta si está vacío).', 'error');
      return;
    }
    if (!dateVal || !timeVal) {
      showToast('Indica el día y la hora de la cita.', 'error');
      return;
    }

    state.aptDraftItems.push({
      uid: generateId('aptitem'),
      serviceId: service.id,
      name: service.name,
      stationId: service.stationId,
      stationName: getStationName(service.stationId),
      salePrice: Number(service.salePrice),
      salonPrice: Number(service.salonPrice),
      date: dateVal,
      time: timeVal,
    });

    renderApartadoDraftItems();
    updateApartadoTotals();
  }

  function openApartadoModalForRetoque(id) {
    // Recarga fresca de servicios, estaciones y folio desde localStorage
    state.stations = loadJsonArray(STORAGE_KEYS.stations);
    state.services = loadJsonArray(STORAGE_KEYS.services);
    state.apartados = loadJsonArray(STORAGE_KEYS.apartados);
    state.nextApartadoFolio = loadNumber(STORAGE_KEYS.nextApartadoFolio, 1);

    const rec = state.retoques.find((r) => r.id === id);
    if (!rec) return;

    state.aptRetoqueId = rec.id;
    state.aptDraftItems = [];

    const todayKey = getLocalDateKey(new Date());
    const suggestedDate = rec.retoqueDateKey && rec.retoqueDateKey >= todayKey ? rec.retoqueDateKey : todayKey;

    document.getElementById('ret-apt-modal-title').textContent = `Agendar Cita y Apartado · ${rec.clientName || 'Clienta'}`;
    document.getElementById('ret-apt-context-pill').innerHTML = `
      <span><strong>Servicio anterior:</strong> ${escapeHtml(rec.servicesText || 'Servicio de salón')}</span>
      <span class="badge badge-station">Retoque previsto: ${escapeHtml(formatShortDateEs(rec.retoqueDateKey))}</span>
    `;

    document.getElementById('ret-apt-client').value = rec.clientName || '';
    document.getElementById('ret-apt-phone').value = rec.whatsapp || '';
    document.getElementById('ret-apt-service-search').value = '';
    document.getElementById('ret-apt-service-date').value = suggestedDate;
    document.getElementById('ret-apt-service-date').min = todayKey;
    document.getElementById('ret-apt-service-time').value = '11:00';
    document.getElementById('ret-apt-deposit').value = '';
    document.getElementById('ret-apt-method').value = 'Efectivo';

    const preferredNames = Array.isArray(rec.services) ? rec.services.map((s) => s.name) : [rec.servicesText];
    renderApartadoServiceSelect(preferredNames);
    renderApartadoDraftItems();
    updateApartadoTotals();

    document.getElementById('ret-apt-form-wrap').style.display = 'flex';
    document.getElementById('ret-apt-success-wrap').style.display = 'none';
    document.getElementById('ret-apt-modal-footer').style.display = 'flex';

    document.getElementById('ret-apt-modal').classList.add('open');
  }

  function closeApartadoModal() {
    document.getElementById('ret-apt-modal').classList.remove('open');
    state.aptRetoqueId = null;
    state.aptDraftItems = [];
  }

  function confirmCreateApartadoFromRetoque() {
    if (state.aptDraftItems.length === 0) return;

    const rec = state.retoques.find((r) => r.id === state.aptRetoqueId);
    if (!rec) {
      closeApartadoModal();
      return;
    }

    const clientInput = document.getElementById('ret-apt-client');
    const phoneInput = document.getElementById('ret-apt-phone');
    const depositInput = document.getElementById('ret-apt-deposit');
    const methodSelect = document.getElementById('ret-apt-method');

    const clientName = clientInput.value.trim();
    const rawPhone = phoneInput.value.trim();
    const normalizedPhone = normalizeWhatsappNumber(rawPhone);

    if (!clientName) {
      showToast('Ingresa el nombre de la clienta.', 'error');
      clientInput.focus();
      return;
    }

    if (!normalizedPhone) {
      showToast('Ingresa un número de teléfono válido (mínimo 10 dígitos).', 'error');
      phoneInput.focus();
      return;
    }

    const invalidSchedule = state.aptDraftItems.some((i) => !i.date || !i.time);
    if (invalidSchedule) {
      showToast('Todos los servicios deben tener día y hora asignados.', 'error');
      return;
    }

    const totalSale = state.aptDraftItems.reduce((sum, item) => sum + Number(item.salePrice || 0), 0);
    const totalSalon = state.aptDraftItems.reduce((sum, item) => sum + Number(item.salonPrice || 0), 0);
    const depositVal = Number(depositInput.value || 0);

    if (!Number.isFinite(depositVal) || depositVal < 50) {
      showToast('El anticipo mínimo para poder apartar es de $50.00.', 'error');
      depositInput.focus();
      return;
    }
    if (depositVal > totalSale) {
      showToast('El anticipo no puede ser mayor al total de los servicios.', 'error');
      depositInput.focus();
      return;
    }

    // Releer último folio/apartados justo antes de guardar para evitar colisiones
    state.apartados = loadJsonArray(STORAGE_KEYS.apartados);
    state.nextApartadoFolio = loadNumber(STORAGE_KEYS.nextApartadoFolio, 1);

    const now = new Date();
    const dateKey = getLocalDateKey(now);
    const method = methodSelect.value || 'Efectivo';

    const newApartado = {
      id: generateId('apt'),
      folio: state.nextApartadoFolio,
      createdAt: now.toISOString(),
      createdDateKey: dateKey,
      client: clientName,
      phone: rawPhone,
      items: state.aptDraftItems.map((i) => ({ ...i })),
      totalSale,
      totalSalon,
      deposit: depositVal,
      paidTotal: depositVal,
      remaining: Math.max(0, totalSale - depositVal),
      payments: depositVal > 0 ? [{ amount: depositVal, method, dateKey, timestamp: now.toISOString() }] : [],
      arrived: false,
      status: 'scheduled', // 'scheduled' | 'arrived' | 'completed'
      saleFolio: null,
      completedAt: null,
    };

    const sortedItems = [...newApartado.items].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const firstDate = sortedItems[0] ? sortedItems[0].date : rec.retoqueDateKey;

    state.apartados.unshift(newApartado);
    state.nextApartadoFolio += 1;

    // Marcar retoque como completado (ya agendado) para quitarlo de Vencidos / Esta semana
    rec.clientName = clientName;
    rec.whatsapp = rawPhone;
    rec.whatsappNormalized = normalizedPhone;
    rec.status = 'scheduled';
    rec.retoqueDateKey = firstDate;
    rec.scheduledAt = now.toISOString();
    rec.scheduledBy = activeUser.name || activeUser.username;
    rec.apartadoId = newApartado.id;
    rec.apartadoFolio = newApartado.folio;
    rec.apartadoTotal = newApartado.totalSale;
    rec.apartadoDeposit = newApartado.deposit;
    rec.apartadoRemaining = newApartado.remaining;

    saveApartadosAndRetoques();
    renderAll();

    showToast(`✓ ${clientName} agendada (${formatApartadoFolio(newApartado.folio)}) y movida a Completados.`, 'success');

    const gcalUrl = buildGoogleCalendarUrl(newApartado);
    const waUrl = buildApartadoWhatsappUrl(newApartado);

    const successWrap = document.getElementById('ret-apt-success-wrap');
    successWrap.innerHTML = `
      <div class="ret-apt-success-card">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div>
            <strong style="font-size:16px; color:#196843;">✓ Apartado y Cita Guardados (${escapeHtml(formatApartadoFolio(newApartado.folio))})</strong>
            <p style="margin:4px 0 0; font-size:13px; color:var(--text-secondary);">
              <strong>${escapeHtml(clientName)}</strong> pasó automáticamente a la pestaña <strong>Completados (Agendó)</strong> y su apartado ya quedó visible en Punto de Venta -> Apartados y Citas.
            </p>
          </div>
        </div>
        <div class="ret-card-service-box">
          <strong>Resumen:</strong> ${escapeHtml(sortedItems.map((i) => `${i.name} (${i.date} ${i.time})`).join(', '))}
          · Total: <strong>${escapeHtml(formatMoney(newApartado.totalSale))}</strong>
          · Anticipo (${escapeHtml(method)}): <strong>${escapeHtml(formatMoney(newApartado.deposit))}</strong>
          · Resta: <strong>${escapeHtml(formatMoney(newApartado.remaining))}</strong>
        </div>
        <div class="ret-apt-success-actions">
          <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener" class="btn-ret-wa" style="text-decoration:none;">
            ${WA_ICON_SVG}
            <span>Enviar Confirmación por WhatsApp</span>
          </a>
          <a href="${escapeHtml(gcalUrl)}" target="_blank" rel="noopener" class="btn btn-secondary" style="text-decoration:none;">
            📅 Agendar en Google Calendar
          </a>
          <button type="button" class="btn btn-primary" id="btn-ret-apt-done" style="margin-left:auto;">
            Listo
          </button>
        </div>
      </div>
    `;

    document.getElementById('ret-apt-form-wrap').style.display = 'none';
    document.getElementById('ret-apt-modal-footer').style.display = 'none';
    successWrap.style.display = 'block';

    const doneBtn = document.getElementById('btn-ret-apt-done');
    if (doneBtn) {
      doneBtn.addEventListener('click', closeApartadoModal);
    }

    const win = window.open(waUrl, '_blank', 'noopener,noreferrer');
    window.open(gcalUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      showToast('Usa los botones verdes/calendario aquí mismo para abrir WhatsApp o Calendar en pestaña nueva.', 'info', 4500);
    }
  }

  // Generic Modal helpers
  function openModal({ title, bodyHtml, buttons }) {
    const overlay = document.getElementById('ret-modal');
    const titleEl = document.getElementById('ret-modal-title');
    const bodyEl = document.getElementById('ret-modal-body');
    const footerEl = document.getElementById('ret-modal-footer');

    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    footerEl.innerHTML = '';

    buttons.forEach((cfg) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = cfg.className || 'btn btn-secondary';
      btn.textContent = cfg.label;
      btn.addEventListener('click', () => {
        if (cfg.onClick) {
          const keepOpen = cfg.onClick() === false;
          if (!keepOpen) closeModal();
        } else {
          closeModal();
        }
      });
      footerEl.appendChild(btn);
    });

    overlay.classList.add('open');
  }

  function closeModal() {
    document.getElementById('ret-modal').classList.remove('open');
  }

  function openExternalNewTab(url, label = 'enlace externo') {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      openModal({
        title: `Abrir ${label} en pestaña nueva`,
        bodyHtml: `
          <p style="margin-bottom:12px;">Tu navegador bloqueó la ventana emergente automática. Pulsa el botón de abajo para abrirlo en una <strong>pestaña nueva</strong> sin salir de Plataforma Kubo:</p>
          <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="btn-ret-wa" style="text-decoration:none; display:inline-flex;">
            ${WA_ICON_SVG}
            <span>Abrir ${escapeHtml(label)} en pestaña nueva ↗</span>
          </a>
        `,
        buttons: [{ label: 'Cerrar', className: 'btn btn-secondary' }],
      });
    }
  }

  function handleSendWhatsapp(id) {
    const rec = state.retoques.find((r) => r.id === id);
    if (!rec) return;
    const url = buildRetoqueWhatsappUrl(rec);
    rec.whatsappSentCount = Number(rec.whatsappSentCount || 0) + 1;
    rec.lastWhatsappSentAt = new Date().toISOString();
    saveRetoques();
    renderAll();

    openExternalNewTab(url, 'WhatsApp');
    showToast(`Abriendo WhatsApp en pestaña nueva para ${rec.clientName}.`, 'success');
  }

  function handleSendApartadoWhatsapp(id) {
    const rec = state.retoques.find((r) => r.id === id);
    if (!rec) return;
    const linkedApt = rec.apartadoId ? state.apartados.find((a) => a.id === rec.apartadoId) : null;
    const url = linkedApt ? buildApartadoWhatsappUrl(linkedApt) : buildRetoqueWhatsappUrl(rec);
    openExternalNewTab(url, 'WhatsApp');
  }

  function handleMarkBlacklist(id) {
    const rec = state.retoques.find((r) => r.id === id);
    if (!rec) return;

    openModal({
      title: 'Mover a Lista Negra (No quiere)',
      bodyHtml: `
        <p style="margin-bottom:10px;">¿Confirmas mover a <strong>${escapeHtml(rec.clientName)}</strong> a la Lista Negra de retoques?</p>
        <div class="form-group">
          <label class="form-label" for="ret-blacklist-reason">Motivo (opcional)</label>
          <input type="text" class="form-control" id="ret-blacklist-reason" placeholder="Ej. Prefiere esperar, no interesada por ahora..." />
          <div class="ret-quick-reasons">
            <button type="button" class="ret-reason-chip" data-reason="Prefiere esperar">Prefiere esperar</button>
            <button type="button" class="ret-reason-chip" data-reason="No le interesa retoque">No le interesa retoque</button>
            <button type="button" class="ret-reason-chip" data-reason="Sin respuesta">Sin respuesta</button>
          </div>
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Pasar a Lista Negra',
          className: 'btn btn-primary',
          onClick: () => {
            const reasonEl = document.getElementById('ret-blacklist-reason');
            rec.status = 'blacklisted';
            rec.blacklistedAt = new Date().toISOString();
            rec.blacklistReason = reasonEl ? reasonEl.value.trim() : '';
            rec.blacklistedBy = activeUser.name || activeUser.username;
            saveRetoques();
            renderAll();
            showToast(`${rec.clientName} pasó a la Lista Negra.`, 'info');
          },
        },
      ],
    });

    document.querySelectorAll('[data-reason]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const reasonInput = document.getElementById('ret-blacklist-reason');
        if (reasonInput) reasonInput.value = chip.dataset.reason || '';
      });
    });
  }

  function handleReopen(id) {
    const rec = state.retoques.find((r) => r.id === id);
    if (!rec) return;
    rec.status = 'pending';
    rec.scheduledAt = null;
    rec.scheduledBy = '';
    rec.blacklistedAt = null;
    rec.blacklistReason = '';
    rec.blacklistedBy = '';
    saveRetoques();
    renderAll();
    showToast(`${rec.clientName} regresó a la lista de retoques pendientes.`, 'success');
  }

  function handleReschedule(id) {
    const rec = state.retoques.find((r) => r.id === id);
    if (!rec) return;

    openModal({
      title: 'Cambiar fecha de retoque',
      bodyHtml: `
        <p style="margin-bottom:10px;">Selecciona la nueva fecha sugerida para <strong>${escapeHtml(rec.clientName)}</strong>:</p>
        <div class="form-group">
          <label class="form-label" for="ret-new-date">Nueva fecha de retoque</label>
          <input type="date" class="form-control tabular" id="ret-new-date" value="${escapeHtml(rec.retoqueDateKey || getLocalDateKey(new Date()))}" />
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Guardar fecha',
          className: 'btn btn-primary',
          onClick: () => {
            const inputEl = document.getElementById('ret-new-date');
            const newDate = inputEl ? inputEl.value : '';
            if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
              showToast('Selecciona una fecha válida.', 'error');
              return false;
            }
            rec.retoqueDateKey = newDate;
            saveRetoques();
            renderAll();
            showToast(`Fecha actualizada al ${formatDateEs(newDate, false)}.`, 'success');
          },
        },
      ],
    });
  }

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', toggleSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      if (!state.sidebarCollapsed) toggleSidebar();
    });

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll('[data-ret-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.pendingFilter = btn.dataset.retFilter || 'all';
        persistDraft();
        renderAll();
      });
    });

    document.getElementById('ret-search').addEventListener('input', (e) => {
      state.search = e.target.value;
      persistDraft();
      renderAll();
    });

    document.querySelector('.workspace-content').addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action][data-id]');
      if (!actionBtn) return;
      const { action, id } = actionBtn.dataset;
      if (action === 'wa') return handleSendWhatsapp(id);
      if (action === 'wa-apt') return handleSendApartadoWhatsapp(id);
      if (action === 'agendar') return openApartadoModalForRetoque(id);
      if (action === 'blacklist') return handleMarkBlacklist(id);
      if (action === 'reopen') return handleReopen(id);
      if (action === 'reschedule') return handleReschedule(id);
    });

    // Apartados y Citas modal controls
    document.getElementById('ret-apt-close-x').addEventListener('click', closeApartadoModal);
    document.getElementById('btn-ret-apt-cancel').addEventListener('click', closeApartadoModal);
    document.getElementById('ret-apt-modal').addEventListener('click', (e) => {
      if (e.target.id === 'ret-apt-modal') closeApartadoModal();
    });
    document.getElementById('ret-apt-service-search').addEventListener('input', () => renderApartadoServiceSelect());
    document.getElementById('btn-ret-apt-add').addEventListener('click', addServiceToRetoqueApartado);
    document.getElementById('ret-apt-deposit').addEventListener('input', updateApartadoTotals);
    document.getElementById('btn-ret-apt-submit').addEventListener('click', confirmCreateApartadoFromRetoque);

    document.getElementById('ret-apt-draft-items').addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-remove-ret-apt-item]');
      if (!removeBtn) return;
      state.aptDraftItems = state.aptDraftItems.filter((i) => i.uid !== removeBtn.dataset.removeRetAptItem);
      renderApartadoDraftItems();
      updateApartadoTotals();
    });

    document.getElementById('ret-apt-draft-items').addEventListener('change', (e) => {
      const dateEl = e.target.closest('[data-edit-ret-apt-date]');
      if (dateEl) {
        const item = state.aptDraftItems.find((i) => i.uid === dateEl.dataset.editRetAptDate);
        if (item) item.date = dateEl.value;
        return;
      }
      const timeEl = e.target.closest('[data-edit-ret-apt-time]');
      if (timeEl) {
        const item = state.aptDraftItems.find((i) => i.uid === timeEl.dataset.editRetAptTime);
        if (item) item.time = timeEl.value;
      }
    });

    document.getElementById('ret-modal-close-x').addEventListener('click', closeModal);
    document.getElementById('ret-modal').addEventListener('click', (e) => {
      if (e.target.id === 'ret-modal') closeModal();
    });

    document.getElementById('btn-ret-logout').addEventListener('click', () => {
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (
        ev.key === STORAGE_KEYS.retoques ||
        ev.key === STORAGE_KEYS.apartados ||
        ev.key === STORAGE_KEYS.services ||
        ev.key === STORAGE_KEYS.stations
      ) {
        state.retoques = loadJsonArray(STORAGE_KEYS.retoques);
        state.stations = loadJsonArray(STORAGE_KEYS.stations);
        state.services = loadJsonArray(STORAGE_KEYS.services);
        state.apartados = loadJsonArray(STORAGE_KEYS.apartados);
        state.nextApartadoFolio = loadNumber(STORAGE_KEYS.nextApartadoFolio, 1);
        renderAll();
      }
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

  function init() {
    restoreDraft();
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    const searchEl = document.getElementById('ret-search');
    if (searchEl && state.search) searchEl.value = state.search;
    if (state.activeTab !== 'pendientes') switchTab(state.activeTab);
    renderAll();
    if (window.TBPageState) window.TBPageState.restoreInputs();
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
