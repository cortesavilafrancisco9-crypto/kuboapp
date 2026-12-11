(() => {
  'use strict';

  const STORAGE_KEYS = {
    apartados: 'tb_pv_apartados',
    retoques: 'tb_retoques',
    events: 'tb_calendar_events',
    stations: 'tb_pv_stations',
  };

  function getLocalDateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const state = {
    apartados: [],
    retoques: [],
    events: [],
    stations: [],
    selectedDateKey: getLocalDateKey(),
    viewMonthDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    scopeMode: 'day', // 'day' | 'upcoming'
    typeFilter: 'all', // 'all' | 'apartado' | 'retoque' | 'evento'
    searchQuery: '',
    mobileTab: 'agenda', // 'agenda' | 'month'
    highlightFolio: null,
    activeRescheduleEntry: null,
    deferredInstallPrompt: null,
    db: null,
    firebaseConnected: false,
  };

  function safeParse(raw, fallback = []) {
    try {
      const p = JSON.parse(raw);
      return Array.isArray(p) ? p : fallback;
    } catch {
      return fallback;
    }
  }

  function loadLocalAll() {
    state.apartados = safeParse(localStorage.getItem(STORAGE_KEYS.apartados), []);
    state.retoques = safeParse(localStorage.getItem(STORAGE_KEYS.retoques), []);
    state.events = safeParse(localStorage.getItem(STORAGE_KEYS.events), []);
    state.stations = safeParse(localStorage.getItem(STORAGE_KEYS.stations), []);
  }

  function saveCollectionLocal(key, arr) {
    try {
      localStorage.setItem(key, JSON.stringify(Array.isArray(arr) ? arr : []));
    } catch {
      // Ignore storage errors
    }
  }

  function roundMoney(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  function formatMoney(v) {
    const n = Number(v) || 0;
    const sign = n < 0 ? '-' : '';
    return `${sign}$${Math.abs(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatTime12hStr(hhmm) {
    const parts = String(hhmm || '').split(':');
    const h24 = Number(parts[0]);
    const min = Number(parts[1] || 0);
    if (!Number.isFinite(h24)) return hhmm || '—';
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${period}`;
  }

  function formatDateDMYFromKey(dateKey) {
    const clean = String(dateKey || '').slice(0, 10);
    const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return clean || '—';
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function formatReadableEs(dateKey) {
    if (!dateKey) return '—';
    const d = new Date(`${dateKey}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateKey;
    return d.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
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

  function normalizeWhatsappNumber(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    return digits.length === 10 ? `52${digits}` : digits;
  }

  function showToast(msg) {
    const wrap = document.getElementById('cal-toast-wrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'cal-toast';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  const CALENDAR_CLIENT_ID = `cal_${Math.random().toString(36).slice(2, 9)}`;

  function sanitizeFirestoreDoc(val) {
    if (val === undefined) return null;
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map((v) => sanitizeFirestoreDoc(v));
    const out = {};
    Object.keys(val).forEach((k) => {
      if (k === '_docId') return;
      if (val[k] !== undefined) out[k] = sanitizeFirestoreDoc(val[k]);
    });
    return out;
  }

  function unwrapFirestoreDoc(doc) {
    const raw = doc && typeof doc.data === 'function' ? doc.data() : doc;
    if (!raw || typeof raw !== 'object') return null;
    const payload = raw.payload && typeof raw.payload === 'object' ? raw.payload : raw;
    const docId = doc && doc.id ? String(doc.id) : (payload.id ? String(payload.id) : '');
    return {
      item: { ...payload, ...(docId ? { _docId: docId, id: payload.id || docId } : {}) },
      orderIndex: raw.orderIndex != null ? Number(raw.orderIndex) : 999999,
    };
  }

  async function pushDocToFirestore(collectionKey, item, orderIndex = 0) {
    if (!state.db || !item) return;
    const docId = item._docId || item.id || (item.code ? String(item.code) : (item.folio !== undefined ? `folio_${item.folio}` : ''));
    if (!docId) return;
    try {
      const serverTs = (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore.FieldValue)
        ? firebase.firestore.FieldValue.serverTimestamp()
        : new Date().toISOString();
      await state.db
        .collection('kubo_collections')
        .doc(collectionKey)
        .collection('items')
        .doc(String(docId))
        .set({
          payload: sanitizeFirestoreDoc(item),
          orderIndex: Number.isFinite(Number(orderIndex)) ? Number(orderIndex) : 0,
          updatedBy: CALENDAR_CLIENT_ID,
          updatedAt: serverTs,
        });
    } catch {
      // Offline / permission fallback kept in localStorage
    }
  }

  async function deleteDocFromFirestore(collectionKey, docId) {
    if (!state.db || !docId) return;
    try {
      await state.db
        .collection('kubo_collections')
        .doc(collectionKey)
        .collection('items')
        .doc(String(docId))
        .delete();
    } catch {
      // Ignore offline errors
    }
  }

  function setSyncPill(connected, label) {
    const txt = document.getElementById('cal-sync-text');
    const pill = document.getElementById('cal-sync-pill');
    if (txt) txt.textContent = label || (connected ? 'Sincronizado en vivo' : 'Modo local');
    if (pill) {
      pill.style.background = connected ? 'rgba(21, 128, 61, 0.1)' : 'rgba(180, 83, 9, 0.12)';
      pill.style.color = connected ? '#166534' : '#b45309';
    }
  }

  function applyFirestoreSnapshot(colKey, targetProp, snap, sortFn) {
    const rows = [];
    snap.forEach((doc) => {
      const unwrapped = unwrapFirestoreDoc(doc);
      if (unwrapped) rows.push(unwrapped);
    });
    rows.sort((a, b) => a.orderIndex - b.orderIndex);
    const docs = rows.map((r) => r.item);
    if (sortFn) docs.sort(sortFn);

    const fromCache = Boolean(snap.metadata && snap.metadata.fromCache);
    if (docs.length > 0 || !fromCache) {
      state[targetProp] = docs;
      saveCollectionLocal(colKey, docs);
      if (targetProp === 'stations') populateStationSelects();
      renderAll();
    }
  }

  function initFirestoreLiveSync() {
    if (typeof firebase === 'undefined' || !window.TB_FIREBASE_CONFIG) {
      setSyncPill(false, 'Modo local');
      return;
    }
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(window.TB_FIREBASE_CONFIG);
      }
      const db = firebase.firestore();
      state.db = db;
      state.firebaseConnected = true;
      setSyncPill(true, 'Sincronizando...');

      const subscribeCol = (colKey, targetProp, sortFn) => {
        const colRef = db.collection('kubo_collections').doc(colKey).collection('items');
        colRef.get().then((snap) => {
          applyFirestoreSnapshot(colKey, targetProp, snap, sortFn);
          setSyncPill(true, 'Sincronizado en vivo');
        }).catch(() => {});

        colRef.onSnapshot((snap) => {
          applyFirestoreSnapshot(colKey, targetProp, snap, sortFn);
          setSyncPill(true, 'Sincronizado en vivo');
        }, () => {
          setSyncPill(false, 'Sin conexión');
        });
      };

      subscribeCol(STORAGE_KEYS.apartados, 'apartados', (a, b) => Number(b.folio || 0) - Number(a.folio || 0));
      subscribeCol(STORAGE_KEYS.retoques, 'retoques');
      subscribeCol(STORAGE_KEYS.events, 'events', (a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`));
      subscribeCol(STORAGE_KEYS.stations, 'stations');
    } catch {
      setSyncPill(false, 'Modo local');
    }
  }

  // =========================================================================
  // DEVICE DETECTION (MENU LINK ONLY ON PC + INSTALL PWA ANDROID / IPHONE)
  // =========================================================================

  function isMobileDevice() {
    const ua = String(navigator.userAgent || '');
    const uaMob = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua);
    const ipadTouch = typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
    const w = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 1200;
    return uaMob || ipadTouch || w <= 900;
  }

  function isIosDevice() {
    const ua = String(navigator.userAgent || '');
    return /iPhone|iPad|iPod/i.test(ua) || (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
  }

  function isStandalonePwa() {
    return Boolean(
      (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true
    );
  }

  function syncDeviceUi() {
    const banner = document.getElementById('cal-install-banner');
    if (banner && !isStandalonePwa()) {
      const dismissed = sessionStorage.getItem('tb_cal_install_dismissed') === '1';
      if (!dismissed) {
        banner.hidden = false;
        const sub = document.getElementById('install-banner-sub');
        if (sub) {
          sub.textContent = isIosDevice()
            ? 'En iPhone: toca Compartir (↑) en Safari → "Agregar a pantalla de inicio".'
            : 'Instálala en Android o iPhone como aplicación para abrir la agenda directo en un toque.';
        }
      }
    }
  }

  function openInstallGuideModal(preferredOs = '') {
    const modal = document.getElementById('modal-install-pwa');
    const promptBtn = document.getElementById('btn-modal-trigger-prompt');
    const iosBox = document.getElementById('install-ios-box');
    const androidBox = document.getElementById('install-android-box');
    const iosFocus = preferredOs === 'ios' || (!preferredOs && isIosDevice());
    if (promptBtn) {
      promptBtn.hidden = !state.deferredInstallPrompt;
    }
    if (iosBox && androidBox) {
      if (iosFocus) {
        iosBox.style.opacity = '1';
        androidBox.style.opacity = '0.72';
      } else {
        androidBox.style.opacity = '1';
        iosBox.style.opacity = '0.85';
      }
    }
    if (modal) modal.classList.add('open');
  }

  async function handleInstallAction(preferredOs = '') {
    if (preferredOs !== 'ios' && state.deferredInstallPrompt) {
      try {
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        const banner = document.getElementById('cal-install-banner');
        if (banner) banner.hidden = true;
        return;
      } catch {
        // Fallback to visual guide modal below
      }
    }
    openInstallGuideModal(preferredOs);
  }

  function registerPwaServiceWorker() {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw-calendario.js').catch(() => {});
    }
  }

  // =========================================================================
  // UNIFIED AGENDA BUILDER (APARTADOS + RETOQUES + DIRECT EVENTS)
  // =========================================================================

  function buildUnifiedEntries() {
    const entries = [];

    // 1. Apartados y Citas (tb_pv_apartados)
    (Array.isArray(state.apartados) ? state.apartados : []).forEach((apt) => {
      if (!apt) return;
      const items = Array.isArray(apt.items) && apt.items.length > 0
        ? apt.items
        : (apt.appointmentDate ? [{ name: 'Cita Apartado', date: apt.appointmentDate, time: apt.appointmentTime || '10:00', stationName: 'Salón' }] : []);

      items.forEach((item, idx) => {
        const dateKey = String((item && item.date) || '').slice(0, 10);
        if (!dateKey) return;
        const timeStr = String((item && item.time) || '10:00').slice(0, 5);
        const status = apt.status || 'scheduled';
        entries.push({
          uid: `apt:${apt.id}:${idx}`,
          kind: 'apartado',
          sourceId: apt.id,
          itemIndex: idx,
          totalItemsInApt: items.length,
          folio: apt.folio,
          folioLabel: apt.folio != null ? `APT-${String(apt.folio).padStart(4, '0')}` : 'Apartado',
          date: dateKey,
          time: timeStr,
          client: apt.client || 'Clienta',
          phone: apt.phone || '',
          serviceTitle: item.name || 'Servicio agendado',
          stationName: item.stationName || 'Salón',
          status,
          rescheduledCount: Array.isArray(apt.rescheduleHistory) ? apt.rescheduleHistory.length : (apt.rescheduledAt ? 1 : 0),
          note: item.rescheduleNote || apt.rescheduleNote || '',
          moneySummary: `Total ${formatMoney(apt.totalSale)} · Abono ${formatMoney(apt.paidTotal)} · Resta ${formatMoney(apt.remaining)}`,
          rawRecord: apt,
        });
      });
    });

    // 2. Retoques Programados (tb_retoques)
    (Array.isArray(state.retoques) ? state.retoques : []).forEach((ret) => {
      if (!ret || !ret.retoqueDateKey) return;
      if (ret.status === 'blacklist' || ret.status === 'scheduled') return;
      entries.push({
        uid: `ret:${ret.id}`,
        kind: 'retoque',
        sourceId: ret.id,
        itemIndex: 0,
        totalItemsInApt: 1,
        folio: ret.saleFolio || null,
        folioLabel: ret.saleFolio ? `Retoque Venta #${String(ret.saleFolio).padStart(4, '0')}` : 'Retoque',
        date: String(ret.retoqueDateKey).slice(0, 10),
        time: String(ret.retoqueTime || '10:00').slice(0, 5),
        client: ret.clientName || 'Clienta',
        phone: ret.whatsapp || '',
        serviceTitle: ret.servicesText || 'Retoque programado',
        stationName: ret.stationName || 'Seguimiento Retoque',
        status: ret.status || 'pending',
        rescheduledCount: Array.isArray(ret.rescheduleHistory) ? ret.rescheduleHistory.length : (ret.rescheduledAt ? 1 : 0),
        note: ret.notes || '',
        moneySummary: '',
        rawRecord: ret,
      });
    });

    // 3. Eventos Directos del Calendario (tb_calendar_events)
    (Array.isArray(state.events) ? state.events : []).forEach((ev) => {
      if (!ev || !ev.date) return;
      entries.push({
        uid: `evt:${ev.id}`,
        kind: 'evento',
        sourceId: ev.id,
        itemIndex: 0,
        totalItemsInApt: 1,
        folio: null,
        folioLabel: 'Agenda Directa',
        date: String(ev.date).slice(0, 10),
        time: String(ev.time || '10:00').slice(0, 5),
        client: ev.client || 'Clienta',
        phone: ev.phone || '',
        serviceTitle: ev.service || ev.title || 'Cita agendada',
        stationName: ev.stationName || 'Salón',
        status: ev.status || 'confirmed',
        rescheduledCount: Array.isArray(ev.rescheduleHistory) ? ev.rescheduleHistory.length : (ev.rescheduledAt ? 1 : 0),
        note: ev.notes || '',
        moneySummary: '',
        rawRecord: ev,
      });
    });

    return entries.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }

  function getStationNamesList() {
    const names = new Set(['Salón Total Beauty', 'Uñas / Manicure', 'Cabello / Color', 'Lashes / Cejas', 'Facial / Spa']);
    (state.stations || []).forEach((s) => {
      if (s && s.name) names.add(s.name);
    });
    return [...names];
  }

  function populateStationSelects() {
    const optionsHtml = getStationNamesList()
      .map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`)
      .join('');
    ['resched-station', 'evt-station'].forEach((id) => {
      const sel = document.getElementById(id);
      if (sel) sel.innerHTML = optionsHtml;
    });
  }

  // =========================================================================
  // RENDERING (MONTH GRID + MOBILE WEEK STRIP + AGENDA LIST)
  // =========================================================================

  function renderWeekStrip(entries) {
    const strip = document.getElementById('cal-week-strip');
    const lbl = document.getElementById('mob-week-month-label');
    if (!strip) return;

    const anchor = new Date(`${state.selectedDateKey}T12:00:00`);
    const dayOfWeek = anchor.getDay();
    const startSunday = new Date(anchor);
    startSunday.setDate(anchor.getDate() - dayOfWeek);

    if (lbl) {
      lbl.textContent = anchor.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
    }

    const todayKey = getLocalDateKey();
    const names = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const daysHtml = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(startSunday);
      d.setDate(startSunday.getDate() + i);
      const key = getLocalDateKey(d);
      const count = entries.filter((e) => e.date === key && (state.typeFilter === 'all' || e.kind === state.typeFilter)).length;
      const cls = ['cal-week-day'];
      if (key === state.selectedDateKey) cls.push('active');
      if (key === todayKey) cls.push('today');
      daysHtml.push(`
        <button type="button" class="${cls.join(' ')}" data-pick-date="${key}">
          <small>${names[i]}</small>
          <strong class="tabular">${d.getDate()}</strong>
          ${count > 0 ? '<span class="cal-week-dot"></span>' : '<span style="height:6px;"></span>'}
        </button>
      `);
    }
    strip.innerHTML = daysHtml.join('');
  }

  function renderMonthGrid(entries) {
    const grid = document.getElementById('cal-month-grid');
    const titleEl = document.getElementById('cal-month-title');
    if (!grid) return;

    const y = state.viewMonthDate.getFullYear();
    const m = state.viewMonthDate.getMonth();
    if (titleEl) {
      titleEl.textContent = new Date(y, m, 1).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
    }

    const firstDay = new Date(y, m, 1);
    const startOffset = firstDay.getDay();
    const startCellDate = new Date(y, m, 1 - startOffset);
    const todayKey = getLocalDateKey();

    const byDate = new Map();
    entries.forEach((e) => {
      if (state.typeFilter !== 'all' && e.kind !== state.typeFilter) return;
      if (!byDate.has(e.date)) byDate.set(e.date, { apt: 0, ret: 0, evt: 0 });
      const b = byDate.get(e.date);
      if (e.kind === 'apartado') b.apt += 1;
      else if (e.kind === 'retoque') b.ret += 1;
      else b.evt += 1;
    });

    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(startCellDate);
      d.setDate(startCellDate.getDate() + i);
      const key = getLocalDateKey(d);
      const isCurrentMonth = d.getMonth() === m;
      const counts = byDate.get(key);
      const cls = ['cal-day-cell'];
      if (!isCurrentMonth) cls.push('muted');
      if (key === todayKey) cls.push('today');
      if (key === state.selectedDateKey) cls.push('selected');

      const dots = [];
      if (counts) {
        if (counts.apt > 0) dots.push('<i class="cal-dot cal-dot-apt" title="Citas"></i>');
        if (counts.ret > 0) dots.push('<i class="cal-dot cal-dot-ret" title="Retoques"></i>');
        if (counts.evt > 0) dots.push('<i class="cal-dot cal-dot-evt" title="Agenda Directa"></i>');
      }

      cells.push(`
        <button type="button" class="${cls.join(' ')}" data-pick-date="${key}">
          <span class="cal-day-num tabular">${d.getDate()}</span>
          <span class="cal-day-dots">${dots.join('')}</span>
        </button>
      `);
    }
    grid.innerHTML = cells.join('');
  }

  function renderAgendaList(entries) {
    const listEl = document.getElementById('cal-agenda-list');
    const headingEl = document.getElementById('agenda-day-heading');
    const subEl = document.getElementById('agenda-day-sub');
    if (!listEl) return;

    const todayKey = getLocalDateKey();
    const monthPrefix = `${state.viewMonthDate.getFullYear()}-${String(state.viewMonthDate.getMonth() + 1).padStart(2, '0')}`;

    const dayEntriesCount = entries.filter((e) => e.date === state.selectedDateKey).length;
    const monthEntriesCount = entries.filter((e) => e.date.startsWith(monthPrefix)).length;
    const rescheduledCount = entries.filter((e) => e.rescheduledCount > 0).length;

    const kDay = document.getElementById('kpi-day-count');
    const kMonth = document.getElementById('kpi-month-count');
    const kResch = document.getElementById('kpi-rescheduled-count');
    if (kDay) kDay.textContent = String(dayEntriesCount);
    if (kMonth) kMonth.textContent = String(monthEntriesCount);
    if (kResch) kResch.textContent = String(rescheduledCount);

    const q = state.searchQuery.trim().toLowerCase();
    let filtered = entries.filter((e) => {
      if (state.typeFilter !== 'all' && e.kind !== state.typeFilter) return false;
      if (q) {
        const hay = `${e.client} ${e.phone} ${e.folioLabel} ${e.serviceTitle} ${e.stationName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (state.scopeMode === 'day') {
        return e.date === state.selectedDateKey;
      }
      return e.date >= todayKey;
    });

    if (headingEl) {
      headingEl.textContent = state.scopeMode === 'day'
        ? formatReadableEs(state.selectedDateKey)
        : 'Próximas Citas y Agendas';
    }
    if (subEl) {
      subEl.textContent = state.scopeMode === 'day'
        ? `${filtered.length} ${filtered.length === 1 ? 'cita programada' : 'citas programadas'} el ${formatDateDMYFromKey(state.selectedDateKey)}`
        : `${filtered.length} ${filtered.length === 1 ? 'cita próxima encontrada' : 'citas próximas encontradas'}`;
    }

    if (!filtered.length) {
      listEl.innerHTML = `
        <div style="text-align:center; padding:32px 16px; border:1px dashed var(--cal-border); border-radius:18px; color:var(--cal-muted);">
          <strong style="display:block; font-size:15px; color:var(--cal-text); margin-bottom:4px;">Sin citas para mostrar aquí</strong>
          <span style="font-size:13px;">Selecciona otro día en el calendario o presiona <strong>+ Nueva Cita</strong>.</span>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map((e) => {
      const kindLabel = e.kind === 'apartado' ? 'Cita / Apartado' : (e.kind === 'retoque' ? 'Retoque' : 'Agenda Directa');
      const kindPillCls = e.kind === 'apartado' ? 'pill-apt' : (e.kind === 'retoque' ? 'pill-ret' : 'pill-evt');
      const cardTypeCls = e.kind === 'retoque' ? 'type-retoque' : (e.kind === 'evento' ? 'type-evento' : '');
      const statusDone = e.status === 'completed';
      const isHighlighted = state.highlightFolio != null && Number(e.folio) === Number(state.highlightFolio);

      const waDigits = normalizeWhatsappNumber(e.phone);
      const waMsg = `¡Hola ${e.client}! Te recordamos tu cita en Total Beauty el día ${formatDateDMYFromKey(e.date)} a las ${formatTime12hStr(e.time)} (${e.serviceTitle}). ¡Te esperamos!`;
      const waHref = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}` : '';

      return `
        <article class="cal-event-card ${cardTypeCls} ${statusDone ? 'status-completed' : ''} ${isHighlighted ? 'is-highlighted' : ''}">
          <div class="cal-event-head">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
              <span class="cal-event-time-badge tabular">
                📅 ${escapeHtml(formatDateDMYFromKey(e.date))} · 🕒 ${escapeHtml(formatTime12hStr(e.time))}
              </span>
              <span class="cal-type-pill ${kindPillCls}">${kindLabel}</span>
              ${e.rescheduledCount > 0 ? '<span class="cal-type-pill pill-resched">Reagendada</span>' : ''}
            </div>
            <span style="font-size:11.5px; font-weight:700; color:var(--cal-muted);">${escapeHtml(e.folioLabel)}</span>
          </div>

          <div>
            <h3 class="cal-event-client">${escapeHtml(e.client)}</h3>
            <div class="cal-event-sub">
              📍 <strong>${escapeHtml(e.stationName)}</strong>
              ${e.phone ? ` · 📱 ${escapeHtml(e.phone)}` : ''}
            </div>
          </div>

          <div class="cal-event-services">
            <strong>${escapeHtml(e.serviceTitle)}</strong>
            ${e.moneySummary ? `<div style="font-size:12px; color:#15803d; margin-top:3px;">${escapeHtml(e.moneySummary)}</div>` : ''}
            ${e.note ? `<div style="font-size:12px; color:#7d2552; margin-top:3px;">Nota: ${escapeHtml(e.note)}</div>` : ''}
          </div>

          <div class="cal-event-actions">
            <button type="button" class="cal-btn cal-btn-primary" data-reschedule-uid="${escapeHtml(e.uid)}">
              📅 Reagendar
            </button>
            ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener" class="cal-btn cal-btn-wa">💬 WhatsApp</a>` : ''}
            ${e.kind === 'evento' ? `<button type="button" class="cal-btn" data-toggle-evt="${escapeHtml(e.sourceId)}">${statusDone ? 'Reabrir' : '✓ Completar'}</button>` : ''}
            ${e.kind === 'evento' ? `<button type="button" class="cal-btn" style="color:#b91c1c;" data-delete-evt="${escapeHtml(e.sourceId)}">Eliminar</button>` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  function renderAll() {
    const entries = buildUnifiedEntries();
    renderWeekStrip(entries);
    renderMonthGrid(entries);
    renderAgendaList(entries);
  }

  // =========================================================================
  // RESCHEDULE & CREATE EVENT HANDLERS
  // =========================================================================

  function openRescheduleModal(uid) {
    const entry = buildUnifiedEntries().find((e) => e.uid === uid);
    if (!entry) return;
    state.activeRescheduleEntry = entry;

    document.getElementById('resched-title').textContent = `Reagendar · ${entry.client}`;
    document.getElementById('resched-subtitle').textContent =
      `${entry.serviceTitle} · Actual: ${formatDateDMYFromKey(entry.date)} a las ${formatTime12hStr(entry.time)}`;

    document.getElementById('resched-date').value = entry.date;
    document.getElementById('resched-time').value = entry.time || '10:00';
    document.getElementById('resched-time-12h').textContent = formatTime12hStr(entry.time || '10:00');
    document.getElementById('resched-note').value = entry.note || '';

    const stationWrap = document.getElementById('resched-station-wrap');
    const stationSel = document.getElementById('resched-station');
    if (stationWrap && stationSel) {
      stationWrap.hidden = entry.kind === 'retoque';
      const opts = Array.isArray(stationSel.options) ? stationSel.options : [];
      if (!opts.some((o) => o.value === entry.stationName) && entry.stationName) {
        const opt = document.createElement('option');
        opt.value = entry.stationName;
        opt.textContent = entry.stationName;
        stationSel.appendChild(opt);
      }
      stationSel.value = entry.stationName || (opts[0] && opts[0].value) || 'Salón Total Beauty';
    }

    const scopeWrap = document.getElementById('resched-scope-wrap');
    if (scopeWrap) {
      scopeWrap.hidden = !(entry.kind === 'apartado' && entry.totalItemsInApt > 1);
    }

    document.getElementById('resched-after-box').hidden = true;
    document.getElementById('modal-reschedule').classList.add('open');
  }

  async function saveRescheduleSubmit(e) {
    e.preventDefault();
    const entry = state.activeRescheduleEntry;
    if (!entry) return;

    const newDate = document.getElementById('resched-date').value;
    const newTime = document.getElementById('resched-time').value || '10:00';
    const newStation = document.getElementById('resched-station').value || entry.stationName;
    const newNote = document.getElementById('resched-note').value.trim();
    const applyScope = document.getElementById('resched-scope').value || 'single';

    if (!newDate) {
      showToast('Selecciona una nueva fecha.');
      return;
    }

    const nowIso = new Date().toISOString();
    const historyItem = {
      fromDate: entry.date,
      fromTime: entry.time,
      toDate: newDate,
      toTime: newTime,
      reason: newNote,
      at: nowIso,
    };

    if (entry.kind === 'apartado') {
      const idx = state.apartados.findIndex((a) => String(a.id) === String(entry.sourceId));
      if (idx !== -1) {
        const apt = { ...state.apartados[idx] };
        const items = Array.isArray(apt.items) ? apt.items.map((it) => ({ ...it })) : [];
        if (items.length > 0) {
          items.forEach((it, itemIdx) => {
            if (applyScope === 'all' || itemIdx === entry.itemIndex) {
              it.date = newDate;
              it.time = newTime;
              if (newStation) it.stationName = newStation;
              if (newNote) it.rescheduleNote = newNote;
            }
          });
        } else {
          apt.appointmentDate = newDate;
          apt.appointmentTime = newTime;
        }
        apt.items = items;
        apt.rescheduledAt = nowIso;
        if (newNote) apt.rescheduleNote = newNote;
        apt.rescheduleHistory = [...(Array.isArray(apt.rescheduleHistory) ? apt.rescheduleHistory : []), historyItem];

        state.apartados[idx] = apt;
        saveCollectionLocal(STORAGE_KEYS.apartados, state.apartados);
        await pushDocToFirestore(STORAGE_KEYS.apartados, apt, idx);
      }
    } else if (entry.kind === 'retoque') {
      const idx = state.retoques.findIndex((r) => String(r.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ret = { ...state.retoques[idx] };
        ret.retoqueDateKey = newDate;
        ret.retoqueTime = newTime;
        if (newNote) ret.notes = newNote;
        ret.rescheduledAt = nowIso;
        ret.rescheduleHistory = [...(Array.isArray(ret.rescheduleHistory) ? ret.rescheduleHistory : []), historyItem];

        state.retoques[idx] = ret;
        saveCollectionLocal(STORAGE_KEYS.retoques, state.retoques);
        await pushDocToFirestore(STORAGE_KEYS.retoques, ret, idx);
      }
    } else {
      const idx = state.events.findIndex((ev) => String(ev.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ev = { ...state.events[idx] };
        ev.date = newDate;
        ev.time = newTime;
        if (newStation) ev.stationName = newStation;
        if (newNote) ev.notes = newNote;
        ev.rescheduledAt = nowIso;
        ev.rescheduleHistory = [...(Array.isArray(ev.rescheduleHistory) ? ev.rescheduleHistory : []), historyItem];

        state.events[idx] = ev;
        saveCollectionLocal(STORAGE_KEYS.events, state.events);
        await pushDocToFirestore(STORAGE_KEYS.events, ev, idx);
      }
    }

    state.selectedDateKey = newDate;
    const dObj = new Date(`${newDate}T12:00:00`);
    if (!Number.isNaN(dObj.getTime())) {
      state.viewMonthDate = new Date(dObj.getFullYear(), dObj.getMonth(), 1);
    }
    renderAll();
    showToast(`Cita reagendada al ${formatDateDMYFromKey(newDate)} (${formatTime12hStr(newTime)}).`);

    const waBox = document.getElementById('resched-after-box');
    const waLink = document.getElementById('btn-resched-wa');
    const waDigits = normalizeWhatsappNumber(entry.phone);
    if (waBox && waLink) {
      if (waDigits) {
        const msg = `¡Hola ${entry.client}! Tu cita en Total Beauty (${entry.serviceTitle}) fue reagendada para el ${formatDateDMYFromKey(newDate)} a las ${formatTime12hStr(newTime)}. ¡Te esperamos!`;
        waLink.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
        waLink.style.display = 'inline-flex';
      } else {
        waLink.style.display = 'none';
      }
      waBox.hidden = false;
    }
  }

  function openNewEventModal() {
    document.getElementById('evt-date').value = state.selectedDateKey || getLocalDateKey();
    document.getElementById('evt-time').value = '10:00';
    document.getElementById('evt-time-12h').textContent = '10:00 AM';
    document.getElementById('evt-client').value = '';
    document.getElementById('evt-phone').value = '';
    document.getElementById('evt-service').value = '';
    document.getElementById('evt-notes').value = '';
    document.getElementById('modal-new-event').classList.add('open');
  }

  async function saveNewEventSubmit(e) {
    e.preventDefault();
    const client = document.getElementById('evt-client').value.trim();
    const phone = document.getElementById('evt-phone').value.trim();
    const stationName = document.getElementById('evt-station').value || 'Salón Total Beauty';
    const service = document.getElementById('evt-service').value.trim();
    const date = document.getElementById('evt-date').value;
    const time = document.getElementById('evt-time').value || '10:00';
    const notes = document.getElementById('evt-notes').value.trim();

    if (!client) {
      showToast('Ingresa el nombre de la clienta.');
      return;
    }
    if (!service || !date) {
      showToast('Completa el servicio y la fecha.');
      return;
    }

    const newEvent = {
      id: `cevt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      client,
      phone,
      stationName,
      service,
      date,
      time,
      notes,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };

    state.events.push(newEvent);
    saveCollectionLocal(STORAGE_KEYS.events, state.events);
    await pushDocToFirestore(STORAGE_KEYS.events, newEvent, state.events.length - 1);

    state.selectedDateKey = date;
    const dObj = new Date(`${date}T12:00:00`);
    if (!Number.isNaN(dObj.getTime())) {
      state.viewMonthDate = new Date(dObj.getFullYear(), dObj.getMonth(), 1);
    }

    document.getElementById('modal-new-event').classList.remove('open');
    renderAll();
    showToast(`Cita guardada para el ${formatDateDMYFromKey(date)} a las ${formatTime12hStr(time)}.`);
  }

  function bindEvents() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      syncDeviceUi();
    });

    window.addEventListener('resize', syncDeviceUi);

    document.getElementById('btn-install-pwa').addEventListener('click', () => handleInstallAction(''));
    const bannerAndroid = document.getElementById('btn-banner-install-android');
    if (bannerAndroid) bannerAndroid.addEventListener('click', () => handleInstallAction('android'));
    const bannerIos = document.getElementById('btn-banner-install-ios');
    if (bannerIos) bannerIos.addEventListener('click', () => handleInstallAction('ios'));
    document.getElementById('btn-mob-install').addEventListener('click', () => handleInstallAction(''));
    document.getElementById('btn-modal-trigger-prompt').addEventListener('click', () => handleInstallAction('android'));
    document.getElementById('btn-install-modal-close').addEventListener('click', () => {
      document.getElementById('modal-install-pwa').classList.remove('open');
    });

    document.getElementById('btn-banner-dismiss').addEventListener('click', () => {
      sessionStorage.setItem('tb_cal_install_dismissed', '1');
      document.getElementById('cal-install-banner').hidden = true;
    });

    // Month / Week navigation
    document.getElementById('btn-prev-month').addEventListener('click', () => {
      state.viewMonthDate = new Date(state.viewMonthDate.getFullYear(), state.viewMonthDate.getMonth() - 1, 1);
      renderAll();
    });
    document.getElementById('btn-next-month').addEventListener('click', () => {
      state.viewMonthDate = new Date(state.viewMonthDate.getFullYear(), state.viewMonthDate.getMonth() + 1, 1);
      renderAll();
    });
    const jumpToday = () => {
      const todayKey = getLocalDateKey();
      state.selectedDateKey = todayKey;
      state.viewMonthDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      state.scopeMode = 'day';
      syncScopeButtons();
      renderAll();
    };
    document.getElementById('btn-month-today').addEventListener('click', jumpToday);
    document.getElementById('btn-mob-today').addEventListener('click', jumpToday);

    const shiftSelectedDays = (delta) => {
      const d = new Date(`${state.selectedDateKey}T12:00:00`);
      d.setDate(d.getDate() + delta);
      state.selectedDateKey = getLocalDateKey(d);
      state.viewMonthDate = new Date(d.getFullYear(), d.getMonth(), 1);
      renderAll();
    };
    document.getElementById('btn-mob-prev-week').addEventListener('click', () => shiftSelectedDays(-7));
    document.getElementById('btn-mob-next-week').addEventListener('click', () => shiftSelectedDays(7));

    // Pick date from Month or Week grid
    const handleDatePick = (e) => {
      const btn = e.target.closest('[data-pick-date]');
      if (!btn) return;
      const key = btn.dataset.pickDate;
      state.selectedDateKey = key;
      const d = new Date(`${key}T12:00:00`);
      state.viewMonthDate = new Date(d.getFullYear(), d.getMonth(), 1);
      state.scopeMode = 'day';
      syncScopeButtons();
      if (isMobileDevice() && state.mobileTab === 'month') {
        switchMobileTab('agenda');
      }
      renderAll();
    };
    document.getElementById('cal-month-grid').addEventListener('click', handleDatePick);
    document.getElementById('cal-week-strip').addEventListener('click', handleDatePick);

    // Scope & Filters
    function syncScopeButtons() {
      document.querySelectorAll('[data-scope]').forEach((b) => {
        b.classList.toggle('active', b.dataset.scope === state.scopeMode);
      });
    }

    document.querySelectorAll('[data-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.scopeMode = btn.dataset.scope;
        syncScopeButtons();
        renderAll();
      });
    });

    document.getElementById('cal-search-input').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderAll();
    });
    document.getElementById('cal-type-filter').addEventListener('change', (e) => {
      state.typeFilter = e.target.value || 'all';
      renderAll();
    });

    // Mobile Bottom Nav tabs
    function switchMobileTab(tab) {
      state.mobileTab = tab;
      document.querySelectorAll('.cal-mob-tab[data-mob-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mobTab === tab);
      });
      const mPanel = document.getElementById('cal-month-panel');
      const aPanel = document.getElementById('cal-agenda-panel');
      if (mPanel && aPanel) {
        mPanel.classList.toggle('mobile-hidden', tab !== 'month');
        aPanel.classList.toggle('mobile-hidden', tab !== 'agenda');
      }
    }

    document.querySelectorAll('.cal-mob-tab[data-mob-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchMobileTab(btn.dataset.mobTab));
    });

    // Agenda list actions (Reschedule, Toggle event complete, Delete direct event)
    document.getElementById('cal-agenda-list').addEventListener('click', async (e) => {
      const reschBtn = e.target.closest('[data-reschedule-uid]');
      if (reschBtn) {
        openRescheduleModal(reschBtn.dataset.rescheduleUid);
        return;
      }

      const toggleBtn = e.target.closest('[data-toggle-evt]');
      if (toggleBtn) {
        const id = toggleBtn.dataset.toggleEvt;
        const idx = state.events.findIndex((ev) => String(ev.id) === String(id));
        if (idx !== -1) {
          const ev = { ...state.events[idx] };
          ev.status = ev.status === 'completed' ? 'confirmed' : 'completed';
          state.events[idx] = ev;
          saveCollectionLocal(STORAGE_KEYS.events, state.events);
          await pushDocToFirestore(STORAGE_KEYS.events, ev, idx);
          renderAll();
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-evt]');
      if (delBtn) {
        const id = delBtn.dataset.deleteEvt;
        if (typeof window.confirm === 'function' && !window.confirm('¿Eliminar esta cita directa del calendario?')) return;
        state.events = state.events.filter((ev) => String(ev.id) !== String(id));
        saveCollectionLocal(STORAGE_KEYS.events, state.events);
        await deleteDocFromFirestore(STORAGE_KEYS.events, id);
        renderAll();
        showToast('Cita eliminada del calendario.');
      }
    });

    // Modals: Reschedule
    document.getElementById('resched-time').addEventListener('input', (e) => {
      document.getElementById('resched-time-12h').textContent = formatTime12hStr(e.target.value);
    });
    document.getElementById('form-reschedule').addEventListener('submit', saveRescheduleSubmit);
    ['btn-resched-close', 'btn-resched-cancel', 'btn-resched-done'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => document.getElementById('modal-reschedule').classList.remove('open'));
    });

    // Modals: New Direct Event
    ['btn-top-new-event', 'btn-mob-new-event'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', openNewEventModal);
    });
    document.getElementById('evt-time').addEventListener('input', (e) => {
      document.getElementById('evt-time-12h').textContent = formatTime12hStr(e.target.value);
    });
    document.getElementById('form-new-event').addEventListener('submit', saveNewEventSubmit);
    ['btn-new-evt-close', 'btn-new-evt-cancel'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => document.getElementById('modal-new-event').classList.remove('open'));
    });

    // Sync cross-tab changes on PC
    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key || Object.values(STORAGE_KEYS).includes(ev.key)) {
        loadLocalAll();
        populateStationSelects();
        renderAll();
      }
    });
  }

  function init() {
    const params = new URLSearchParams(window.location.search);
    const paramDate = String(params.get('date') || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      state.selectedDateKey = paramDate;
      const d = new Date(`${paramDate}T12:00:00`);
      if (!Number.isNaN(d.getTime())) {
        state.viewMonthDate = new Date(d.getFullYear(), d.getMonth(), 1);
      }
    }
    const paramFolio = params.get('folio');
    if (paramFolio) {
      state.highlightFolio = Number(paramFolio);
    }

    loadLocalAll();
    populateStationSelects();
    syncDeviceUi();
    bindEvents();
    registerPwaServiceWorker();
    renderAll();
    initFirestoreLiveSync();
  }

  init();
})();
