/* ============================================================================
   ARCHIVO DE ACTUALIZACIÓN MENSUAL DE ANIMACIONES — PLATAFORMA KUBO
   ----------------------------------------------------------------------------
   Para actualizar la ambientación de TODA la plataforma cada mes, modifica
   únicamente ACTIVE_THEME abajo (y guarda el archivo):

     'navidad'      -> Diciembre: Nieve cayendo suave + luces cálidas navideñas
     'ano-nuevo'    -> Enero: Destellos dorados festivos
     'san-valentin' -> Febrero: Corazones y brillos cálidos rosa-dorado
     'primavera'    -> Marzo-Mayo: Pétalos y destellos primaverales
     'verano'       -> Junio-Agosto: Destellos solares dorados
     'muertos'      -> Oct-Nov: Pétalos dorados de cempasúchil
     'ninguno'      -> Desactivar animaciones estacionales

   Puedes también ajustar flakeCount, bulbCount o label dentro de SEASON_PRESETS.
   ============================================================================ */

(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const ACTIVE_THEME = 'navidad';

  const SEASON_PRESETS = {
    navidad: {
      label: '❄ Navidad',
      showGarland: true,
      bulbColors: ['gold', 'pearl', 'pine', 'berry'],
      bulbCount: 34,
      flakeCount: 44,
      glyphs: ['❄', '❅', '❆', '✻', '✦'],
    },
    'ano-nuevo': {
      label: '✨ Feliz Año Nuevo',
      showGarland: true,
      bulbColors: ['gold', 'pearl'],
      bulbCount: 24,
      flakeCount: 24,
      glyphs: ['✦', '✧', '★'],
    },
    'san-valentin': {
      label: '❤ Mes del Amor',
      showGarland: false,
      bulbColors: ['berry', 'gold'],
      bulbCount: 0,
      flakeCount: 22,
      glyphs: ['♥', '✦', '❀'],
    },
    primavera: {
      label: '🌸 Primavera Kubo',
      showGarland: false,
      bulbColors: ['pine', 'gold'],
      bulbCount: 0,
      flakeCount: 22,
      glyphs: ['❀', '✿', '✦'],
    },
    verano: {
      label: '☀ Verano Kubo',
      showGarland: false,
      bulbColors: ['gold'],
      bulbCount: 0,
      flakeCount: 18,
      glyphs: ['✦', '✧'],
    },
    muertos: {
      label: '🌼 Tradición Kubo',
      showGarland: true,
      bulbColors: ['gold', 'berry'],
      bulbCount: 22,
      flakeCount: 24,
      glyphs: ['✿', '✦', '✻'],
    },
    ninguno: {
      label: '',
      showGarland: false,
      bulbColors: [],
      bulbCount: 0,
      flakeCount: 0,
      glyphs: [],
    },
  };

  const PAUSE_KEY = 'tb_monthly_theme_paused';

  function mountSeasonalEffects() {
    const preset = SEASON_PRESETS[ACTIVE_THEME];
    if (!preset || ACTIVE_THEME === 'ninguno') return;
    if (!document.body) return;

    document.body.setAttribute('data-season', ACTIVE_THEME);
    const isPaused = sessionStorage.getItem(PAUSE_KEY) === 'true';
    document.body.classList.toggle('tb-season-paused', isPaused);

    // 1. Guirnalda de luces superiores (pointer-events: none)
    if (preset.showGarland && !document.getElementById('tb-festive-garland')) {
      const garland = document.createElement('div');
      garland.id = 'tb-festive-garland';
      garland.className = 'tb-festive-garland';
      garland.setAttribute('aria-hidden', 'true');

      for (let i = 0; i < preset.bulbCount; i += 1) {
        const bulb = document.createElement('span');
        const colorCls = preset.bulbColors[i % preset.bulbColors.length] || 'gold';
        bulb.className = `tb-garland-bulb ${colorCls}`;
        bulb.style.setProperty('--bulb-dur', `${1.8 + (i % 5) * 0.45}s`);
        bulb.style.setProperty('--bulb-delay', `${(i % 6) * 0.35}s`);
        garland.appendChild(bulb);
      }
      document.body.appendChild(garland);
    }

    // 2. Nieve / partículas suaves (pointer-events: none)
    if (preset.flakeCount > 0 && !document.getElementById('tb-season-particles')) {
      const layer = document.createElement('div');
      layer.id = 'tb-season-particles';
      layer.className = 'tb-season-particles';
      layer.setAttribute('aria-hidden', 'true');

      for (let i = 0; i < preset.flakeCount; i += 1) {
        const flake = document.createElement('span');
        const useGlyph = i % 3 === 0 && preset.glyphs.length > 0;
        flake.className = `tb-season-flake ${useGlyph ? 'glyph' : 'dot'}`;

        if (useGlyph) {
          flake.textContent = preset.glyphs[i % preset.glyphs.length];
          flake.style.fontSize = `${10 + (i % 4) * 3}px`;
        } else {
          const size = 4 + (i % 4) * 2.2;
          flake.style.width = `${size}px`;
          flake.style.height = `${size}px`;
        }

        flake.style.left = `${(i * 3.7 + (i % 5) * 2.3) % 98}%`;
        flake.style.setProperty('--fall-dur', `${10 + (i % 6) * 1.9}s`);
        flake.style.setProperty('--fall-delay', `${-((i * 1.3) % 14)}s`);
        flake.style.setProperty('--flake-sway', `${(i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 9)}px`);
        flake.style.setProperty('--flake-opacity', `${0.46 + (i % 4) * 0.1}`);
        layer.appendChild(flake);
      }
      document.body.appendChild(layer);
    }

    // 3. Control para pausar/activar ubicado sin estorbar (barra superior si existe)
    if (!document.getElementById('tb-season-pill')) {
      const pill = document.createElement('div');
      pill.id = 'tb-season-pill';
      pill.className = 'tb-season-pill';
      pill.innerHTML = `
        <span>${preset.label}</span>
        <button type="button" class="tb-season-toggle-btn" id="btn-tb-season-toggle">
          ${isPaused ? 'Activar' : 'Pausar'}
        </button>
      `;

      const topbarMeta = document.querySelector('.topbar-meta');
      const menuUserBar = document.querySelector('.menu-user-bar');

      if (topbarMeta) {
        topbarMeta.insertBefore(pill, topbarMeta.firstChild);
      } else if (menuUserBar) {
        menuUserBar.insertBefore(pill, menuUserBar.firstChild);
      } else {
        pill.classList.add('floating-corner');
        document.body.appendChild(pill);
      }

      document.getElementById('btn-tb-season-toggle').addEventListener('click', (e) => {
        const nextPaused = !document.body.classList.contains('tb-season-paused');
        document.body.classList.toggle('tb-season-paused', nextPaused);
        sessionStorage.setItem(PAUSE_KEY, String(nextPaused));
        e.currentTarget.textContent = nextPaused ? 'Activar' : 'Pausar';
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSeasonalEffects, { once: true });
  } else {
    mountSeasonalEffects();
  }

  window.TBMonthlyTheme = {
    activeTheme: ACTIVE_THEME,
    presets: SEASON_PRESETS,
  };
})();
