(function () {
  'use strict';

  const MODAL_ID = 'mob-fullscreen-sign-modal';
  const CANVAS_WIDTH = 1080;
  const CANVAS_HEIGHT = 385;

  let activeTarget = null;
  let modalEl = null;
  let stageEl = null;
  let signCanvas = null;
  let signCtx = null;
  let statusEl = null;
  let modalHasInk = false;
  let isDrawing = false;
  let lastPoint = null;
  let isPortraitRotated = false;
  let savedBodyOverflow = '';

  function isPortraitViewport() {
    const w = window.innerWidth || document.documentElement.clientWidth || 390;
    const h = window.innerHeight || document.documentElement.clientHeight || 844;
    return h > w;
  }

  function updateModalOrientationLayout() {
    if (!modalEl || !stageEl) return;
    isPortraitRotated = isPortraitViewport();
    stageEl.classList.toggle('is-portrait-rotated', isPortraitRotated);
    modalEl.dataset.orientation = isPortraitRotated ? 'portrait-rotated-landscape' : 'landscape';
  }

  function showModalHint(msg, isError) {
    if (!statusEl) return;
    statusEl.textContent = msg || 'Gira tu teléfono horizontalmente y traza tu firma sobre la línea';
    statusEl.classList.toggle('is-error', Boolean(isError));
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
            <span class="mob-sign-badge">Modo Horizontal</span>
            <h3 id="mob-sign-modal-title">Firma Autógrafa</h3>
          </div>
          <p class="mob-sign-hint" id="mob-sign-status-hint">Gira tu teléfono horizontalmente y traza tu firma sobre la línea</p>
        </header>

        <div class="mob-sign-canvas-area">
          <div class="mob-sign-card">
            <canvas id="mob-sign-canvas" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}"></canvas>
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
    signCanvas = document.getElementById('mob-sign-canvas');
    signCtx = signCanvas.getContext('2d');
    statusEl = document.getElementById('mob-sign-status-hint');

    bindModalDrawingEvents();
    bindModalActionButtons();

    window.addEventListener('resize', () => {
      if (modalEl && !modalEl.hidden) {
        updateModalOrientationLayout();
      }
    });
    window.addEventListener('orientationchange', () => {
      if (modalEl && !modalEl.hidden) {
        setTimeout(updateModalOrientationLayout, 80);
      }
    });

    return modalEl;
  }

  function getModalPoint(e) {
    const rect = signCanvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const u = (e.clientX - rect.left) / w;
    const v = (e.clientY - rect.top) / h;

    // When the stage is rotated +90deg in portrait viewport, screen Y maps along canvas X
    // and inverted screen X maps along canvas Y so strokes follow the finger upright in landscape.
    if (isPortraitRotated) {
      return {
        x: Math.max(0, Math.min(signCanvas.width, v * signCanvas.width)),
        y: Math.max(0, Math.min(signCanvas.height, (1 - u) * signCanvas.height)),
      };
    }

    return {
      x: Math.max(0, Math.min(signCanvas.width, u * signCanvas.width)),
      y: Math.max(0, Math.min(signCanvas.height, v * signCanvas.height)),
    };
  }

  function clearModalCanvas() {
    if (!signCtx || !signCanvas) return;
    signCtx.clearRect(0, 0, signCanvas.width, signCanvas.height);
    modalHasInk = false;
    isDrawing = false;
    lastPoint = null;
    if (stageEl) stageEl.classList.remove('has-ink');
    showModalHint('Gira tu teléfono horizontalmente y traza tu firma sobre la línea', false);
  }

  function bindModalDrawingEvents() {
    if (!signCanvas || !signCtx) return;

    signCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (signCanvas.setPointerCapture) {
        try { signCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
      isDrawing = true;
      const p = getModalPoint(e);
      lastPoint = p;
      signCtx.beginPath();
      signCtx.moveTo(p.x, p.y);
      signCtx.lineCap = 'round';
      signCtx.lineJoin = 'round';
      signCtx.strokeStyle = '#1b141e';
      signCtx.lineWidth = Math.max(3.4, signCanvas.width / 170);
      signCtx.lineTo(p.x + 0.1, p.y + 0.1);
      signCtx.stroke();
      modalHasInk = true;
      if (stageEl) stageEl.classList.add('has-ink');
      showModalHint('Traza tu firma y presiona Guardar cuando esté lista', false);
    });

    signCanvas.addEventListener('pointermove', (e) => {
      if (!isDrawing) return;
      e.preventDefault();
      const p = getModalPoint(e);
      if (lastPoint) {
        const midX = (lastPoint.x + p.x) / 2;
        const midY = (lastPoint.y + p.y) / 2;
        signCtx.quadraticCurveTo(lastPoint.x, lastPoint.y, midX, midY);
        signCtx.stroke();
        signCtx.beginPath();
        signCtx.moveTo(midX, midY);
      } else {
        signCtx.lineTo(p.x, p.y);
        signCtx.stroke();
      }
      lastPoint = p;
      modalHasInk = true;
    });

    const stopStroke = () => {
      if (!isDrawing) return;
      if (lastPoint) {
        signCtx.lineTo(lastPoint.x, lastPoint.y);
        signCtx.stroke();
      }
      isDrawing = false;
      lastPoint = null;
    };

    signCanvas.addEventListener('pointerup', stopStroke);
    signCanvas.addEventListener('pointercancel', stopStroke);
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

    // Notify js/ad.js closure controller that a signature was drawn, then paint clean bitmap.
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

  function openFullscreenSignModal(target) {
    ensureModal();
    activeTarget = target;
    clearModalCanvas();
    updateModalOrientationLayout();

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

    savedBodyOverflow = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
    modalEl.hidden = false;
    modalEl.classList.add('open');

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
    document.body.style.overflow = savedBodyOverflow;
    isDrawing = false;
    lastPoint = null;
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
      openBtn.addEventListener('click', () => openFullscreenSignModal(target));
    }

    if (wrap) {
      wrap.addEventListener('click', () => openFullscreenSignModal(target));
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
