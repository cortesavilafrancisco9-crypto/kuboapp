/* ============================================================================
   ANIMACIONES MENSUALES TEMÁTICAS DE LUJO (12 MESES) — PLATAFORMA KUBO
   ----------------------------------------------------------------------------
   Activación automática el DÍA 1 (00:00 h) de cada mes según fecha local.
   Ilustraciones SVG con gradientes metálicos/cristalinos compartidos, estelas
   luminosas, polvo de estrellas y movimiento orgánico en 3 planos sin estorbar
   la barra superior ni el área de trabajo.
   ============================================================================ */

(() => {
  'use strict';
  if (window.__TB_WINDOW_BLOCKED) return;

  const MONTH_ORDER = [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ];

  // Gradientes compartidos únicos en el DOM para acabados metálicos y cristalinos
  const SHARED_SVG_DEFS = `
    <defs>
      <linearGradient id="tbG-gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fff3b0"/>
        <stop offset="48%" stop-color="#f5c451"/>
        <stop offset="100%" stop-color="#b45309"/>
      </linearGradient>
      <linearGradient id="tbG-ruby" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stop-color="#fda4af"/>
        <stop offset="45%" stop-color="#e11d48"/>
        <stop offset="100%" stop-color="#881337"/>
      </linearGradient>
      <linearGradient id="tbG-rose" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffe4e6"/>
        <stop offset="50%" stop-color="#fb7185"/>
        <stop offset="100%" stop-color="#be185d"/>
      </linearGradient>
      <linearGradient id="tbG-emerald" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#86efac"/>
        <stop offset="50%" stop-color="#16a34a"/>
        <stop offset="100%" stop-color="#14532d"/>
      </linearGradient>
      <linearGradient id="tbG-amber" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fde047"/>
        <stop offset="50%" stop-color="#f97316"/>
        <stop offset="100%" stop-color="#9a3412"/>
      </linearGradient>
      <linearGradient id="tbG-ice" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="55%" stop-color="#bae6fd"/>
        <stop offset="100%" stop-color="#38bdf8"/>
      </linearGradient>
      <linearGradient id="tbG-sky" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#e0f2fe"/>
        <stop offset="50%" stop-color="#38bdf8"/>
        <stop offset="100%" stop-color="#0369a1"/>
      </linearGradient>
      <linearGradient id="tbG-purple" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f3e8ff"/>
        <stop offset="50%" stop-color="#a855f7"/>
        <stop offset="100%" stop-color="#581c87"/>
      </linearGradient>
      <linearGradient id="tbG-cream" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="65%" stop-color="#fef3c7"/>
        <stop offset="100%" stop-color="#e7d3a7"/>
      </linearGradient>
    </defs>
  `;

  // Ilustraciones SVG editoriales de alta nitidez (viewBox 44x44)
  const MOTIF_SVGS = {
    // ENERO
    champagne: `<svg viewBox="0 0 44 44" fill="none"><path d="M12 8h12l-1.8 12.2a4.2 4.2 0 0 1-8.4 0L12 8Z" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.4"/><path d="M13 13.5h10" stroke="#fffbeb" stroke-width="1.4" opacity=".85"/><path d="M18 24.4V35M12.5 35h11" stroke="#d97706" stroke-width="2" stroke-linecap="round"/><circle cx="30" cy="11" r="2.2" fill="#fde047"/><circle cx="34" cy="17" r="1.5" fill="#fef9c3"/><circle cx="28" cy="6" r="1.4" fill="#fbbf24"/><circle cx="16" cy="11" r="1.1" fill="#ffffff"/></svg>`,
    firework: `<svg viewBox="0 0 44 44" fill="none"><g stroke-linecap="round" stroke-width="2.1"><path d="M22 4v9M22 31v9M4 22h9M31 22h9" stroke="url(#tbG-gold)"/><path d="M9.5 9.5l6.5 6.5M28 28l6.5 6.5M34.5 9.5 28 16M16 28l-6.5 6.5" stroke="url(#tbG-rose)"/></g><circle cx="22" cy="22" r="4.5" fill="#fffbeb" stroke="#f59e0b" stroke-width="1.5"/><circle cx="22" cy="22" r="1.8" fill="#fb7185"/></svg>`,

    // FEBRERO & REINAS
    heart: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 37.5S6.5 27.6 6.5 16.5C6.5 11.4 10.5 7.5 15.4 7.5c2.8 0 5.3 1.4 6.6 3.6 1.3-2.2 3.8-3.6 6.6-3.6 4.9 0 8.9 3.9 8.9 9 0 11.1-15.5 21-15.5 21Z" fill="url(#tbG-ruby)" stroke="#881337" stroke-width="1.4"/><path d="M12.2 13.8c0-2 1.5-3.4 3.4-3.4" stroke="#ffe4e6" stroke-width="2" stroke-linecap="round"/><circle cx="29.5" cy="13.5" r="1.4" fill="#ffe4e6" opacity=".8"/></svg>`,
    loveletter: `<svg viewBox="0 0 44 44" fill="none"><rect x="5" y="11" width="34" height="22" rx="3.5" fill="url(#tbG-cream)" stroke="#be123c" stroke-width="1.5"/><path d="M6 12.5 22 24 38 12.5" stroke="#e11d48" stroke-width="1.6" stroke-linejoin="round"/><path d="M22 27.2s-4.4-3.1-4.4-5.9c0-1.4 1.1-2.5 2.4-2.5.9 0 1.6.5 2 1.1.4-.6 1.1-1.1 2-1.1 1.3 0 2.4 1.1 2.4 2.5 0 2.8-4.4 5.9-4.4 5.9Z" fill="url(#tbG-ruby)"/></svg>`,
    crown: `<svg viewBox="0 0 44 44" fill="none"><path d="M6.5 31 9 14l8.5 6.8L22 10.5l4.5 10.3L35 14l2.5 17h-31Z" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.5" stroke-linejoin="round"/><rect x="6.5" y="31" width="31" height="5" rx="2" fill="#d97706" stroke="#78350f" stroke-width="1.4"/><circle cx="22" cy="8.5" r="2.5" fill="#fef08a" stroke="#b45309" stroke-width="1"/><circle cx="8.5" cy="12" r="2" fill="#fef08a"/><circle cx="35.5" cy="12" r="2" fill="#fef08a"/><circle cx="22" cy="25" r="2.4" fill="#e11d48" stroke="#fff1f2" stroke-width="1"/><circle cx="14.5" cy="26.5" r="1.7" fill="#38bdf8"/><circle cx="29.5" cy="26.5" r="1.7" fill="#38bdf8"/></svg>`,
    gift: `<svg viewBox="0 0 44 44" fill="none"><rect x="7.5" y="18" width="29" height="19" rx="3" fill="url(#tbG-rose)" stroke="#881337" stroke-width="1.4"/><rect x="6" y="13" width="32" height="6" rx="1.8" fill="url(#tbG-ruby)" stroke="#881337" stroke-width="1.4"/><path d="M22 13v24M7.5 25h29" stroke="url(#tbG-gold)" stroke-width="3.2"/><path d="M22 13c-5 0-7.5-4.2-5-6.2 2.2-1.7 5 2 5 6.2Zm0 0c5 0 7.5-4.2 5-6.2-2.2-1.7-5 2-5 6.2Z" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.3"/></svg>`,
    rose: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 24v15" stroke="#15803d" stroke-width="2.4" stroke-linecap="round"/><path d="M22 32c4.5-1.1 6.8-4.4 6.8-6.8-3.4 0-5.7 2.3-6.8 6.8Zm0-2.5c-4.5-1.1-6.8-4.4-6.8-6.8 3.4 0 5.7 2.3 6.8 6.8Z" fill="url(#tbG-emerald)" stroke="#14532d" stroke-width="1.2"/><circle cx="22" cy="15.5" r="9.5" fill="url(#tbG-ruby)" stroke="#881337" stroke-width="1.4"/><path d="M16.5 14c1.8-3.6 9.2-3.6 11 0 1.2 2.6-1.3 5.2-5.5 5.2s-6.7-2.6-5.5-5.2Z" fill="#fb7185"/><path d="M19.5 15.5c1-1.6 4-1.6 5 0" stroke="#ffe4e6" stroke-width="1.5" stroke-linecap="round"/></svg>`,

    // MARZO & ABRIL
    sakura: `<svg viewBox="0 0 44 44" fill="none"><g fill="url(#tbG-rose)" stroke="#db2777" stroke-width="1.2"><ellipse cx="22" cy="10.5" rx="4.8" ry="7.8"/><ellipse cx="22" cy="33.5" rx="4.8" ry="7.8"/><ellipse cx="10.5" cy="22" rx="7.8" ry="4.8"/><ellipse cx="33.5" cy="22" rx="7.8" ry="4.8"/></g><circle cx="22" cy="22" r="4.8" fill="url(#tbG-gold)" stroke="#b45309" stroke-width="1.2"/><circle cx="22" cy="22" r="1.8" fill="#fffbeb"/></svg>`,
    butterfly: `<svg viewBox="0 0 44 44" fill="none"><path d="M21 21C16.5 11 6.5 9.5 6.5 17.5c0 4.6 4.5 6.8 9 6.8-4.5 2.2-6.8 6.6-3.4 10 3.4 3.4 7.8-1 8.9-6.6Zm2 0c4.5-10 14.5-11.5 14.5-3.5 0 4.6-4.5 6.8-9 6.8 4.5 2.2 6.8 6.6 3.4 10-3.4 3.4-7.8-1-8.9-6.6Z" fill="url(#tbG-purple)" stroke="#581c87" stroke-width="1.4"/><circle cx="13.5" cy="17" r="2.2" fill="#fde047" opacity=".9"/><circle cx="30.5" cy="17" r="2.2" fill="#fde047" opacity=".9"/><path d="M22 13v20" stroke="#3b0764" stroke-width="2.4" stroke-linecap="round"/><path d="M20 12l-3.5-4.5M24 12l3.5-4.5" stroke="#581c87" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    leaf: `<svg viewBox="0 0 44 44" fill="none"><path d="M9.5 34.5C9.5 18 20.5 8.5 35 8.5c0 14.5-9.5 26-25.5 26Z" fill="url(#tbG-emerald)" stroke="#14532d" stroke-width="1.4"/><path d="M8.5 35.5 30 14" stroke="#dcfce7" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    balloon: `<svg viewBox="0 0 44 44" fill="none"><ellipse cx="22" cy="17" rx="10.5" ry="12.5" fill="url(#tbG-sky)" stroke="#0369a1" stroke-width="1.4"/><path d="M20.2 30h3.6l-1.8 2.8-1.8-2.8Z" fill="#0284c7"/><path d="M22 33c-2.2 2.8 2.2 5 0 8" stroke="#64748b" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="18" cy="12" rx="2.4" ry="4" fill="#ffffff" opacity=".75"/></svg>`,
    daisy: `<svg viewBox="0 0 44 44" fill="none"><g fill="url(#tbG-cream)" stroke="#a855f7" stroke-width="1.2"><circle cx="22" cy="10.5" r="4.6"/><circle cx="22" cy="33.5" r="4.6"/><circle cx="10.5" cy="22" r="4.6"/><circle cx="33.5" cy="22" r="4.6"/><circle cx="14" cy="14" r="4.3"/><circle cx="30" cy="14" r="4.3"/><circle cx="14" cy="30" r="4.3"/><circle cx="30" cy="30" r="4.3"/></g><circle cx="22" cy="22" r="5.5" fill="url(#tbG-gold)" stroke="#b45309" stroke-width="1.4"/></svg>`,
    bow: `<svg viewBox="0 0 44 44" fill="none"><path d="M21 22 7.5 13v18L21 22Zm2 0 13.5-9v18L23 22Z" fill="url(#tbG-rose)" stroke="#9d174d" stroke-width="1.4" stroke-linejoin="round"/><circle cx="22" cy="22" r="4" fill="#ffe4e6" stroke="#9d174d" stroke-width="1.4"/></svg>`,

    // JUNIO & JULIO
    sun: `<svg viewBox="0 0 44 44" fill="none"><circle cx="22" cy="22" r="9.5" fill="url(#tbG-gold)" stroke="#b45309" stroke-width="1.5"/><circle cx="19" cy="19" r="3" fill="#fffbeb" opacity=".6"/><g stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round"><path d="M22 4v4.5M22 35.5V40M4 22h4.5M35.5 22H40M9.3 9.3l3.2 3.2M31.5 31.5l3.2 3.2M34.7 9.3l-3.2 3.2M12.5 31.5l-3.2 3.2"/></g></svg>`,
    palm: `<svg viewBox="0 0 44 44" fill="none"><path d="M20 38c1.2-7.5 2.2-14.5 1-21" stroke="#92400e" stroke-width="3.2" stroke-linecap="round"/><path d="M21 17c-5.5-5.5-12-4.5-15.5-1.2 5.5 1.2 10 2.4 15.5 1.2Zm0 0c-3.5-7.5-9-10-12-8.8 4.4 2.2 7.8 5.5 12 8.8Zm0 0c5.5-5.5 12-4.5 15.5-1.2-5.5 1.2-10 2.4-15.5 1.2Zm0 0c3.5-7.5 9-10 12-8.8-4.4 2.2-7.8 5.5-12 8.8Z" fill="url(#tbG-emerald)" stroke="#14532d" stroke-width="1.2"/></svg>`,
    sunglasses: `<svg viewBox="0 0 44 44" fill="none"><path d="M4.5 18.5h35" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round"/><rect x="5.5" y="17.5" width="14.5" height="10.5" rx="4.5" fill="#0f172a" stroke="url(#tbG-gold)" stroke-width="1.8"/><rect x="24" y="17.5" width="14.5" height="10.5" rx="4.5" fill="#0f172a" stroke="url(#tbG-gold)" stroke-width="1.8"/><path d="M9 20.5 13 24M27.5 20.5l4 3.5" stroke="#38bdf8" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    shell: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 35c-8.8 0-14.5-6.6-14.5-14.5 0-6.6 6.2-12 14.5-12s14.5 5.4 14.5 12c0 7.9-5.7 14.5-14.5 14.5Z" fill="url(#tbG-cream)" stroke="#c2410c" stroke-width="1.5"/><path d="M22 8.5V35M15.5 10.8 19 34.5M28.5 10.8 25 34.5" stroke="#ea580c" stroke-width="1.4"/></svg>`,
    gradcap: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 8.5 4.5 17.5 22 26.5l17.5-9L22 8.5Z" fill="#1e293b" stroke="url(#tbG-gold)" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 22v8.2c0 2.8 4.5 5 10 5s10-2.2 10-5V22" fill="#334155" stroke="url(#tbG-gold)" stroke-width="1.4"/><path d="M36 19v11.5" stroke="#fbbf24" stroke-width="2.2" stroke-linecap="round"/><circle cx="36" cy="31.8" r="2.2" fill="#fde047"/></svg>`,
    diploma: `<svg viewBox="0 0 44 44" fill="none"><rect x="7.5" y="15.5" width="29" height="12" rx="6" transform="rotate(-20 22 22)" fill="url(#tbG-cream)" stroke="#a16207" stroke-width="1.5"/><path d="M20 15.5 24.5 27.5" stroke="#dc2626" stroke-width="3.2"/><circle cx="23.2" cy="26.2" r="3" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.2"/></svg>`,

    // AGOSTO
    lipstick: `<svg viewBox="0 0 44 44" fill="none"><path d="M17.5 15.5 26.5 11v9.5h-9v-5Z" fill="url(#tbG-ruby)" stroke="#881337" stroke-width="1.4"/><rect x="16" y="20.5" width="12" height="5.5" rx="1.2" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.3"/><rect x="15.2" y="26" width="13.6" height="12.5" rx="2" fill="#18181b" stroke="url(#tbG-gold)" stroke-width="1.5"/></svg>`,
    diamond: `<svg viewBox="0 0 44 44" fill="none"><path d="M12 12h20l7 9-17 17L5 21l7-9Z" fill="url(#tbG-ice)" stroke="#0284c7" stroke-width="1.5" stroke-linejoin="round"/><path d="M5 21h34M12 12l4.5 9L22 38l5.5-17L32 12" stroke="#0369a1" stroke-width="1.25"/></svg>`,

    // SEPTIEMBRE (¡Viva México!)
    mxflag: `<svg viewBox="0 0 44 44" fill="none"><path d="M7.5 7.5v31" stroke="#78350f" stroke-width="2.6" stroke-linecap="round"/><rect x="9.5" y="9" width="9.8" height="18.5" fill="url(#tbG-emerald)"/><rect x="19.3" y="9" width="9.8" height="18.5" fill="#ffffff"/><rect x="29.1" y="9" width="9.8" height="18.5" fill="url(#tbG-ruby)"/><rect x="9.5" y="9" width="29.4" height="18.5" rx="1.5" stroke="#1e293b" stroke-width="1.2"/><circle cx="24.2" cy="18.2" r="3" fill="#92400e" stroke="#15803d" stroke-width="1.1"/></svg>`,
    sombrero: `<svg viewBox="0 0 44 44" fill="none"><path d="M15.5 22 18 10.5c.5-2 2.2-2.8 4-2.8s3.5.8 4 2.8L28.5 22" fill="url(#tbG-cream)" stroke="#92400e" stroke-width="1.5"/><path d="M16.5 18.8h11" stroke="#dc2626" stroke-width="2.8"/><ellipse cx="22" cy="26.5" rx="18" ry="7.2" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.6"/><path d="M7.5 27c4.5 3.1 24.5 3.1 29 0" stroke="#15803d" stroke-width="2" stroke-dasharray="3.2 2.6"/></svg>`,
    bell: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 7.5v3.5M13 24c0-6 4-11 9-11s9 5 9 11l3 5.5H10l3-5.5Z" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.6" stroke-linejoin="round"/><circle cx="22" cy="32.5" r="3.2" fill="#b45309"/><path d="M17 17.5c-1.5 1.8-2.2 4-2.2 6" stroke="#fffbeb" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    ribbonmx: `<svg viewBox="0 0 44 44" fill="none"><circle cx="22" cy="16.5" r="9.5" fill="url(#tbG-ruby)" stroke="#7f1d1d" stroke-width="1.3"/><circle cx="22" cy="16.5" r="6.2" fill="#ffffff"/><circle cx="22" cy="16.5" r="3" fill="url(#tbG-emerald)"/><path d="M17.5 24.5 13.5 38l5-2.8 3.5 2.8V24.5Z" fill="#15803d"/><path d="M22 24.5V38l3.5-2.8 5 2.8-4-13.5Z" fill="#dc2626"/></svg>`,

    // OCTUBRE
    pumpkin: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 7.5c0 2.8 1.2 4.5 1.2 5.5" stroke="#15803d" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="22" cy="24.5" rx="15" ry="11.5" fill="url(#tbG-amber)" stroke="#9a3412" stroke-width="1.5"/><ellipse cx="22" cy="24.5" rx="7.8" ry="11.5" stroke="#c2410c" stroke-width="1.3"/><path d="M14 22l3.4-2.8 1.7 3.4H14Zm16 0-3.4-2.8-1.7 3.4H30Zm-12.5 6.2c2.8 2.2 6.2 2.2 9 0" fill="#fef08a" stroke="#7c2d12" stroke-width="1.1"/></svg>`,
    mapleleaf: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 5.5 25 12.8l7-2.2-2.2 6.6 7.2 2.8-5 5 2.2 3.8-8.8-1.1V38h-6.8v-10.3l-8.8 1.1 2.2-3.8-5-5 7.2-2.8-2.2-6.6 7 2.2L22 5.5Z" fill="url(#tbG-amber)" stroke="#7c2d12" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
    crescent: `<svg viewBox="0 0 44 44" fill="none"><path d="M29.5 31.5A13.2 13.2 0 0 1 20.5 9a13.8 13.8 0 1 0 15 20.4c-1.7 1.4-3.6 2.1-6 2.1Z" fill="url(#tbG-gold)" stroke="#b45309" stroke-width="1.5"/><circle cx="32" cy="13" r="2.2" fill="#fef08a"/></svg>`,
    hatoct: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 7.5 31.5 26.5h-19L22 7.5Z" fill="url(#tbG-purple)" stroke="#f59e0b" stroke-width="1.4" stroke-linejoin="round"/><path d="M15 22.5h14" stroke="#f97316" stroke-width="3.2"/><ellipse cx="22" cy="29" rx="16.5" ry="4.5" fill="#2e1065" stroke="#fbbf24" stroke-width="1.4"/></svg>`,

    // NOVIEMBRE (Día de Muertos)
    skull: `<svg viewBox="0 0 44 44" fill="none"><path d="M11 20.5C11 13 16 7.5 22 7.5S33 13 33 20.5c0 4.4-2 7.2-3.6 8.6v5.2c0 1.4-1.1 2.5-2.5 2.5h-9.8c-1.4 0-2.5-1.1-2.5-2.5v-5.2c-1.6-1.4-3.6-4.2-3.6-8.6Z" fill="url(#tbG-cream)" stroke="#7e22ce" stroke-width="1.6"/><circle cx="17" cy="20.5" r="3.4" fill="#ec4899" stroke="#facc15" stroke-width="1.3"/><circle cx="27" cy="20.5" r="3.4" fill="#ec4899" stroke="#facc15" stroke-width="1.3"/><path d="M22 23.8 20.3 27h3.4L22 23.8Z" fill="#7e22ce"/><path d="M17.5 31.5h9M19.2 29.6v3.8M22 29.6v3.8M24.8 29.6v3.8" stroke="#7e22ce" stroke-width="1.4" stroke-linecap="round"/><circle cx="22" cy="12.5" r="2.3" fill="#f97316"/></svg>`,
    cempasuchil: `<svg viewBox="0 0 44 44" fill="none"><circle cx="22" cy="22" r="15" fill="url(#tbG-amber)" stroke="#c2410c" stroke-width="1.4" stroke-dasharray="4.5 2.2"/><circle cx="22" cy="22" r="10.8" fill="#fb923c" stroke="#ea580c" stroke-width="1.4" stroke-dasharray="3.8 2"/><circle cx="22" cy="22" r="6.6" fill="#fde047" stroke="#d97706" stroke-width="1.3"/><circle cx="22" cy="22" r="2.8" fill="#ea580c"/></svg>`,
    candle: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 6.5c3.1 4 3.8 6.8 0 9.4-3.8-2.6-3.1-5.4 0-9.4Z" fill="#fde047" stroke="#f97316" stroke-width="1.3"/><rect x="15.5" y="17.5" width="13" height="19" rx="2.4" fill="url(#tbG-cream)" stroke="#b45309" stroke-width="1.5"/><path d="M15.5 23c3.4 1.6 9.6 1.6 13 0" stroke="#f59e0b" stroke-width="1.6"/></svg>`,
    monarch: `<svg viewBox="0 0 44 44" fill="none"><path d="M21 21C16.5 11 6.5 9.5 6.5 17.5c0 4.6 4.5 6.8 9 6.8-4.5 2.2-6.8 6.6-3.4 10 3.4 3.4 7.8-1 8.9-6.6Zm2 0c4.5-10 14.5-11.5 14.5-3.5 0 4.6-4.5 6.8-9 6.8 4.5 2.2 6.8 6.6 3.4 10-3.4 3.4-7.8-1-8.9-6.6Z" fill="url(#tbG-amber)" stroke="#18181b" stroke-width="1.7"/><circle cx="13" cy="17.5" r="1.5" fill="#fffbeb"/><circle cx="31" cy="17.5" r="1.5" fill="#fffbeb"/><path d="M22 13v20" stroke="#18181b" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    papelpicado: `<svg viewBox="0 0 44 44" fill="none"><path d="M6.5 11h31v20l-5-3.6L27.5 31 22 27.4 16.5 31l-5-3.6L6.5 31V11Z" fill="url(#tbG-purple)" stroke="#581c87" stroke-width="1.4" stroke-linejoin="round"/><circle cx="22" cy="19.5" r="3.4" fill="#fef08a"/><circle cx="13.5" cy="19.5" r="2" fill="#f97316"/><circle cx="30.5" cy="19.5" r="2" fill="#22c55e"/></svg>`,

    // DICIEMBRE (Navidad)
    xmastree: `<svg viewBox="0 0 44 44" fill="none"><rect x="18.8" y="33" width="6.4" height="6" rx="1.2" fill="#78350f"/><path d="M22 8 31.5 19h-5l7.2 8.2h-5.5L36 35.5H8l7.8-8.3h-5.5L17.5 19h-5L22 8Z" fill="url(#tbG-emerald)" stroke="#14532d" stroke-width="1.4" stroke-linejoin="round"/><path d="M22 4l1.3 2.6 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4L22 4Z" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1"/><circle cx="19.5" cy="21" r="2" fill="#ef4444" stroke="#fff" stroke-width=".6"/><circle cx="25.5" cy="25.5" r="2" fill="#fde047" stroke="#fff" stroke-width=".6"/><circle cx="16.5" cy="30.5" r="2" fill="#38bdf8" stroke="#fff" stroke-width=".6"/><circle cx="27" cy="31" r="2" fill="#ef4444" stroke="#fff" stroke-width=".6"/></svg>`,
    snowflake: `<svg viewBox="0 0 44 44" fill="none"><g stroke="url(#tbG-ice)" stroke-width="2.2" stroke-linecap="round"><path d="M22 5.5v33M7.5 13.8l29 16.4M36.5 13.8l-29 16.4"/><path d="M18 9.5 22 13.2l4-3.7M18 34.5 22 30.8l4 3.7M10.5 18l3.8-1-.6-4.2M33.5 26l-3.8 1 .6 4.2M33.5 18l-3.8-1 .6-4.2M10.5 26l3.8 1-.6 4.2"/></g><circle cx="22" cy="22" r="2.8" fill="#ffffff"/></svg>`,
    xmaslights: `<svg viewBox="0 0 44 44" fill="none"><path d="M4.5 17.5c10 9 25 9 35 0" stroke="#15803d" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="11" cy="26" rx="3.2" ry="4.5" fill="url(#tbG-ruby)" stroke="#fff1f2" stroke-width=".8"/><ellipse cx="22" cy="29.5" rx="3.2" ry="4.5" fill="url(#tbG-gold)" stroke="#fffbeb" stroke-width=".8"/><ellipse cx="33" cy="26" rx="3.2" ry="4.5" fill="url(#tbG-emerald)" stroke="#dcfce7" stroke-width=".8"/></svg>`,
    ornament: `<svg viewBox="0 0 44 44" fill="none"><rect x="18.5" y="7.5" width="7" height="4.5" rx="1.2" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.2"/><circle cx="22" cy="24" r="12" fill="url(#tbG-ruby)" stroke="#7f1d1d" stroke-width="1.5"/><path d="M10.5 24h23" stroke="url(#tbG-gold)" stroke-width="2.8"/><path d="M15.5 15.8c1.6-2 4.4-2.8 6.5-2.2" stroke="#ffe4e6" stroke-width="2" stroke-linecap="round"/></svg>`,

    // EXTRAS
    star: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 5.5 26.6 15l10.5 1.5-7.6 7.4 1.8 10.5L22 29.4l-9.3 5 1.8-10.5-7.6-7.4L17.4 15 22 5.5Z" fill="url(#tbG-gold)" stroke="#92400e" stroke-width="1.5" stroke-linejoin="round"/><circle cx="22" cy="20" r="2.5" fill="#fffbeb" opacity=".7"/></svg>`,
    sparkle: `<svg viewBox="0 0 44 44" fill="none"><path d="M22 5.5c1.4 10.5 5 14.1 15.5 15.5C27 22.4 23.4 26 22 36.5 20.6 26 17 22.4 6.5 21 17 19.6 20.6 16 22 5.5Z" fill="url(#tbG-gold)" stroke="#b45309" stroke-width="1.2"/></svg>`,
  };

  const SEASON_PRESETS = {
    enero: {
      month: 1,
      monthName: 'Enero',
      key: 'enero',
      title: 'Año Nuevo & Reyes',
      label: '🥂 Enero · Año Nuevo',
      description: 'Copas doradas, coronas de Reyes, fuegos artificiales, regalos y estrellas festivas.',
      motion: 'celebrate',
      motifs: ['champagne', 'crown', 'firework', 'gift', 'star'],
      motifCount: 22,
      confettiCount: 22,
      swatches: ['#fde68a', '#fbbf24', '#f472b6'],
      stageBg: 'linear-gradient(135deg, #16111e 0%, #2b1f36 55%, #1d1812 100%)',
    },
    febrero: {
      month: 2,
      monthName: 'Febrero',
      key: 'febrero',
      title: 'Amor, Amistad & Reinas',
      label: '❤ Febrero · Amor',
      description: 'Corazones brillantes, cartas de amor, coronas de reina, rosas y cajas de regalo.',
      motion: 'float',
      motifs: ['heart', 'loveletter', 'crown', 'gift', 'rose'],
      motifCount: 24,
      confettiCount: 20,
      swatches: ['#fb7185', '#be123c', '#fbbf24'],
      stageBg: 'linear-gradient(135deg, #270d18 0%, #421426 55%, #241019 100%)',
    },
    marzo: {
      month: 3,
      monthName: 'Marzo',
      key: 'marzo',
      title: 'Primavera en Flor',
      label: '🌸 Marzo · Primavera',
      description: 'Flores de cerezo, mariposas lilas, hojas frescas y destellos primaverales.',
      motion: 'fall',
      motifs: ['sakura', 'butterfly', 'leaf', 'sparkle'],
      motifCount: 22,
      confettiCount: 18,
      swatches: ['#f9a8d4', '#c084fc', '#4ade80'],
      stageBg: 'linear-gradient(135deg, #241422 0%, #381e34 55%, #182920 100%)',
    },
    abril: {
      month: 4,
      monthName: 'Abril',
      key: 'abril',
      title: 'Alegría, Globos & Flores',
      label: '🎈 Abril · Primavera',
      description: 'Globos luminosos, moños, mariposas, margaritas y estrellas festivas.',
      motion: 'float',
      motifs: ['balloon', 'butterfly', 'daisy', 'bow', 'star'],
      motifCount: 22,
      confettiCount: 20,
      swatches: ['#38bdf8', '#f472b6', '#facc15'],
      stageBg: 'linear-gradient(135deg, #131c31 0%, #242042 55%, #182a33 100%)',
    },
    mayo: {
      month: 5,
      monthName: 'Mayo',
      key: 'mayo',
      title: 'Mes de Mamá & Reinas',
      label: '🌹 Mayo · Mamá',
      description: 'Rosas rojas, coronas doradas para mamá, regalos de lujo y corazones.',
      motion: 'float',
      motifs: ['rose', 'crown', 'gift', 'heart', 'sparkle'],
      motifCount: 24,
      confettiCount: 20,
      swatches: ['#e11d48', '#fbbf24', '#fda4af'],
      stageBg: 'linear-gradient(135deg, #261019 0%, #3c1828 55%, #2a1c15 100%)',
    },
    junio: {
      month: 6,
      monthName: 'Junio',
      key: 'junio',
      title: 'Verano & Sol Radiante',
      label: '☀ Junio · Verano',
      description: 'Soles brillantes, palmeras tropicales, lentes glam, conchas y destellos dorados.',
      motion: 'celebrate',
      motifs: ['sun', 'palm', 'sunglasses', 'shell', 'sparkle'],
      motifCount: 22,
      confettiCount: 18,
      swatches: ['#fbbf24', '#22c55e', '#38bdf8'],
      stageBg: 'linear-gradient(135deg, #23180d 0%, #362212 55%, #132820 100%)',
    },
    julio: {
      month: 7,
      monthName: 'Julio',
      key: 'julio',
      title: 'Graduaciones & Verano',
      label: '🎓 Julio · Logros',
      description: 'Birretes de graduación, diplomas dorados, estrellas de logro y conchas marinas.',
      motion: 'float',
      motifs: ['gradcap', 'diploma', 'star', 'shell', 'sun'],
      motifCount: 22,
      confettiCount: 20,
      swatches: ['#1e293b', '#fbbf24', '#2dd4bf'],
      stageBg: 'linear-gradient(135deg, #0f2024 0%, #163038 55%, #1c2429 100%)',
    },
    agosto: {
      month: 8,
      monthName: 'Agosto',
      key: 'agosto',
      title: 'Belleza Glam & Lujo',
      label: '💄 Agosto · Glam',
      description: 'Labiales glam, diamantes cristalinos, coronas doradas y mariposas chic.',
      motion: 'celebrate',
      motifs: ['lipstick', 'diamond', 'crown', 'butterfly', 'sparkle'],
      motifCount: 22,
      confettiCount: 20,
      swatches: ['#e11d48', '#bae6fd', '#fbbf24'],
      stageBg: 'linear-gradient(135deg, #1b131e 0%, #2f1a29 55%, #231c15 100%)',
    },
    septiembre: {
      month: 9,
      monthName: 'Septiembre',
      key: 'septiembre',
      title: '¡Viva México! · Mes Patrio',
      label: '🇲🇽 Septiembre · Patrio',
      description: 'Banderitas de México, sombreros de charro bordados, campana de Dolores y moños tricolor.',
      motion: 'float',
      motifs: ['mxflag', 'sombrero', 'bell', 'ribbonmx', 'star'],
      motifCount: 26,
      confettiCount: 24,
      swatches: ['#15803d', '#ffffff', '#dc2626'],
      stageBg: 'linear-gradient(135deg, #0d2318 0%, #1d2228 52%, #2c1014 100%)',
    },
    octubre: {
      month: 10,
      monthName: 'Octubre',
      key: 'octubre',
      title: 'Otoño & Encanto Chic',
      label: '🎃 Octubre · Otoño',
      description: 'Calabazas doradas, hojas de maple cobrizas, sombreros festivos y lunas crecientes.',
      motion: 'fall',
      motifs: ['pumpkin', 'mapleleaf', 'hatoct', 'crescent', 'sparkle'],
      motifCount: 24,
      confettiCount: 18,
      swatches: ['#f97316', '#3b0764', '#fde047'],
      stageBg: 'linear-gradient(135deg, #24130d 0%, #341a14 52%, #241030 100%)',
    },
    noviembre: {
      month: 11,
      monthName: 'Noviembre',
      key: 'noviembre',
      title: 'Día de Muertos & Tradición',
      label: '💀 Noviembre · Tradición',
      description: 'Calaveritas de azúcar decoradas, flores de cempasúchil, veladoras, papel picado y mariposas monarca.',
      motion: 'fall',
      motifs: ['skull', 'cempasuchil', 'candle', 'papelpicado', 'monarch'],
      motifCount: 26,
      confettiCount: 22,
      swatches: ['#f97316', '#a855f7', '#ec4899'],
      stageBg: 'linear-gradient(135deg, #231127 0%, #341738 52%, #2e190f 100%)',
    },
    diciembre: {
      month: 12,
      monthName: 'Diciembre',
      key: 'diciembre',
      title: 'Navidad Total Beauty',
      label: '🎄 Diciembre · Navidad',
      description: 'Arbolitos de Navidad con estrella, copos de nieve cristalinos, luces navideñas flotantes, esferas y regalos.',
      motion: 'fall',
      motifs: ['xmastree', 'snowflake', 'xmaslights', 'ornament', 'gift'],
      motifCount: 28,
      confettiCount: 24,
      swatches: ['#15803d', '#dc2626', '#fde047'],
      stageBg: 'linear-gradient(135deg, #121f18 0%, #1b2824 52%, #2b1318 100%)',
    },
  };

  const PAUSE_KEY = 'tb_monthly_theme_paused';
  const CHOICE_KEY = 'tb_monthly_theme_choice';
  const SESSION_KEY = 'tb_persistent_session';
  let previewThemeKey = null;
  let midnightTimerId = null;
  const listeners = new Set();

  function getActiveLoginSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.username ? parsed : null;
    } catch {
      return null;
    }
  }

  function getStoredThemeChoice(loginAt) {
    try {
      const raw = localStorage.getItem(CHOICE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.enabled !== 'boolean') return null;
      if (loginAt && parsed.loginAt !== loginAt) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveThemeChoice(loginAt, enabled) {
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify({
        loginAt: loginAt || null,
        enabled: Boolean(enabled),
        decidedAt: new Date().toISOString(),
      }));
    } catch {
      // Ignore storage errors
    }
  }

  function getAutoMonthKey(dateObj) {
    const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
    return MONTH_ORDER[d.getMonth()] || 'diciembre';
  }

  function normalizeThemeKey(monthOrKey) {
    if (typeof monthOrKey === 'number' && Number.isInteger(monthOrKey) && monthOrKey >= 1 && monthOrKey <= 12) {
      return MONTH_ORDER[monthOrKey - 1];
    }
    const str = String(monthOrKey || '').trim().toLowerCase();
    const numeric = Number(str);
    if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) {
      return MONTH_ORDER[numeric - 1];
    }
    return SEASON_PRESETS[str] ? str : null;
  }

  function getEffectiveThemeKey() {
    return previewThemeKey || getAutoMonthKey(new Date());
  }

  function getMotifSvg(motifId) {
    return MOTIF_SVGS[motifId] || MOTIF_SVGS.sparkle;
  }

  function ensureSharedSvgDefs() {
    if (!document.body || document.getElementById('tb-theme-svg-defs')) return;
    const holder = document.createElement('div');
    holder.innerHTML = `<svg id="tb-theme-svg-defs" aria-hidden="true" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;">${SHARED_SVG_DEFS}</svg>`;
    if (holder.firstElementChild) {
      document.body.appendChild(holder.firstElementChild);
    }
  }

  function notifyListeners() {
    const info = {
      autoKey: getAutoMonthKey(new Date()),
      previewKey: previewThemeKey,
      effectiveKey: getEffectiveThemeKey(),
    };
    listeners.forEach((fn) => {
      try {
        fn(info);
      } catch {
        // Ignore listener errors
      }
    });
  }

  function unmountSeasonalEffects() {
    const oldAura = document.getElementById('tb-season-aura');
    if (oldAura) oldAura.remove();
    const oldGarland = document.getElementById('tb-festive-garland');
    if (oldGarland) oldGarland.remove();
    const oldParticles = document.getElementById('tb-season-particles');
    if (oldParticles) oldParticles.remove();
    const oldPill = document.getElementById('tb-season-pill');
    if (oldPill) oldPill.remove();
    if (document.body) {
      document.body.removeAttribute('data-season');
      document.body.classList.remove('tb-season-paused');
    }
  }

  function removeThemeActivationPrompt() {
    const existing = document.getElementById('tb-theme-prompt-modal');
    if (existing) existing.remove();
  }

  function showThemeActivationPrompt(preset, sess) {
    if (!document.body || !preset || !sess) return;
    if (document.getElementById('tb-theme-prompt-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'tb-theme-prompt-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'tb-theme-prompt-title');
    modal.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483000',
      'background:rgba(20,16,18,0.52)',
      'backdrop-filter:blur(7px)',
      '-webkit-backdrop-filter:blur(7px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:18px',
      'font-family:"Manrope",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
    ].join(';');

    const iconHtml = preset.motifs && preset.motifs.length
      ? getMotifSvg(preset.motifs[0].type, 46, 'prompt')
      : '';

    modal.innerHTML = `
      <div style="width:100%;max-width:410px;background:#ffffff;border:1px solid rgba(184,134,146,0.28);border-radius:20px;box-shadow:0 24px 64px rgba(15,10,12,0.26);padding:26px 24px 22px;text-align:center;color:#2b2326;">
        <div style="width:68px;height:68px;margin:0 auto 14px;border-radius:18px;background:linear-gradient(135deg,rgba(184,134,146,0.14),rgba(232,197,204,0.26));display:flex;align-items:center;justify-content:center;">
          ${iconHtml}
        </div>
        <span id="tb-theme-prompt-badge" style="display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(184,134,146,0.13);color:#8f5866;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:10px;"></span>
        <h3 id="tb-theme-prompt-title" style="margin:0 0 8px;font-size:20px;font-weight:800;color:#241c1f;line-height:1.25;"></h3>
        <p id="tb-theme-prompt-desc" style="margin:0 0 22px;font-size:13.5px;line-height:1.5;color:#6b5c62;"></p>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button type="button" id="btn-tb-theme-no" style="flex:1;padding:11px 14px;border-radius:12px;border:1px solid #dfd3d7;background:#faf7f8;color:#54474c;font-size:14px;font-weight:700;cursor:pointer;">No</button>
          <button type="button" id="btn-tb-theme-yes" style="flex:1.25;padding:11px 14px;border-radius:12px;border:none;background:linear-gradient(135deg,#b88692,#9c6674);color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 8px 18px rgba(156,102,116,0.28);">Sí, activar</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const badgeEl = document.getElementById('tb-theme-prompt-badge');
    const titleEl = document.getElementById('tb-theme-prompt-title');
    const descEl = document.getElementById('tb-theme-prompt-desc');
    if (badgeEl) badgeEl.textContent = `${preset.monthName} · ${preset.title}`;
    if (titleEl) titleEl.textContent = `¿Quieres activar la animación de ${preset.monthName}?`;
    if (descEl) descEl.textContent = 'Puedes activarla para ambientar esta sesión o mantener la pantalla limpia sin animaciones.';

    const btnNo = document.getElementById('btn-tb-theme-no');
    const btnYes = document.getElementById('btn-tb-theme-yes');

    if (btnNo) {
      btnNo.addEventListener('click', () => {
        saveThemeChoice(sess.loginAt, false);
        sessionStorage.removeItem(PAUSE_KEY);
        removeThemeActivationPrompt();
        unmountSeasonalEffects();
        notifyListeners();
      });
    }

    if (btnYes) {
      btnYes.addEventListener('click', () => {
        saveThemeChoice(sess.loginAt, true);
        sessionStorage.removeItem(PAUSE_KEY);
        removeThemeActivationPrompt();
        mountSeasonalEffects();
        notifyListeners();
      });
    }
  }

  function computeFramedLeftPercent(index, total) {
    // Enmarca la pantalla dando prioridad a carriles laterales (0-24% y 74-96%) y unos sutiles en centro
    const ratio = (index % 10) / 10;
    if (index % 5 === 4) {
      return 28 + ((index * 17) % 44);
    }
    return index % 2 === 0 ? 1.5 + ratio * 23 : 74 + ratio * 22;
  }

  function mountSeasonalEffects() {
    if (!document.body) return;
    unmountSeasonalEffects();

    const effectiveKey = getEffectiveThemeKey();
    const preset = SEASON_PRESETS[effectiveKey];
    if (!preset) return;

    const isPreview = Boolean(previewThemeKey);
    if (isPreview) {
      removeThemeActivationPrompt();
    } else {
      const sess = getActiveLoginSession();
      if (!sess) {
        // En pantalla de login aún no se inicia sesión: esperar hasta autenticar
        removeThemeActivationPrompt();
        return;
      }
      const choice = getStoredThemeChoice(sess.loginAt);
      if (!choice) {
        removeThemeActivationPrompt();
        ensureSharedSvgDefs();
        showThemeActivationPrompt(preset, sess);
        return;
      }
      if (!choice.enabled) {
        removeThemeActivationPrompt();
        return;
      }
    }

    ensureSharedSvgDefs();
    document.body.setAttribute('data-season', effectiveKey);

    const isPaused = isPreview ? false : sessionStorage.getItem(PAUSE_KEY) === 'true';
    document.body.classList.toggle('tb-season-paused', isPaused);

    // 1. Resplandor ambiental en esquinas (cero foquitos arriba, cero obstrucción)
    const aura = document.createElement('div');
    aura.id = 'tb-season-aura';
    aura.className = 'tb-season-aura';
    aura.setAttribute('aria-hidden', 'true');
    const c1 = (preset.swatches && preset.swatches[0]) || '#fbbf24';
    const c2 = (preset.swatches && preset.swatches[2]) || c1;
    aura.style.setProperty('--aura-c1', c1);
    aura.style.setProperty('--aura-c2', c2);
    document.body.appendChild(aura);

    // 2. Capa de ilustraciones vectoriales SVG + estrellitas bokeh en 3 profundidades
    const layer = document.createElement('div');
    layer.id = 'tb-season-particles';
    layer.className = `tb-season-particles motion-${preset.motion || 'fall'}`;
    layer.setAttribute('aria-hidden', 'true');

    for (let i = 0; i < preset.motifCount; i += 1) {
      const node = document.createElement('div');
      const motifId = preset.motifs[i % preset.motifs.length];
      const depthTier = i % 3; // 0 = primer plano nítido, 1 = plano medio, 2 = plano profundo suave
      const sizePx = depthTier === 0 ? 40 : (depthTier === 1 ? 30 : 22);
      const opacity = depthTier === 0 ? 0.92 : (depthTier === 1 ? 0.76 : 0.56);

      node.className = `tb-season-motif tier-${depthTier}`;
      node.style.width = `${sizePx}px`;
      node.style.height = `${sizePx}px`;
      node.innerHTML = getMotifSvg(motifId);

      node.style.left = `${computeFramedLeftPercent(i, preset.motifCount)}%`;
      if (preset.motion === 'celebrate') {
        node.style.top = `${6 + ((i * 19 + (i % 4) * 11) % 84)}%`;
        node.style.setProperty('--fall-dur', `${4.8 + (i % 5) * 1.15}s`);
        node.style.setProperty('--fall-delay', `${-((i * 0.9) % 5.5)}s`);
      } else {
        node.style.setProperty('--fall-dur', `${12 + (i % 6) * 2.2}s`);
        node.style.setProperty('--fall-delay', `${-((i * 1.55) % 16)}s`);
      }
      node.style.setProperty('--flake-sway', `${(i % 2 === 0 ? 1 : -1) * (20 + (i % 4) * 12)}px`);
      node.style.setProperty('--flake-rot', `${(i % 2 === 0 ? 1 : -1) * (10 + (i % 3) * 7)}deg`);
      node.style.setProperty('--flake-opacity', String(opacity));
      layer.appendChild(node);
    }

    const swatches = preset.swatches || ['#fbbf24', '#ffffff', '#e11d48'];
    for (let j = 0; j < preset.confettiCount; j += 1) {
      const dot = document.createElement('span');
      const color = swatches[j % swatches.length];
      const isTwinkle = j % 3 === 0;
      const dotSize = isTwinkle ? 8 + (j % 3) * 3 : 4.5 + (j % 3) * 2;
      dot.className = `tb-season-bokeh${isTwinkle ? ' twinkle-star' : ''}`;
      dot.style.width = `${dotSize}px`;
      dot.style.height = `${dotSize}px`;
      dot.style.background = color;
      dot.style.boxShadow = `0 0 12px ${color}`;
      dot.style.left = `${(j * 17 + 5) % 96}%`;
      if (preset.motion === 'celebrate') {
        dot.style.top = `${8 + ((j * 15) % 82)}%`;
        dot.style.setProperty('--fall-dur', `${3.2 + (j % 4) * 0.9}s`);
        dot.style.setProperty('--fall-delay', `${-((j * 0.65) % 4)}s`);
      } else {
        dot.style.setProperty('--fall-dur', `${9 + (j % 5) * 1.8}s`);
        dot.style.setProperty('--fall-delay', `${-((j * 1.25) % 13)}s`);
      }
      dot.style.setProperty('--flake-sway', `${(j % 2 === 0 ? 1 : -1) * 24}px`);
      dot.style.setProperty('--flake-opacity', isTwinkle ? '0.78' : '0.48');
      layer.appendChild(dot);
    }

    document.body.appendChild(layer);

    // 3. Pastilla integrada (pausa o salir de vista previa)
    const pill = document.createElement('div');
    pill.id = 'tb-season-pill';
    pill.className = `tb-season-pill${isPreview ? ' preview-mode' : ''}`;
    pill.innerHTML = isPreview
      ? `
        <span>Vista previa: ${preset.label}</span>
        <button type="button" class="tb-season-toggle-btn" id="btn-tb-season-toggle">Salir vista previa</button>
      `
      : `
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

    const toggleBtn = document.getElementById('btn-tb-season-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', (e) => {
        if (previewThemeKey) {
          clearPreview();
          return;
        }
        const nextPaused = !document.body.classList.contains('tb-season-paused');
        document.body.classList.toggle('tb-season-paused', nextPaused);
        sessionStorage.setItem(PAUSE_KEY, String(nextPaused));
        e.currentTarget.textContent = nextPaused ? 'Activar' : 'Pausar';
      });
    }
  }

  function scheduleMonthRolloverCheck() {
    if (midnightTimerId) clearTimeout(midnightTimerId);
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2, 0);
    const msLeft = Math.max(1000, nextMidnight.getTime() - now.getTime());
    midnightTimerId = setTimeout(() => {
      if (!previewThemeKey && document.body) {
        const expected = getAutoMonthKey(new Date());
        if (document.body.getAttribute('data-season') !== expected) {
          mountSeasonalEffects();
          notifyListeners();
        }
      }
      scheduleMonthRolloverCheck();
    }, Math.min(msLeft, 86400000));
  }

  function previewMonth(monthOrKey) {
    const key = normalizeThemeKey(monthOrKey);
    if (!key) return null;
    previewThemeKey = key;
    mountSeasonalEffects();
    notifyListeners();
    return SEASON_PRESETS[key];
  }

  function clearPreview() {
    if (!previewThemeKey) return getAutoMonthKey(new Date());
    previewThemeKey = null;
    mountSeasonalEffects();
    notifyListeners();
    return getAutoMonthKey(new Date());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      mountSeasonalEffects();
      scheduleMonthRolloverCheck();
    }, { once: true });
  } else {
    mountSeasonalEffects();
    scheduleMonthRolloverCheck();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !previewThemeKey && document.body) {
      const expected = getAutoMonthKey(new Date());
      if (document.body.getAttribute('data-season') !== expected) {
        mountSeasonalEffects();
        notifyListeners();
      }
    }
  });

  window.TBMonthlyTheme = {
    get activeTheme() {
      return getEffectiveThemeKey();
    },
    presets: SEASON_PRESETS,
    monthOrder: MONTH_ORDER,
    getMotifSvg,
    getAutoMonthKey,
    getAutoMonthPreset(dateObj) {
      return SEASON_PRESETS[getAutoMonthKey(dateObj)];
    },
    getAllMonthlyPresets() {
      return MONTH_ORDER.map((k) => SEASON_PRESETS[k]);
    },
    getPreviewThemeKey() {
      return previewThemeKey;
    },
    previewMonth,
    clearPreview,
    refresh: mountSeasonalEffects,
    isEnabledForSession() {
      const sess = getActiveLoginSession();
      if (!sess) return false;
      const choice = getStoredThemeChoice(sess.loginAt);
      return Boolean(choice && choice.enabled);
    },
    subscribe(fn) {
      if (typeof fn === 'function') listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
})();
