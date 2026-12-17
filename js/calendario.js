(() => {
  'use strict';

  const STORAGE_KEYS = {
    apartados: 'tb_pv_apartados',
    retoques: 'tb_retoques',
    events: 'tb_calendar_events',
    stations: 'tb_pv_stations',
    services: 'tb_pv_services',
    sales: 'tb_pv_sales',
    nextFolio: 'tb_pv_next_folio',
    nextApartadoFolio: 'tb_pv_next_apartado_folio',
    giftCards: 'tb_gift_cards',
  };

  function getLocalDateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const state = {
    apartados: [],
    retoques: [],
    events: [],
    stations: [],
    services: [],
    giftCards: [],
    nextApartadoFolio: 1,
    selectedServiceId: '',
    selectedDateKey: getLocalDateKey(),
    viewMonthDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    scopeMode: 'day', // 'day' | 'upcoming'
    typeFilter: window.__TB_CAL_EMBEDDED ? 'apartado' : 'all', // 'all' | 'apartado' | 'retoque' | 'evento'
    searchQuery: '',
    mobileTab: 'agenda', // 'agenda' | 'month'
    highlightFolio: null,
    activeRescheduleEntry: null,
    activeRescheduleEval: null,
    activeArrivalEntry: null,
    activeArrivalEval: null,
    activeCancelEntry: null,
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
    state.services = safeParse(localStorage.getItem(STORAGE_KEYS.services), []);
    state.giftCards = safeParse(localStorage.getItem(STORAGE_KEYS.giftCards), []);
    state.nextApartadoFolio = Math.max(1, Number(localStorage.getItem(STORAGE_KEYS.nextApartadoFolio) || 1) || 1);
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

  async function pushScalarToFirestore(key, value) {
    if (!state.db || !key) return;
    try {
      const serverTs = (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore.FieldValue)
        ? firebase.firestore.FieldValue.serverTimestamp()
        : new Date().toISOString();
      const docRef = state.db.collection('kubo_meta').doc(String(key));
      if (docRef && typeof docRef.set === 'function') {
        await docRef.set({
          value,
          raw: String(value),
          cleared: false,
          updatedBy: CALENDAR_CLIENT_ID,
          updatedAt: serverTs,
        });
      }
    } catch {
      // Offline / mock fallback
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
      if (targetProp === 'services' || targetProp === 'stations') renderNewEventServiceList();
      renderAll();
    }
  }

  function applyRemoteWipeEpochFromDoc(doc) {
    const d = doc && typeof doc.data === 'function' ? doc.data() : null;
    const remoteEpoch = d && d.epoch ? String(d.epoch) : '';
    if (!remoteEpoch) return;
    let localEpoch = '';
    try {
      localEpoch = String(localStorage.getItem('tb_cloud_reset_epoch') || '');
    } catch { /* ignore */ }
    if (localEpoch === remoteEpoch) return;

    const wipedKeys = Array.isArray(d.wipedKeys) ? d.wipedKeys : [];
    wipedKeys.forEach((k) => {
      try {
        localStorage.removeItem(String(k));
      } catch { /* ignore */ }
    });
    try {
      localStorage.setItem('tb_cloud_reset_epoch', remoteEpoch);
    } catch { /* ignore */ }
    loadLocalAll();
    populateStationSelects();
    renderNewEventServiceList();
    renderAll();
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

      const trackedCols = [
        [STORAGE_KEYS.apartados, 'apartados', (a, b) => Number(b.folio || 0) - Number(a.folio || 0)],
        [STORAGE_KEYS.retoques, 'retoques', null],
        [STORAGE_KEYS.events, 'events', (a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`)],
        [STORAGE_KEYS.stations, 'stations', null],
        [STORAGE_KEYS.services, 'services', null],
        [STORAGE_KEYS.giftCards, 'giftCards', null],
      ];

      const markLiveLabel = () => {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        setSyncPill(true, `En vivo · ${hh}:${mm}:${ss}`);
      };

      const subscribeCol = (colKey, targetProp, sortFn) => {
        const colRef = db.collection('kubo_collections').doc(colKey).collection('items');
        colRef.get().then((snap) => {
          applyFirestoreSnapshot(colKey, targetProp, snap, sortFn);
          markLiveLabel();
        }).catch(() => {});

        colRef.onSnapshot((snap) => {
          applyFirestoreSnapshot(colKey, targetProp, snap, sortFn);
          markLiveLabel();
        }, () => {
          setSyncPill(false, 'Sin conexión');
        });
      };

      trackedCols.forEach(([colKey, targetProp, sortFn]) => subscribeCol(colKey, targetProp, sortFn));

      let syncRefreshInFlight = false;
      const forceSyncRefreshFromCloud = async () => {
        if (syncRefreshInFlight || !state.db) return;
        syncRefreshInFlight = true;
        try {
          await Promise.all(trackedCols.map(async ([colKey, targetProp, sortFn]) => {
            const colRef = db.collection('kubo_collections').doc(colKey).collection('items');
            let snap;
            try {
              snap = await colRef.get({ source: 'server' });
            } catch {
              snap = await colRef.get();
            }
            applyFirestoreSnapshot(colKey, targetProp, snap, sortFn);
          }));
          markLiveLabel();
        } catch {
          // Keep last cached state offline
        } finally {
          syncRefreshInFlight = false;
        }
      };

      window.__TB_FORCE_CAL_REFRESH = forceSyncRefreshFromCloud;

      try {
        const folioMetaRef = db.collection('kubo_meta').doc(STORAGE_KEYS.nextApartadoFolio);
        if (folioMetaRef && typeof folioMetaRef.onSnapshot === 'function') {
          folioMetaRef.onSnapshot((doc) => {
            const d = doc && typeof doc.data === 'function' ? doc.data() : null;
            const n = d && d.value != null ? Number(d.value) : 0;
            if (Number.isFinite(n) && n >= 1) {
              state.nextApartadoFolio = Math.max(state.nextApartadoFolio, n);
              try {
                localStorage.setItem(STORAGE_KEYS.nextApartadoFolio, String(state.nextApartadoFolio));
              } catch { /* ignore */ }
            }
          }, () => {});
        }
        const wipeEpochRef = db.collection('kubo_meta').doc('tb_cloud_reset_epoch');
        if (wipeEpochRef && typeof wipeEpochRef.onSnapshot === 'function') {
          wipeEpochRef.onSnapshot(applyRemoteWipeEpochFromDoc, () => {});
        }
      } catch { /* ignore meta listener errors */ }

      // Real-time resilience for iPhone/Android PWA & desktop background tabs
      if (typeof window.addEventListener === 'function') {
        ['focus', 'pageshow', 'online'].forEach((evName) => {
          window.addEventListener(evName, () => {
            forceSyncRefreshFromCloud();
          });
        });
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'hidden') {
            forceSyncRefreshFromCloud();
          }
        });
      }
      if (typeof setInterval === 'function') {
        const liveTimer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
            forceSyncRefreshFromCloud();
          }
        }, 8000);
        if (liveTimer && typeof liveTimer.unref === 'function') liveTimer.unref();
      }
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
    const hasMatchMedia = typeof window.matchMedia === 'function';
    return Boolean(
      (hasMatchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches
      )) ||
      (window.navigator && window.navigator.standalone === true) ||
      (typeof document !== 'undefined' && String(document.referrer || '').startsWith('android-app://'))
    );
  }

  function syncDeviceUi() {
    const installed = isStandalonePwa();
    const banner = document.getElementById('cal-install-banner');
    const topInstallBtn = document.getElementById('btn-install-pwa');
    const mobInstallBtn = document.getElementById('btn-mob-install');

    if (installed) {
      if (banner) {
        banner.hidden = true;
        banner.style.display = 'none';
      }
      if (topInstallBtn) {
        topInstallBtn.hidden = true;
        topInstallBtn.style.display = 'none';
      }
      if (mobInstallBtn) {
        mobInstallBtn.hidden = true;
        mobInstallBtn.style.display = 'none';
      }
      return;
    }

    if (topInstallBtn) {
      topInstallBtn.hidden = false;
      topInstallBtn.style.display = '';
    }
    if (mobInstallBtn) {
      mobInstallBtn.hidden = false;
      mobInstallBtn.style.display = '';
    }
    if (banner) {
      const dismissed = sessionStorage.getItem('tb_cal_install_dismissed') === '1';
      if (!dismissed) {
        banner.hidden = false;
        banner.style.display = '';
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
          arrived: Boolean(apt.arrived) || status === 'arrived' || status === 'completed',
          rescheduledCount: Array.isArray(apt.rescheduleHistory) ? apt.rescheduleHistory.length : (apt.rescheduledAt ? 1 : 0),
          note: item.rescheduleNote || apt.rescheduleNote || '',
          serviceCost: roundMoney(Number(apt.totalSale || 0)),
          moneySummary: `Total ${formatMoney(apt.totalSale)} · Abono ${formatMoney(apt.paidTotal)} · Resta ${formatMoney(apt.remaining)}`,
          referenceImage: String((item && item.referenceImage) || apt.referenceImage || ''),
          referenceImageAt: String((item && item.referenceImageAt) || apt.referenceImageAt || ''),
          rawRecord: apt,
        });
      });
    });

    // 2. Retoques Programados (tb_retoques) — solo se muestran si en retoque.html marcaron que sí quieren su servicio
    (Array.isArray(state.retoques) ? state.retoques : []).forEach((ret) => {
      if (!ret || !ret.retoqueDateKey) return;
      const retStatus = String(ret.status || 'pending');
      if (retStatus === 'blacklist' || retStatus === 'blacklisted' || retStatus === 'scheduled') return;
      const wantsRetoque = Boolean(ret.wantsRetoque === true || retStatus === 'confirmed' || retStatus === 'arrived' || retStatus === 'completed');
      if (!wantsRetoque) return;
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
        arrived: ret.status === 'arrived' || ret.status === 'completed',
        rescheduledCount: Array.isArray(ret.rescheduleHistory) ? ret.rescheduleHistory.length : (ret.rescheduledAt ? 1 : 0),
        note: ret.notes || '',
        serviceCost: 0,
        moneySummary: '',
        referenceImage: String(ret.referenceImage || ''),
        referenceImageAt: String(ret.referenceImageAt || ''),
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
        folio: ev.folio || null,
        folioLabel: ev.folioLabel || 'Agenda Directa',
        date: String(ev.date).slice(0, 10),
        time: String(ev.time || '10:00').slice(0, 5),
        client: ev.client || 'Clienta',
        phone: ev.phone || '',
        serviceTitle: ev.service || ev.title || 'Cita agendada',
        stationName: ev.stationName || 'Salón',
        status: ev.status || 'confirmed',
        arrived: Boolean(ev.arrived) || ev.status === 'arrived' || ev.status === 'completed',
        rescheduledCount: Array.isArray(ev.rescheduleHistory) ? ev.rescheduleHistory.length : (ev.rescheduledAt ? 1 : 0),
        note: ev.notes || '',
        serviceCost: roundMoney(Number(ev.totalSale || ev.servicePrice || 0)),
        moneySummary: ev.moneySummary || '',
        referenceImage: String(ev.referenceImage || ''),
        referenceImageAt: String(ev.referenceImageAt || ''),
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
      const isCancelled = e.status === 'cancelled';
      const isArrived = Boolean(e.arrived || e.status === 'arrived');
      const isRescheduled = e.rescheduledCount > 0;
      const isHardLocked = isCancelled || isArrived;
      const isHighlighted = state.highlightFolio != null && Number(e.folio) === Number(state.highlightFolio);

      const stamps = [];
      if (isCancelled) stamps.push('<span class="cal-event-stamp">CANCELADA</span>');
      else {
        if (isArrived) stamps.push('<span class="cal-event-stamp">YA ASISTIÓ</span>');
        if (isRescheduled) stamps.push('<span class="cal-event-stamp">REAGENDADA</span>');
      }
      const stampsHtml = stamps.length ? `<div class="cal-stamp-layer" aria-label="Estado de cita">${stamps.join('')}</div>` : '';

      const waDigits = normalizeWhatsappNumber(e.phone);
      const waMsg = `¡Hola ${e.client}! Te recordamos tu cita en Total Beauty el día ${formatDateDMYFromKey(e.date)} a las ${formatTime12hStr(e.time)} (${e.serviceTitle}). ¡Te esperamos!`;
      const waHref = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}` : '';

      return `
        <article class="cal-event-card ${cardTypeCls} ${statusDone ? 'status-completed' : ''} ${isCancelled ? 'status-cancelled' : ''} ${isHighlighted ? 'is-highlighted' : ''}">
          ${stampsHtml}
          <div class="cal-event-head">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
              <span class="cal-event-time-badge tabular">
                📅 ${escapeHtml(formatDateDMYFromKey(e.date))} · 🕒 ${escapeHtml(formatTime12hStr(e.time))}
              </span>
              <span class="cal-type-pill ${kindPillCls}">${kindLabel}</span>
              ${isRescheduled ? '<span class="cal-type-pill pill-resched">Reagendada</span>' : ''}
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
            ${e.referenceImage
              ? `<div class="cal-ref-thumb-row" data-ref-qr-uid="${escapeHtml(e.uid)}" title="Ver imagen de referencia">
                   <img src="${escapeHtml(e.referenceImage)}" alt="Imagen de referencia" />
                   <div class="cal-ref-thumb-info">
                     <strong>🖼️ Imagen de Referencia</strong>
                     <span>Toca para ver en grande o en pantalla completa</span>
                   </div>
                 </div>`
              : ''}
          </div>

          <div class="cal-event-actions">
            ${!isHardLocked
              ? `<button type="button" class="cal-btn cal-btn-entry" data-mark-arrival-uid="${escapeHtml(e.uid)}">✓ Marcar Entrada</button>`
              : `<button type="button" class="cal-btn cal-btn-entry is-disabled" disabled aria-disabled="true" title="No disponible: cita ya asistida o cancelada">${isArrived ? '✓ Entrada Registrada' : '✓ Marcar Entrada'}</button>`}
            ${!isCancelled || e.referenceImage
              ? `<button type="button" class="cal-btn" data-ref-qr-uid="${escapeHtml(e.uid)}">${e.referenceImage ? '🖼️ Ver Imagen' : '📷 Subir Imagen QR'}</button>`
              : ''}
            ${!isHardLocked
              ? `<button type="button" class="cal-btn cal-btn-primary" data-reschedule-uid="${escapeHtml(e.uid)}">📅 Reagendar</button>`
              : '<button type="button" class="cal-btn cal-btn-primary is-disabled" disabled aria-disabled="true" title="No disponible: cita ya asistida o cancelada">📅 Reagendar</button>'}
            ${e.kind === 'apartado' && !isCancelled
              ? `<button type="button" class="cal-btn" data-share-apt-uid="${escapeHtml(e.uid)}" title="Enviar bloque de apartado por WhatsApp">📲 Bloque WA</button>`
              : ''}
            ${waHref
              ? (!isHardLocked
                  ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener" class="cal-btn cal-btn-wa">💬 WhatsApp</a>`
                  : '<button type="button" class="cal-btn cal-btn-wa is-disabled" disabled aria-disabled="true" title="No disponible: cita ya asistida o cancelada">💬 WhatsApp</button>')
              : ''}
            ${!isHardLocked
              ? `<button type="button" class="cal-btn cal-btn-danger-outline" data-cancel-uid="${escapeHtml(e.uid)}">Cancelar</button>`
              : '<button type="button" class="cal-btn cal-btn-danger-outline is-disabled" disabled aria-disabled="true" title="No disponible: cita ya asistida o cancelada">Cancelar</button>'}
            ${e.kind === 'evento' && !isCancelled ? `<button type="button" class="cal-btn" data-toggle-evt="${escapeHtml(e.sourceId)}">${statusDone ? 'Reabrir' : '✓ Completar'}</button>` : ''}
            ${e.kind === 'evento' ? `<button type="button" class="cal-btn" style="color:#b91c1c;" data-delete-evt="${escapeHtml(e.sourceId)}">Eliminar</button>` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  // =========================================================================
  // REFERENCE IMAGE + QR CODE PER SERVICE
  // =========================================================================

  const KUBO_PUBLIC_BASE_URL = 'https://cortesavilafrancisco9-crypto.github.io/kuboapp/';

  function buildReferenceUploadUrl(entry) {
    if (!entry) return '';
    const shortCol = entry.kind === 'apartado' ? 'a' : (entry.kind === 'retoque' ? 'r' : 'e');
    const raw = entry.rawRecord || {};
    const docId = String(raw._docId || raw.id || entry.sourceId || '');
    const itemIdx = entry.itemIndex || 0;
    const isHttp = typeof window !== 'undefined' && window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
    const hostLower = (typeof window !== 'undefined' && window.location && String(window.location.hostname || '').toLowerCase()) || '';
    const isLocalHost = !hostLower || hostLower === 'localhost' || hostLower === '127.0.0.1' || hostLower === '0.0.0.0';

    let baseUrl = `${KUBO_PUBLIC_BASE_URL}ref-foto.html`;
    if (isHttp && !isLocalHost) {
      try {
        const isMovil = String(window.location.pathname || '').toLowerCase().includes('/movil/');
        baseUrl = new URL(isMovil ? '../ref-foto.html' : 'ref-foto.html', window.location.href).href.split('?')[0];
      } catch {
        baseUrl = `${KUBO_PUBLIC_BASE_URL}ref-foto.html`;
      }
    }
    const qs = new URLSearchParams({
      c: shortCol,
      d: docId,
      i: String(itemIdx),
    });
    if (entry.folioLabel) qs.set('f', entry.folioLabel);
    return `${baseUrl}?${qs.toString()}`;
  }

  function buildPublicApartadoShareUrl(entry) {
    if (!entry) return '';
    const raw = entry.rawRecord || {};
    const docId = String(raw._docId || raw.id || entry.sourceId || '');
    const isHttp = typeof window !== 'undefined' && window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
    const hostLower = (typeof window !== 'undefined' && window.location && String(window.location.hostname || '').toLowerCase()) || '';
    const isLocalHost = !hostLower || hostLower === 'localhost' || hostLower === '127.0.0.1' || hostLower === '0.0.0.0';

    let baseUrl = `${KUBO_PUBLIC_BASE_URL}cita.html`;
    if (isHttp && !isLocalHost) {
      try {
        const isMovil = String(window.location.pathname || '').toLowerCase().includes('/movil/');
        baseUrl = new URL(isMovil ? '../cita.html' : 'cita.html', window.location.href).href.split('?')[0];
      } catch {
        baseUrl = `${KUBO_PUBLIC_BASE_URL}cita.html`;
      }
    }
    const qs = new URLSearchParams({ d: docId });
    if (entry.folioLabel) qs.set('f', entry.folioLabel);
    return `${baseUrl}?${qs.toString()}`;
  }

  function buildApartadoShareText(entry, shareUrl) {
    const raw = (entry && entry.rawRecord) || {};
    const folioLabel = entry.folioLabel || 'Apartado';
    const client = (raw.client || entry.client || 'Clienta').trim();
    const specName = String(raw.specialistName || entry.specialistName || '').trim();
    const digits = String(raw.phone || entry.phone || '').replace(/\D/g, '');
    const last4 = digits.length >= 4 ? `•••• ${digits.slice(-4)}` : '••••';
    const rawItems = Array.isArray(raw.items) && raw.items.length > 0
      ? raw.items
      : [{ name: entry.serviceTitle, date: entry.date, time: entry.time }];
    const itemsLines = rawItems
      .slice()
      .sort((a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`))
      .map((it) => `• *${it.name}* — ${formatDateDMYFromKey(it.date)} a las ${formatTime12hStr(it.time)}`)
      .join('\n');

    return [
      `👩‍🎨 *Orden de Servicio · Total Beauty (${folioLabel})*`,
      specName ? `✨ *Especialista asignada:* ${specName}` : '',
      `👤 *Clienta:* ${client}`,
      `📱 *Tel:* ${last4}`,
      `💅 *Servicio(s) a realizar:*`,
      itemsLines,
      ``,
      `🔗 *Abre este enlace para saber qué realizarás ese día, ver la imagen de referencia y agregarlo a tu Google Calendar:*`,
      shareUrl,
    ].filter(Boolean).join('\n');
  }

  function ensureShareAptModalDom() {
    let modal = document.getElementById('modal-share-apt');
    if (modal || typeof document === 'undefined' || !document.body) return modal;
    modal = document.createElement('div');
    modal.id = 'modal-share-apt';
    modal.className = 'cal-modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="cal-modal-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px;">
          <div>
            <h3 id="share-apt-title" style="margin:0; font-size:19px;">Enviar a Colaboradora por WhatsApp</h3>
            <p id="share-apt-subtitle" style="margin:3px 0 0; font-size:12.5px; color:var(--cal-muted);">Para que la colaboradora sepa qué servicio realizará, vea la imagen de referencia (sin costos) y lo agregue a su Google Calendar.</p>
          </div>
          <button type="button" class="cal-btn" id="btn-share-apt-close" style="height:34px; padding:0 12px;">Cerrar</button>
        </div>
        <textarea id="share-apt-message-box" class="cal-input" rows="8" readonly style="width:100%; font-size:12.5px; line-height:1.45; margin-bottom:12px; resize:vertical;"></textarea>
        <div style="display:flex; flex-direction:column; gap:8px;">
          <a href="#" target="_blank" rel="noopener" class="cal-btn cal-btn-wa" id="btn-share-apt-any" style="width:100%;">
            💬 Enviar a Grupo o Colaboradora por WhatsApp
          </a>
          <a href="#" target="_blank" rel="noopener" class="cal-btn cal-btn-primary" id="btn-share-apt-client" hidden style="display:none; width:100%;">
            👩‍🎨 Enviar directo a Especialista
          </a>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="cal-btn" id="btn-share-apt-copy" style="flex:1;">📋 Copiar Link y Bloque</button>
            <a href="#" target="_blank" rel="noopener" class="cal-btn" id="btn-share-apt-preview" style="flex:1;">👁️ Abrir Vista</a>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('btn-share-apt-close').addEventListener('click', () => {
      modal.classList.remove('open');
    });
    document.getElementById('btn-share-apt-copy').addEventListener('click', async () => {
      const msgEl = document.getElementById('share-apt-message-box');
      const txt = msgEl ? msgEl.value : '';
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Bloque y enlace de apartado copiados al portapapeles.');
      } catch {
        showToast('Selecciona y copia el mensaje.');
      }
    });
    return modal;
  }

  function openShareApartadoModal(uid) {
    const entry = buildUnifiedEntries().find((e) => e.uid === uid && e.kind === 'apartado');
    if (!entry) return;
    const modal = ensureShareAptModalDom();
    if (!modal) return;

    const shareUrl = buildPublicApartadoShareUrl(entry);
    const shareText = buildApartadoShareText(entry, shareUrl);
    const waDigits = normalizeWhatsappNumber(entry.phone);

    const titleEl = document.getElementById('share-apt-title');
    const subEl = document.getElementById('share-apt-subtitle');
    const boxEl = document.getElementById('share-apt-message-box');
    const anyBtn = document.getElementById('btn-share-apt-any');
    const clientBtn = document.getElementById('btn-share-apt-client');
    const previewBtn = document.getElementById('btn-share-apt-preview');

    if (titleEl) titleEl.textContent = `Orden ${entry.folioLabel} · ${entry.client}`;
    if (subEl) subEl.textContent = 'Para colaboradoras: fecha, hora, clienta, últimos 4 dígitos, servicio (sin costo), 🖼️ Ver Imagen y Google Calendar.';
    if (boxEl) boxEl.value = shareText;
    if (anyBtn) anyBtn.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    if (clientBtn) {
      clientBtn.hidden = true;
      clientBtn.style.display = 'none';
    }
    if (previewBtn) previewBtn.href = shareUrl;
    modal.classList.add('open');
  }

  const DELETE_CONFIRM_WORDS = ['SALON', 'BELLEZA', 'AGENDA', 'COLOR', 'ESTILO', 'CITA', 'BRILLO', 'DISEÑO', 'KUBO', 'LIMPIO'];

  function pickRandomDeleteWord() {
    return DELETE_CONFIRM_WORDS[Math.floor(Math.random() * DELETE_CONFIRM_WORDS.length)] || 'AGENDA';
  }

  function ensureRefFullscreenDom() {
    let fsEl = document.getElementById('modal-ref-fullscreen');
    if (fsEl || typeof document === 'undefined' || !document.body) return fsEl;
    fsEl = document.createElement('div');
    fsEl.id = 'modal-ref-fullscreen';
    fsEl.className = 'cal-ref-fullscreen-backdrop';
    fsEl.setAttribute('role', 'dialog');
    fsEl.setAttribute('aria-modal', 'true');
    fsEl.innerHTML = `
      <img id="ref-fullscreen-img" src="" alt="Imagen de referencia en pantalla completa" />
      <button type="button" class="cal-btn" id="btn-ref-fullscreen-close" style="background:#ffffff; color:#1f1422; padding:0 20px; height:42px; font-weight:800;">
        ✕ Cerrar Pantalla Completa
      </button>
    `;
    document.body.appendChild(fsEl);

    const closeFs = () => {
      fsEl.classList.remove('open');
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      }
    };
    document.getElementById('btn-ref-fullscreen-close').addEventListener('click', closeFs);
    fsEl.addEventListener('click', (e) => {
      if (e.target === fsEl) closeFs();
    });
    return fsEl;
  }

  function openRefImageFullscreen(imgSrc) {
    if (!imgSrc) return;
    const fsEl = ensureRefFullscreenDom();
    if (!fsEl) return;
    const imgEl = document.getElementById('ref-fullscreen-img');
    if (imgEl) imgEl.src = imgSrc;
    fsEl.classList.add('open');
    if (typeof fsEl.requestFullscreen === 'function') {
      fsEl.requestFullscreen().catch(() => {});
    }
  }

  function ensureRefImageModalDom() {
    let modal = document.getElementById('modal-ref-image');
    if (modal || typeof document === 'undefined' || !document.body) return modal;
    modal = document.createElement('div');
    modal.id = 'modal-ref-image';
    modal.className = 'cal-modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="cal-modal-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px;">
          <div>
            <h3 id="ref-modal-title" style="margin:0; font-size:19px;">Imagen de Referencia del Servicio</h3>
            <p id="ref-modal-subtitle" style="margin:3px 0 0; font-size:12.5px; color:var(--cal-muted);">—</p>
          </div>
          <button type="button" class="cal-btn" id="btn-ref-close" style="height:34px; padding:0 12px;">Cerrar</button>
        </div>
        <div class="cal-ref-preview-box" id="ref-modal-preview-wrap">
          <span>Aún no se ha subido ninguna imagen de referencia para este servicio.</span>
        </div>
        <div id="ref-modal-img-actions" hidden style="display:flex; gap:8px; justify-content:flex-end; margin-bottom:4px;">
          <button type="button" class="cal-btn cal-btn-danger-outline" id="btn-ref-remove">🗑️ Borrar Imagen</button>
        </div>
        <div class="cal-ref-delete-box" id="ref-delete-confirm-box" hidden>
          <strong style="font-size:13.5px; display:block;">Confirmar eliminación de imagen</strong>
          <div style="font-size:12.5px; margin-top:4px;">
            Escribe exactamente esta palabra para habilitar el botón de eliminar:
          </div>
          <div class="cal-ref-word-pill" id="ref-delete-random-word">—</div>
          <input type="text" class="cal-input" id="ref-delete-confirm-input" placeholder="Escribe la palabra aquí..." autocomplete="off" style="margin-bottom:10px; text-transform:uppercase; font-weight:700;" />
          <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
            <button type="button" class="cal-btn" id="btn-ref-delete-cancel">Cancelar</button>
            <button type="button" class="cal-btn" id="btn-ref-delete-confirm" disabled style="background:#dc2626; color:#ffffff; border-color:#dc2626;">Eliminar</button>
          </div>
        </div>
        <div class="cal-ref-qr-panel" id="ref-modal-qr-panel">
          <div style="font-size:13px; font-weight:800; color:var(--cal-wine);">📱 Escanea con tu teléfono para subir foto o tomar fotografía</div>
          <div class="cal-ref-qr-svg-wrap" id="ref-modal-qr-svg"></div>
          <div id="ref-modal-qr-url" style="font-size:11px; color:var(--cal-muted); word-break:break-all; max-width:100%;"></div>
          <div style="display:flex; gap:8px; width:100%; justify-content:center; flex-wrap:wrap;">
            <button type="button" class="cal-btn" id="btn-ref-copy-url">📋 Copiar Enlace</button>
            <a href="#" target="_blank" rel="noopener" class="cal-btn cal-btn-primary" id="btn-ref-open-link">📷 Abrir en este equipo</a>
          </div>
          <div style="font-size:11.5px; color:#15803d; font-weight:700;">🔄 En cuanto la guardes desde tu teléfono aparecerá aquí en tiempo real.</div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('btn-ref-close').addEventListener('click', () => {
      state.activeRefUid = '';
      state.refDeleteExpectedWord = '';
      const delBox = document.getElementById('ref-delete-confirm-box');
      if (delBox) delBox.hidden = true;
      modal.classList.remove('open');
    });
    document.getElementById('ref-modal-preview-wrap').addEventListener('click', () => {
      const entry = buildUnifiedEntries().find((e) => e.uid === state.activeRefUid);
      if (entry && entry.referenceImage) {
        openRefImageFullscreen(entry.referenceImage);
      }
    });
    document.getElementById('btn-ref-copy-url').addEventListener('click', async () => {
      const urlText = (document.getElementById('ref-modal-qr-url') && document.getElementById('ref-modal-qr-url').textContent) || '';
      if (!urlText) return;
      try {
        await navigator.clipboard.writeText(urlText);
        showToast('Enlace de imagen de referencia copiado.');
      } catch {
        showToast(urlText);
      }
    });
    document.getElementById('btn-ref-remove').addEventListener('click', () => {
      const word = pickRandomDeleteWord();
      state.refDeleteExpectedWord = word;
      const wordEl = document.getElementById('ref-delete-random-word');
      const inputEl = document.getElementById('ref-delete-confirm-input');
      const confirmBtn = document.getElementById('btn-ref-delete-confirm');
      const boxEl = document.getElementById('ref-delete-confirm-box');
      const actionsEl = document.getElementById('ref-modal-img-actions');
      if (wordEl) wordEl.textContent = word;
      if (inputEl) inputEl.value = '';
      if (confirmBtn) confirmBtn.disabled = true;
      if (boxEl) boxEl.hidden = false;
      if (actionsEl) actionsEl.hidden = true;
      if (inputEl && typeof inputEl.focus === 'function') setTimeout(() => inputEl.focus(), 30);
    });
    document.getElementById('ref-delete-confirm-input').addEventListener('input', (e) => {
      const typed = String((e && e.target && e.target.value) || '').trim().toUpperCase();
      const expected = String(state.refDeleteExpectedWord || '').trim().toUpperCase();
      const confirmBtn = document.getElementById('btn-ref-delete-confirm');
      if (confirmBtn) {
        confirmBtn.disabled = !expected || typed !== expected;
      }
    });
    document.getElementById('btn-ref-delete-cancel').addEventListener('click', () => {
      state.refDeleteExpectedWord = '';
      const boxEl = document.getElementById('ref-delete-confirm-box');
      const inputEl = document.getElementById('ref-delete-confirm-input');
      const confirmBtn = document.getElementById('btn-ref-delete-confirm');
      const actionsEl = document.getElementById('ref-modal-img-actions');
      if (inputEl) inputEl.value = '';
      if (confirmBtn) confirmBtn.disabled = true;
      if (boxEl) boxEl.hidden = true;
      if (actionsEl) actionsEl.hidden = false;
    });
    document.getElementById('btn-ref-delete-confirm').addEventListener('click', () => {
      const inputEl = document.getElementById('ref-delete-confirm-input');
      const typed = String((inputEl && inputEl.value) || '').trim().toUpperCase();
      const expected = String(state.refDeleteExpectedWord || '').trim().toUpperCase();
      if (!expected || typed !== expected) return;
      removeActiveRefImage();
    });
    return modal;
  }

  function renderRefModalContents(entry) {
    if (!entry) return;
    const modal = ensureRefImageModalDom();
    if (!modal) return;
    const titleEl = document.getElementById('ref-modal-title');
    const subEl = document.getElementById('ref-modal-subtitle');
    const previewEl = document.getElementById('ref-modal-preview-wrap');
    const imgActionsEl = document.getElementById('ref-modal-img-actions');
    const delBoxEl = document.getElementById('ref-delete-confirm-box');
    const qrPanelEl = document.getElementById('ref-modal-qr-panel');
    const qrSvgEl = document.getElementById('ref-modal-qr-svg');
    const qrUrlEl = document.getElementById('ref-modal-qr-url');
    const openLinkEl = document.getElementById('btn-ref-open-link');

    const hasImage = Boolean(entry.referenceImage);
    if (titleEl) titleEl.textContent = `Referencia · ${entry.serviceTitle}`;
    if (subEl) subEl.textContent = `${entry.client} · ${entry.folioLabel} · ${formatDateDMYFromKey(entry.date)} ${formatTime12hStr(entry.time)}`;
    if (previewEl) {
      if (previewEl.classList) previewEl.classList.toggle('has-image', hasImage);
      previewEl.innerHTML = hasImage
        ? `<img id="ref-modal-img" src="${escapeHtml(entry.referenceImage)}" alt="Imagen de referencia del servicio" /><div class="cal-ref-fs-hint">⛶ Toca la imagen para ver en pantalla completa</div>`
        : '<span style="font-size:13px; color:var(--cal-muted);">Aún no se ha subido imagen de referencia. Escanea el código QR abajo con tu teléfono.</span>';
    }
    if (imgActionsEl) {
      imgActionsEl.hidden = !hasImage;
      imgActionsEl.style.display = hasImage ? 'flex' : 'none';
    }
    if (delBoxEl) delBoxEl.hidden = true;
    state.refDeleteExpectedWord = '';

    // Once an image is assigned, ONLY allow viewing it (no QR to upload another)
    if (qrPanelEl) {
      qrPanelEl.hidden = hasImage;
      qrPanelEl.style.display = hasImage ? 'none' : 'flex';
    }

    if (!hasImage) {
      const uploadUrl = buildReferenceUploadUrl(entry);
      if (qrUrlEl) qrUrlEl.textContent = uploadUrl;
      if (openLinkEl) openLinkEl.href = uploadUrl;
      if (qrSvgEl) {
        if (window.TBQr && typeof window.TBQr.toSvg === 'function') {
          qrSvgEl.innerHTML = window.TBQr.toSvg(uploadUrl, { size: 210 });
        } else {
          qrSvgEl.innerHTML = '<span style="font-size:12px;">QR disponible al cargar script QR.</span>';
        }
      }
    }
  }

  function openRefImageModal(uid) {
    const entry = buildUnifiedEntries().find((e) => e.uid === uid);
    if (!entry) return;
    state.activeRefUid = uid;
    const modal = ensureRefImageModalDom();
    renderRefModalContents(entry);
    if (modal) modal.classList.add('open');
  }

  async function removeActiveRefImage() {
    const uid = state.activeRefUid;
    if (!uid) return;
    const entry = buildUnifiedEntries().find((e) => e.uid === uid);
    if (!entry) return;

    if (entry.kind === 'apartado') {
      const idx = state.apartados.findIndex((a) => String(a.id) === String(entry.sourceId));
      if (idx !== -1) {
        const apt = { ...state.apartados[idx] };
        const items = Array.isArray(apt.items) ? apt.items.map((it) => ({ ...it })) : [];
        if (items[entry.itemIndex]) {
          delete items[entry.itemIndex].referenceImage;
          delete items[entry.itemIndex].referenceImageAt;
        }
        delete apt.referenceImage;
        delete apt.referenceImageAt;
        apt.items = items;
        state.apartados[idx] = apt;
        saveCollectionLocal(STORAGE_KEYS.apartados, state.apartados);
        await pushDocToFirestore(STORAGE_KEYS.apartados, apt, idx);
      }
    } else if (entry.kind === 'retoque') {
      const idx = state.retoques.findIndex((r) => String(r.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ret = { ...state.retoques[idx] };
        delete ret.referenceImage;
        delete ret.referenceImageAt;
        state.retoques[idx] = ret;
        saveCollectionLocal(STORAGE_KEYS.retoques, state.retoques);
        await pushDocToFirestore(STORAGE_KEYS.retoques, ret, idx);
      }
    } else {
      const idx = state.events.findIndex((ev) => String(ev.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ev = { ...state.events[idx] };
        delete ev.referenceImage;
        delete ev.referenceImageAt;
        state.events[idx] = ev;
        saveCollectionLocal(STORAGE_KEYS.events, state.events);
        await pushDocToFirestore(STORAGE_KEYS.events, ev, idx);
      }
    }
    renderAll();
    showToast('Imagen de referencia eliminada.');
  }

  function renderAll() {
    const entries = buildUnifiedEntries();
    renderWeekStrip(entries);
    renderMonthGrid(entries);
    renderAgendaList(entries);
    if (state.activeRefUid) {
      const refModal = document.getElementById('modal-ref-image');
      if (refModal && refModal.classList.contains('open')) {
        const updatedEntry = entries.find((e) => e.uid === state.activeRefUid);
        if (updatedEntry) renderRefModalContents(updatedEntry);
      }
    }
  }

  // =========================================================================
  // PENALTIES, CHECK-IN ARRIVAL, RESCHEDULE & CANCEL HANDLERS
  // =========================================================================

  function getServiceTotalCostForEntry(entry) {
    if (!entry) return 0;
    const raw = entry.rawRecord || {};
    if (entry.kind === 'apartado') {
      return roundMoney(Math.max(0, Number(raw.totalSale || entry.serviceCost || 0)));
    }
    return roundMoney(Math.max(0, Number(raw.totalSale || raw.servicePrice || entry.serviceCost || 0)));
  }

  function getEntryScheduledDateTime(entry) {
    if (!entry || !entry.date) return null;
    const dateParts = String(entry.date).slice(0, 10).split('-').map(Number);
    if (dateParts.length !== 3 || dateParts.some((n) => !Number.isFinite(n))) return null;
    const timeParts = String(entry.time || '10:00').slice(0, 5).split(':').map(Number);
    const hh = Number.isFinite(timeParts[0]) ? timeParts[0] : 10;
    const mm = Number.isFinite(timeParts[1]) ? timeParts[1] : 0;
    return new Date(dateParts[0], dateParts[1] - 1, dateParts[2], hh, mm, 0, 0);
  }

  const PENALTY_POLICY_START_DATE = '2026-12-20';

  function getCurrentNowDate(overrideNowDate) {
    if (overrideNowDate instanceof Date && !Number.isNaN(overrideNowDate.getTime())) {
      return overrideNowDate;
    }
    if (typeof window !== 'undefined' && window.__TB_DEBUG_NOW_DATE instanceof Date && !Number.isNaN(window.__TB_DEBUG_NOW_DATE.getTime())) {
      return window.__TB_DEBUG_NOW_DATE;
    }
    return new Date();
  }

  function isPenaltyPolicyActive(nowDate) {
    return getLocalDateKey(getCurrentNowDate(nowDate)) >= PENALTY_POLICY_START_DATE;
  }

  function evaluateArrivalPenalty(entry, nowDate) {
    const effectiveNow = getCurrentNowDate(nowDate);
    const totalCost = getServiceTotalCostForEntry(entry);
    const sched = getEntryScheduledDateTime(entry);
    const diffMinRaw = sched ? (effectiveNow.getTime() - sched.getTime()) / 60000 : 0;
    const delayMinutes = Math.max(0, Math.floor(diffMinRaw));
    const policyActive = isPenaltyPolicyActive(effectiveNow);

    if (!policyActive) {
      return {
        policyActive: false,
        tier: 'policy_not_active',
        delayMinutes,
        percent: 0,
        minPenalty: 0,
        totalCost,
        schedDate: sched,
        nowDate: effectiveNow,
        ruleTitle: 'Sin penalización · Vigente a partir del 20 de diciembre de 2026',
        ruleDesc:
          delayMinutes > 0
            ? `Retraso detectado de ${delayMinutes} min. Las penalizaciones por puntualidad (15% / 17%) entran en vigor el 20/12/2026; hoy puedes marcar su entrada sin cargo.`
            : 'Las penalizaciones por puntualidad (15% / 17%) entran en vigor el 20/12/2026. Puedes marcar su entrada sin penalización.',
      };
    }

    if (delayMinutes <= 10) {
      return {
        policyActive: true,
        tier: 'on_time',
        delayMinutes,
        percent: 0,
        minPenalty: 0,
        totalCost,
        schedDate: sched,
        nowDate: effectiveNow,
        ruleTitle: 'Retraso de 1 a 10 minutos · Sin penalización',
        ruleDesc:
          delayMinutes === 0
            ? 'Llegada puntual o anticipada. Puede pasar directamente a su servicio sin costo extra.'
            : `Retraso de ${delayMinutes} minuto(s) dentro de tolerancia (1 a 10 min). Puede pasar a su servicio sin penalización.`,
      };
    }

    if (delayMinutes <= 15) {
      const minPenalty = roundMoney(totalCost * 0.15);
      return {
        policyActive: true,
        tier: 'late_15',
        delayMinutes,
        percent: 15,
        minPenalty,
        totalCost,
        schedDate: sched,
        nowDate: effectiveNow,
        ruleTitle: 'Retraso de 11 a 15 minutos · Penalización del 15%',
        ruleDesc: `Aplica cargo del 15% del total del servicio (${formatMoney(minPenalty)}) en Ventas del Día antes de iniciar su servicio.`,
      };
    }

    const minPenalty = roundMoney(totalCost * 0.17);
    return {
      policyActive: true,
      tier: 'must_reschedule_17',
      delayMinutes,
      percent: 17,
      minPenalty,
      totalCost,
      schedDate: sched,
      nowDate: effectiveNow,
      ruleTitle: 'Retraso mayor a 15 minutos · Debe reagendar (17%)',
      ruleDesc: `Superó los 15 minutos de tolerancia (${delayMinutes} min de retraso). No se permite entrada directa; se debe reagendar con penalización del 17% (${formatMoney(minPenalty)}).`,
    };
  }

  function evaluateReschedulePenalty(entry, nowDate, options = {}) {
    const effectiveNow = getCurrentNowDate(nowDate);
    const totalCost = getServiceTotalCostForEntry(entry);
    const priorReschedules = Math.max(0, Number((entry && entry.rescheduledCount) || 0));
    const sched = getEntryScheduledDateTime(entry);
    const hoursUntilScheduled = sched ? (sched.getTime() - effectiveNow.getTime()) / 3600000 : 0;
    const delayMinutes = sched ? Math.max(0, Math.floor((effectiveNow.getTime() - sched.getTime()) / 60000)) : 0;
    const policyActive = isPenaltyPolicyActive(effectiveNow);

    if (!policyActive) {
      return {
        policyActive: false,
        ruleCode: 'legacy_before_2026_12_20',
        percent: 12,
        minPenalty: roundMoney(totalCost * 0.12),
        totalCost,
        priorReschedules,
        hoursUntilScheduled,
        delayMinutes,
        title: 'Regla actual (12%) · Nuevas reglas vigentes desde 20/12/2026',
        summaryPrefix: `Regla previa al 20/12/2026 (12%)`,
      };
    }

    if (priorReschedules >= 1) {
      return {
        policyActive: true,
        ruleCode: 'second_or_more_20',
        percent: 20,
        minPenalty: roundMoney(totalCost * 0.20),
        totalCost,
        priorReschedules,
        hoursUntilScheduled,
        delayMinutes,
        title: 'Reagendar por 2ª ocasión o más (20% del total del servicio)',
        summaryPrefix: `2ª ocasión o más · Penalización mínima (20%)`,
      };
    }

    if (options.fromLateOver15 || delayMinutes > 15) {
      return {
        policyActive: true,
        ruleCode: 'late_over_15_17',
        percent: 17,
        minPenalty: roundMoney(totalCost * 0.17),
        totalCost,
        priorReschedules,
        hoursUntilScheduled,
        delayMinutes,
        title: 'Reagenda por retraso mayor a 15 minutos (17% del total del servicio)',
        summaryPrefix: `Retraso > 15 min · Penalización mínima (17%)`,
      };
    }

    if (hoursUntilScheduled > 24) {
      return {
        policyActive: true,
        ruleCode: 'advance_over_24h_free',
        percent: 0,
        minPenalty: 0,
        totalCost,
        priorReschedules,
        hoursUntilScheduled,
        delayMinutes,
        title: '1ª reagenda con +24 horas previas (Sin penalización)',
        summaryPrefix: `Anticipación > 24 h (1ª ocasión) · Sin penalización (0%)`,
      };
    }

    return {
      policyActive: true,
      ruleCode: 'under_24h_17',
      percent: 17,
      minPenalty: roundMoney(totalCost * 0.17),
      totalCost,
      priorReschedules,
      hoursUntilScheduled,
      delayMinutes,
      title: 'Reagenda con menos de 24 horas previas (17% del total del servicio)',
      summaryPrefix: `Anticipación ≤ 24 h · Penalización mínima (17%)`,
    };
  }

  function recordPenaltySale(entry, penaltyAmount, paymentMethod, meta = {}) {
    if (!Number.isFinite(penaltyAmount) || penaltyAmount <= 0) return null;
    const sales = safeParse(localStorage.getItem(STORAGE_KEYS.sales), []);
    const nextFolio = Number(localStorage.getItem(STORAGE_KEYS.nextFolio) || 1) || 1;
    const now = new Date();
    const todayKey = getLocalDateKey(now);
    const concept = meta.concept || 'Reagenda';
    const pctText = meta.percent ? ` (${meta.percent}%)` : '';
    const itemName = `${concept}${pctText} · ${entry.serviceTitle || 'Cita'}${entry.folioLabel ? ` (${entry.folioLabel})` : ''}`;

    const newSale = {
      id: `sale_pen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      folio: nextFolio,
      timestamp: now.toISOString(),
      dateKey: todayKey,
      client: entry.client || 'Clienta',
      whatsapp: entry.phone || '',
      paymentMethod: paymentMethod || 'Efectivo',
      items: [
        {
          serviceId: meta.serviceId || 'reagenda_penalizacion',
          name: itemName,
          stationId: 'salon',
          stationName: entry.stationName || 'Salón',
          salePrice: roundMoney(penaltyAmount),
          salonPrice: roundMoney(penaltyAmount),
          qty: 1,
        },
      ],
      totalSale: roundMoney(penaltyAmount),
      totalSalon: roundMoney(penaltyAmount),
      concept,
      isPenaltySale: true,
      isReschedulePenalty: concept === 'Reagenda',
      penaltyRuleCode: meta.ruleCode || '',
      penaltyPercent: Number(meta.percent || 0),
      rescheduledFromDate: entry.date,
      rescheduledToDate: meta.newDateKey || entry.date,
      rescheduledToTime: meta.newTime || entry.time,
      rescheduledEntryUid: entry.uid,
    };

    sales.unshift(newSale);
    saveCollectionLocal(STORAGE_KEYS.sales, sales);
    try {
      localStorage.setItem(STORAGE_KEYS.nextFolio, String(nextFolio + 1));
    } catch {
      // Ignore storage errors
    }
    pushDocToFirestore(STORAGE_KEYS.sales, newSale, 0);
    return newSale;
  }

  function openMarkArrivalModal(uid, overrideNowDate) {
    const entry = buildUnifiedEntries().find((e) => e.uid === uid);
    if (!entry || entry.status === 'cancelled' || entry.arrived || entry.status === 'arrived') return;

    const nowDate = getCurrentNowDate(overrideNowDate);
    const evResult = evaluateArrivalPenalty(entry, nowDate);
    state.activeArrivalEntry = entry;
    state.activeArrivalEval = evResult;

    const subEl = document.getElementById('arrival-modal-subtitle');
    const schedEl = document.getElementById('arrival-sched-time');
    const nowEl = document.getElementById('arrival-now-time');
    const delayEl = document.getElementById('arrival-delay-label');
    const bannerEl = document.getElementById('arrival-rule-banner');
    const penFieldsEl = document.getElementById('arrival-penalty-fields');
    const penAmtEl = document.getElementById('arrival-penalty-amount');
    const penMethodEl = document.getElementById('arrival-penalty-method');
    const btnConfirm = document.getElementById('btn-arrival-confirm');
    const btnResched = document.getElementById('btn-arrival-reschedule');

    const nowHHMM = `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`;
    if (subEl) subEl.textContent = `${entry.client} · ${entry.serviceTitle}`;
    if (schedEl) schedEl.textContent = `${formatDateDMYFromKey(entry.date)} · ${formatTime12hStr(entry.time)}`;
    if (nowEl) nowEl.textContent = `${formatDateDMYFromKey(getLocalDateKey(nowDate))} · ${formatTime12hStr(nowHHMM)}`;
    if (delayEl) {
      delayEl.textContent = evResult.delayMinutes > 0 ? `+${evResult.delayMinutes} min` : 'A tiempo (0 min)';
    }

    if (bannerEl) {
      bannerEl.className = 'cal-arrival-banner';
      if (evResult.tier === 'on_time' || evResult.tier === 'policy_not_active') bannerEl.classList.add('ok');
      else if (evResult.tier === 'late_15') bannerEl.classList.add('warn-15');
      else bannerEl.classList.add('late-17');
      bannerEl.innerHTML = `<strong>${escapeHtml(evResult.ruleTitle)}</strong><p style="margin:4px 0 0;">${escapeHtml(evResult.ruleDesc)}</p>`;
    }

    if (penFieldsEl) {
      penFieldsEl.hidden = evResult.tier !== 'late_15';
    }
    if (penAmtEl) {
      penAmtEl.min = evResult.tier === 'late_15' ? evResult.minPenalty.toFixed(2) : '0';
      penAmtEl.value = evResult.tier === 'late_15' ? evResult.minPenalty.toFixed(2) : '0';
    }
    if (penMethodEl) penMethodEl.value = 'Efectivo';

    if (btnConfirm) {
      btnConfirm.hidden = evResult.tier === 'must_reschedule_17';
      btnConfirm.textContent = evResult.tier === 'late_15' ? '✓ Cobrar 15% y Marcar Entrada' : '✓ Confirmar Entrada';
    }
    if (btnResched) {
      btnResched.hidden = evResult.tier !== 'must_reschedule_17';
    }

    const modal = document.getElementById('modal-mark-arrival');
    if (modal) modal.classList.add('open');
  }

  async function confirmMarkArrival() {
    const entry = state.activeArrivalEntry;
    const evResult = state.activeArrivalEval;
    if (!entry || !evResult) return;

    if (evResult.tier === 'must_reschedule_17') {
      const m = document.getElementById('modal-mark-arrival');
      if (m) m.classList.remove('open');
      openRescheduleModal(entry.uid, { fromLateOver15: true, delayMinutes: evResult.delayMinutes, nowDate: evResult.nowDate });
      return;
    }

    let penaltyAmount = 0;
    let penaltyMethod = 'Efectivo';
    if (evResult.tier === 'late_15') {
      const amtEl = document.getElementById('arrival-penalty-amount');
      const methodEl = document.getElementById('arrival-penalty-method');
      penaltyAmount = roundMoney(amtEl ? amtEl.value : evResult.minPenalty);
      penaltyMethod = (methodEl && methodEl.value) || 'Efectivo';
      if (!Number.isFinite(penaltyAmount) || penaltyAmount < evResult.minPenalty - 0.009 || (evResult.totalCost > 0 && penaltyAmount <= 0)) {
        showToast(`Para marcar entrada con 11-15 min de retraso ingresa al menos el 15% (${formatMoney(evResult.minPenalty)}).`);
        return;
      }
      recordPenaltySale(entry, penaltyAmount, penaltyMethod, {
        concept: 'Penalización Retraso 15%',
        serviceId: 'retraso_15',
        percent: 15,
        ruleCode: 'late_11_15_15pct',
      });
    }

    const nowIso = new Date().toISOString();
    if (entry.kind === 'apartado') {
      const idx = state.apartados.findIndex((a) => String(a.id) === String(entry.sourceId));
      if (idx !== -1) {
        const apt = {
          ...state.apartados[idx],
          arrived: true,
          status: 'arrived',
          arrivedAt: nowIso,
          arrivalDelayMinutes: evResult.delayMinutes,
          arrivalPenaltyAmount: penaltyAmount,
          arrivalPenaltyMethod: penaltyAmount > 0 ? penaltyMethod : '',
        };
        state.apartados[idx] = apt;
        saveCollectionLocal(STORAGE_KEYS.apartados, state.apartados);
        await pushDocToFirestore(STORAGE_KEYS.apartados, apt, idx);
      }
    } else if (entry.kind === 'retoque') {
      const idx = state.retoques.findIndex((r) => String(r.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ret = {
          ...state.retoques[idx],
          arrived: true,
          status: 'arrived',
          arrivedAt: nowIso,
          arrivalDelayMinutes: evResult.delayMinutes,
          arrivalPenaltyAmount: penaltyAmount,
        };
        state.retoques[idx] = ret;
        saveCollectionLocal(STORAGE_KEYS.retoques, state.retoques);
        await pushDocToFirestore(STORAGE_KEYS.retoques, ret, idx);
      }
    } else {
      const idx = state.events.findIndex((ev) => String(ev.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ev = {
          ...state.events[idx],
          arrived: true,
          status: 'arrived',
          arrivedAt: nowIso,
          arrivalDelayMinutes: evResult.delayMinutes,
          arrivalPenaltyAmount: penaltyAmount,
        };
        state.events[idx] = ev;
        saveCollectionLocal(STORAGE_KEYS.events, state.events);
        await pushDocToFirestore(STORAGE_KEYS.events, ev, idx);
      }
    }

    state.activeArrivalEntry = null;
    state.activeArrivalEval = null;
    const modal = document.getElementById('modal-mark-arrival');
    if (modal) modal.classList.remove('open');
    renderAll();
    showToast(
      penaltyAmount > 0
        ? `✓ Entrada registrada · Penalización 15% (${formatMoney(penaltyAmount)}) en Ventas del Día.`
        : '✓ Entrada marcada en recepción sin penalización.'
    );
  }

  function openRescheduleModal(uid, options = {}) {
    const entry = buildUnifiedEntries().find((e) => e.uid === uid);
    if (!entry || entry.status === 'cancelled' || entry.arrived || entry.status === 'arrived') return;

    const nowDate = getCurrentNowDate(options.nowDate);
    const resEval = evaluateReschedulePenalty(entry, nowDate, options);
    state.activeRescheduleEntry = entry;
    state.activeRescheduleEval = resEval;

    document.getElementById('resched-title').textContent = `Reagendar · ${entry.client}`;
    document.getElementById('resched-subtitle').textContent =
      `${entry.serviceTitle} · Actual: ${formatDateDMYFromKey(entry.date)} a las ${formatTime12hStr(entry.time)}`;

    document.getElementById('resched-date').value = entry.date;
    document.getElementById('resched-time').value = entry.time || '10:00';
    document.getElementById('resched-time-12h').textContent = formatTime12hStr(entry.time || '10:00');
    document.getElementById('resched-note').value = options.fromLateOver15
      ? `Reagenda por retraso de ${resEval.delayMinutes} min (>15 min)`
      : (entry.note || '');

    const titleEl = document.getElementById('resched-penalty-title');
    const penaltySumEl = document.getElementById('resched-penalty-summary');
    const penaltyAmtEl = document.getElementById('resched-penalty-amount');
    const penaltyMethodEl = document.getElementById('resched-penalty-method');
    const saveBtnEl = document.getElementById('btn-resched-save');

    if (titleEl) titleEl.textContent = resEval.title;
    if (penaltySumEl) {
      penaltySumEl.textContent = `Costo total del servicio: ${formatMoney(resEval.totalCost)} · ${resEval.summaryPrefix}: ${formatMoney(resEval.minPenalty)}`;
    }
    if (penaltyAmtEl) {
      penaltyAmtEl.min = String(resEval.minPenalty.toFixed(2));
      penaltyAmtEl.value = resEval.minPenalty > 0 ? resEval.minPenalty.toFixed(2) : '0';
    }
    if (penaltyMethodEl) {
      penaltyMethodEl.value = 'Efectivo';
    }
    if (saveBtnEl) {
      saveBtnEl.textContent = resEval.minPenalty > 0
        ? `Cobrar Penalización (${resEval.percent}%) y Reagendar`
        : 'Confirmar Reagenda Sin Penalización';
    }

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

    const penaltyAmtEl = document.getElementById('resched-penalty-amount');
    const penaltyMethodEl = document.getElementById('resched-penalty-method');
    const resEval = state.activeRescheduleEval || evaluateReschedulePenalty(entry);
    const minPenalty = resEval.minPenalty;
    const penaltyAmount = roundMoney(penaltyAmtEl ? penaltyAmtEl.value : minPenalty);
    const penaltyMethod = (penaltyMethodEl && penaltyMethodEl.value) || 'Efectivo';

    if (!newDate) {
      showToast('Selecciona una nueva fecha.');
      return;
    }
    if (!Number.isFinite(penaltyAmount) || penaltyAmount < minPenalty - 0.009 || (minPenalty > 0 && penaltyAmount <= 0)) {
      showToast(`Para reagendar ingresa al menos el ${resEval.percent}% de penalización (${formatMoney(minPenalty)}).`);
      return;
    }

    const nowIso = new Date().toISOString();
    const historyItem = {
      fromDate: entry.date,
      fromTime: entry.time,
      toDate: newDate,
      toTime: newTime,
      reason: newNote,
      ruleCode: resEval.ruleCode,
      penaltyPercent: resEval.percent,
      penaltyAmount,
      penaltyMethod,
      at: nowIso,
    };

    const penaltySale = penaltyAmount > 0
      ? recordPenaltySale(entry, penaltyAmount, penaltyMethod, {
          concept: 'Reagenda',
          serviceId: `reagenda_${resEval.percent}`,
          percent: resEval.percent,
          ruleCode: resEval.ruleCode,
          newDateKey: newDate,
          newTime,
        })
      : null;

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
        apt.rescheduled = true;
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
        ret.rescheduled = true;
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
        ev.rescheduled = true;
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
    showToast(
      `Cita reagendada (${formatDateDMYFromKey(newDate)} · ${formatTime12hStr(newTime)})${penaltySale ? ` · Penalización ${formatMoney(penaltyAmount)} registrada en Ventas del Día` : ' · Sin penalización'}.`
    );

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

  function openCancelCitaModal(uid) {
    const entry = buildUnifiedEntries().find((e) => e.uid === uid);
    if (!entry || entry.status === 'cancelled' || entry.arrived || entry.status === 'arrived') return;
    state.activeCancelEntry = entry;

    const subEl = document.getElementById('cancel-cita-subtitle');
    const warnEl = document.getElementById('cancel-cita-warning');
    const reasonEl = document.getElementById('cancel-cita-reason');
    if (reasonEl) reasonEl.value = 'cancel_same_day';
    if (subEl) {
      subEl.textContent = `${entry.client} · ${entry.serviceTitle} (${formatDateDMYFromKey(entry.date)} ${formatTime12hStr(entry.time)})`;
    }
    if (warnEl) {
      warnEl.textContent =
        entry.kind === 'apartado'
          ? 'Cancelar el mismo día o no acudir al servicio genera retención del 100% del apartado en Caja de Apartados. No habrá forma de regresar este apartado ni recuperar sus horarios.'
          : 'Cancelar el mismo día o no acudir al servicio genera retención del 100% del apartado y quedará marcada definitivamente como CANCELADA en el calendario.';
    }
    const modal = document.getElementById('modal-cancel-cita');
    if (modal) modal.classList.add('open');
  }

  async function confirmCancelCita() {
    const entry = state.activeCancelEntry;
    if (!entry) return;
    const nowIso = new Date().toISOString();
    const reasonSel = document.getElementById('cancel-cita-reason');
    const cancellationReason = (reasonSel && reasonSel.value) || 'cancel_same_day';
    const reasonNote = cancellationReason === 'no_show'
      ? 'No acudió al servicio (Retención 100% del apartado en Caja de Apartados)'
      : 'Cancelación mismo día / definitiva (Retención 100% del apartado en Caja de Apartados)';

    if (entry.kind === 'apartado') {
      const targetApt = state.apartados.find((a) => String(a.id) === String(entry.sourceId));
      const cancelledDocId = targetApt ? (targetApt._docId || targetApt.id) : entry.sourceId;

      const aptPayments = Array.isArray(targetApt && targetApt.payments) ? targetApt.payments : [];
      const paidGross = roundMoney(
        aptPayments.length > 0
          ? aptPayments.reduce((sum, p) => sum + Math.max(0, Number((p && p.amount) || 0)), 0)
          : Number((targetApt && (targetApt.paidTotal ?? targetApt.deposit)) || 0)
      );
      const aptSaleTotal = roundMoney(Math.max(0, Number((targetApt && targetApt.totalSale) || 0)));
      const hasAptSalon = targetApt && targetApt.totalSalon !== undefined && targetApt.totalSalon !== null && Number.isFinite(Number(targetApt.totalSalon));
      const salonCap = hasAptSalon
        ? roundMoney(Math.max(0, aptSaleTotal > 0 ? Math.min(Number(targetApt.totalSalon), aptSaleTotal) : Number(targetApt.totalSalon)))
        : paidGross;
      const retainedSalon = roundMoney(Math.min(paidGross, salonCap));
      const nowDate = new Date();
      const cancelledDateKey = getLocalDateKey(nowDate);

      // Preserve cancelled visual record & 100% retained money inside Caja de Apartados (tb_calendar_events)
      const cancelledEvent = {
        id: `canc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        folio: entry.folio,
        folioLabel: entry.folioLabel || 'Apartado Cancelado',
        client: entry.client || 'Clienta',
        phone: entry.phone || '',
        stationName: entry.stationName || 'Salón',
        service: entry.serviceTitle || 'Cita cancelada',
        date: entry.date,
        time: entry.time,
        notes: reasonNote,
        cancellationReason,
        retainedPercent: 100,
        moneySummary: entry.moneySummary || '',
        cancelledFromApartado: true,
        retainedAmountGross: paidGross,
        retainedAmountSalon: retainedSalon,
        payments: aptPayments,
        totalSale: aptSaleTotal,
        totalSalon: hasAptSalon ? Number(targetApt.totalSalon) : aptSaleTotal,
        status: 'cancelled',
        cancelledAt: nowIso,
        cancelledDateKey,
      };
      state.events.push(cancelledEvent);
      saveCollectionLocal(STORAGE_KEYS.events, state.events);
      await pushDocToFirestore(STORAGE_KEYS.events, cancelledEvent, state.events.length - 1);

      // Permanently delete apartado from active apartados (100% money retained in cancelledEvent inside Caja de Apartados)
      state.apartados = state.apartados.filter((a) => String(a.id) !== String(entry.sourceId));
      saveCollectionLocal(STORAGE_KEYS.apartados, state.apartados);
      await deleteDocFromFirestore(STORAGE_KEYS.apartados, cancelledDocId);
    } else if (entry.kind === 'retoque') {
      const idx = state.retoques.findIndex((r) => String(r.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ret = { ...state.retoques[idx], status: 'cancelled', cancellationReason, retainedPercent: 100, cancelledAt: nowIso };
        state.retoques[idx] = ret;
        saveCollectionLocal(STORAGE_KEYS.retoques, state.retoques);
        await pushDocToFirestore(STORAGE_KEYS.retoques, ret, idx);
      }
    } else {
      const idx = state.events.findIndex((ev) => String(ev.id) === String(entry.sourceId));
      if (idx !== -1) {
        const ev = { ...state.events[idx], status: 'cancelled', cancellationReason, retainedPercent: 100, notes: reasonNote, cancelledAt: nowIso };
        state.events[idx] = ev;
        saveCollectionLocal(STORAGE_KEYS.events, state.events);
        await pushDocToFirestore(STORAGE_KEYS.events, ev, idx);
      }
    }

    state.activeCancelEntry = null;
    const modal = document.getElementById('modal-cancel-cita');
    if (modal) modal.classList.remove('open');
    renderAll();
    showToast(
      entry.kind === 'apartado'
        ? 'Cita cancelada · Retención del 100% del apartado en Caja de Apartados.'
        : 'Cita marcada como CANCELADA (Retención 100%).'
    );
  }

  function getStationNameById(stationId) {
    const match = (Array.isArray(state.stations) ? state.stations : []).find(
      (s) => s && String(s.id) === String(stationId)
    );
    return (match && match.name) ? match.name : 'Salón Total Beauty';
  }

  function getSelectedServiceRecord() {
    const idEl = document.getElementById('evt-service-id');
    const targetId = String((idEl && idEl.value) || state.selectedServiceId || '').trim();
    if (!targetId) return null;
    return (Array.isArray(state.services) ? state.services : []).find(
      (s) => s && String(s.id) === targetId
    ) || null;
  }

  function syncNewEventGiftCardBox() {
    const methodEl = document.getElementById('evt-deposit-method');
    const box = document.getElementById('evt-giftcard-box');
    const statusEl = document.getElementById('evt-giftcard-status');
    const codeEl = document.getElementById('evt-giftcard-code');
    const depositEl = document.getElementById('evt-deposit');
    if (!methodEl || !box) return;

    const isGc = methodEl.value === 'Tarjeta Digital de Regalo';
    box.style.display = isGc ? 'block' : 'none';
    if (!isGc || !statusEl) return;

    const digits = String((codeEl && codeEl.value) || '').replace(/\D/g, '').slice(0, 12);
    if (digits.length < 12) {
      statusEl.style.color = '#6e5c72';
      statusEl.textContent = 'Ingresa los 12 dígitos de la tarjeta para validar su saldo.';
      return;
    }

    const cards = safeParse(localStorage.getItem(STORAGE_KEYS.giftCards), state.giftCards);
    const card = cards.find((c) => String(c.code || '').replace(/\D/g, '') === digits);
    const depositAmt = roundMoney(Number((depositEl && depositEl.value) || 0));
    if (!card || card.status !== 'active') {
      statusEl.style.color = '#b91c1c';
      statusEl.textContent = 'Tarjeta no encontrada o inactiva.';
      return;
    }
    const bal = roundMoney(card.balance || 0);
    if (bal < depositAmt) {
      statusEl.style.color = '#b91c1c';
      statusEl.textContent = `Saldo insuficiente (${formatMoney(bal)}) para anticipo de ${formatMoney(depositAmt)}.`;
      return;
    }
    statusEl.style.color = '#15803d';
    statusEl.textContent = `Tarjeta válida (${card.holderName || 'Cliente'}) · Saldo disponible: ${formatMoney(bal)}`;
  }

  function updateNewEventSummary() {
    const srv = getSelectedServiceRecord();
    const totalSale = srv ? roundMoney(srv.salePrice || 0) : 0;
    const depositEl = document.getElementById('evt-deposit');
    const rawDep = Number((depositEl && depositEl.value) || 0);
    const deposit = Number.isFinite(rawDep) && rawDep > 0 ? roundMoney(rawDep) : 0;
    const remaining = Math.max(0, roundMoney(totalSale - deposit));

    const totalDisp = document.getElementById('evt-total-display');
    const depDisp = document.getElementById('evt-deposit-display');
    const remDisp = document.getElementById('evt-remaining-display');
    if (totalDisp) totalDisp.textContent = formatMoney(totalSale);
    if (depDisp) depDisp.textContent = formatMoney(deposit);
    if (remDisp) remDisp.textContent = formatMoney(remaining);
  }

  function renderNewEventServiceList() {
    const listEl = document.getElementById('evt-service-list');
    const triggerLbl = document.getElementById('evt-service-trigger-label');
    const searchEl = document.getElementById('evt-service-search');
    const idEl = document.getElementById('evt-service-id');
    if (!listEl) return;

    const selectedSrv = getSelectedServiceRecord();
    if (triggerLbl) {
      triggerLbl.textContent = selectedSrv
        ? `${selectedSrv.name} (${getStationNameById(selectedSrv.stationId)}) — ${formatMoney(selectedSrv.salePrice)}`
        : 'Selecciona un servicio de la lista...';
    }
    if (idEl && selectedSrv) {
      idEl.value = String(selectedSrv.id);
    }

    const activeServices = (Array.isArray(state.services) ? state.services : []).filter(
      (s) => s && s.active !== false
    );
    if (activeServices.length === 0) {
      listEl.innerHTML = '<div style="padding:12px; text-align:center; font-size:12.5px; color:var(--cal-muted);">No hay servicios registrados en el catálogo (tb_pv_services).</div>';
      updateNewEventSummary();
      return;
    }

    const q = String((searchEl && searchEl.value) || '').trim().toLowerCase();
    const filtered = activeServices
      .filter((srv) => {
        if (!q) return true;
        const stName = getStationNameById(srv.stationId).toLowerCase();
        return String(srv.name || '').toLowerCase().includes(q) || stName.includes(q);
      })
      .sort((a, b) => {
        const stA = getStationNameById(a.stationId);
        const stB = getStationNameById(b.stationId);
        const stCmp = String(stA || '').localeCompare(String(stB || ''), 'es', { sensitivity: 'base', numeric: true });
        if (stCmp !== 0) return stCmp;
        return String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base', numeric: true });
      });

    if (filtered.length === 0) {
      listEl.innerHTML = '<div style="padding:12px; text-align:center; font-size:12.5px; color:var(--cal-muted);">Sin coincidencias para esa búsqueda.</div>';
      updateNewEventSummary();
      return;
    }

    const selectedId = selectedSrv ? String(selectedSrv.id) : '';
    listEl.innerHTML = filtered.map((srv) => {
      const stName = getStationNameById(srv.stationId);
      const isSel = String(srv.id) === selectedId;
      return `
        <button type="button" class="cal-service-option${isSel ? ' is-selected' : ''}" data-pick-service-id="${escapeHtml(srv.id)}" role="option" aria-selected="${isSel ? 'true' : 'false'}">
          <div class="cal-service-option-info">
            <strong>${escapeHtml(srv.name)}</strong>
            <span>${escapeHtml(stName)}</span>
          </div>
          <span class="cal-service-option-price tabular">${escapeHtml(formatMoney(srv.salePrice))}</span>
        </button>
      `;
    }).join('');

    updateNewEventSummary();
  }

  function toggleServiceDropdown(forceOpen) {
    const dropdown = document.getElementById('evt-service-dropdown');
    const trigger = document.getElementById('evt-service-trigger');
    const searchEl = document.getElementById('evt-service-search');
    if (!dropdown || !trigger) return;

    const nextOpen = typeof forceOpen === 'boolean'
      ? forceOpen
      : !dropdown.classList.contains('open');
    dropdown.classList.toggle('open', nextOpen);
    trigger.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    if (nextOpen) {
      renderNewEventServiceList();
      if (searchEl && typeof searchEl.focus === 'function') {
        setTimeout(() => searchEl.focus(), 20);
      }
    }
  }

  function selectNewEventService(serviceId) {
    const idStr = String(serviceId || '').trim();
    state.selectedServiceId = idStr;
    const idEl = document.getElementById('evt-service-id');
    if (idEl) idEl.value = idStr;
    renderNewEventServiceList();
    toggleServiceDropdown(false);
    updateNewEventSummary();
  }

  function openNewEventModal() {
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v;
    };
    state.selectedServiceId = '';
    setVal('evt-service-id', '');
    setVal('evt-service-search', '');
    setVal('evt-client', '');
    setVal('evt-phone', '');
    setVal('evt-date', state.selectedDateKey || getLocalDateKey());
    setVal('evt-time', '10:00');
    const timeLbl = document.getElementById('evt-time-12h');
    if (timeLbl) timeLbl.textContent = '10:00 AM';
    setVal('evt-deposit', '');
    setVal('evt-deposit-method', 'Efectivo');
    setVal('evt-giftcard-code', '');
    setVal('evt-notes', '');

    toggleServiceDropdown(false);
    renderNewEventServiceList();
    syncNewEventGiftCardBox();
    updateNewEventSummary();

    const modal = document.getElementById('modal-new-event');
    if (modal) modal.classList.add('open');
  }

  async function saveNewEventSubmit(e) {
    e.preventDefault();
    const clientEl = document.getElementById('evt-client');
    const phoneEl = document.getElementById('evt-phone');
    const dateEl = document.getElementById('evt-date');
    const timeEl = document.getElementById('evt-time');
    const depositEl = document.getElementById('evt-deposit');
    const methodEl = document.getElementById('evt-deposit-method');
    const notesEl = document.getElementById('evt-notes');

    const client = clientEl ? clientEl.value.trim() : '';
    const rawPhone = phoneEl ? phoneEl.value.trim() : '';
    const normalizedPhone = normalizeWhatsappNumber(rawPhone);
    const service = getSelectedServiceRecord();
    const date = dateEl ? dateEl.value : '';
    const time = (timeEl && timeEl.value) || '10:00';
    const depositVal = roundMoney(Number((depositEl && depositEl.value) || 0));
    const depositMethod = (methodEl && methodEl.value) || 'Efectivo';
    const notes = notesEl ? notesEl.value.trim() : '';

    if (!client) {
      showToast('Ingresa el nombre de la clienta.');
      if (clientEl && typeof clientEl.focus === 'function') clientEl.focus();
      return;
    }
    if (!normalizedPhone) {
      showToast('Ingresa un número telefónico válido (mínimo 10 dígitos).');
      if (phoneEl && typeof phoneEl.focus === 'function') phoneEl.focus();
      return;
    }
    if (!service) {
      showToast('Selecciona un servicio de la lista de servicios.');
      toggleServiceDropdown(true);
      return;
    }
    if (!date || !time) {
      showToast('Indica la fecha y hora de la agenda.');
      return;
    }
    if (!Number.isFinite(depositVal) || depositVal < 50) {
      showToast('El anticipo mínimo recibido debe ser de $50.00.');
      if (depositEl && typeof depositEl.focus === 'function') depositEl.focus();
      return;
    }

    const totalSale = roundMoney(Number(service.salePrice || 0));
    const totalSalon = roundMoney(service.salonPrice != null ? Number(service.salonPrice) : totalSale);
    if (totalSale > 0 && depositVal > totalSale) {
      showToast('El anticipo no puede ser mayor al total del servicio.');
      if (depositEl && typeof depositEl.focus === 'function') depositEl.focus();
      return;
    }

    let giftCardCodeUsed = null;
    if (depositMethod === 'Tarjeta Digital de Regalo') {
      const gcInput = document.getElementById('evt-giftcard-code');
      const digits = String((gcInput && gcInput.value) || '').replace(/\D/g, '').slice(0, 12);
      const cards = safeParse(localStorage.getItem(STORAGE_KEYS.giftCards), state.giftCards);
      const cardIdx = cards.findIndex((c) => String(c.code || '').replace(/\D/g, '') === digits);
      if (cardIdx === -1 || cards[cardIdx].status !== 'active') {
        showToast('Tarjeta Digital de Regalo no encontrada o inactiva.');
        return;
      }
      if (roundMoney(cards[cardIdx].balance || 0) < depositVal) {
        showToast(`Saldo insuficiente en la Tarjeta Digital (${formatMoney(cards[cardIdx].balance || 0)}).`);
        return;
      }

      const nowIsoGc = new Date().toISOString();
      const updatedCard = {
        ...cards[cardIdx],
        balance: roundMoney(Number(cards[cardIdx].balance || 0) - depositVal),
        updatedAt: nowIsoGc,
        transactions: [
          ...(Array.isArray(cards[cardIdx].transactions) ? cards[cardIdx].transactions : []),
          {
            id: `gctx_${Date.now().toString(36)}`,
            type: 'redemption',
            amount: depositVal,
            balanceAfter: roundMoney(Number(cards[cardIdx].balance || 0) - depositVal),
            reference: `Anticipo Agenda · ${client}`,
            date: nowIsoGc,
          },
        ],
      };
      cards[cardIdx] = updatedCard;
      state.giftCards = cards;
      saveCollectionLocal(STORAGE_KEYS.giftCards, cards);
      await pushDocToFirestore(STORAGE_KEYS.giftCards, updatedCard, cardIdx);
      giftCardCodeUsed = updatedCard.code;
    }

    const now = new Date();
    const todayKey = getLocalDateKey(now);
    const maxFolio = (Array.isArray(state.apartados) ? state.apartados : []).reduce(
      (mx, a) => Math.max(mx, Number((a && a.folio) || 0)),
      0
    );
    const folio = Math.max(1, Number(state.nextApartadoFolio) || 1, maxFolio + 1);
    const stationName = getStationNameById(service.stationId);

    const newApartado = {
      id: `apt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      folio,
      createdAt: now.toISOString(),
      createdDateKey: todayKey,
      client,
      phone: rawPhone,
      items: [
        {
          uid: `aptitem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          serviceId: service.id,
          name: service.name,
          stationId: service.stationId || '',
          stationName,
          originalSalePrice: totalSale,
          originalSalonPrice: totalSalon,
          salePrice: totalSale,
          salonPrice: totalSalon,
          priceModified: false,
          discountReason: '',
          date,
          time,
        },
      ],
      totalSale,
      totalSalon,
      deposit: depositVal,
      paidTotal: depositVal,
      remaining: Math.max(0, roundMoney(totalSale - depositVal)),
      payments: [
        {
          amount: depositVal,
          method: depositMethod,
          dateKey: todayKey,
          timestamp: now.toISOString(),
          giftCardCode: giftCardCodeUsed,
        },
      ],
      arrived: false,
      status: 'scheduled',
      saleFolio: null,
      completedAt: null,
      source: 'calendario',
      rescheduleNote: notes || '',
    };

    state.apartados.unshift(newApartado);
    state.nextApartadoFolio = folio + 1;
    saveCollectionLocal(STORAGE_KEYS.apartados, state.apartados);
    try {
      localStorage.setItem(STORAGE_KEYS.nextApartadoFolio, String(state.nextApartadoFolio));
    } catch {
      // Ignore storage errors
    }
    await pushDocToFirestore(STORAGE_KEYS.apartados, newApartado, 0);
    await pushScalarToFirestore(STORAGE_KEYS.nextApartadoFolio, state.nextApartadoFolio);

    state.selectedDateKey = date;
    const dObj = new Date(`${date}T12:00:00`);
    if (!Number.isNaN(dObj.getTime())) {
      state.viewMonthDate = new Date(dObj.getFullYear(), dObj.getMonth(), 1);
    }

    const modal = document.getElementById('modal-new-event');
    if (modal) modal.classList.remove('open');
    renderAll();
    showToast(`Apartado APT-${String(folio).padStart(4, '0')} agendado · Anticipo ${formatMoney(depositVal)} (${depositMethod}).`);
  }

  function bindEvents() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      syncDeviceUi();
    });

    window.addEventListener('resize', syncDeviceUi);

    const onEl = (id, ev, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener(ev, fn);
    };

    onEl('btn-install-pwa', 'click', () => handleInstallAction(''));
    onEl('btn-banner-install-android', 'click', () => handleInstallAction('android'));
    onEl('btn-banner-install-ios', 'click', () => handleInstallAction('ios'));
    onEl('btn-mob-install', 'click', () => handleInstallAction(''));
    onEl('btn-modal-trigger-prompt', 'click', () => handleInstallAction('android'));
    onEl('btn-install-modal-close', 'click', () => {
      const m = document.getElementById('modal-install-pwa');
      if (m) m.classList.remove('open');
    });

    onEl('btn-banner-dismiss', 'click', () => {
      sessionStorage.setItem('tb_cal_install_dismissed', '1');
      const b = document.getElementById('cal-install-banner');
      if (b) b.hidden = true;
    });

    // Month / Week navigation
    onEl('btn-prev-month', 'click', () => {
      state.viewMonthDate = new Date(state.viewMonthDate.getFullYear(), state.viewMonthDate.getMonth() - 1, 1);
      renderAll();
    });
    onEl('btn-next-month', 'click', () => {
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
    onEl('btn-month-today', 'click', jumpToday);
    onEl('btn-mob-today', 'click', jumpToday);

    const shiftSelectedDays = (delta) => {
      const d = new Date(`${state.selectedDateKey}T12:00:00`);
      d.setDate(d.getDate() + delta);
      state.selectedDateKey = getLocalDateKey(d);
      state.viewMonthDate = new Date(d.getFullYear(), d.getMonth(), 1);
      renderAll();
    };
    onEl('btn-mob-prev-week', 'click', () => shiftSelectedDays(-7));
    onEl('btn-mob-next-week', 'click', () => shiftSelectedDays(7));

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
    onEl('cal-month-grid', 'click', handleDatePick);
    onEl('cal-week-strip', 'click', handleDatePick);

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

    onEl('cal-search-input', 'input', (e) => {
      state.searchQuery = e.target.value;
      renderAll();
    });
    onEl('cal-type-filter', 'change', (e) => {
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

    // Agenda list actions (Marcar Entrada, Imagen Ref QR, Reschedule, Cancel, Toggle event complete, Delete direct event)
    onEl('cal-agenda-list', 'click', async (e) => {
      const shareAptBtn = e.target.closest('[data-share-apt-uid]');
      if (shareAptBtn) {
        openShareApartadoModal(shareAptBtn.dataset.shareAptUid);
        return;
      }

      const refBtn = e.target.closest('[data-ref-qr-uid]');
      if (refBtn) {
        openRefImageModal(refBtn.dataset.refQrUid);
        return;
      }

      const arrivalBtn = e.target.closest('[data-mark-arrival-uid]');
      if (arrivalBtn) {
        openMarkArrivalModal(arrivalBtn.dataset.markArrivalUid);
        return;
      }

      const reschBtn = e.target.closest('[data-reschedule-uid]');
      if (reschBtn) {
        openRescheduleModal(reschBtn.dataset.rescheduleUid);
        return;
      }

      const cancelBtn = e.target.closest('[data-cancel-uid]');
      if (cancelBtn) {
        openCancelCitaModal(cancelBtn.dataset.cancelUid);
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
    onEl('resched-time', 'input', (e) => {
      const lbl = document.getElementById('resched-time-12h');
      if (lbl) lbl.textContent = formatTime12hStr(e.target.value);
    });
    onEl('form-reschedule', 'submit', saveRescheduleSubmit);
    ['btn-resched-close', 'btn-resched-cancel', 'btn-resched-done'].forEach((id) => {
      onEl(id, 'click', () => {
        const m = document.getElementById('modal-reschedule');
        if (m) m.classList.remove('open');
      });
    });

    // Modals: Cancel Cita
    onEl('btn-cancel-cita-confirm', 'click', confirmCancelCita);
    ['btn-cancel-cita-close', 'btn-cancel-cita-keep'].forEach((id) => {
      onEl(id, 'click', () => {
        const m = document.getElementById('modal-cancel-cita');
        if (m) m.classList.remove('open');
      });
    });

    // Modals: Marcar Entrada en Recepción
    onEl('btn-arrival-confirm', 'click', confirmMarkArrival);
    onEl('btn-arrival-reschedule', 'click', () => {
      const entry = state.activeArrivalEntry;
      const evResult = state.activeArrivalEval;
      const m = document.getElementById('modal-mark-arrival');
      if (m) m.classList.remove('open');
      if (entry) {
        openRescheduleModal(entry.uid, {
          fromLateOver15: true,
          delayMinutes: evResult ? evResult.delayMinutes : 16,
          nowDate: evResult ? evResult.nowDate : new Date(),
        });
      }
    });
    ['btn-arrival-close', 'btn-arrival-cancel'].forEach((id) => {
      onEl(id, 'click', () => {
        const m = document.getElementById('modal-mark-arrival');
        if (m) m.classList.remove('open');
      });
    });

    // Modals: Agendar Cita (Sistema Apartados y Citas)
    ['btn-top-new-event', 'btn-mob-new-event'].forEach((id) => {
      onEl(id, 'click', openNewEventModal);
    });
    onEl('evt-time', 'input', (e) => {
      const lbl = document.getElementById('evt-time-12h');
      if (lbl) lbl.textContent = formatTime12hStr(e.target.value);
    });
    onEl('evt-service-trigger', 'click', () => {
      toggleServiceDropdown();
    });
    onEl('evt-service-search', 'input', () => {
      renderNewEventServiceList();
    });
    onEl('evt-service-list', 'click', (e) => {
      const btn = e && e.target && typeof e.target.closest === 'function'
        ? e.target.closest('[data-pick-service-id]')
        : null;
      if (btn && btn.dataset) {
        selectNewEventService(btn.dataset.pickServiceId);
      }
    });
    onEl('evt-deposit', 'input', () => {
      updateNewEventSummary();
      syncNewEventGiftCardBox();
    });
    onEl('evt-deposit-method', 'change', syncNewEventGiftCardBox);
    onEl('evt-giftcard-code', 'input', syncNewEventGiftCardBox);
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('click', (e) => {
        const dropdown = document.getElementById('evt-service-dropdown');
        if (!dropdown || !dropdown.classList.contains('open')) return;
        const inPicker = e && e.target && typeof e.target.closest === 'function'
          ? e.target.closest('#evt-service-picker')
          : null;
        if (!inPicker) {
          toggleServiceDropdown(false);
        }
      });
    }
    onEl('form-new-event', 'submit', saveNewEventSubmit);
    ['btn-new-evt-close', 'btn-new-evt-cancel'].forEach((id) => {
      onEl(id, 'click', () => {
        const m = document.getElementById('modal-new-event');
        if (m) m.classList.remove('open');
      });
    });

    syncScopeButtons();
    const typeFilterEl = document.getElementById('cal-type-filter');
    if (typeFilterEl) {
      typeFilterEl.value = state.typeFilter;
    }

    const reloadAllViews = () => {
      loadLocalAll();
      populateStationSelects();
      renderNewEventServiceList();
      renderAll();
    };

    // Sync cross-tab & same-window firebase-sync updates in real time
    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key || Object.values(STORAGE_KEYS).includes(ev.key)) {
        reloadAllViews();
      }
    });
    window.addEventListener('tb:firebase-sync', (ev) => {
      const k = ev && ev.detail && ev.detail.key;
      if (!k || Object.values(STORAGE_KEYS).includes(k)) {
        reloadAllViews();
      }
    });
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('tb_kubo_live');
        bc.onmessage = (msg) => {
          const k = msg && msg.data && msg.data.key;
          if (!k || Object.values(STORAGE_KEYS).includes(k)) {
            if (typeof window.__TB_FORCE_CAL_REFRESH === 'function') {
              window.__TB_FORCE_CAL_REFRESH();
            } else {
              reloadAllViews();
            }
          }
        };
      } catch { /* ignore BroadcastChannel restrictions */ }
    }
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
    if (!window.__TB_CAL_EMBEDDED) {
      syncDeviceUi();
      registerPwaServiceWorker();
      window.addEventListener('appinstalled', () => {
        state.deferredInstallPrompt = null;
        syncDeviceUi();
      });
      if (typeof window.matchMedia === 'function') {
        try {
          const mq = window.matchMedia('(display-mode: standalone)');
          if (mq && typeof mq.addEventListener === 'function') {
            mq.addEventListener('change', syncDeviceUi);
          }
        } catch { /* ignore */ }
      }
    }
    bindEvents();
    renderAll();
    if (!window.__TB_CAL_EMBEDDED) {
      initFirestoreLiveSync();
    } else if (typeof window.TBFirebaseSync !== 'undefined') {
      // Reload embedded view when remote Firebase sync finishes
      window.addEventListener('storage', () => {
        loadLocalAll();
        populateStationSelects();
        renderAll();
      });
    }
    window.TBCalendario = {
      PENALTY_POLICY_START_DATE,
      isPenaltyPolicyActive,
      isStandalonePwa,
      evaluateArrivalPenalty,
      evaluateReschedulePenalty,
      openMarkArrivalModal,
      openRescheduleModal,
      openRefImageModal,
      buildReferenceUploadUrl,
      reload: () => {
        loadLocalAll();
        renderAll();
      },
    };
  }

  init();
})();
