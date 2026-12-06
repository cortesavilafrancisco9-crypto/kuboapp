(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  function enforceSessionAuth() {
    try {
      const rawSession = sessionStorage.getItem('tb_active_user');
      if (!rawSession) return false;
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.username) return false;

      const usersRaw = localStorage.getItem('tb_users');
      const users = usersRaw ? JSON.parse(usersRaw) : [];
      if (Array.isArray(users) && users.length > 0) {
        const record = users.find((u) => String(u.username || '').toLowerCase() === String(parsed.username).toLowerCase());
        if (!record || !record.active) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  if (!enforceSessionAuth()) {
    sessionStorage.removeItem('tb_active_user');
    window.location.replace('index.html');
    return;
  }

  const STORAGE_KEYS = {
    users: 'tb_users',
    logs: 'tb_checador_logs',
  };

  const state = {
    sidebarCollapsed: true,
    logs: loadJson(STORAGE_KEYS.logs, []),
    wsPhoto: '',
    verifiedWorker: null,
    activeStream: null,
    weekRef: getLocalDateKey(new Date()),
    adminViewAll: false,
    adminQuincenaMonth: getLocalDateKey(new Date()).slice(0, 7),
    adminQuincenaMode: new Date().getDate() <= 15 ? 'q1' : 'q2',
    adminWorkerFilter: 'all',
  };

  // =========================================================================
  // Utilities & Storage
  // =========================================================================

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

  function saveLogs() {
    localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(state.logs));
  }

  function hashCredential(str) {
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

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getLocalDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseLocalDate(dateKey) {
    const [y, m, d] = String(dateKey).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function formatShortDate(date) {
    return date.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function formatTime(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatDuration(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  function getWeekBounds(dateKey) {
    const ref = parseLocalDate(dateKey);
    const dayOfWeek = ref.getDay(); // 0=Dom, 1=Lun...
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(ref);
    monday.setDate(ref.getDate() + diffToMonday);
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);
    return { start: monday, end: sunday };
  }

  function showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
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

  // =========================================================================
  // Modal (Ampliar Foto)
  // =========================================================================

  const modalEl = document.getElementById('app-modal');
  const modalTitleEl = document.getElementById('modal-title');
  const modalBodyEl = document.getElementById('modal-body');
  const modalFooterEl = document.getElementById('modal-footer');

  function openModal({ title, bodyHtml, buttons = [] }) {
    modalTitleEl.textContent = title;
    modalBodyEl.innerHTML = bodyHtml;
    modalFooterEl.innerHTML = '';
    buttons.forEach((btnConfig) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = btnConfig.className || 'btn btn-secondary';
      btn.textContent = btnConfig.label;
      btn.addEventListener('click', () => {
        if (btnConfig.onClick) btnConfig.onClick();
        if (btnConfig.closeOnClick !== false) closeModal();
      });
      modalFooterEl.appendChild(btn);
    });
    modalEl.classList.add('open');
  }

  function closeModal() {
    modalEl.classList.remove('open');
  }

  document.getElementById('modal-close-x').addEventListener('click', closeModal);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  // =========================================================================
  // Clock, Loader & Sidebar
  // =========================================================================

  function updateClock() {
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

  function applySidebarState() {
    const shell = document.getElementById('app-shell');
    if (shell) shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    applySidebarState();
  }

  function closeSidebar() {
    if (state.sidebarCollapsed) return;
    state.sidebarCollapsed = true;
    applySidebarState();
  }

  // =========================================================================
  // Camera Management & Compression
  // =========================================================================

  function stopActiveCamera() {
    if (state.activeStream) {
      state.activeStream.getTracks().forEach((track) => track.stop());
      state.activeStream = null;
    }
  }

  async function startCameraOn(videoEl, placeholderEl) {
    stopActiveCamera();
    const activateBtn = document.getElementById('btn-ws-activate-camera');
    const snapBtn = document.getElementById('btn-ws-snap');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      placeholderEl.style.display = 'flex';
      placeholderEl.querySelector('span').textContent = 'Cámara no disponible en este navegador. Haz clic en "Activar Cámara" para reintentar.';
      videoEl.style.display = 'none';
      if (activateBtn) activateBtn.style.display = 'inline-flex';
      if (snapBtn) snapBtn.disabled = true;
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      state.activeStream = stream;
      videoEl.muted = true;
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
      videoEl.style.display = 'block';
      placeholderEl.style.display = 'none';
      if (activateBtn) activateBtn.style.display = 'inline-flex';
      if (snapBtn) snapBtn.disabled = false;
      return true;
    } catch {
      videoEl.style.display = 'none';
      placeholderEl.style.display = 'flex';
      placeholderEl.querySelector('span').textContent = 'La cámara no se activó automáticamente. Presiona "Activar Cámara" y concede permiso.';
      if (activateBtn) activateBtn.style.display = 'inline-flex';
      if (snapBtn) snapBtn.disabled = true;
      return false;
    }
  }

  function captureVideoSnapshot(videoEl) {
    if (!videoEl.videoWidth || !videoEl.videoHeight) return '';
    const maxW = 320;
    const ratio = maxW / videoEl.videoWidth;
    const w = maxW;
    const h = Math.round(videoEl.videoHeight * ratio);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.68);
  }

  // =========================================================================
  // GATE: Confirmación con Usuario + Contraseña
  // =========================================================================

  function handleGateSubmit(e) {
    e.preventDefault();
    const userInput = document.getElementById('gate-username');
    const passInput = document.getElementById('gate-password');
    const username = userInput.value.trim();
    const password = passInput.value;

    if (!username || !password) {
      showToast('Ingresa tu usuario y contraseña.', 'error');
      if (!username) userInput.focus();
      else passInput.focus();
      return;
    }

    const users = loadJson(STORAGE_KEYS.users, []);
    if (users.length === 0) {
      showToast('No hay trabajadores configurados en ad.html.', 'error');
      return;
    }

    const found = users.find((u) => String(u.username || '').toLowerCase() === username.toLowerCase());
    if (!found || found.passwordHash !== hashCredential(password)) {
      showToast('Usuario o contraseña incorrectos.', 'error');
      passInput.value = '';
      passInput.focus();
      return;
    }

    if (!found.active) {
      showToast('Este usuario está desactivado en Administración.', 'error');
      return;
    }

    state.verifiedWorker = {
      id: found.id,
      username: found.username,
      name: found.name || found.username,
      role: found.role || 'Trabajador',
    };

    userInput.value = '';
    passInput.value = '';
    state.adminViewAll = state.verifiedWorker.role === 'Administrador';

    document.getElementById('checador-gate').style.display = 'none';
    document.getElementById('checador-workspace').style.display = 'grid';

    enterWorkspaceForWorker();
    showToast(`Identidad validada: ${state.verifiedWorker.name}`, 'success');
  }

  function persistChecadorDraft() {
    if (!window.TBPageState) return;
    window.TBPageState.saveDraft('chk_ui', {
      verifiedWorker: state.verifiedWorker,
      weekRef: state.weekRef,
      adminViewAll: state.adminViewAll,
      adminQuincenaMonth: state.adminQuincenaMonth,
      adminQuincenaMode: state.adminQuincenaMode,
      adminWorkerFilter: state.adminWorkerFilter,
    });
  }

  function switchWorkerToGate() {
    stopActiveCamera();
    state.verifiedWorker = null;
    state.wsPhoto = '';
    persistChecadorDraft();
    document.getElementById('checador-workspace').style.display = 'none';
    document.getElementById('checador-gate').style.display = 'flex';
    setTimeout(() => document.getElementById('gate-username').focus(), 40);
  }

  // =========================================================================
  // WORKSPACE: Entrada / Salida con Foto & Cálculo Lunes a Domingo
  // =========================================================================

  function getOpenShiftForWorker(username) {
    return state.logs.find(
      (log) =>
        String(log.username || '').toLowerCase() === String(username || '').toLowerCase() &&
        !log.clockOutAt
    );
  }

  function setWorkspacePhoto(dataUrl) {
    state.wsPhoto = dataUrl;
    const video = document.getElementById('ws-video');
    const preview = document.getElementById('ws-photo-preview');
    const placeholder = document.getElementById('ws-camera-placeholder');
    const activateBtn = document.getElementById('btn-ws-activate-camera');
    const snapBtn = document.getElementById('btn-ws-snap');
    const retakeBtn = document.getElementById('btn-ws-retake');
    const actionBtn = document.getElementById('btn-clock-action');

    if (dataUrl) {
      preview.src = dataUrl;
      preview.style.display = 'block';
      video.style.display = 'none';
      placeholder.style.display = 'none';
      if (activateBtn) activateBtn.style.display = 'none';
      snapBtn.style.display = 'none';
      retakeBtn.style.display = 'inline-flex';
      actionBtn.disabled = false;
    } else {
      preview.style.display = 'none';
      if (activateBtn) activateBtn.style.display = 'inline-flex';
      snapBtn.style.display = 'inline-flex';
      retakeBtn.style.display = 'none';
      actionBtn.disabled = true;
      startCameraOn(video, placeholder);
    }
  }

  function enterWorkspaceForWorker() {
    const w = state.verifiedWorker;
    if (!w) return;

    document.getElementById('ws-worker-avatar').textContent = (w.name || 'U').charAt(0).toUpperCase();
    document.getElementById('ws-worker-name').textContent = w.name;
    document.getElementById('ws-worker-role').textContent = w.role;

    const adminScopeWrap = document.getElementById('chk-admin-scope-wrap');
    const adminCheckbox = document.getElementById('chk-admin-all-workers');
    const weekPickerEl = document.getElementById('chk-week-picker');
    const thisWeekBtnEl = document.getElementById('btn-chk-this-week');
    const adminPanelEl = document.getElementById('chk-admin-report-panel');

    if (w.role === 'Administrador') {
      adminScopeWrap.style.display = 'inline-flex';
      adminCheckbox.checked = state.adminViewAll;
      if (weekPickerEl) weekPickerEl.style.display = 'inline-block';
      if (thisWeekBtnEl) thisWeekBtnEl.style.display = 'inline-flex';
      if (adminPanelEl) adminPanelEl.style.display = 'flex';
    } else {
      adminScopeWrap.style.display = 'none';
      adminCheckbox.checked = false;
      state.adminViewAll = false;
      if (weekPickerEl) weekPickerEl.style.display = 'none';
      if (thisWeekBtnEl) thisWeekBtnEl.style.display = 'none';
      if (adminPanelEl) adminPanelEl.style.display = 'none';
    }

    setWorkspacePhoto('');
    renderWorkspaceState();
  }

  function renderWorkspaceState() {
    const w = state.verifiedWorker;
    if (!w) return;

    const openShift = getOpenShiftForWorker(w.username);
    const statusCard = document.getElementById('ws-shift-status-card');
    const titleEl = document.getElementById('ws-shift-title');
    const subEl = document.getElementById('ws-shift-subtitle');
    const actionBtn = document.getElementById('btn-clock-action');

    if (openShift) {
      statusCard.className = 'shift-status-card open';
      titleEl.textContent = `Turno activo · Entrada: ${formatTime(openShift.clockInAt)}`;
      subEl.textContent = `Fecha: ${openShift.dateKey}. Toma tu foto para registrar la salida.`;
      actionBtn.textContent = 'Registrar Salida con Foto';
    } else {
      statusCard.className = 'shift-status-card';
      titleEl.textContent = 'Sin entrada activa';
      subEl.textContent = 'Toma tu foto de checada y pulsa Registrar Entrada.';
      actionBtn.textContent = 'Registrar Entrada con Foto';
    }

    const visibleLogsCount =
      w.role === 'Administrador' && state.adminViewAll
        ? state.logs.length
        : state.logs.filter((l) => String(l.username || '').toLowerCase() === w.username.toLowerCase()).length;
    document.getElementById('chk-sidebar-logs-count').textContent = String(visibleLogsCount);
    renderWeeklyCalculation();
    if (w.role === 'Administrador') {
      renderAdminReports();
    }
    persistChecadorDraft();
  }

  function handleClockAction() {
    const w = state.verifiedWorker;
    if (!w) return;
    if (!state.wsPhoto) {
      showToast('Primero toma la foto de tu checada.', 'error');
      return;
    }

    const now = new Date();
    const openShift = getOpenShiftForWorker(w.username);

    if (!openShift) {
      const entryLog = {
        id: generateId('chk'),
        workerId: w.id,
        username: w.username,
        workerName: w.name,
        role: w.role,
        dateKey: getLocalDateKey(now),
        clockInAt: now.toISOString(),
        clockInPhoto: state.wsPhoto,
        clockOutAt: null,
        clockOutPhoto: null,
        durationMinutes: 0,
      };
      state.logs.unshift(entryLog);
      saveLogs();
      setWorkspacePhoto('');
      renderWorkspaceState();
      showToast(`Entrada registrada a las ${formatTime(entryLog.clockInAt)}.`, 'success');
    } else {
      const startMs = new Date(openShift.clockInAt).getTime();
      const diffMins = Math.max(0, Math.round((now.getTime() - startMs) / 60000));
      openShift.clockOutAt = now.toISOString();
      openShift.clockOutPhoto = state.wsPhoto;
      openShift.durationMinutes = diffMins;
      saveLogs();
      setWorkspacePhoto('');
      renderWorkspaceState();
      showToast(`Salida registrada. Tiempo trabajado en el turno: ${formatDuration(diffMins)}.`, 'success');
    }
  }

  function renderWeeklyCalculation() {
    const w = state.verifiedWorker;
    if (!w) return;

    document.getElementById('chk-week-picker').value = state.weekRef;
    const { start, end } = getWeekBounds(state.weekRef);
    const startKey = getLocalDateKey(start);
    const endKey = getLocalDateKey(end);
    document.getElementById('chk-week-range-label').textContent = `${formatShortDate(start)} — ${formatShortDate(end)}`;

    const showAll = w.role === 'Administrador' && state.adminViewAll;
    const weekLogs = state.logs
      .filter((log) => {
        const inWeek = log.dateKey >= startKey && log.dateKey <= endKey;
        const matchesWorker = showAll || String(log.username || '').toLowerCase() === w.username.toLowerCase();
        return inWeek && matchesWorker;
      })
      .sort((a, b) => new Date(b.clockInAt) - new Date(a.clockInAt));

    const completedLogs = weekLogs.filter((l) => Boolean(l.clockOutAt));
    const totalMinutes = completedLogs.reduce((sum, l) => sum + Number(l.durationMinutes || 0), 0);
    const uniqueDays = new Set(weekLogs.map((l) => l.dateKey)).size;

    document.getElementById('chk-kpi-hours').textContent = formatDuration(totalMinutes);
    document.getElementById('chk-kpi-decimal').textContent = `${(totalMinutes / 60).toFixed(2)} hrs acumuladas`;
    document.getElementById('chk-kpi-shifts').textContent = String(weekLogs.length);
    document.getElementById('chk-kpi-shifts-sub').textContent = `${completedLogs.length} ${completedLogs.length === 1 ? 'completado' : 'completados'}`;
    document.getElementById('chk-kpi-days').textContent = `${uniqueDays} / 7`;

    // 7-day Monday..Sunday strip
    const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const daysHtml = dayNames
      .map((label, idx) => {
        const d = new Date(start);
        d.setDate(start.getDate() + idx);
        const key = getLocalDateKey(d);
        const dayMins = completedLogs
          .filter((l) => l.dateKey === key)
          .reduce((sum, l) => sum + Number(l.durationMinutes || 0), 0);
        return `
          <div class="week-day-box ${dayMins > 0 ? 'has-hours' : ''}">
            <span>${label} ${d.getDate()}</span>
            <strong class="tabular">${formatDuration(dayMins)}</strong>
          </div>
        `;
      })
      .join('');
    document.getElementById('chk-week-days-strip').innerHTML = daysHtml;

    document.getElementById('chk-table-badge').textContent = `${weekLogs.length} ${weekLogs.length === 1 ? 'checada' : 'checadas'}`;
    const container = document.getElementById('chk-table-container');

    if (weekLogs.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin checadas en esta semana</h3>
          <p>Las entradas y salidas registradas de lunes a domingo aparecerán aquí con sus fotografías.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            ${showAll ? '<th>Trabajador</th>' : ''}
            <th>Fecha</th>
            <th>Entrada</th>
            <th>Foto Entrada</th>
            <th>Salida</th>
            <th>Foto Salida</th>
            <th class="text-right">Horas</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          ${weekLogs
            .map((log) => {
              const inPhoto = log.clockInPhoto
                ? `<img src="${escapeHtml(log.clockInPhoto)}" alt="Entrada" class="log-photo-thumb" data-zoom-photo="${escapeHtml(log.id)}" data-photo-type="in" />`
                : '—';
              const outPhoto = log.clockOutPhoto
                ? `<img src="${escapeHtml(log.clockOutPhoto)}" alt="Salida" class="log-photo-thumb" data-zoom-photo="${escapeHtml(log.id)}" data-photo-type="out" />`
                : '—';
              const hoursText = log.clockOutAt ? formatDuration(log.durationMinutes) : 'En curso';
              const statusBadge = log.clockOutAt
                ? '<span class="badge badge-success">Completado</span>'
                : '<span class="badge badge-warning">Turno activo</span>';

              return `
                <tr>
                  ${showAll ? `<td><strong>${escapeHtml(log.workerName)}</strong></td>` : ''}
                  <td class="tabular">${escapeHtml(log.dateKey)}</td>
                  <td class="tabular"><strong>${formatTime(log.clockInAt)}</strong></td>
                  <td>${inPhoto}</td>
                  <td class="tabular">${log.clockOutAt ? `<strong>${formatTime(log.clockOutAt)}</strong>` : '—'}</td>
                  <td>${outPhoto}</td>
                  <td class="text-right tabular"><strong>${hoursText}</strong></td>
                  <td>${statusBadge}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function getQuincenaBounds(monthKey, quincenaMode) {
    const [yStr, mStr] = String(monthKey || getLocalDateKey(new Date()).slice(0, 7)).split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const monthIdx = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
    const paddedMonth = String(monthIdx + 1).padStart(2, '0');
    const lastDay = new Date(year, monthIdx + 1, 0).getDate();

    if (quincenaMode === 'q2') {
      return {
        monthKey: `${year}-${paddedMonth}`,
        lastDay,
        startKey: `${year}-${paddedMonth}-16`,
        endKey: `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`,
        label: `16 al ${lastDay}`,
      };
    }

    return {
      monthKey: `${year}-${paddedMonth}`,
      lastDay,
      startKey: `${year}-${paddedMonth}-01`,
      endKey: `${year}-${paddedMonth}-15`,
      label: '1 al 15',
    };
  }

  function getWeekdayName(dateKey) {
    const dt = parseLocalDate(dateKey);
    const names = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    return names[dt.getDay()] || '';
  }

  function getAllKnownWorkers() {
    const users = loadJson(STORAGE_KEYS.users, []);
    const map = new Map();

    users.forEach((u) => {
      if (!u || !u.username) return;
      const key = String(u.username).toLowerCase();
      map.set(key, {
        username: u.username,
        name: u.name || u.username,
        role: u.role || 'Trabajador',
      });
    });

    state.logs.forEach((l) => {
      if (!l || !l.username) return;
      const key = String(l.username).toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          username: l.username,
          name: l.workerName || l.username,
          role: l.role || 'Trabajador',
        });
      }
    });

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  function renderAdminReports() {
    if (!state.verifiedWorker || state.verifiedWorker.role !== 'Administrador') return;

    const workers = getAllKnownWorkers();
    const { start, end } = getWeekBounds(state.weekRef);
    const weekStartKey = getLocalDateKey(start);
    const weekEndKey = getLocalDateKey(end);

    document.getElementById('chk-admin-week-badge').textContent = `${weekStartKey} al ${weekEndKey}`;

    const dayDates = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      dayDates.push({
        label: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'][i],
        dayNum: d.getDate(),
        key: getLocalDateKey(d),
      });
    }

    const weekLogsAll = state.logs.filter((l) => l.dateKey >= weekStartKey && l.dateKey <= weekEndKey);
    const matrixEl = document.getElementById('chk-admin-weekday-matrix');

    if (workers.length === 0) {
      matrixEl.innerHTML = `<div class="empty-state" style="margin:18px;"><p>No hay trabajadores registrados todavía.</p></div>`;
    } else {
      matrixEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Trabajador</th>
              ${dayDates.map((d) => `<th class="text-right tabular">${d.label} ${d.dayNum}</th>`).join('')}
              <th class="text-right">Total Semana</th>
            </tr>
          </thead>
          <tbody>
            ${workers
              .map((w) => {
                const wKey = w.username.toLowerCase();
                const wCompleted = weekLogsAll.filter(
                  (l) => String(l.username || '').toLowerCase() === wKey && Boolean(l.clockOutAt)
                );
                let weekTotalMins = 0;
                const cellsHtml = dayDates
                  .map((d) => {
                    const mins = wCompleted
                      .filter((l) => l.dateKey === d.key)
                      .reduce((s, l) => s + Number(l.durationMinutes || 0), 0);
                    weekTotalMins += mins;
                    return `<td class="text-right tabular">${mins > 0 ? formatDuration(mins) : '—'}</td>`;
                  })
                  .join('');

                return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(w.name)}</strong>
                      <div style="font-size:10.5px; color:var(--text-secondary);">${escapeHtml(w.role)}</div>
                    </td>
                    ${cellsHtml}
                    <td class="text-right tabular"><strong>${formatDuration(weekTotalMins)}</strong></td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Historical 15-day Quincena Report (1-15 / 16-last day)
    const monthInput = document.getElementById('chk-admin-quincena-month');
    monthInput.value = state.adminQuincenaMonth;

    const bounds = getQuincenaBounds(state.adminQuincenaMonth, state.adminQuincenaMode);
    const fullQ2Bounds = getQuincenaBounds(state.adminQuincenaMonth, 'q2');

    document.getElementById('btn-chk-q2').textContent = fullQ2Bounds.label;
    document.querySelectorAll('[data-chk-quincena]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.chkQuincena === state.adminQuincenaMode);
    });
    document.getElementById('chk-admin-quincena-range').textContent = `${bounds.startKey} al ${bounds.endKey}`;

    const filterSelect = document.getElementById('chk-admin-worker-filter');
    const prevFilter = state.adminWorkerFilter;
    filterSelect.innerHTML = [
      `<option value="all">Todos los trabajadores</option>`,
      ...workers.map(
        (w) => `<option value="${escapeHtml(w.username.toLowerCase())}">${escapeHtml(w.name)}</option>`
      ),
    ].join('');
    if (prevFilter === 'all' || workers.some((w) => w.username.toLowerCase() === prevFilter)) {
      filterSelect.value = prevFilter;
    } else {
      state.adminWorkerFilter = 'all';
      filterSelect.value = 'all';
    }

    const qLogsAll = state.logs
      .filter((l) => l.dateKey >= bounds.startKey && l.dateKey <= bounds.endKey)
      .sort((a, b) => new Date(b.clockInAt) - new Date(a.clockInAt));

    const filteredWorkers =
      state.adminWorkerFilter === 'all'
        ? workers
        : workers.filter((w) => w.username.toLowerCase() === state.adminWorkerFilter);

    const summaryEl = document.getElementById('chk-admin-quincena-summary');
    if (filteredWorkers.length === 0) {
      summaryEl.innerHTML = `<div class="empty-state" style="margin:14px;"><p>No hay trabajadores para mostrar.</p></div>`;
    } else {
      summaryEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Trabajador</th>
              <th>Rol</th>
              <th class="text-right">Días</th>
              <th class="text-right">Turnos</th>
              <th class="text-right">Total Horas</th>
              <th class="text-right">Decimal</th>
            </tr>
          </thead>
          <tbody>
            ${filteredWorkers
              .map((w) => {
                const wKey = w.username.toLowerCase();
                const wLogs = qLogsAll.filter((l) => String(l.username || '').toLowerCase() === wKey);
                const wCompleted = wLogs.filter((l) => Boolean(l.clockOutAt));
                const mins = wCompleted.reduce((s, l) => s + Number(l.durationMinutes || 0), 0);
                const days = new Set(wLogs.map((l) => l.dateKey)).size;
                return `
                  <tr>
                    <td><strong>${escapeHtml(w.name)}</strong></td>
                    <td><span class="badge badge-neutral">${escapeHtml(w.role)}</span></td>
                    <td class="text-right tabular">${days}</td>
                    <td class="text-right tabular">${wLogs.length} (${wCompleted.length} comp.)</td>
                    <td class="text-right tabular"><strong>${formatDuration(mins)}</strong></td>
                    <td class="text-right tabular">${(mins / 60).toFixed(2)} hrs</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    }

    const qLogsFiltered =
      state.adminWorkerFilter === 'all'
        ? qLogsAll
        : qLogsAll.filter((l) => String(l.username || '').toLowerCase() === state.adminWorkerFilter);

    const dailyEl = document.getElementById('chk-admin-quincena-daily');
    if (qLogsFiltered.length === 0) {
      dailyEl.innerHTML = `<div class="empty-state" style="margin:14px;"><p>Sin checadas registradas del ${bounds.startKey} al ${bounds.endKey}.</p></div>`;
    } else {
      dailyEl.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Día</th>
              <th>Trabajador</th>
              <th>Entrada</th>
              <th>Foto Ent.</th>
              <th>Salida</th>
              <th>Foto Sal.</th>
              <th class="text-right">Horas</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            ${qLogsFiltered
              .map((log) => {
                const inPhoto = log.clockInPhoto
                  ? `<img src="${escapeHtml(log.clockInPhoto)}" alt="Entrada" class="log-photo-thumb" data-zoom-photo="${escapeHtml(log.id)}" data-photo-type="in" />`
                  : '—';
                const outPhoto = log.clockOutPhoto
                  ? `<img src="${escapeHtml(log.clockOutPhoto)}" alt="Salida" class="log-photo-thumb" data-zoom-photo="${escapeHtml(log.id)}" data-photo-type="out" />`
                  : '—';
                return `
                  <tr>
                    <td class="tabular">${escapeHtml(log.dateKey)}</td>
                    <td>${escapeHtml(getWeekdayName(log.dateKey))}</td>
                    <td><strong>${escapeHtml(log.workerName)}</strong></td>
                    <td class="tabular">${formatTime(log.clockInAt)}</td>
                    <td>${inPhoto}</td>
                    <td class="tabular">${log.clockOutAt ? formatTime(log.clockOutAt) : '—'}</td>
                    <td>${outPhoto}</td>
                    <td class="text-right tabular"><strong>${log.clockOutAt ? formatDuration(log.durationMinutes) : 'En curso'}</strong></td>
                    <td>
                      ${
                        log.clockOutAt
                          ? '<span class="badge badge-success">Completado</span>'
                          : '<span class="badge badge-warning">Activo</span>'
                      }
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  function openPhotoZoomModal(logId, photoType) {
    const log = state.logs.find((l) => l.id === logId);
    if (!log) return;
    const src = photoType === 'out' ? log.clockOutPhoto : log.clockInPhoto;
    if (!src) return;
    const label = photoType === 'out' ? 'Salida' : 'Entrada';
    const timeStr = photoType === 'out' ? formatTime(log.clockOutAt) : formatTime(log.clockInAt);

    openModal({
      title: `Foto de ${label} · ${log.workerName}`,
      bodyHtml: `
        <div style="text-align:center;">
          <img src="${escapeHtml(src)}" alt="${label}" style="max-width:100%; border-radius:12px; border:1px solid var(--border-subtle);" />
          <p style="margin-top:8px; font-size:12px; color:var(--text-secondary);">Fecha: <strong>${escapeHtml(log.dateKey)}</strong> · Hora: <strong>${timeStr}</strong></p>
        </div>
      `,
      buttons: [{ label: 'Cerrar', className: 'btn btn-primary' }],
    });
  }

  // =========================================================================
  // Events & Init
  // =========================================================================

  function bindEvents() {
    document.getElementById('btn-toggle-sidebar').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);
    document.addEventListener('click', (e) => {
      if (state.sidebarCollapsed) return;
      if (!e.target.closest('#sidebar') && !e.target.closest('#btn-toggle-sidebar')) closeSidebar();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });

    document.getElementById('btn-chk-logout').addEventListener('click', () => {
      stopActiveCamera();
      if (window.TBSessionManager) window.TBSessionManager.manualLogout('index.html');
      else {
        sessionStorage.removeItem('tb_active_user');
        window.location.replace('index.html');
      }
    });

    // Gate identity form
    document.getElementById('form-checador-gate').addEventListener('submit', handleGateSubmit);

    // Workspace camera & clock-in/out
    document.getElementById('btn-switch-worker').addEventListener('click', switchWorkerToGate);

    document.getElementById('btn-ws-activate-camera').addEventListener('click', async () => {
      const ok = await startCameraOn(
        document.getElementById('ws-video'),
        document.getElementById('ws-camera-placeholder')
      );
      if (ok) {
        showToast('Cámara activada correctamente.', 'success', 2500);
      } else {
        showToast('No se pudo activar la cámara. Verifica permisos en el navegador.', 'error', 4000);
      }
    });

    document.getElementById('btn-ws-snap').addEventListener('click', () => {
      const snap = captureVideoSnapshot(document.getElementById('ws-video'));
      if (!snap) {
        showToast('La cámara aún no está lista. Presiona "Activar Cámara" y concede permiso.', 'error');
        return;
      }
      stopActiveCamera();
      setWorkspacePhoto(snap);
    });

    document.getElementById('btn-ws-retake').addEventListener('click', () => setWorkspacePhoto(''));

    document.getElementById('btn-clock-action').addEventListener('click', handleClockAction);

    // Week picker & admin view toggle
    document.getElementById('chk-week-picker').addEventListener('change', (e) => {
      if (e.target.value) {
        state.weekRef = e.target.value;
        renderWorkspaceState();
      }
    });

    document.getElementById('btn-chk-this-week').addEventListener('click', () => {
      state.weekRef = getLocalDateKey(new Date());
      renderWorkspaceState();
    });

    document.getElementById('chk-admin-all-workers').addEventListener('change', (e) => {
      if (!state.verifiedWorker || state.verifiedWorker.role !== 'Administrador') {
        e.target.checked = false;
        state.adminViewAll = false;
        return;
      }
      state.adminViewAll = e.target.checked;
      renderWorkspaceState();
    });

    document.getElementById('chk-admin-quincena-month').addEventListener('change', (e) => {
      if (e.target.value) {
        state.adminQuincenaMonth = e.target.value;
        renderAdminReports();
      }
    });

    document.querySelectorAll('[data-chk-quincena]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminQuincenaMode = btn.dataset.chkQuincena === 'q2' ? 'q2' : 'q1';
        renderAdminReports();
      });
    });

    document.getElementById('chk-admin-worker-filter').addEventListener('change', (e) => {
      state.adminWorkerFilter = e.target.value || 'all';
      renderAdminReports();
    });

    document.getElementById('chk-admin-quincena-daily').addEventListener('click', (e) => {
      const img = e.target.closest('[data-zoom-photo]');
      if (img) openPhotoZoomModal(img.dataset.zoomPhoto, img.dataset.photoType);
    });

    document.getElementById('chk-table-container').addEventListener('click', (e) => {
      const img = e.target.closest('[data-zoom-photo]');
      if (img) openPhotoZoomModal(img.dataset.zoomPhoto, img.dataset.photoType);
    });

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (ev.key !== STORAGE_KEYS.logs && ev.key !== STORAGE_KEYS.users) return;
      state.logs = loadJson(STORAGE_KEYS.logs, []);
      if (state.verifiedWorker) {
        renderWorkspaceState();
      }
    });

    window.addEventListener('beforeunload', stopActiveCamera);
  }

  function getSessionActiveUser() {
    try {
      const rawSession = sessionStorage.getItem('tb_active_user');
      return rawSession ? JSON.parse(rawSession) : null;
    } catch {
      return null;
    }
  }

  function init() {
    if (window.TBPageState) {
      const draft = window.TBPageState.loadDraft('chk_ui', null);
      if (draft) {
        if (draft.weekRef) state.weekRef = draft.weekRef;
        if (typeof draft.adminViewAll === 'boolean') state.adminViewAll = draft.adminViewAll;
        if (draft.adminQuincenaMonth) state.adminQuincenaMonth = draft.adminQuincenaMonth;
        if (draft.adminQuincenaMode) state.adminQuincenaMode = draft.adminQuincenaMode;
        if (draft.adminWorkerFilter) state.adminWorkerFilter = draft.adminWorkerFilter;
        if (draft.verifiedWorker && draft.verifiedWorker.username) {
          const users = loadJson(STORAGE_KEYS.users, []);
          const found = users.find(
            (u) => u && u.active && String(u.username || '').toLowerCase() === String(draft.verifiedWorker.username).toLowerCase()
          );
          if (found) {
            state.verifiedWorker = {
              id: found.id,
              username: found.username,
              name: found.name || found.username,
              role: found.role || 'Trabajador',
            };
          }
        }
      }
    }
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    const sessionUser = getSessionActiveUser();
    const initialCount =
      sessionUser && sessionUser.role === 'Administrador'
        ? state.logs.length
        : state.logs.filter(
            (l) => sessionUser && String(l.username || '').toLowerCase() === String(sessionUser.username || '').toLowerCase()
          ).length;
    document.getElementById('chk-sidebar-logs-count').textContent = String(initialCount);
    bindEvents();
    if (state.verifiedWorker) {
      document.getElementById('checador-gate').style.display = 'none';
      document.getElementById('checador-workspace').style.display = 'grid';
      enterWorkspaceForWorker();
    } else {
      setTimeout(() => document.getElementById('gate-username').focus(), 60);
    }
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
