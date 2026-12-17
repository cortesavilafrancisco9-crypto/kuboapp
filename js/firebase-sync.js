(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  // Todas las colecciones compartidas de Plataforma Kubo
  const ARRAY_COLLECTIONS = [
    'tb_users',
    'tb_security_policies',
    'tb_pv_stations',
    'tb_pv_services',
    'tb_pv_sales',
    'tb_pv_apartados',
    'tb_pv_coupons',
    'tb_pv_cash_history',
    'tb_cash_deposits',
    'tb_cash_audits',
    'tb_salon_entregas',
    'tb_checador_logs',
    'tb_aca_courses',
    'tb_aca_leads',
    'tb_aca_students',
    'tb_public_recognitions',
    'tb_egresos',
    'tb_retoques',
    'tb_calendar_events',
    'tb_apartados_weekly_transfers',
    'tb_gift_cards',
    'tb_prod_items',
    'tb_prod_sales',
    'tb_prod_expenses',
    'tb_prod_cash_moves',
    'tb_prod_stock_moves',
    'tb_prod_cash_history',
    'tb_quotes',
  ];

  const SCALAR_KEYS = [
    'tb_pv_next_folio',
    'tb_pv_next_apartado_folio',
    'tb_pv_cash_register',
    'tb_cash_ledger',
    'tb_aca_next_matricula',
    'tb_prod_next_folio',
    'tb_prod_cash_register',
    'tb_quote_next_folio',
  ];

  const ALL_SYNCED_KEYS = new Set([...ARRAY_COLLECTIONS, ...SCALAR_KEYS]);
  const clientInstanceId = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const CLOSED_TOMBSTONE_KEY = 'tb_closed_register_ids';
  const DEVICE_ID_KEY = 'tb_device_id';

  const nativeSetItem = Storage.prototype.setItem;
  const nativeRemoveItem = Storage.prototype.removeItem;

  let isApplyingRemote = false;
  let db = null;
  let firebaseReady = false;
  const pendingWrites = new Map();
  let flushTimer = null;
  let activeFlushPromise = null;

  function getClosedTombstones() {
    const arr = safeJsonParse(localStorage.getItem(CLOSED_TOMBSTONE_KEY), []);
    return Array.isArray(arr) ? arr : [];
  }

  function addClosedTombstone(shiftId) {
    if (!shiftId) return;
    const list = getClosedTombstones();
    if (!list.includes(String(shiftId))) {
      const next = [String(shiftId), ...list].slice(0, 60);
      nativeSetItem.call(window.localStorage, CLOSED_TOMBSTONE_KEY, JSON.stringify(next));
    }
  }

  function isStaleClosedRegister(key, rawValue) {
    if (key !== 'tb_pv_cash_register' && key !== 'tb_prod_cash_register') return false;
    if (!rawValue) return false;
    const reg = typeof rawValue === 'string' ? safeJsonParse(rawValue, null) : rawValue;
    if (!reg || typeof reg !== 'object') return false;
    if (reg.closedAt) return true;
    const regId = reg.id ? String(reg.id) : '';
    if (!regId) return false;
    if (getClosedTombstones().includes(regId)) return true;

    const historyKey = key === 'tb_pv_cash_register' ? 'tb_pv_cash_history' : 'tb_prod_cash_history';
    const hist = safeJsonParse(localStorage.getItem(historyKey), []);
    if (Array.isArray(hist) && hist.some((h) => h && String(h.id) === regId)) {
      addClosedTombstone(regId);
      return true;
    }
    return false;
  }

  function isStaleCashLedger(key, remoteCandidate) {
    if (key !== 'tb_cash_ledger' || !remoteCandidate) return false;
    const remoteLedger = typeof remoteCandidate === 'string' ? safeJsonParse(remoteCandidate, null) : remoteCandidate;
    const hist = safeJsonParse(localStorage.getItem('tb_pv_cash_history'), []);
    if (!Array.isArray(hist) || hist.length === 0) return false;
    const newest = hist
      .filter((h) => h && h.closedAt)
      .slice()
      .sort((a, b) => new Date(b.closedAt || 0).getTime() - new Date(a.closedAt || 0).getTime())[0];
    if (!newest || !newest.id) return false;
    if (!remoteLedger || String(remoteLedger.lastClosedShiftId || '') !== String(newest.id)) {
      return true;
    }
    return false;
  }

  function hasValidConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    return Boolean(
      String(cfg.apiKey || '').trim() &&
        String(cfg.projectId || '').trim() &&
        String(cfg.appId || '').trim()
    );
  }

  function safeJsonParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function emitSyncUpdate(key) {
    try {
      window.dispatchEvent(new CustomEvent('tb:firebase-sync', { detail: { key } }));
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }));
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('tb_kubo_live');
        bc.postMessage({ type: 'sync', key });
        bc.close();
      }
    } catch {
      // Ignore event dispatch fallback errors
    }
  }

  function sanitizeForFirestore(val) {
    if (val === undefined) return null;
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      return val.map((item) => sanitizeForFirestore(item));
    }
    const clean = {};
    Object.keys(val).forEach((k) => {
      if (val[k] !== undefined) {
        clean[k] = sanitizeForFirestore(val[k]);
      }
    });
    return clean;
  }

  function getItemDocId(item, fallbackIdx) {
    if (item && item.id) return String(item.id);
    if (item && item.code) return String(item.code);
    if (item && item.folio !== undefined) return `folio_${item.folio}`;
    return `item_${fallbackIdx}`;
  }

  async function commitOpsInChunks(ops) {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const slice = ops.slice(i, i + CHUNK_SIZE);
      const batch = db.batch();
      slice.forEach((op) => {
        if (op.type === 'set') {
          batch.set(op.ref, op.data);
        } else if (op.type === 'delete') {
          batch.delete(op.ref);
        }
      });
      await batch.commit();
    }
  }

  async function syncArrayKeyToFirestore(key, jsonRaw) {
    if (!db || !firebaseReady) return;
    const arr = safeJsonParse(jsonRaw, null);
    if (!Array.isArray(arr)) return;

    const colRef = db.collection('kubo_collections').doc(key).collection('items');
    const existingSnap = await colRef.get();
    const incomingIds = new Set();
    const ops = [];

    arr.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const docId = getItemDocId(item, idx);
      incomingIds.add(docId);
      ops.push({
        type: 'set',
        ref: colRef.doc(docId),
        data: {
          payload: sanitizeForFirestore(item),
          orderIndex: idx,
          updatedBy: clientInstanceId,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
      });
    });

    existingSnap.forEach((doc) => {
      if (!incomingIds.has(doc.id)) {
        ops.push({ type: 'delete', ref: doc.ref });
      }
    });

    if (ops.length > 0) {
      await commitOpsInChunks(ops);
    }
  }

  async function syncScalarKeyToFirestore(key, rawValue) {
    if (!db || !firebaseReady) return;
    const docRef = db.collection('kubo_meta').doc(key);
    if (rawValue === null || rawValue === undefined) {
      await docRef.set({
        value: null,
        cleared: true,
        updatedBy: clientInstanceId,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      return;
    }

    const parsed = safeJsonParse(rawValue, rawValue);
    await docRef.set({
      value: sanitizeForFirestore(parsed),
      raw: String(rawValue),
      cleared: false,
      updatedBy: clientInstanceId,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  }

  async function flushPendingWrites() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!firebaseReady || !db) return false;
    if (activeFlushPromise) {
      try {
        await activeFlushPromise;
      } catch {
        // Continue to drain any newly queued entries
      }
    }
    if (pendingWrites.size === 0) return true;

    activeFlushPromise = (async () => {
      while (pendingWrites.size > 0) {
        const entries = [...pendingWrites.entries()];
        pendingWrites.clear();
        for (const [key, rawValue] of entries) {
          try {
            if (ARRAY_COLLECTIONS.includes(key)) {
              await syncArrayKeyToFirestore(key, rawValue);
            } else if (SCALAR_KEYS.includes(key)) {
              await syncScalarKeyToFirestore(key, rawValue);
            }
          } catch (err) {
            console.warn('[Firebase Sync] Error al subir', key, err);
          }
        }
      }
    })();

    try {
      await activeFlushPromise;
    } finally {
      activeFlushPromise = null;
    }
    return true;
  }

  function scheduleFlush() {
    if (!firebaseReady || !db) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      flushPendingWrites();
    }, 140);
  }

  // Intercept localStorage writes cleanly while keeping synchronous behavior
  Storage.prototype.setItem = function patchedSetItem(key, value) {
    nativeSetItem.call(this, key, value);
    if (this === window.localStorage && !isApplyingRemote && ALL_SYNCED_KEYS.has(key)) {
      pendingWrites.set(key, String(value));
      scheduleFlush();
    }
  };

  Storage.prototype.removeItem = function patchedRemoveItem(key) {
    if (this === window.localStorage && (key === 'tb_pv_cash_register' || key === 'tb_prod_cash_register')) {
      const prev = safeJsonParse(localStorage.getItem(key), null);
      if (prev && prev.id) addClosedTombstone(prev.id);
    }
    nativeRemoveItem.call(this, key);
    if (this === window.localStorage && !isApplyingRemote && ALL_SYNCED_KEYS.has(key)) {
      pendingWrites.set(key, null);
      scheduleFlush();
    }
  };

  window.addEventListener('pagehide', () => {
    flushPendingWrites();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPendingWrites();
  });

  function mergeArrayRecords(localArr, cloudDocs) {
    const map = new Map();

    // Start with cloud records
    cloudDocs.forEach((entry) => {
      if (entry && entry.data && entry.data.payload) {
        const docId = entry.id;
        map.set(docId, { item: entry.data.payload, orderIndex: Number(entry.data.orderIndex ?? 999999) });
      }
    });

    const cloudEmpty = map.size === 0;
    // If cloud had 0 docs for this key, keep local data and push it up
    if (cloudEmpty && Array.isArray(localArr) && localArr.length > 0) {
      return { merged: localArr, shouldPushToCloud: true };
    }

    const sorted = [...map.values()]
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((x) => x.item);

    return { merged: sorted, shouldPushToCloud: false };
  }

  async function bootstrapAndListen() {
    const cfg = window.TB_FIREBASE_CONFIG;
    if (!hasValidConfig(cfg)) {
      return { connected: false, reason: 'missing_config' };
    }
    if (typeof firebase === 'undefined' || !firebase.firestore) {
      return { connected: false, reason: 'sdk_unavailable' };
    }

    try {
      if (!firebase.apps || firebase.apps.length === 0) {
        firebase.initializeApp(cfg);
      }
      db = firebase.firestore();
      firebaseReady = true;

      async function initArrayCollection(key) {
        const colRef = db.collection('kubo_collections').doc(key).collection('items');
        const snap = await colRef.get();
        const cloudDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
        const localArr = safeJsonParse(localStorage.getItem(key), []);
        const { merged, shouldPushToCloud } = mergeArrayRecords(localArr, cloudDocs);

        if (shouldPushToCloud) {
          await syncArrayKeyToFirestore(key, JSON.stringify(merged));
        } else if (cloudDocs.length > 0) {
          isApplyingRemote = true;
          try {
            nativeSetItem.call(window.localStorage, key, JSON.stringify(merged));
          } finally {
            isApplyingRemote = false;
          }
          emitSyncUpdate(key);
        }

        colRef.onSnapshot((liveSnap) => {
          const remoteChangedFromOther = liveSnap.docChanges().some((chg) => {
            const d = chg.doc.data();
            return !d || d.updatedBy !== clientInstanceId;
          });
          if (!remoteChangedFromOther) return;

          const docsList = liveSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
          const mergedList = docsList
            .sort((a, b) => Number(a.data.orderIndex ?? 999999) - Number(b.data.orderIndex ?? 999999))
            .map((d) => d.data.payload)
            .filter(Boolean);

          isApplyingRemote = true;
          try {
            nativeSetItem.call(window.localStorage, key, JSON.stringify(mergedList));
          } finally {
            isApplyingRemote = false;
          }
          emitSyncUpdate(key);
        });
      }

      async function initScalarKey(key) {
        const docRef = db.collection('kubo_meta').doc(key);
        const snap = await docRef.get();
        const localRaw = localStorage.getItem(key);

        if (!snap.exists && localRaw !== null) {
          await syncScalarKeyToFirestore(key, localRaw);
        } else if (snap.exists) {
          const data = snap.data();
          const remoteCandidate = data && !data.cleared
            ? (data.raw !== undefined ? data.raw : data.value)
            : null;
          if (remoteCandidate !== null && isStaleClosedRegister(key, remoteCandidate)) {
            // Remote cash register already closed in local history/tombstone: ensure cloud clears it
            isApplyingRemote = true;
            try {
              nativeRemoveItem.call(window.localStorage, key);
            } finally {
              isApplyingRemote = false;
            }
            await syncScalarKeyToFirestore(key, null);
          } else if (isStaleCashLedger(key, remoteCandidate)) {
            const reconciled = window.TBCashLedger && typeof window.TBCashLedger.reconcileCashLedger === 'function'
              ? window.TBCashLedger.reconcileCashLedger(true)
              : null;
            if (reconciled) {
              await syncScalarKeyToFirestore(key, JSON.stringify(reconciled));
            }
            emitSyncUpdate(key);
          } else {
            isApplyingRemote = true;
            try {
              if (data && data.cleared) {
                nativeRemoveItem.call(window.localStorage, key);
              } else if (data && data.raw !== undefined) {
                nativeSetItem.call(window.localStorage, key, String(data.raw));
              } else if (data && data.value !== undefined && data.value !== null) {
                const serialized = typeof data.value === 'object' ? JSON.stringify(data.value) : String(data.value);
                nativeSetItem.call(window.localStorage, key, serialized);
              }
            } finally {
              isApplyingRemote = false;
            }
            emitSyncUpdate(key);
          }
        }

        docRef.onSnapshot((liveDoc) => {
          if (!liveDoc.exists) return;
          const data = liveDoc.data();
          if (!data || data.updatedBy === clientInstanceId) return;

          const remoteCandidate = data && !data.cleared
            ? (data.raw !== undefined ? data.raw : data.value)
            : null;
          if (remoteCandidate !== null && isStaleClosedRegister(key, remoteCandidate)) {
            isApplyingRemote = true;
            try {
              nativeRemoveItem.call(window.localStorage, key);
            } finally {
              isApplyingRemote = false;
            }
            syncScalarKeyToFirestore(key, null).catch(() => {});
            return;
          }
          if (isStaleCashLedger(key, remoteCandidate)) {
            const reconciled = window.TBCashLedger && typeof window.TBCashLedger.reconcileCashLedger === 'function'
              ? window.TBCashLedger.reconcileCashLedger(true)
              : null;
            if (reconciled) {
              syncScalarKeyToFirestore(key, JSON.stringify(reconciled)).catch(() => {});
            }
            emitSyncUpdate(key);
            return;
          }

          isApplyingRemote = true;
          try {
            if (data.cleared) {
              nativeRemoveItem.call(window.localStorage, key);
            } else if (data.raw !== undefined) {
              nativeSetItem.call(window.localStorage, key, String(data.raw));
            } else if (data.value !== undefined && data.value !== null) {
              const serialized = typeof data.value === 'object' ? JSON.stringify(data.value) : String(data.value);
              nativeSetItem.call(window.localStorage, key, serialized);
            }
          } finally {
            isApplyingRemote = false;
          }
          emitSyncUpdate(key);
        });
      }

      async function applyRemoteWipeEpochIfPresent() {
        try {
          const resetRef = db.collection('kubo_meta').doc('tb_cloud_reset_epoch');
          if (!resetRef || typeof resetRef.get !== 'function') return;
          const snap = await resetRef.get();
          if (!snap || !snap.exists) return;
          const data = typeof snap.data === 'function' ? snap.data() : null;
          const remoteEpoch = data && data.epoch ? String(data.epoch) : '';
          if (!remoteEpoch) return;
          const localEpoch = String(localStorage.getItem('tb_cloud_reset_epoch') || '');
          if (localEpoch === remoteEpoch) return;

          const wipedKeys = Array.isArray(data.wipedKeys) ? data.wipedKeys : [];
          isApplyingRemote = true;
          try {
            wipedKeys.forEach((k) => {
              if (k) nativeRemoveItem.call(window.localStorage, String(k));
            });
            nativeRemoveItem.call(window.localStorage, CLOSED_TOMBSTONE_KEY);
            nativeSetItem.call(window.localStorage, 'tb_cloud_reset_epoch', remoteEpoch);
          } finally {
            isApplyingRemote = false;
          }
          wipedKeys.forEach((k) => {
            if (k) emitSyncUpdate(String(k));
          });
        } catch {
          // Ignore reset epoch check fallback errors
        }
      }

      await applyRemoteWipeEpochIfPresent();

      // Prioritize users & security policies, then array histories before scalar registers
      await Promise.all([
        initArrayCollection('tb_users'),
        initArrayCollection('tb_security_policies'),
      ]);
      const otherArrays = ARRAY_COLLECTIONS.filter((k) => k !== 'tb_users' && k !== 'tb_security_policies');
      await Promise.all(otherArrays.map((k) => initArrayCollection(k)));
      await Promise.all(SCALAR_KEYS.map((k) => initScalarKey(k)));

      return { connected: true };
    } catch (err) {
      console.warn('[Firebase Sync] No se pudo conectar a Firestore:', err);
      firebaseReady = false;
      return { connected: false, reason: err?.message || 'init_error' };
    }
  }

  async function fetchUserSecurityPolicy(username) {
    try {
      await Promise.race([
        readyPromise,
        new Promise((resolve) => setTimeout(resolve, 2400)),
      ]);
    } catch {
      // Continue with local cache fallback
    }

    const unameLower = String(username || '').trim().toLowerCase();
    let cloudPolicies = null;
    let cloudUsers = null;
    let fetchedFromCloud = false;

    if (firebaseReady && db) {
      try {
        const [polSnap, usrSnap] = await Promise.all([
          db.collection('kubo_collections').doc('tb_security_policies').collection('items').get(),
          db.collection('kubo_collections').doc('tb_users').collection('items').get(),
        ]);

        if (!polSnap.empty) {
          cloudPolicies = polSnap.docs
            .map((d) => d.data())
            .sort((a, b) => Number(a.orderIndex ?? 999999) - Number(b.orderIndex ?? 999999))
            .map((d) => d.payload)
            .filter(Boolean);
          isApplyingRemote = true;
          try {
            nativeSetItem.call(window.localStorage, 'tb_security_policies', JSON.stringify(cloudPolicies));
          } finally {
            isApplyingRemote = false;
          }
        }

        if (!usrSnap.empty) {
          cloudUsers = usrSnap.docs
            .map((d) => d.data())
            .sort((a, b) => Number(a.orderIndex ?? 999999) - Number(b.orderIndex ?? 999999))
            .map((d) => d.payload)
            .filter(Boolean);
          isApplyingRemote = true;
          try {
            nativeSetItem.call(window.localStorage, 'tb_users', JSON.stringify(cloudUsers));
          } finally {
            isApplyingRemote = false;
          }
        }
        fetchedFromCloud = true;
      } catch (err) {
        console.warn('[Firebase Sync] Error descargando política de seguridad:', err);
      }
    }

    const policies = cloudPolicies || safeJsonParse(localStorage.getItem('tb_security_policies'), []);
    const users = cloudUsers || safeJsonParse(localStorage.getItem('tb_users'), []);
    const polRec = Array.isArray(policies)
      ? policies.find((p) => String(p.username || '').toLowerCase() === unameLower)
      : null;
    const usrRec = Array.isArray(users)
      ? users.find((u) => String(u.username || '').toLowerCase() === unameLower)
      : null;

    return {
      username: (polRec && polRec.username) || (usrRec && usrRec.username) || username,
      role: (polRec && polRec.role) || (usrRec && usrRec.role) || 'Usuario',
      allowedSections:
        polRec && Array.isArray(polRec.allowedSections)
          ? [...polRec.allowedSections]
          : usrRec && Array.isArray(usrRec.allowedSections)
            ? [...usrRec.allowedSections]
            : null,
      fetchedFromCloud,
    };
  }

  async function pushAllLocalToCloud() {
    if (!firebaseReady || !db) return false;
    for (const key of ARRAY_COLLECTIONS) {
      const raw = localStorage.getItem(key);
      if (raw) await syncArrayKeyToFirestore(key, raw);
    }
    for (const key of SCALAR_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw !== null) await syncScalarKeyToFirestore(key, raw);
    }
    return true;
  }

  function getOrCreateDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_ID_KEY);
      if (!id) {
        id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        nativeSetItem.call(window.localStorage, DEVICE_ID_KEY, id);
      }
      return id;
    } catch {
      return clientInstanceId;
    }
  }

  function getDeviceLabel() {
    try {
      const plat = (navigator.platform || 'Equipo').trim();
      const ua = navigator.userAgent || '';
      const browser = ua.includes('Edg/') ? 'Edge' : ua.includes('Chrome/') ? 'Chrome' : ua.includes('Firefox/') ? 'Firefox' : ua.includes('Safari/') ? 'Safari' : 'Navegador';
      return `${plat} · ${browser}`;
    } catch {
      return 'Equipo Kubo';
    }
  }

  function ensureFirestoreInstance() {
    if (firebaseReady && db) return true;
    const cfg = window.TB_FIREBASE_CONFIG;
    if (!hasValidConfig(cfg)) return false;
    if (typeof firebase === 'undefined' || !firebase.firestore) return false;
    try {
      if (!firebase.apps || firebase.apps.length === 0) {
        firebase.initializeApp(cfg);
      }
      db = firebase.firestore();
      firebaseReady = true;
      return true;
    } catch {
      return Boolean(firebaseReady && db);
    }
  }

  async function waitReadySoft(timeoutMs = 2800) {
    if (ensureFirestoreInstance()) return;
    try {
      await Promise.race([
        readyPromise,
        new Promise((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
    } catch {
      // Ignore ready wait timeout
    }
    ensureFirestoreInstance();
  }

  function getDeviceSessionsCol() {
    return db.collection('kubo_collections').doc('tb_device_sessions').collection('items');
  }

  function getPriceAuthCodesCol() {
    return db.collection('kubo_collections').doc('tb_price_auth_codes').collection('items');
  }

  function getPriceAuthNoticesCol() {
    return db.collection('kubo_collections').doc('tb_price_auth_notices').collection('items');
  }

  async function checkUserDeviceSessionAvailable(username, deviceId) {
    await waitReadySoft(4000);
    if (!firebaseReady || !db) return { ok: true, offline: true };
    const uname = String(username || '').trim().toLowerCase();
    if (!uname) return { ok: true };
    const myDev = deviceId || getOrCreateDeviceId();

    try {
      const docRef = getDeviceSessionsCol().doc(uname);
      let snap;
      try {
        snap = await docRef.get({ source: 'server' });
      } catch {
        snap = await docRef.get();
      }
      if (!snap.exists) return { ok: true };
      const d = snap.data() || {};
      const notExpired = Number(d.expiresAtMs || 0) > Date.now();
      const otherDevice = Boolean(d.deviceId && d.deviceId !== myDev);
      if (d.active === true && otherDevice && notExpired) {
        return {
          ok: false,
          canTakeover: true,
          holder: d,
          reason: `Este usuario ya inició sesión en otra computadora (${d.deviceLabel || 'otro equipo'}).`,
        };
      }
      return { ok: true };
    } catch (err) {
      console.warn('[Firebase Sync] Error verificando sesión única:', err);
      return { ok: true, error: true };
    }
  }

  async function claimUserDeviceSession({ username, name, role, deviceId, expiresAtMs, forceTakeover = false }) {
    await waitReadySoft(4000);
    const uname = String(username || '').trim().toLowerCase();
    if (!uname) return { ok: true };
    const myDev = deviceId || getOrCreateDeviceId();
    if (!firebaseReady || !db) return { ok: true, offline: true };

    const docRef = getDeviceSessionsCol().doc(uname);
    const buildClaimPayload = () => ({
      active: true,
      username: uname,
      displayName: name || username,
      role: role || 'Usuario',
      deviceId: myDev,
      deviceLabel: getDeviceLabel(),
      loginAt: new Date().toISOString(),
      expiresAtMs: Number(expiresAtMs) || (Date.now() + 12 * 3600 * 1000),
      lastHeartbeatAtMs: Date.now(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    const assertNotHeldElsewhere = (snap) => {
      if (forceTakeover) return;
      if (!snap || !snap.exists) return;
      const d = snap.data() || {};
      const notExpired = Number(d.expiresAtMs || 0) > Date.now();
      const otherDevice = Boolean(d.deviceId && d.deviceId !== myDev);
      if (d.active === true && otherDevice && notExpired) {
        const err = new Error('ALREADY_LOGGED_IN_ELSEWHERE');
        err.code = 'ALREADY_LOGGED_IN_ELSEWHERE';
        err.holder = d;
        throw err;
      }
    };

    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        assertNotHeldElsewhere(snap);
        tx.set(docRef, buildClaimPayload());
      });
      return { ok: true, deviceId: myDev, tookOver: Boolean(forceTakeover) };
    } catch (err) {
      if (err && err.code === 'ALREADY_LOGGED_IN_ELSEWHERE') {
        const d = err.holder || {};
        return {
          ok: false,
          canTakeover: true,
          holder: d,
          reason: `Este usuario ya inició sesión en otra computadora (${d.deviceLabel || 'otro equipo'}).`,
        };
      }
      console.warn('[Firebase Sync] Transacción de sesión única falló, aplicando verificación directa:', err);
      try {
        let snap;
        try {
          snap = await docRef.get({ source: 'server' });
        } catch {
          snap = await docRef.get();
        }
        assertNotHeldElsewhere(snap);
        await docRef.set(buildClaimPayload());
        return { ok: true, deviceId: myDev, tookOver: Boolean(forceTakeover) };
      } catch (fbErr) {
        if (fbErr && fbErr.code === 'ALREADY_LOGGED_IN_ELSEWHERE') {
          const d = fbErr.holder || {};
          return {
            ok: false,
            canTakeover: true,
            holder: d,
            reason: `Este usuario ya inició sesión en otra computadora (${d.deviceLabel || 'otro equipo'}).`,
          };
        }
        console.warn('[Firebase Sync] Error reclamando sesión única:', fbErr);
        return { ok: true, error: true };
      }
    }
  }

  async function releaseUserDeviceSession(username, deviceId, force = false) {
    ensureFirestoreInstance();
    if (!firebaseReady || !db) {
      await waitReadySoft(1500);
    }
    if (!firebaseReady || !db) return false;
    const uname = String(username || '').trim().toLowerCase();
    if (!uname) return false;
    const myDev = deviceId || getOrCreateDeviceId();

    try {
      const docRef = getDeviceSessionsCol().doc(uname);
      if (force) {
        await docRef.delete();
        return true;
      }
      const snap = await docRef.get();
      if (!snap.exists) return true;
      const d = snap.data() || {};
      if (!d.deviceId || d.deviceId === myDev) {
        await docRef.delete();
      }
      return true;
    } catch (err) {
      console.warn('[Firebase Sync] Error liberando sesión de dispositivo:', err);
      return false;
    }
  }

  function watchUserDeviceSession(username, deviceId, onDisplaced) {
    const uname = String(username || '').trim().toLowerCase();
    if (!uname || typeof onDisplaced !== 'function') return () => {};
    const myDev = deviceId || getOrCreateDeviceId();
    let unsub = null;
    let cancelled = false;
    let hadOwnDoc = false;

    waitReadySoft(4000).then(() => {
      if (cancelled || !firebaseReady || !db) return;
      const docRef = getDeviceSessionsCol().doc(uname);
      unsub = docRef.onSnapshot((snap) => {
        if (cancelled) return;
        if (!snap.exists) {
          if (hadOwnDoc) {
            onDisplaced({ deleted: true });
          }
          return;
        }
        const d = snap.data() || {};
        if (d.deviceId === myDev && d.active === true) {
          hadOwnDoc = true;
          return;
        }
        if (d.active === true && d.deviceId && d.deviceId !== myDev) {
          onDisplaced(d);
        }
      });
    });

    return () => {
      cancelled = true;
      if (typeof unsub === 'function') unsub();
    };
  }

  const PRICE_AUTH_TTL_MS = 5 * 60 * 1000; // 5 minutos

  function generateRandomPriceAuthCode() {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let out = '';
    for (let i = 0; i < 6; i += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  }

  async function requestPriceAuthCode({ requestedByUsername, requestedByName, targetLabel } = {}) {
    await waitReadySoft(4000);
    if (!firebaseReady || !db) {
      return {
        ok: false,
        error: 'No hay conexión con Firebase para generar la clave del servidor.',
      };
    }

    const nowMs = Date.now();
    const colRef = getPriceAuthCodesCol();
    const existingPending = [];
    try {
      const snap = await colRef.get();
      (snap.docs || []).forEach((doc) => {
        const d = doc.data() || {};
        if (Number(d.expiresAtMs || 0) <= nowMs) {
          doc.ref.delete().catch(() => {});
        } else if (d.code) {
          existingPending.push(String(d.code).toUpperCase());
        }
      });
    } catch {
      // Ignore cleanup query failures and continue generation
    }

    let code = generateRandomPriceAuthCode();
    let guard = 0;
    while (existingPending.includes(code) && guard < 15) {
      code = generateRandomPriceAuthCode();
      guard += 1;
    }

    const reqId = `pa_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const expiresAtMs = nowMs + PRICE_AUTH_TTL_MS;
    const payload = {
      id: reqId,
      code,
      status: 'pending',
      requestedByUsername: String(requestedByUsername || '').trim(),
      requestedByName: String(requestedByName || requestedByUsername || 'Trabajador').trim(),
      targetLabel: String(targetLabel || 'Modificación de precio').trim(),
      createdAt: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
      expiresAtMs,
    };

    try {
      await colRef.doc(reqId).set({
        ...payload,
        serverCreatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      return { ok: true, id: reqId, expiresAtMs, request: payload };
    } catch (err) {
      const errDetail = err && (err.code || err.message) ? ` (${err.code || err.message})` : '';
      console.warn('[Firebase Sync] Error creando clave de autorización de precio:', err);
      return { ok: false, error: `No se pudo guardar la clave en Firebase${errDetail}. Intenta nuevamente.` };
    }
  }

  async function cancelPriceAuthCode(requestId) {
    if (!requestId) return true;
    await waitReadySoft(2500);
    if (!firebaseReady || !db) return false;
    try {
      await getPriceAuthCodesCol().doc(String(requestId)).delete();
      return true;
    } catch {
      return false;
    }
  }

  async function approvePriceAuthRequest(requestId, approver = {}) {
    if (!requestId) return { ok: false, error: 'Solicitud inválida.' };
    await waitReadySoft(4000);
    if (!firebaseReady || !db) {
      return { ok: false, error: 'Sin conexión a Firebase para aprobar la solicitud.' };
    }
    const docRef = getPriceAuthCodesCol().doc(String(requestId));
    const nowMs = Date.now();
    const approverName = String(approver.name || approver.username || 'Administración').trim();
    const approverUsername = String(approver.username || '').trim();
    try {
      let snap;
      try {
        snap = await docRef.get({ source: 'server' });
      } catch {
        snap = await docRef.get();
      }
      if (!snap || !snap.exists) {
        return { ok: false, error: 'La solicitud ya fue cancelada o expiró.' };
      }
      const d = snap.data() || {};
      if (Number(d.expiresAtMs || 0) <= nowMs) {
        await docRef.delete().catch(() => {});
        return { ok: false, error: 'La solicitud caducó (vigencia de 5 minutos).' };
      }
      await docRef.set({
        ...d,
        status: 'approved',
        approvedByName: approverName,
        approvedByUsername: approverUsername,
        approvedAt: new Date(nowMs).toISOString(),
        approvedAtMs: nowMs,
      });
      return { ok: true, id: String(requestId), approvedByName: approverName };
    } catch (err) {
      const errDetail = err && (err.code || err.message) ? ` (${err.code || err.message})` : '';
      return { ok: false, error: `No se pudo aprobar la solicitud en Firebase${errDetail}.` };
    }
  }

  async function rejectPriceAuthRequest(requestId, approver = {}) {
    if (!requestId) return { ok: false };
    await waitReadySoft(4000);
    if (!firebaseReady || !db) return { ok: false, error: 'Sin conexión a Firebase.' };
    const docRef = getPriceAuthCodesCol().doc(String(requestId));
    const nowMs = Date.now();
    const rejectedByName = String(approver.name || approver.username || 'Administración').trim();
    try {
      const snap = await docRef.get();
      if (!snap || !snap.exists) return { ok: true };
      const d = snap.data() || {};
      await docRef.set({
        ...d,
        status: 'rejected',
        rejectedByName,
        rejectedAt: new Date(nowMs).toISOString(),
        rejectedAtMs: nowMs,
      });
      return { ok: true, id: String(requestId) };
    } catch {
      return { ok: false };
    }
  }

  function watchPriceAuthRequestStatus(requestId, onStatus) {
    if (!requestId || typeof onStatus !== 'function') return () => {};
    let cancelled = false;
    let settled = false;
    let unsub = null;
    let pollId = null;

    const handleSnap = (snap) => {
      if (cancelled || settled) return;
      if (!snap || !snap.exists) {
        settled = true;
        cleanup();
        onStatus({ status: 'cancelled' });
        return;
      }
      const d = snap.data() || {};
      const nowMs = Date.now();
      if (d.status === 'approved') {
        settled = true;
        cleanup();
        getPriceAuthCodesCol().doc(String(requestId)).delete().catch(() => {});
        onStatus({
          status: 'approved',
          approvedByName: d.approvedByName || d.approvedByUsername || 'Administración',
          approvedByUsername: d.approvedByUsername || '',
        });
        return;
      }
      if (d.status === 'rejected') {
        settled = true;
        cleanup();
        getPriceAuthCodesCol().doc(String(requestId)).delete().catch(() => {});
        onStatus({
          status: 'rejected',
          rejectedByName: d.rejectedByName || 'Administración',
        });
        return;
      }
      if (Number(d.expiresAtMs || 0) <= nowMs) {
        settled = true;
        cleanup();
        getPriceAuthCodesCol().doc(String(requestId)).delete().catch(() => {});
        onStatus({ status: 'expired' });
      }
    };

    const cleanup = () => {
      cancelled = true;
      if (typeof unsub === 'function') {
        try { unsub(); } catch { /* ignore */ }
        unsub = null;
      }
      if (pollId) {
        clearInterval(pollId);
        pollId = null;
      }
    };

    waitReadySoft(4000).then(() => {
      if (cancelled || settled || !firebaseReady || !db) return;
      const docRef = getPriceAuthCodesCol().doc(String(requestId));
      unsub = docRef.onSnapshot(handleSnap, () => {});
      pollId = setInterval(() => {
        if (cancelled || settled) return;
        const p = docRef.get({ source: 'server' });
        if (p && typeof p.then === 'function') {
          p.then(handleSnap).catch(() => docRef.get().then(handleSnap).catch(() => {}));
        }
      }, 1600);
    });

    return cleanup;
  }

  async function consumePriceAuthCode({ requestId, code } = {}) {
    await waitReadySoft(4000);
    if (!firebaseReady || !db) {
      return { ok: false, error: 'Sin conexión a Firebase para validar la clave.' };
    }
    const entered = String(code || '').trim().toUpperCase();
    if (!entered) {
      return { ok: false, error: 'Ingresa la clave de autorización.' };
    }

    const codesCol = getPriceAuthCodesCol();
    let targetId = requestId ? String(requestId) : '';

    if (!targetId) {
      try {
        const snap = await codesCol.get();
        const found = (snap.docs || []).find((doc) => {
          const d = doc.data() || {};
          return String(d.code || '').trim().toUpperCase() === entered;
        });
        if (found) targetId = found.id;
      } catch {
        // Fallback below
      }
    }

    if (!targetId) {
      return { ok: false, error: 'Clave inválida o ya expirada.' };
    }

    const codeDocRef = codesCol.doc(targetId);
    const noticeDocRef = getPriceAuthNoticesCol().doc(targetId);

    const evaluateSnapshotAndPayload = (snap) => {
      if (!snap || !snap.exists) {
        return { ok: false, reason: 'NOT_FOUND' };
      }
      const d = snap.data() || {};
      const nowMs = Date.now();
      if (Number(d.expiresAtMs || 0) <= nowMs) {
        return { ok: false, reason: 'EXPIRED' };
      }
      if (String(d.code || '').trim().toUpperCase() !== entered) {
        return { ok: false, reason: 'INVALID_CODE' };
      }
      return {
        ok: true,
        noticePayload: {
          id: targetId,
          status: 'used',
          requestedByUsername: d.requestedByUsername || '',
          requestedByName: d.requestedByName || 'Trabajador',
          targetLabel: d.targetLabel || 'Modificación de precio',
          usedAt: new Date(nowMs).toISOString(),
          usedAtMs: nowMs,
        },
      };
    };

    const formatOutcome = async (outcome) => {
      if (outcome.ok) {
        return { ok: true, id: targetId };
      }
      if (outcome.reason === 'EXPIRED') {
        await codeDocRef.delete().catch(() => {});
        return {
          ok: false,
          expired: true,
          error: 'La clave caducó (vigencia de 5 minutos). Solicita una nueva clave.',
        };
      }
      if (outcome.reason === 'INVALID_CODE') {
        return { ok: false, error: 'Clave incorrecta. Verifica con tu Gerente o Administrador.' };
      }
      return { ok: false, error: 'La clave ya fue utilizada o cancelada.' };
    };

    try {
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(codeDocRef);
        const res = evaluateSnapshotAndPayload(snap);
        if (!res.ok) return res;

        // Eliminar la clave de Firebase inmediatamente al validarse y notificar uso correcto
        tx.delete(codeDocRef);
        tx.set(noticeDocRef, res.noticePayload);
        return { ok: true, id: targetId };
      });
      return await formatOutcome(outcome);
    } catch (txErr) {
      console.warn('[Firebase Sync] Transacción de clave falló, aplicando verificación directa:', txErr);
      try {
        let snap;
        try {
          snap = await codeDocRef.get({ source: 'server' });
        } catch {
          snap = await codeDocRef.get();
        }
        const res = evaluateSnapshotAndPayload(snap);
        if (!res.ok) {
          return await formatOutcome(res);
        }
        await codeDocRef.delete();
        await noticeDocRef.set(res.noticePayload);
        return { ok: true, id: targetId };
      } catch (err) {
        const errDetail = err && (err.code || err.message) ? ` (${err.code || err.message})` : '';
        console.warn('[Firebase Sync] Error validando clave de precio:', err);
        return { ok: false, error: `Error al verificar la clave en Firebase${errDetail}.` };
      }
    }
  }

  function watchPriceAuthRequests(onUpdate) {
    if (typeof onUpdate !== 'function') return () => {};
    let cancelled = false;
    let unsubCodes = null;
    let unsubNotices = null;
    let currentCodes = [];
    let currentNotices = [];

    const emit = () => {
      if (cancelled) return;
      const nowMs = Date.now();
      const activeCodes = currentCodes
        .filter((c) => c && (c.status === 'pending' || !c.status) && Number(c.expiresAtMs || 0) > nowMs)
        .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
      const notices = currentNotices
        .filter((n) => n && n.status === 'used')
        .sort((a, b) => Number(b.usedAtMs || 0) - Number(a.usedAtMs || 0));
      onUpdate({ pendingCodes: activeCodes, usedNotices: notices });
    };

    waitReadySoft(4000).then(() => {
      if (cancelled || !firebaseReady || !db) return;

      unsubCodes = getPriceAuthCodesCol().onSnapshot((snap) => {
        if (cancelled) return;
        const nowMs = Date.now();
        const next = [];
        (snap.docs || []).forEach((doc) => {
          const d = doc.data() || {};
          if (Number(d.expiresAtMs || 0) <= nowMs) {
            doc.ref.delete().catch(() => {});
          } else {
            next.push({ ...d, id: d.id || doc.id });
          }
        });
        currentCodes = next;
        emit();
      });

      unsubNotices = getPriceAuthNoticesCol().onSnapshot((snap) => {
        if (cancelled) return;
        currentNotices = (snap.docs || []).map((doc) => ({ ...(doc.data() || {}), id: (doc.data() && doc.data().id) || doc.id }));
        emit();
      });
    });

    return () => {
      cancelled = true;
      if (typeof unsubCodes === 'function') unsubCodes();
      if (typeof unsubNotices === 'function') unsubNotices();
    };
  }

  async function acknowledgePriceAuthNotice(noticeId) {
    if (!noticeId) return true;
    await waitReadySoft(2500);
    if (!firebaseReady || !db) return false;
    try {
      await getPriceAuthNoticesCol().doc(String(noticeId)).delete();
      return true;
    } catch (err) {
      console.warn('[Firebase Sync] Error al confirmar notificación de clave:', err);
      return false;
    }
  }

  const readyPromise = bootstrapAndListen();

  window.TBFirebaseSync = {
    isConfigured: () => hasValidConfig(window.TB_FIREBASE_CONFIG),
    isConnected: () => firebaseReady,
    ready: readyPromise,
    flushNow: flushPendingWrites,
    markRegisterClosed: addClosedTombstone,
    getDeviceId: getOrCreateDeviceId,
    checkUserDeviceSessionAvailable,
    claimUserDeviceSession,
    releaseUserDeviceSession,
    watchUserDeviceSession,
    requestPriceAuthCode,
    cancelPriceAuthCode,
    consumePriceAuthCode,
    approvePriceAuthRequest,
    rejectPriceAuthRequest,
    watchPriceAuthRequestStatus,
    watchPriceAuthRequests,
    acknowledgePriceAuthNotice,
    fetchUserSecurityPolicy,
    pushAllLocalToCloud,
    syncedKeys: [...ALL_SYNCED_KEYS],
  };
})();
