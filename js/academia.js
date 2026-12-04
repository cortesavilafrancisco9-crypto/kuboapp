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
    courses: 'tb_aca_courses',
    leads: 'tb_aca_leads',
    students: 'tb_aca_students',
    nextMatricula: 'tb_aca_next_matricula',
  };

  const TAB_META = {
    alumnas: {
      title: 'Seguimiento de Alumnas',
      subtitle: 'Verifica pagos, consulta matrículas y genera credenciales oficiales de academia.',
    },
    leads: {
      title: 'Leads y Prospectos',
      subtitle: 'Da seguimiento a interesadas y conviértelas en alumnas al registrar su primer pago.',
    },
    pagos: {
      title: 'Pagos de Academia',
      subtitle: 'Historial completo de inscripciones, abonos y liquidaciones de cursos.',
    },
    config: {
      title: 'Configuración de Cursos',
      subtitle: 'Administra los cursos disponibles, costos totales, inscripciones y duración en días.',
    },
  };

  const state = {
    activeTab: 'alumnas',
    sidebarCollapsed: true,
    courses: loadJson(STORAGE_KEYS.courses, []),
    leads: loadJson(STORAGE_KEYS.leads, []),
    students: loadJson(STORAGE_KEYS.students, []),
    nextMatricula: loadNumber(STORAGE_KEYS.nextMatricula, 1),
    stuFilter: 'all',
    stuSearch: '',
    leadFilter: 'active',
    leadSearch: '',
    paySearch: '',
    activeCredentialStudentId: null,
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

  function loadNumber(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      const num = Number(raw);
      return Number.isFinite(num) && num >= 1 ? Math.floor(num) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEYS.courses, JSON.stringify(state.courses));
    localStorage.setItem(STORAGE_KEYS.leads, JSON.stringify(state.leads));
    localStorage.setItem(STORAGE_KEYS.students, JSON.stringify(state.students));
    localStorage.setItem(STORAGE_KEYS.nextMatricula, String(state.nextMatricula));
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

  function getLocalDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysToDateKey(dateKey, days) {
    const [y, m, d] = String(dateKey).split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    dt.setDate(dt.getDate() + Math.max(0, Number(days || 1) - 1));
    return getLocalDateKey(dt);
  }

  function addOneYearDateKey(dateKey) {
    const [y, m, d] = String(dateKey || getLocalDateKey()).split('-').map(Number);
    const year = y || new Date().getFullYear();
    const monthIdx = (m || 1) - 1;
    const day = d || 1;
    const dt = new Date(year + 1, monthIdx, day);
    if (dt.getMonth() !== monthIdx) {
      dt.setDate(0);
    }
    return getLocalDateKey(dt);
  }

  function formatTime(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  function generateUniqueMatricula() {
    const year = new Date().getFullYear();
    const prefix = `TB-ACA-${year}-`;
    const used = new Set(
      state.students.map((s) => String(s.matricula || '').trim().toUpperCase())
    );
    for (let attempt = 0; attempt < 15000; attempt += 1) {
      const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
      const candidate = `${prefix}${code}`;
      if (!used.has(candidate)) {
        return candidate;
      }
    }
    for (let i = 0; i < 10000; i += 1) {
      const candidate = `${prefix}${String(i).padStart(4, '0')}`;
      if (!used.has(candidate)) {
        return candidate;
      }
    }
    return `${prefix}${String(Date.now()).slice(-4)}`;
  }

  function formatDateKeyDMY(dateKey) {
    const parts = String(dateKey || '').split('-');
    if (parts.length !== 3) return String(dateKey || '—');
    const [y, m, d] = parts;
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  }

  function getCredentialValidityRange(stu) {
    const rawFrom = stu.startDate || stu.createdDateKey || getLocalDateKey();
    const rawUntil = stu.credentialValidUntil || addOneYearDateKey(rawFrom);
    return {
      validFrom: formatDateKeyDMY(rawFrom),
      validUntil: formatDateKeyDMY(rawUntil),
    };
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

  function compressImageFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 320;
          const ratio = Math.min(1, maxW / img.width);
          const w = Math.round(img.width * ratio);
          const h = Math.round(img.height * ratio);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.onerror = () => resolve('');
        img.src = reader.result;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  // =========================================================================
  // Modal Helpers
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

  function persistAcaUiDraft() {
    if (!window.TBPageState) return;
    window.TBPageState.saveDraft('aca_ui', {
      activeTab: state.activeTab,
      stuFilter: state.stuFilter,
      stuSearch: state.stuSearch,
      leadFilter: state.leadFilter,
      leadSearch: state.leadSearch,
      paySearch: state.paySearch,
    });
  }

  function switchTab(tabName) {
    if (!TAB_META[tabName]) return;
    state.activeTab = tabName;

    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    document.getElementById('topbar-title').textContent = TAB_META[tabName].title;
    document.getElementById('topbar-subtitle').textContent = TAB_META[tabName].subtitle;

    persistAcaUiDraft();
    renderActiveTab();
  }

  function updateSidebarStats() {
    const activeLeads = state.leads.filter((l) => l.status !== 'Inscrita' && l.status !== 'Descartada').length;
    document.getElementById('aca-sidebar-students').textContent = String(state.students.length);
    document.getElementById('aca-sidebar-leads').textContent = String(activeLeads);
    document.getElementById('aca-sidebar-courses').textContent = String(state.courses.length);
  }

  function renderActiveTab() {
    updateSidebarStats();
    if (state.activeTab === 'alumnas') renderStudentsTab();
    if (state.activeTab === 'leads') renderLeadsTab();
    if (state.activeTab === 'pagos') renderPaymentsTab();
    if (state.activeTab === 'config') renderConfigCoursesTab();
  }

  function renderAll() {
    updateSidebarStats();
    renderStudentsTab();
    renderLeadsTab();
    renderPaymentsTab();
    renderConfigCoursesTab();
  }

  // =========================================================================
  // TAB 1: ALUMNAS (Seguimiento, Pagos, Matrícula y Credencial)
  // =========================================================================

  function renderStudentsTab() {
    const totalPaid = state.students.reduce((sum, s) => sum + Number(s.paidTotal || 0), 0);
    const totalPending = state.students.reduce((sum, s) => sum + Number(s.remaining || 0), 0);
    const withBalanceCount = state.students.filter((s) => Number(s.remaining || 0) > 0).length;
    const paidFullCount = state.students.filter((s) => Number(s.remaining || 0) <= 0).length;

    document.getElementById('stu-kpi-total').textContent = String(state.students.length);
    document.getElementById('stu-kpi-paid').textContent = formatMoney(totalPaid);
    document.getElementById('stu-kpi-pending').textContent = formatMoney(totalPending);
    document.getElementById('stu-kpi-pending-sub').textContent = `${withBalanceCount} ${withBalanceCount === 1 ? 'alumna' : 'alumnas'} con saldo`;
    document.getElementById('stu-kpi-paid-full').textContent = String(paidFullCount);

    document.querySelectorAll('[data-stu-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.stuFilter === state.stuFilter);
    });

    const query = state.stuSearch.trim().toLowerCase();
    const filtered = state.students.filter((stu) => {
      const rem = Number(stu.remaining || 0);
      const matchesFilter =
        state.stuFilter === 'all' ||
        (state.stuFilter === 'pending' && rem > 0) ||
        (state.stuFilter === 'paid' && rem <= 0);
      const matchesQuery =
        !query ||
        stu.name.toLowerCase().includes(query) ||
        stu.matricula.toLowerCase().includes(query) ||
        stu.phone.toLowerCase().includes(query) ||
        stu.courseName.toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });

    document.getElementById('stu-table-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'alumna' : 'alumnas'}`;
    const container = document.getElementById('stu-table-container');

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>${state.students.length === 0 ? 'Aún no hay alumnas inscritas' : 'Sin coincidencias'}</h3>
          <p>${
            state.students.length === 0
              ? 'Cuando un Lead realice su primer pago o inscribas una alumna directa aparecerá aquí con su matrícula y credencial.'
              : 'No se encontraron alumnas con los filtros actuales.'
          }</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Matrícula</th>
            <th>Alumna</th>
            <th>Curso y Duración</th>
            <th class="text-right">Costo</th>
            <th class="text-right">Abonado</th>
            <th class="text-right">Resta</th>
            <th>Estado de Pago</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((stu) => {
              const avatarHtml = stu.photo
                ? `<img src="${escapeHtml(stu.photo)}" alt="${escapeHtml(stu.name)}" class="student-mini-avatar" />`
                : `<span class="student-mini-initial">${escapeHtml(stu.name.charAt(0))}</span>`;
              const isPaidFull = Number(stu.remaining || 0) <= 0;
              return `
                <tr>
                  <td><strong class="tabular">${escapeHtml(stu.matricula)}</strong></td>
                  <td>
                    <div class="student-cell">
                      ${avatarHtml}
                      <div>
                        <strong>${escapeHtml(stu.name)}</strong>
                        <div class="tabular" style="font-size:11px; color:var(--text-secondary);">${escapeHtml(stu.phone)}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div><strong>${escapeHtml(stu.courseName)}</strong></div>
                    <div style="font-size:11px; color:var(--text-secondary);">${stu.durationDays} días · ${escapeHtml(stu.startDate)} al ${escapeHtml(stu.endDate)}</div>
                  </td>
                  <td class="text-right tabular">${formatMoney(stu.courseCost)}</td>
                  <td class="text-right tabular" style="color:var(--success);">${formatMoney(stu.paidTotal)}</td>
                  <td class="text-right tabular"><strong>${formatMoney(stu.remaining)}</strong></td>
                  <td>
                    <span class="badge ${isPaidFull ? 'badge-success' : 'badge-warning'}">
                      ${isPaidFull ? 'Liquidada' : 'Saldo pendiente'}
                    </span>
                  </td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-cred-student="${escapeHtml(stu.id)}">Credencial</button>
                    <button type="button" class="btn-edit-ghost" data-pay-student="${escapeHtml(stu.id)}">Pagos / Abonar</button>
                    <button type="button" class="btn-danger-ghost" data-del-student="${escapeHtml(stu.id)}">Eliminar</button>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function openEnrollModal(lead = null) {
    if (state.courses.length === 0) {
      showToast('Primero configura al menos un curso en "Configuración Cursos".', 'error');
      switchTab('config');
      return;
    }

    const defaultCourseId = lead?.courseId && state.courses.some((c) => c.id === lead.courseId)
      ? lead.courseId
      : state.courses[0].id;
    const defaultCourse = state.courses.find((c) => c.id === defaultCourseId) || state.courses[0];
    const todayKey = getLocalDateKey(new Date());
    let pendingPhotoDataUrl = '';

    const courseOptionsHtml = state.courses
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}" ${c.id === defaultCourse.id ? 'selected' : ''}>${escapeHtml(c.name)} — ${formatMoney(c.cost)} (${c.durationDays} días)</option>`
      )
      .join('');

    openModal({
      title: lead ? `Primer Pago · ${lead.name}` : 'Inscribir Nueva Alumna',
      bodyHtml: `
        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="enroll-name">Nombre de la alumna</label>
            <input type="text" class="form-control" id="enroll-name" value="${escapeHtml(lead ? lead.name : '')}" placeholder="Nombre completo" />
          </div>
          <div class="form-group">
            <label class="form-label" for="enroll-phone">Teléfono / WhatsApp</label>
            <input type="tel" class="form-control tabular" id="enroll-phone" value="${escapeHtml(lead ? lead.phone : '')}" placeholder="10 dígitos" />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="enroll-course">Curso a inscribir</label>
          <select class="form-control" id="enroll-course">${courseOptionsHtml}</select>
        </div>

        <div class="confirm-card" id="enroll-course-summary"></div>

        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="enroll-first-pay">Primer pago / Inscripción ($)</label>
            <input type="number" class="form-control tabular" id="enroll-first-pay" min="1" step="0.01" value="${Number(defaultCourse.minFirstPayment || defaultCourse.cost).toFixed(2)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="enroll-method">Método de pago</label>
            <select class="form-control" id="enroll-method">
              <option value="Efectivo">Efectivo</option>
              <option value="Tarjeta">Tarjeta</option>
              <option value="Transferencia">Transferencia</option>
              <option value="Aplazo">Aplazo</option>
            </select>
          </div>
        </div>

        <div class="ticket-meta-grid">
          <div class="form-group">
            <label class="form-label" for="enroll-start-date">Fecha de inicio</label>
            <input type="date" class="form-control tabular" id="enroll-start-date" value="${todayKey}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="enroll-photo-input">Foto para credencial (opcional)</label>
            <input type="file" class="form-control" id="enroll-photo-input" accept="image/*" style="padding-top: 6px;" />
          </div>
        </div>
      `,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Confirmar Inscripción',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const nameVal = document.getElementById('enroll-name').value.trim();
            const phoneVal = document.getElementById('enroll-phone').value.trim();
            const courseId = document.getElementById('enroll-course').value;
            const firstPay = Number(document.getElementById('enroll-first-pay').value || 0);
            const method = document.getElementById('enroll-method').value || 'Efectivo';
            const startDate = document.getElementById('enroll-start-date').value || todayKey;

            const course = state.courses.find((c) => c.id === courseId);
            if (!nameVal || !phoneVal) {
              showToast('Ingresa el nombre y teléfono de la alumna.', 'error');
              return;
            }
            if (!course) {
              showToast('Selecciona un curso válido.', 'error');
              return;
            }
            if (!Number.isFinite(firstPay) || firstPay <= 0) {
              showToast('El primer pago debe ser mayor a $0.00.', 'error');
              return;
            }
            if (firstPay > course.cost) {
              showToast('El pago no puede superar el costo total del curso.', 'error');
              return;
            }

            const now = new Date();
            const matricula = generateUniqueMatricula();
            const endDate = addDaysToDateKey(startDate, course.durationDays);
            const credentialValidUntil = addOneYearDateKey(startDate);
            const remaining = Math.max(0, Number(course.cost) - firstPay);

            const student = {
              id: generateId('stu'),
              matricula,
              name: nameVal,
              phone: phoneVal,
              courseId: course.id,
              courseName: course.name,
              courseCost: Number(course.cost),
              durationDays: Number(course.durationDays),
              modality: course.modality || '',
              startDate,
              endDate,
              credentialValidUntil,
              photo: pendingPhotoDataUrl,
              paidTotal: firstPay,
              remaining,
              payments: [
                {
                  id: generateId('apay'),
                  amount: firstPay,
                  method,
                  concept: 'Primer pago / Inscripción',
                  dateKey: getLocalDateKey(now),
                  timestamp: now.toISOString(),
                },
              ],
              createdAt: now.toISOString(),
              createdDateKey: getLocalDateKey(now),
            };

            state.students.unshift(student);

            if (lead) {
              lead.status = 'Inscrita';
              lead.convertedToStudentId = student.id;
              lead.history = lead.history || [];
              lead.history.unshift({
                dateKey: getLocalDateKey(now),
                timestamp: now.toISOString(),
                note: `Convertida a alumna (${matricula}) con primer pago de ${formatMoney(firstPay)}.`,
              });
            }

            saveState();
            closeModal();
            renderAll();
            switchTab('alumnas');
            openCredentialModal(student.id);
            showToast(`Alumna inscrita con matrícula ${matricula}.`, 'success');
          },
        },
      ],
    });

    const updateSummary = () => {
      const cId = document.getElementById('enroll-course').value;
      const c = state.courses.find((x) => x.id === cId);
      const sumEl = document.getElementById('enroll-course-summary');
      if (!c || !sumEl) return;
      sumEl.innerHTML = `
        <div class="confirm-row"><span>Costo total del curso</span><strong class="tabular">${formatMoney(c.cost)}</strong></div>
        <div class="confirm-row"><span>Duración</span><strong class="tabular">${c.durationDays} días</strong></div>
        ${c.modality ? `<div class="confirm-row"><span>Modalidad</span><strong>${escapeHtml(c.modality)}</strong></div>` : ''}
      `;
    };
    updateSummary();

    document.getElementById('enroll-course').addEventListener('change', (e) => {
      updateSummary();
      const c = state.courses.find((x) => x.id === e.target.value);
      if (c) {
        document.getElementById('enroll-first-pay').value = Number(c.minFirstPayment || c.cost).toFixed(2);
      }
    });

    document.getElementById('enroll-photo-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (file) pendingPhotoDataUrl = await compressImageFile(file);
    });
  }

  function openStudentPaymentsModal(studentId) {
    const stu = state.students.find((s) => s.id === studentId);
    if (!stu) return;

    const paymentsRows = (stu.payments || [])
      .map(
        (p) => `
          <div class="confirm-row">
            <span>${escapeHtml(p.dateKey)} · ${escapeHtml(p.concept)} (${escapeHtml(p.method)})</span>
            <strong class="tabular" style="color:var(--success);">${formatMoney(p.amount)}</strong>
          </div>
        `
      )
      .join('');

    const isPaidFull = Number(stu.remaining || 0) <= 0;

    openModal({
      title: `Pagos · ${stu.name} (${stu.matricula})`,
      bodyHtml: `
        <div class="confirm-card">
          <div class="confirm-row"><span>Curso</span><strong>${escapeHtml(stu.courseName)}</strong></div>
          <div class="confirm-row"><span>Costo total</span><strong class="tabular">${formatMoney(stu.courseCost)}</strong></div>
          <div class="confirm-row"><span>Total abonado</span><strong class="tabular" style="color:var(--success);">${formatMoney(stu.paidTotal)}</strong></div>
          <div class="confirm-row"><span>Saldo pendiente</span><strong class="tabular" style="color:var(--accent-primary-hover);">${formatMoney(stu.remaining)}</strong></div>
          <div class="confirm-items-list">${paymentsRows}</div>
        </div>

        ${
          isPaidFull
            ? '<div class="badge badge-success" style="justify-content:center; padding:8px;">✓ Curso liquidado al 100%</div>'
            : `
              <div class="ticket-meta-grid">
                <div class="form-group">
                  <label class="form-label" for="stu-add-pay-amount">Nuevo abono ($)</label>
                  <input type="number" class="form-control tabular" id="stu-add-pay-amount" min="1" max="${stu.remaining}" step="0.01" value="${Number(stu.remaining).toFixed(2)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="stu-add-pay-method">Método de pago</label>
                  <select class="form-control" id="stu-add-pay-method">
                    <option value="Efectivo">Efectivo</option>
                    <option value="Tarjeta">Tarjeta</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Aplazo">Aplazo</option>
                  </select>
                </div>
                <div class="form-group full-span">
                  <label class="form-label" for="stu-add-pay-concept">Concepto</label>
                  <input type="text" class="form-control" id="stu-add-pay-concept" value="Abono / Colegiatura" />
                </div>
              </div>
            `
        }
      `,
      buttons: [
        { label: 'Cerrar', className: 'btn btn-secondary' },
        ...(isPaidFull
          ? []
          : [
              {
                label: 'Registrar Pago',
                className: 'btn btn-primary',
                closeOnClick: false,
                onClick: () => {
                  const amt = Number(document.getElementById('stu-add-pay-amount').value || 0);
                  const method = document.getElementById('stu-add-pay-method').value || 'Efectivo';
                  const concept = document.getElementById('stu-add-pay-concept').value.trim() || 'Abono';

                  if (!Number.isFinite(amt) || amt <= 0 || amt > stu.remaining + 0.001) {
                    showToast(`Ingresa un monto válido entre $1.00 y ${formatMoney(stu.remaining)}.`, 'error');
                    return;
                  }

                  const now = new Date();
                  stu.payments.push({
                    id: generateId('apay'),
                    amount: amt,
                    method,
                    concept,
                    dateKey: getLocalDateKey(now),
                    timestamp: now.toISOString(),
                  });
                  stu.paidTotal += amt;
                  stu.remaining = Math.max(0, Number(stu.courseCost) - stu.paidTotal);

                  saveState();
                  closeModal();
                  renderAll();
                  showToast(`Pago de ${formatMoney(amt)} registrado a ${stu.matricula}.`, 'success');
                },
              },
            ]),
      ],
    });
  }

  function confirmDeleteStudent(studentId) {
    const stu = state.students.find((s) => s.id === studentId);
    if (!stu) return;
    openModal({
      title: 'Eliminar Alumna',
      bodyHtml: `<p>¿Seguro que deseas eliminar el registro de <strong>${escapeHtml(stu.name)}</strong> (${escapeHtml(stu.matricula)})?</p>`,
      buttons: [
        { label: 'Cancelar', className: 'btn btn-secondary' },
        {
          label: 'Eliminar',
          className: 'btn btn-primary',
          onClick: () => {
            state.students = state.students.filter((s) => s.id !== studentId);
            saveState();
            renderAll();
            showToast(`Alumna ${stu.matricula} eliminada.`, 'info');
          },
        },
      ],
    });
  }

  // =========================================================================
  // CREDENCIAL DE ALUMNA (DOM + Descargar / Copiar PNG)
  // =========================================================================

  function renderCredentialHtml(stu) {
    const photoHtml = stu.photo
      ? `<img src="${escapeHtml(stu.photo)}" alt="${escapeHtml(stu.name)}" />`
      : `<span class="id-photo-monogram">${escapeHtml(stu.name.charAt(0).toUpperCase())}</span>`;

    const statusText = Number(stu.remaining || 0) <= 0 ? 'Curso Liquidado' : 'Alumna Activa';

    return `
      <div class="id-card-header">
        <div class="id-card-brand">
          <img src="imagenes/logo.png" alt="Total Beauty" class="id-card-logo" />
          <div class="id-card-brand-text">
            <span>Academia de Belleza</span>
            <strong>Total Beauty</strong>
          </div>
        </div>
        <span class="id-card-role-pill">Alumna Oficial</span>
      </div>

      <div class="id-card-body">
        <div class="id-photo-box">${photoHtml}</div>
        <div class="id-info-col">
          <div class="id-field">
            <span>Nombre de la alumna</span>
            <strong>${escapeHtml(stu.name)}</strong>
          </div>
          <div class="id-field">
            <span>Número de Matrícula</span>
            <span class="id-matricula-highlight tabular">${escapeHtml(stu.matricula)}</span>
          </div>
          <div class="id-field">
            <span>Curso</span>
            <strong>${escapeHtml(stu.courseName)} (${stu.durationDays} días)</strong>
          </div>
          <div class="id-field">
            <span>Vigencia (1 año)</span>
            <strong class="tabular">${escapeHtml(getCredentialValidityRange(stu).validFrom)} al ${escapeHtml(getCredentialValidityRange(stu).validUntil)}</strong>
          </div>
        </div>
      </div>

      <div class="id-card-footer">
        <span>Tel: <strong class="tabular">${escapeHtml(stu.phone)}</strong></span>
        <span class="badge badge-success">${statusText}</span>
      </div>
    `;
  }

  function openCredentialModal(studentId) {
    const stu = state.students.find((s) => s.id === studentId);
    if (!stu) return;
    state.activeCredentialStudentId = studentId;
    document.getElementById('credential-capture-area').innerHTML = renderCredentialHtml(stu);
    document.getElementById('credential-modal').classList.add('open');
  }

  function closeCredentialModal() {
    document.getElementById('credential-modal').classList.remove('open');
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      const timer = setTimeout(() => resolve(null), 1200);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  async function renderCredentialToBlob(stu) {
    const assets = window.TB_ASSETS || {};
    const logoSrc = window.location.protocol === 'file:' && assets.logo ? assets.logo : 'imagenes/logo.png';
    let logoImg = await loadImage(logoSrc);
    if (!logoImg && assets.logo) logoImg = await loadImage(assets.logo);
    const stuImg = stu.photo ? await loadImage(stu.photo) : null;

    const w = 460;
    const h = 290;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Header
    const headGrad = ctx.createLinearGradient(0, 0, w, 82);
    headGrad.addColorStop(0, '#161219');
    headGrad.addColorStop(1, '#261e2b');
    ctx.fillStyle = headGrad;
    ctx.fillRect(0, 0, w, 82);

    ctx.fillStyle = '#b8864b';
    ctx.fillRect(0, 79, w, 3);

    if (logoImg) {
      const ratio = Math.min(54 / logoImg.width, 54 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, 18 + (54 - dw) / 2, 13 + (54 - dh) / 2, dw, dh);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#b8864b';
    ctx.font = '700 9.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('ACADEMIA DE BELLEZA', 82, 32);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px Georgia, serif';
    ctx.fillText('Total Beauty', 82, 54);

    // Role Pill
    drawRoundedRect(ctx, w - 128, 28, 110, 24, 12);
    ctx.fillStyle = 'rgba(184,134,75,0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(244,217,155,0.5)';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4d99b';
    ctx.font = '700 9.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('ALUMNA OFICIAL', w - 73, 43);

    // Photo Box
    drawRoundedRect(ctx, 20, 102, 104, 124, 12);
    ctx.fillStyle = '#1b1520';
    ctx.fill();
    ctx.strokeStyle = '#b8864b';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (stuImg) {
      ctx.save();
      drawRoundedRect(ctx, 22, 104, 100, 120, 10);
      ctx.clip();
      const r = Math.max(100 / stuImg.width, 120 / stuImg.height);
      const dw = stuImg.width * r;
      const dh = stuImg.height * r;
      ctx.drawImage(stuImg, 22 + (100 - dw) / 2, 104 + (120 - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f0cf87';
      ctx.font = '700 38px Georgia, serif';
      ctx.fillText(stu.name.charAt(0).toUpperCase(), 72, 176);
    }

    // Info Column
    const ix = 140;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8c8291';
    ctx.font = '700 9px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('NOMBRE DE LA ALUMNA', ix, 114);
    ctx.fillStyle = '#1a161d';
    ctx.font = '700 14px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(String(stu.name).slice(0, 32), ix, 130);

    ctx.fillStyle = '#8c8291';
    ctx.font = '700 9px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('NÚMERO DE MATRÍCULA', ix, 150);
    drawRoundedRect(ctx, ix, 155, 165, 24, 6);
    ctx.fillStyle = 'rgba(184,134,75,0.14)';
    ctx.fill();
    ctx.fillStyle = '#8a5e2b';
    ctx.font = '700 12.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(stu.matricula, ix + 8, 171);

    ctx.fillStyle = '#8c8291';
    ctx.font = '700 9px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('CURSO', ix, 195);
    ctx.fillStyle = '#1a161d';
    ctx.font = '600 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`${String(stu.courseName).slice(0, 28)} (${stu.durationDays} días)`, ix, 210);

    const validity = getCredentialValidityRange(stu);
    ctx.fillStyle = '#8c8291';
    ctx.font = '700 9px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('VIGENCIA (1 AÑO)', ix, 228);
    ctx.fillStyle = '#1a161d';
    ctx.font = '600 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`${validity.validFrom} al ${validity.validUntil}`, ix, 242);

    // Footer
    ctx.fillStyle = '#faf7f2';
    ctx.fillRect(0, h - 38, w, 38);
    ctx.strokeStyle = '#e7dfd4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h - 38);
    ctx.lineTo(w, h - 38);
    ctx.stroke();

    ctx.fillStyle = '#5e5563';
    ctx.font = '600 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(`Tel: ${stu.phone}`, 20, h - 15);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#247a53';
    ctx.font = '700 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(Number(stu.remaining || 0) <= 0 ? 'Curso Liquidado' : 'Alumna Activa', w - 20, h - 15);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo exportar credencial'));
      }, 'image/png');
    });
  }

  // =========================================================================
  // TAB 2: LEADS / PROSPECTOS
  // =========================================================================

  function renderLeadsTab() {
    const courseSelect = document.getElementById('lead-course');
    if (state.courses.length === 0) {
      courseSelect.innerHTML = '<option value="">Sin cursos configurados aún</option>';
    } else {
      courseSelect.innerHTML =
        '<option value="">Por definir</option>' +
        state.courses.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${formatMoney(c.cost)})</option>`).join('');
    }

    document.querySelectorAll('[data-lead-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.leadFilter === state.leadFilter);
    });

    const query = state.leadSearch.trim().toLowerCase();
    const filtered = state.leads.filter((l) => {
      const isEnrolled = l.status === 'Inscrita';
      const matchesFilter =
        state.leadFilter === 'all' ||
        (state.leadFilter === 'active' && !isEnrolled) ||
        (state.leadFilter === 'enrolled' && isEnrolled);
      const matchesQuery =
        !query ||
        l.name.toLowerCase().includes(query) ||
        l.phone.toLowerCase().includes(query) ||
        (l.courseName || '').toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });

    document.getElementById('lead-count-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'lead' : 'leads'}`;
    const container = document.getElementById('leads-table-container');

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>${state.leads.length === 0 ? 'Sin leads registrados' : 'Sin coincidencias'}</h3>
          <p>Registra prospectos a la izquierda para darles seguimiento y convertirlos en alumnas con su primer pago.</p>
        </div>
      `;
      return;
    }

    const statuses = ['Nuevo', 'Contactada', 'Interesada', 'En espera', 'Descartada'];

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Prospecto</th>
            <th>Curso de Interés</th>
            <th>Medio</th>
            <th>Estado</th>
            <th>Última Nota</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((lead) => {
              const isEnrolled = lead.status === 'Inscrita';
              const lastNote = lead.history && lead.history[0] ? lead.history[0].note : '—';
              const statusControl = isEnrolled
                ? '<span class="badge badge-success">Inscrita · Alumna</span>'
                : `
                  <select class="inline-select" data-lead-status="${escapeHtml(lead.id)}">
                    ${statuses
                      .map((s) => `<option value="${s}" ${lead.status === s ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                `;

              return `
                <tr>
                  <td>
                    <strong>${escapeHtml(lead.name)}</strong>
                    <div class="tabular" style="font-size:11px; color:var(--text-secondary);">${escapeHtml(lead.phone)}</div>
                  </td>
                  <td>${escapeHtml(lead.courseName || 'Por definir')}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(lead.source)}</span></td>
                  <td>${statusControl}</td>
                  <td style="max-width:210px; font-size:11.5px; color:var(--text-secondary);">${escapeHtml(lastNote)}</td>
                  <td class="text-right">
                    <button type="button" class="btn-edit-ghost" data-lead-notes="${escapeHtml(lead.id)}">Seguimiento</button>
                    ${
                      isEnrolled
                        ? ''
                        : `<button type="button" class="btn-edit-ghost" data-enroll-lead="${escapeHtml(lead.id)}" style="color:var(--success);">1er Pago → Alumna</button>`
                    }
                    <button type="button" class="btn-danger-ghost" data-del-lead="${escapeHtml(lead.id)}">Eliminar</button>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function handleAddLead(e) {
    e.preventDefault();
    const nameInput = document.getElementById('lead-name');
    const phoneInput = document.getElementById('lead-phone');
    const courseSelect = document.getElementById('lead-course');
    const sourceSelect = document.getElementById('lead-source');
    const noteInput = document.getElementById('lead-note');

    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    const courseId = courseSelect.value;
    const course = state.courses.find((c) => c.id === courseId);
    const note = noteInput.value.trim();

    if (!name || !phone) {
      showToast('Ingresa el nombre y teléfono del prospecto.', 'error');
      return;
    }

    const now = new Date();
    const dateKey = getLocalDateKey(now);
    state.leads.unshift({
      id: generateId('lead'),
      name,
      phone,
      courseId: course ? course.id : '',
      courseName: course ? course.name : 'Por definir',
      source: sourceSelect.value || 'WhatsApp',
      status: 'Nuevo',
      history: note ? [{ dateKey, timestamp: now.toISOString(), note }] : [],
      createdAt: now.toISOString(),
      createdDateKey: dateKey,
      convertedToStudentId: null,
    });

    saveState();
    nameInput.value = '';
    phoneInput.value = '';
    noteInput.value = '';
    renderAll();
    showToast(`Lead "${name}" registrado para seguimiento.`, 'success');
  }

  function openLeadNotesModal(leadId) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;

    const historyHtml =
      lead.history && lead.history.length > 0
        ? lead.history
            .map(
              (h) => `
                <div class="lead-history-item">
                  <span>${escapeHtml(h.dateKey)} · ${formatTime(h.timestamp)}</span>
                  <div>${escapeHtml(h.note)}</div>
                </div>
              `
            )
            .join('')
        : '<div style="font-size:12px; color:var(--text-muted);">Aún no hay notas registradas.</div>';

    openModal({
      title: `Seguimiento · ${lead.name}`,
      bodyHtml: `
        <div style="font-size:12.5px; color:var(--text-secondary);">
          Tel: <strong class="tabular">${escapeHtml(lead.phone)}</strong> · Interés: <strong>${escapeHtml(lead.courseName)}</strong>
        </div>
        <div class="lead-history-list">${historyHtml}</div>
        <div class="form-group">
          <label class="form-label" for="modal-lead-new-note">Agregar nota de seguimiento</label>
          <textarea class="form-control" id="modal-lead-new-note" rows="2" placeholder="Ej. Se le enviaron fechas disponibles..."></textarea>
        </div>
      `,
      buttons: [
        { label: 'Cerrar', className: 'btn btn-secondary' },
        {
          label: 'Guardar Nota',
          className: 'btn btn-primary',
          closeOnClick: false,
          onClick: () => {
            const noteText = document.getElementById('modal-lead-new-note').value.trim();
            if (!noteText) {
              showToast('Escribe una nota para guardar.', 'error');
              return;
            }
            const now = new Date();
            lead.history = lead.history || [];
            lead.history.unshift({
              dateKey: getLocalDateKey(now),
              timestamp: now.toISOString(),
              note: noteText,
            });
            saveState();
            closeModal();
            renderAll();
            showToast('Nota de seguimiento guardada.', 'success');
          },
        },
      ],
    });
  }

  // =========================================================================
  // TAB 3: PAGOS DE ACADEMIA
  // =========================================================================

  function renderPaymentsTab() {
    const allPayments = [];
    state.students.forEach((stu) => {
      (stu.payments || []).forEach((p) => {
        allPayments.push({
          ...p,
          studentId: stu.id,
          studentName: stu.name,
          matricula: stu.matricula,
          courseName: stu.courseName,
        });
      });
    });

    allPayments.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const query = state.paySearch.trim().toLowerCase();
    const filtered = allPayments.filter((p) => {
      if (!query) return true;
      return (
        p.studentName.toLowerCase().includes(query) ||
        p.matricula.toLowerCase().includes(query) ||
        p.courseName.toLowerCase().includes(query) ||
        p.method.toLowerCase().includes(query)
      );
    });

    const totalSum = filtered.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    document.getElementById('aca-pay-total-badge').textContent = `Total recaudado: ${formatMoney(totalSum)}`;
    document.getElementById('aca-pay-count-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'pago' : 'pagos'}`;

    const container = document.getElementById('aca-pay-table-container');
    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin pagos registrados</h3>
          <p>Aquí aparecerán los primeros pagos y abonos registrados a las alumnas.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Fecha / Hora</th>
            <th>Matrícula</th>
            <th>Alumna</th>
            <th>Curso</th>
            <th>Concepto</th>
            <th>Método</th>
            <th class="text-right">Monto</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map(
              (p) => `
                <tr>
                  <td class="tabular">${escapeHtml(p.dateKey)} · ${formatTime(p.timestamp)}</td>
                  <td><strong class="tabular">${escapeHtml(p.matricula)}</strong></td>
                  <td><strong>${escapeHtml(p.studentName)}</strong></td>
                  <td>${escapeHtml(p.courseName)}</td>
                  <td>${escapeHtml(p.concept)}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(p.method)}</span></td>
                  <td class="text-right tabular"><strong style="color:var(--success);">${formatMoney(p.amount)}</strong></td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  // =========================================================================
  // TAB 4: CONFIGURACIÓN DE CURSOS
  // =========================================================================

  function renderConfigCoursesTab() {
    document.getElementById('aca-courses-badge').textContent = `${state.courses.length} ${state.courses.length === 1 ? 'curso' : 'cursos'}`;
    const container = document.getElementById('aca-courses-container');

    if (state.courses.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="margin: 18px;">
          <h3>Sin cursos configurados</h3>
          <p>Agrega arriba los cursos disponibles con su costo, inscripción y duración en días.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Curso</th>
            <th>Modalidad / Horario</th>
            <th class="text-right">Costo Total ($)</th>
            <th class="text-right">1er Pago ($)</th>
            <th class="text-right">Duración (días)</th>
            <th class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${state.courses
            .map(
              (c) => `
                <tr>
                  <td><strong>${escapeHtml(c.name)}</strong></td>
                  <td>
                    <input type="text" class="inline-select" style="width:180px;" value="${escapeHtml(c.modality || '')}" placeholder="Modalidad" data-edit-course-modality="${escapeHtml(c.id)}" />
                  </td>
                  <td class="text-right">
                    <input type="number" class="inline-price-input tabular" min="0" step="0.01" value="${Number(c.cost).toFixed(2)}" data-edit-course-cost="${escapeHtml(c.id)}" />
                  </td>
                  <td class="text-right">
                    <input type="number" class="inline-price-input tabular" min="0" step="0.01" value="${Number(c.minFirstPayment || 0).toFixed(2)}" data-edit-course-min="${escapeHtml(c.id)}" />
                  </td>
                  <td class="text-right">
                    <input type="number" class="inline-price-input tabular" style="width:82px;" min="1" step="1" value="${Number(c.durationDays)}" data-edit-course-days="${escapeHtml(c.id)}" />
                  </td>
                  <td class="text-right">
                    <button type="button" class="btn-danger-ghost" data-del-course="${escapeHtml(c.id)}">Eliminar</button>
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  function handleAddCourse(e) {
    e.preventDefault();
    const nameInput = document.getElementById('course-name-input');
    const costInput = document.getElementById('course-cost-input');
    const daysInput = document.getElementById('course-days-input');
    const minPayInput = document.getElementById('course-minpay-input');
    const modInput = document.getElementById('course-modality-input');

    const name = nameInput.value.trim();
    const cost = Number(costInput.value);
    const durationDays = Number(daysInput.value);
    const minFirstPayment = Number(minPayInput.value || 0);
    const modality = modInput.value.trim();

    if (!name || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(durationDays) || durationDays < 1) {
      showToast('Completa el nombre, costo válido y duración mínima de 1 día.', 'error');
      return;
    }

    state.courses.push({
      id: generateId('crs'),
      name,
      cost,
      durationDays: Math.floor(durationDays),
      minFirstPayment: Number.isFinite(minFirstPayment) && minFirstPayment >= 0 ? minFirstPayment : 0,
      modality,
      createdAt: new Date().toISOString(),
    });

    saveState();
    nameInput.value = '';
    costInput.value = '';
    daysInput.value = '';
    minPayInput.value = '';
    modInput.value = '';
    renderAll();
    showToast(`Curso "${name}" agregado.`, 'success');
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

    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        closeSidebar();
      });
    });

    document.getElementById('btn-aca-logout').addEventListener('click', () => {
      sessionStorage.removeItem('tb_active_user');
      window.location.replace('index.html');
    });

    // Alumnas tab controls
    document.querySelectorAll('[data-stu-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.stuFilter = btn.dataset.stuFilter;
        renderStudentsTab();
      });
    });

    document.getElementById('stu-search').addEventListener('input', (e) => {
      state.stuSearch = e.target.value;
      renderStudentsTab();
    });

    document.getElementById('btn-direct-enroll').addEventListener('click', () => openEnrollModal(null));

    document.getElementById('stu-table-container').addEventListener('click', (e) => {
      const credBtn = e.target.closest('[data-cred-student]');
      if (credBtn) return openCredentialModal(credBtn.dataset.credStudent);

      const payBtn = e.target.closest('[data-pay-student]');
      if (payBtn) return openStudentPaymentsModal(payBtn.dataset.payStudent);

      const delBtn = e.target.closest('[data-del-student]');
      if (delBtn) return confirmDeleteStudent(delBtn.dataset.delStudent);
    });

    // Credential modal controls
    document.getElementById('btn-cred-close').addEventListener('click', closeCredentialModal);
    document.getElementById('credential-modal').addEventListener('click', (e) => {
      if (e.target.id === 'credential-modal') closeCredentialModal();
    });

    document.getElementById('cred-photo-upload').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || !state.activeCredentialStudentId) return;
      const stu = state.students.find((s) => s.id === state.activeCredentialStudentId);
      if (!stu) return;
      const compressed = await compressImageFile(file);
      e.target.value = '';
      if (!compressed) return;
      stu.photo = compressed;
      saveState();
      renderStudentsTab();
      openCredentialModal(stu.id);
      showToast('Foto de credencial actualizada.', 'success');
    });

    document.getElementById('btn-cred-download').addEventListener('click', async () => {
      const stu = state.students.find((s) => s.id === state.activeCredentialStudentId);
      if (!stu) return;
      try {
        const blob = await renderCredentialToBlob(stu);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `credencial-${stu.matricula}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        showToast('No se pudo generar la descarga de la credencial.', 'error');
      }
    });

    document.getElementById('btn-cred-copy').addEventListener('click', async () => {
      const stu = state.students.find((s) => s.id === state.activeCredentialStudentId);
      if (!stu || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
        showToast('Tu navegador no permite copiar imágenes directamente. Usa Descargar PNG.', 'error');
        return;
      }
      try {
        const blob = await renderCredentialToBlob(stu);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('Credencial copiada al portapapeles.', 'success');
      } catch {
        showToast('No se pudo copiar al portapapeles; puedes usar Descargar PNG.', 'error');
      }
    });

    // Leads controls
    document.getElementById('form-add-lead').addEventListener('submit', handleAddLead);

    document.querySelectorAll('[data-lead-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.leadFilter = btn.dataset.leadFilter;
        renderLeadsTab();
      });
    });

    document.getElementById('lead-search').addEventListener('input', (e) => {
      state.leadSearch = e.target.value;
      renderLeadsTab();
    });

    const leadsContainer = document.getElementById('leads-table-container');
    leadsContainer.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-lead-status]');
      if (!sel) return;
      const lead = state.leads.find((l) => l.id === sel.dataset.leadStatus);
      if (lead) {
        lead.status = sel.value;
        saveState();
        showToast(`Estado actualizado para "${lead.name}".`, 'info');
      }
    });

    leadsContainer.addEventListener('click', (e) => {
      const notesBtn = e.target.closest('[data-lead-notes]');
      if (notesBtn) return openLeadNotesModal(notesBtn.dataset.leadNotes);

      const enrollBtn = e.target.closest('[data-enroll-lead]');
      if (enrollBtn) {
        const lead = state.leads.find((l) => l.id === enrollBtn.dataset.enrollLead);
        if (lead) openEnrollModal(lead);
        return;
      }

      const delBtn = e.target.closest('[data-del-lead]');
      if (delBtn) {
        const id = delBtn.dataset.delLead;
        state.leads = state.leads.filter((l) => l.id !== id);
        saveState();
        renderAll();
        showToast('Lead eliminado.', 'info');
      }
    });

    // Payments search
    document.getElementById('aca-pay-search').addEventListener('input', (e) => {
      state.paySearch = e.target.value;
      renderPaymentsTab();
    });

    // Courses config
    document.getElementById('form-add-course').addEventListener('submit', handleAddCourse);
    const coursesContainer = document.getElementById('aca-courses-container');

    coursesContainer.addEventListener('change', (e) => {
      const modInput = e.target.closest('[data-edit-course-modality]');
      if (modInput) {
        const c = state.courses.find((x) => x.id === modInput.dataset.editCourseModality);
        if (c) {
          c.modality = modInput.value.trim();
          saveState();
          showToast('Modalidad actualizada.', 'success');
        }
        return;
      }

      const costInput = e.target.closest('[data-edit-course-cost]');
      if (costInput) {
        const c = state.courses.find((x) => x.id === costInput.dataset.editCourseCost);
        const val = Number(costInput.value);
        if (c && Number.isFinite(val) && val >= 0) {
          c.cost = val;
          saveState();
          renderLeadsTab();
          showToast(`Costo actualizado para "${c.name}".`, 'success');
        }
        return;
      }

      const minInput = e.target.closest('[data-edit-course-min]');
      if (minInput) {
        const c = state.courses.find((x) => x.id === minInput.dataset.editCourseMin);
        const val = Number(minInput.value);
        if (c && Number.isFinite(val) && val >= 0) {
          c.minFirstPayment = val;
          saveState();
          showToast('Primer pago actualizado.', 'success');
        }
        return;
      }

      const daysInput = e.target.closest('[data-edit-course-days]');
      if (daysInput) {
        const c = state.courses.find((x) => x.id === daysInput.dataset.editCourseDays);
        const val = Number(daysInput.value);
        if (c && Number.isFinite(val) && val >= 1) {
          c.durationDays = Math.floor(val);
          saveState();
          showToast(`Duración actualizada a ${c.durationDays} días.`, 'success');
        }
      }
    });

    coursesContainer.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-course]');
      if (!delBtn) return;
      const c = state.courses.find((x) => x.id === delBtn.dataset.delCourse);
      if (!c) return;
      openModal({
        title: 'Eliminar Curso',
        bodyHtml: `<p>¿Seguro que deseas eliminar el curso <strong>${escapeHtml(c.name)}</strong>?</p>`,
        buttons: [
          { label: 'Cancelar', className: 'btn btn-secondary' },
          {
            label: 'Eliminar',
            className: 'btn btn-primary',
            onClick: () => {
              state.courses = state.courses.filter((x) => x.id !== c.id);
              saveState();
              renderAll();
              showToast(`Curso "${c.name}" eliminado.`, 'info');
            },
          },
        ],
      });
    });

    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (!Object.values(STORAGE_KEYS).includes(ev.key)) return;
      state.courses = loadJson(STORAGE_KEYS.courses, []);
      state.leads = loadJson(STORAGE_KEYS.leads, []);
      state.students = loadJson(STORAGE_KEYS.students, []);
      state.nextMatricula = loadNumber(STORAGE_KEYS.nextMatricula, 1);
      renderAll();
    });
  }

  function init() {
    if (window.TBPageState) {
      const draft = window.TBPageState.loadDraft('aca_ui', null);
      if (draft) {
        if (draft.activeTab && TAB_META[draft.activeTab]) state.activeTab = draft.activeTab;
        if (draft.stuFilter) state.stuFilter = draft.stuFilter;
        if (typeof draft.stuSearch === 'string') state.stuSearch = draft.stuSearch;
        if (draft.leadFilter) state.leadFilter = draft.leadFilter;
        if (typeof draft.leadSearch === 'string') state.leadSearch = draft.leadSearch;
        if (typeof draft.paySearch === 'string') state.paySearch = draft.paySearch;
      }
    }
    applySidebarState();
    updateClock();
    setInterval(updateClock, 1000);
    bindEvents();
    renderAll();
    if (window.TBPageState) window.TBPageState.restoreInputs();
    if (state.activeTab !== 'alumnas') switchTab(state.activeTab);
    window.addEventListener('pagehide', persistAcaUiDraft);
    if (window.TBPageState) setTimeout(() => window.TBPageState.restoreScrolls(), 60);
    setupPageLoader();
  }

  init();
})();
