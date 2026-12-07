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
    'tb_checador_logs',
    'tb_aca_courses',
    'tb_aca_leads',
    'tb_aca_students',
    'tb_public_recognitions',
    'tb_egresos',
    'tb_retoques',
  ];

  const SCALAR_KEYS = [
    'tb_pv_next_folio',
    'tb_pv_next_apartado_folio',
    'tb_pv_cash_register',
    'tb_cash_ledger',
    'tb_aca_next_matricula',
  ];

  const ALL_SYNCED_KEYS = new Set([...ARRAY_COLLECTIONS, ...SCALAR_KEYS]);
  const clientInstanceId = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const nativeSetItem = Storage.prototype.setItem;
  const nativeRemoveItem = Storage.prototype.removeItem;

  let isApplyingRemote = false;
  let db = null;
  let firebaseReady = false;
  const pendingWrites = new Map();
  let flushTimer = null;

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

  function scheduleFlush() {
    if (!firebaseReady || !db) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(async () => {
      flushTimer = null;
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
    }, 180);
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
    nativeRemoveItem.call(this, key);
    if (this === window.localStorage && !isApplyingRemote && ALL_SYNCED_KEYS.has(key)) {
      pendingWrites.set(key, null);
      scheduleFlush();
    }
  };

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

        docRef.onSnapshot((liveDoc) => {
          if (!liveDoc.exists) return;
          const data = liveDoc.data();
          if (!data || data.updatedBy === clientInstanceId) return;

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

      // Prioritize users & security policies, then hydrate remaining collections and scalars concurrently
      await Promise.all([
        initArrayCollection('tb_users'),
        initArrayCollection('tb_security_policies'),
      ]);
      const otherArrays = ARRAY_COLLECTIONS.filter((k) => k !== 'tb_users' && k !== 'tb_security_policies');
      await Promise.all([
        ...otherArrays.map((k) => initArrayCollection(k)),
        ...SCALAR_KEYS.map((k) => initScalarKey(k)),
      ]);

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

  const readyPromise = bootstrapAndListen();

  window.TBFirebaseSync = {
    isConfigured: () => hasValidConfig(window.TB_FIREBASE_CONFIG),
    isConnected: () => firebaseReady,
    ready: readyPromise,
    fetchUserSecurityPolicy,
    pushAllLocalToCloud,
    syncedKeys: [...ALL_SYNCED_KEYS],
  };
})();
