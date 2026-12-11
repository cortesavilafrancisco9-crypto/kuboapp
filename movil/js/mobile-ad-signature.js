(function () {
  'use strict';

  const MODAL_ID = 'mob-fullscreen-sign-modal';
  const DEFAULT_WIDTH = 1080;
  const DEFAULT_HEIGHT = 385;

  let activeTarget = null;
  let modalEl = null;
  let stageEl = null;
  let cardEl = null;
  let signCanvas = null;
  let signCtx = null;
  let statusEl = null;

  let modalHasInk = false;
  let isDrawing = false;
  let activeInputSource = ''; // 'touch' | 'pointer'
  let activeTouchId = null;
  let lastPoint = null;
  let lastMid = null;
  let currentLineWidth = 4.2;
  let isPortraitRotated = false;
  let savedScrollY = 0;

  function getViewportSize() {
    const w = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 390;
    const h = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 844;
    return { w, h };
  }

  function isPortraitViewport() {
    const { w, h } = getViewportSize();
    return h > w;
  }

  function showModalHint(msg, isError) {
    if (!statusEl) return;
    statusEl.textContent = msg || 'Gira tu teléfono horizontalmente y traza tu firma sobre la línea';
    statusEl.classList.toggle('is-error', Boolean(isError));
  }

  function syncCanvasResolution(preserveExisting) {
    if (!signCanvas || !signCtx) return;

    let snapshot = '';
    if (preserveExisting && modalHasInk) {
      try {
        snapshot = signCanvas.toDataURL('image/png');
      } catch (_) {}
    }

    let targetW = DEFAULT_WIDTH;
    let targetH = DEFAULT_HEIGHT;

    try {
      const box = cardEl || signCanvas;
      const rect = box.getBoundingClientRect();
      if (rect && rect.width > 40 && rect.height > 40) {
        // When rotated +90deg in CSS, visual horizontal width is rect.height and visual height is rect.width.
        const visW = isPortraitRotated ? rect.height : rect.width;
        const visH = isPortraitRotated ? rect.width : rect.height;
        const dpr = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 2));
        targetW = Math.max(600, Math.round(visW * dpr));
        targetH = Math.max(220, Math.round(visH * dpr));
      }
    } catch (_) {}

    if (signCanvas.width !== targetW || signCanvas.height !== targetH) {
      signCanvas.width = targetW;
      signCanvas.height = targetH;
      if (snapshot) {
        const img = new Image();
        img.onload = () => {
          if (!signCtx || !signCanvas) return;
          signCtx.clearRect(0, 0, signCanvas.width, signCanvas.height);
          const ratio = Math.min(signCanvas.width / img.width, signCanvas.height / img.height);
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          signCtx.drawImage(img, (signCanvas.width - dw) / 2, (signCanvas.height - dh) / 2, dw, dh);
        };
        img.src = snapshot;
      }
    }
  }

  function updateModalOrientationLayout(preserveInk = false) {
    if (!modalEl || !stageEl) return;
    const { w, h } = getViewportSize();
    isPortraitRotated = isPortraitViewport();

    modalEl.style.width = `${w}px`;
    modalEl.style.height = `${h}px`;

    stageEl.classList.toggle('is-portrait-rotated', isPortraitRotated);
    modalEl.dataset.orientation = isPortraitRotated ? 'portrait-rotated-landscape' : 'landscape';

    if (isPortraitRotated) {
      stageEl.style.width = `${h}px`;
      stageEl.style.height = `${w}px`;
    } else {
      stageEl.style.width = `${w}px`;
      stageEl.style.height = `${h}px`;
    }

    syncCanvasResolution(preserveInk);
  }

  function ensureModal() {
    if (modalEl) return modalEl;

    modalEl = document.createElement('div');
    modalEl.id = MODAL_ID;
    modalEl.className = 'mob-sign-modal';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.setAttribute('aria-labelledby', 'mob-sign-modal-title');
    modalEl.hidden = true;

    modalEl.innerHTML = `
      <div class="mob-sign-stage" id="mob-sign-stage">
        <header class="mob-sign-header">
          <div class="mob-sign-heading">
            <span class="mob-sign-badge">Horizontal</span>
            <h3 id="mob-sign-modal-title">Firma Autógrafa</h3>
          </div>
          <p class="mob-sign-hint" id="mob-sign-status-hint">Gira tu teléfono horizontalmente y firma sobre la línea</p>
        </header>

        <div class="mob-sign-canvas-area">
          <div class="mob-sign-card" id="mob-sign-card">
            <canvas id="mob-sign-canvas" width="${DEFAULT_WIDTH}" height="${DEFAULT_HEIGHT}"></canvas>
            <div class="mob-sign-baseline" aria-hidden="true">
              <span>Firma sobre esta línea</span>
            </div>
          </div>
        </div>

        <footer class="mob-sign-actions">
          <button type="button" class="btn btn-secondary mob-sign-btn mob-sign-btn-cancel" id="btn-mob-sign-cancel">Cancelar</button>
          <button type="button" class="btn btn-secondary mob-sign-btn mob-sign-btn-retry" id="btn-mob-sign-retry">Reintentar</button>
          <button type="button" class="btn btn-primary mob-sign-btn mob-sign-btn-save" id="btn-mob-sign-save">Guardar</button>
        </footer>
      </div>
    `;

    document.body.appendChild(modalEl);

    stageEl = document.getElementById('mob-sign-stage');
    cardEl = document.getElementById('mob-sign-card');
    signCanvas = document.getElementById('mob-sign-canvas');
    signCtx = signCanvas.getContext('2d');
    statusEl = document.getElementById('mob-sign-status-hint');

    bindModalDrawingEvents();
    bindModalActionButtons();

    // Prevent any background scroll or pull-to-refresh inside the fullscreen overlay.
    modalEl.addEventListener(
      'touchmove',
      (e) => {
        if (!modalEl.hidden) {
          e.preventDefault();
        }
      },
      { passive: false }
    );

    window.addEventListener('resize', () => {
      if (modalEl && !modalEl.hidden) {
        updateModalOrientationLayout(true);
      }
    });
    window.addEventListener('orientationchange', () => {
      if (modalEl && !modalEl.hidden) {
        setTimeout(() => updateModalOrientationLayout(true), 120);
      }
    });

    return modalEl;
  }

  function getModalPointFromCoords(clientX, clientY) {
    const rect = signCanvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const u = Math.max(0, Math.min(1, (clientX - rect.left) / w));
    const v = Math.max(0, Math.min(1, (clientY - rect.top) / h));

    if (isPortraitRotated) {
      return {
        x: v * signCanvas.width,
        y: (1 - u) * signCanvas.height,
      };
    }

    return {
      x: u * signCanvas.width,
      y: v * signCanvas.height,
    };
  }

  function getBasePenWidth() {
    return Math.max(3.6, Math.min(7.5, signCanvas.width / 220));
  }

  function clearModalCanvas() {
    if (!signCtx || !signCanvas) return;
    signCtx.clearRect(0, 0, signCanvas.width, signCanvas.height);
    modalHasInk = false;
    isDrawing = false;
    activeInputSource = '';
    activeTouchId = null;
    lastPoint = null;
    lastMid = null;
    if (stageEl) stageEl.classList.remove('has-ink');
    showModalHint('Gira tu teléfono horizontalmente y firma sobre la línea', false);
  }

  function beginStrokeAt(p) {
    const baseW = getBasePenWidth();
    currentLineWidth = baseW;
    isDrawing = true;
    lastPoint = p;
    lastMid = p;
    modalHasInk = true;

    signCtx.fillStyle = '#1b141e';
    signCtx.beginPath();
    signCtx.arc(p.x, p.y, baseW / 2, 0, Math.PI * 2);
    signCtx.fill();

    if (stageEl) stageEl.classList.add('has-ink');
    showModalHint('Traza tu firma y presiona Guardar cuando esté lista', false);
  }

  function extendStrokeTo(p) {
    if (!isDrawing || !lastPoint || !lastMid) return;
    const dx = p.x - lastPoint.x;
    const dy = p.y - lastPoint.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1.1) return;

    const baseW = getBasePenWidth();
    const targetW = Math.max(baseW * 0.72, Math.min(baseW * 1.24, baseW * (1.18 - Math.min(0.45, dist / 65))));
    currentLineWidth = currentLineWidth * 0.65 + targetW * 0.35;

    const mid = {
      x: (lastPoint.x + p.x) / 2,
      y: (lastPoint.y + p.y) / 2,
    };

    signCtx.strokeStyle = '#1b141e';
    signCtx.lineCap = 'round';
    signCtx.lineJoin = 'round';
    signCtx.lineWidth = currentLineWidth;
    signCtx.beginPath();
    signCtx.moveTo(lastMid.x, lastMid.y);
    signCtx.quadraticCurveTo(lastPoint.x, lastPoint.y, mid.x, mid.y);
    signCtx.stroke();

    lastMid = mid;
    lastPoint = p;
    modalHasInk = true;
  }

  function finishStroke() {
    if (!isDrawing) return;
    if (lastPoint && lastMid) {
      signCtx.strokeStyle = '#1b141e';
      signCtx.lineCap = 'round';
      signCtx.lineJoin = 'round';
      signCtx.lineWidth = currentLineWidth;
      signCtx.beginPath();
      signCtx.moveTo(lastMid.x, lastMid.y);
      signCtx.lineTo(lastPoint.x, lastPoint.y);
      signCtx.stroke();
    }
    isDrawing = false;
    activeInputSource = '';
    activeTouchId = null;
    lastPoint = null;
    lastMid = null;
  }

  function findTouchById(touchList, id) {
    if (!touchList) return null;
    for (let i = 0; i < touchList.length; i += 1) {
      if (touchList[i].identifier === id) return touchList[i];
    }
    return null;
  }

  function bindModalDrawingEvents() {
    if (!signCanvas || !signCtx) return;

    // 1. Primary native Touch Events with { passive: false } for reliable smooth curves on iPhone & Android.
    signCanvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        const touch = e.changedTouches && e.changedTouches[0];
        if (!touch) return;
        activeInputSource = 'touch';
        activeTouchId = touch.identifier;
        beginStrokeAt(getModalPointFromCoords(touch.clientX, touch.clientY));
      },
      { passive: false }
    );

    signCanvas.addEventListener(
      'touchmove',
      (e) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (!isDrawing || activeInputSource !== 'touch') return;
        const touch = findTouchById(e.touches, activeTouchId) || (e.changedTouches && e.changedTouches[0]);
        if (!touch) return;
        extendStrokeTo(getModalPointFromCoords(touch.clientX, touch.clientY));
      },
      { passive: false }
    );

    const handleTouchEnd = (e) => {
      if (e.cancelable) e.preventDefault();
      if (activeInputSource !== 'touch') return;
      const ended = findTouchById(e.changedTouches, activeTouchId);
      if (ended) {
        extendStrokeTo(getModalPointFromCoords(ended.clientX, ended.clientY));
        finishStroke();
      } else if (!e.touches || e.touches.length === 0) {
        finishStroke();
      }
    };

    signCanvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    signCanvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    // 2. Pointer Events for stylus, mouse, DevTools mobile emulation, and fallback environments.
    signCanvas.addEventListener('pointerdown', (e) => {
      if (activeInputSource === 'touch' || e.pointerType === 'touch') return;
      if (e.preventDefault) e.preventDefault();
      if (signCanvas.setPointerCapture && e.pointerId != null) {
        try { signCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
      activeInputSource = 'pointer';
      beginStrokeAt(getModalPointFromCoords(e.clientX, e.clientY));
    });

    signCanvas.addEventListener('pointermove', (e) => {
      if (!isDrawing || activeInputSource !== 'pointer' || e.pointerType === 'touch') return;
      if (e.preventDefault) e.preventDefault();
      const samples = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
      if (samples && samples.length > 0) {
        samples.forEach((pt) => extendStrokeTo(getModalPointFromCoords(pt.clientX, pt.clientY)));
      } else {
        extendStrokeTo(getModalPointFromCoords(e.clientX, e.clientY));
      }
    });

    const handlePointerEnd = (e) => {
      if (activeInputSource !== 'pointer' || (e && e.pointerType === 'touch')) return;
      finishStroke();
    };

    signCanvas.addEventListener('pointerup', handlePointerEnd);
    signCanvas.addEventListener('pointercancel', handlePointerEnd);
  }

  function markTargetCanvasHasInk(targetCanvas) {
    const dispatchPointer = (type) => {
      try {
        if (typeof window.PointerEvent === 'function') {
          targetCanvas.dispatchEvent(new window.PointerEvent(type, { bubbles: true, clientX: 0, clientY: 0, pointerId: 1 }));
          return;
        }
      } catch (_) {}
      try {
        if (typeof Event === 'function') {
          targetCanvas.dispatchEvent(new Event(type, { bubbles: true }));
          return;
        }
      } catch (_) {}
      targetCanvas.dispatchEvent({ type, bubbles: true, clientX: 0, clientY: 0, preventDefault() {} });
    };

    dispatchPointer('pointerdown');
    dispatchPointer('pointerup');
  }

  function applyModalSignatureToTarget() {
    if (!activeTarget || !activeTarget.canvas || !signCanvas) return;
    if (!modalHasInk) {
      showModalHint('Traza tu firma antes de presionar Guardar.', true);
      return;
    }

    const targetCanvas = activeTarget.canvas;
    const guideEl = activeTarget.guide;

    // Notify js/ad.js closure controller that a signature was drawn, then paint crisp bitmap.
    markTargetCanvasHasInk(targetCanvas);

    const tCtx = targetCanvas.getContext('2d');
    if (tCtx) {
      tCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      const ratio = Math.min(targetCanvas.width / signCanvas.width, targetCanvas.height / signCanvas.height);
      const dw = signCanvas.width * ratio;
      const dh = signCanvas.height * ratio;
      tCtx.drawImage(signCanvas, (targetCanvas.width - dw) / 2, (targetCanvas.height - dh) / 2, dw, dh);
    }

    if (guideEl) guideEl.style.display = 'none';
    syncButtonState(activeTarget);
    closeModal();
  }

  function bindModalActionButtons() {
    const cancelBtn = document.getElementById('btn-mob-sign-cancel');
    const retryBtn = document.getElementById('btn-mob-sign-retry');
    const saveBtn = document.getElementById('btn-mob-sign-save');

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        closeModal();
      });
    }

    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        clearModalCanvas();
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        applyModalSignatureToTarget();
      });
    }
  }

  function targetCurrentlyHasSignature(target) {
    if (!target || !target.canvas) return false;
    if (target.guide && target.guide.style && target.guide.style.display === 'none') {
      return true;
    }
    try {
      const ctx = target.canvas.getContext('2d');
      if (!ctx) return false;
      const data = ctx.getImageData(0, 0, target.canvas.width, target.canvas.height).data;
      for (let i = 3; i < data.length; i += 16) {
        if (data[i] > 0) return true;
      }
    } catch (_) {}
    return false;
  }

  function syncButtonState(target) {
    if (!target || !target.openBtn) return;
    const hasSig = targetCurrentlyHasSignature(target);
    target.openBtn.textContent = hasSig ? '✍️ Volver a firmar' : '✍️ Firmar';
    target.openBtn.classList.toggle('has-signature', hasSig);
    if (target.wrap) {
      target.wrap.classList.toggle('has-signature', hasSig);
    }
  }

  function setBodyScrollLock(locked) {
    const root = document.documentElement;
    if (locked) {
      savedScrollY = window.scrollY || window.pageYOffset || 0;
      if (root && root.classList) root.classList.add('mob-sign-open');
      if (document.body && document.body.classList) document.body.classList.add('mob-sign-open');
    } else {
      if (root && root.classList) root.classList.remove('mob-sign-open');
      if (document.body && document.body.classList) document.body.classList.remove('mob-sign-open');
      if (savedScrollY && typeof window.scrollTo === 'function') {
        try { window.scrollTo(0, savedScrollY); } catch (_) {}
      }
    }
  }

  function openFullscreenSignModal(target) {
    ensureModal();
    activeTarget = target;
    modalHasInk = false;
    isDrawing = false;
    activeInputSource = '';
    activeTouchId = null;
    lastPoint = null;
    lastMid = null;

    setBodyScrollLock(true);
    modalEl.hidden = false;
    modalEl.classList.add('open');

    // Compute exact rotated stage & canvas dimensions after display becomes visible.
    updateModalOrientationLayout(false);
    clearModalCanvas();

    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        if (modalEl && !modalEl.hidden) {
          updateModalOrientationLayout(true);
        }
      });
    }

    // Preload existing signature into fullscreen canvas if user is updating an existing one.
    if (target && target.canvas && targetCurrentlyHasSignature(target)) {
      const ratio = Math.min(signCanvas.width / target.canvas.width, signCanvas.height / target.canvas.height);
      const dw = target.canvas.width * ratio;
      const dh = target.canvas.height * ratio;
      signCtx.drawImage(target.canvas, (signCanvas.width - dw) / 2, (signCanvas.height - dh) / 2, dw, dh);
      modalHasInk = true;
      if (stageEl) stageEl.classList.add('has-ink');
      showModalHint('Puedes conservar, Reintentar para borrar o Guardar', false);
    }

    if (window.screen && window.screen.orientation && typeof window.screen.orientation.lock === 'function') {
      try {
        const lockPromise = window.screen.orientation.lock('landscape');
        if (lockPromise && typeof lockPromise.catch === 'function') {
          lockPromise.catch(() => {});
        }
      } catch (_) {}
    }
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove('open');
    modalEl.hidden = true;
    setBodyScrollLock(false);
    isDrawing = false;
    activeInputSource = '';
    activeTouchId = null;
    lastPoint = null;
    lastMid = null;
    activeTarget = null;

    if (window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === 'function') {
      try { window.screen.orientation.unlock(); } catch (_) {}
    }
  }

  function attachSignatureField({ canvasId, clearBtnId, guideId, openBtnId, groupContainer }) {
    const canvas = document.getElementById(canvasId);
    const guide = document.getElementById(guideId);
    const clearBtn = document.getElementById(clearBtnId);
    if (!canvas) return null;

    const wrap = canvas.closest('.signature-pad-wrap');
    const group = groupContainer || (wrap ? wrap.parentElement : null);
    let openBtn = document.getElementById(openBtnId);

    if (!openBtn && group) {
      const header = group.querySelector('.admin-sections-header');
      openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.id = openBtnId;
      openBtn.className = 'btn btn-primary mob-sign-open-btn';
      openBtn.textContent = '✍️ Firmar';
      if (header && header.nextSibling) {
        group.insertBefore(openBtn, header.nextSibling);
      } else if (wrap) {
        group.insertBefore(openBtn, wrap);
      } else {
        group.appendChild(openBtn);
      }
    }

    const target = { canvas, guide, clearBtn, wrap, openBtn };
    if (canvas.dataset.mobSignBound === '1') {
      syncButtonState(target);
      return target;
    }
    canvas.dataset.mobSignBound = '1';

    if (openBtn) {
      openBtn.addEventListener('click', (e) => {
        if (e && e.preventDefault) e.preventDefault();
        openFullscreenSignModal(target);
      });
    }

    if (wrap) {
      wrap.addEventListener('click', (e) => {
        if (e && e.preventDefault) e.preventDefault();
        openFullscreenSignModal(target);
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        setTimeout(() => syncButtonState(target), 0);
      });
    }

    if (guide && typeof MutationObserver === 'function') {
      const guideObserver = new MutationObserver(() => syncButtonState(target));
      guideObserver.observe(guide, { attributes: true, attributeFilter: ['style'] });
    }

    syncButtonState(target);
    return target;
  }

  function initMobileSignatures() {
    attachSignatureField({
      canvasId: 'usr-signature-pad',
      clearBtnId: 'btn-clear-usr-signature',
      guideId: 'usr-signature-guide',
      openBtnId: 'btn-mob-open-usr-sign',
      groupContainer: document.getElementById('usr-signature-group'),
    });

    if (document.getElementById('modal-edit-signature-pad')) {
      attachSignatureField({
        canvasId: 'modal-edit-signature-pad',
        clearBtnId: 'btn-clear-modal-signature',
        guideId: 'modal-signature-guide',
        openBtnId: 'btn-mob-open-modal-sign',
      });
    }

    const modalBody = document.getElementById('modal-body');
    if (modalBody && typeof MutationObserver === 'function') {
      const bodyObserver = new MutationObserver(() => {
        if (document.getElementById('modal-edit-signature-pad')) {
          attachSignatureField({
            canvasId: 'modal-edit-signature-pad',
            clearBtnId: 'btn-clear-modal-signature',
            guideId: 'modal-signature-guide',
            openBtnId: 'btn-mob-open-modal-sign',
          });
        }
      });
      bodyObserver.observe(modalBody, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileSignatures);
  } else {
    initMobileSignatures();
  }
})();
