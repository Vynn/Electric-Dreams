// SPDX-License-Identifier: GPL-3.0-or-later
/* Aurora: soft light fields drifting and blending. CSS does the motion; JS picks paths and palettes. */
(function () {
  'use strict';

  const PALETTES = [
    { name: 'Boreal', base: '#02060c', glow: '#06231f', colors: ['#00e0a4', '#1b7cff', '#7a3cff', '#00b3ff', '#2affd5'] },
    { name: 'Tide',   base: '#020812', glow: '#071a2b', colors: ['#2dd4bf', '#0ea5e9', '#4f5bea', '#22d3ee', '#93c5fd'] },
    { name: 'Ember',  base: '#0a0405', glow: '#2a0b08', colors: ['#ff4d2e', '#ff9a3c', '#c2185b', '#ff2d6f', '#ffcc66'] },
    { name: 'Bloom',  base: '#08040e', glow: '#1f0a24', colors: ['#f472b6', '#c084fc', '#fb7185', '#818cf8', '#fda4af'] }
  ];
  const BLOBS = 5;
  const PALETTE_MS = 60000;

  const rand = (a, b) => a + Math.random() * (b - a);

  function applyPalette(el, p) {
    el.style.setProperty('--au-base', p.base);
    el.style.setProperty('--au-glow', p.glow);
    p.colors.forEach((c, i) => el.style.setProperty(`--au-c${i + 1}`, c));
    el.dataset.palette = p.name;
  }

  Saver.register({
    id: 'aurora',
    name: 'Aurora',
    blurb: 'Soft light fields drifting and blending',

    start(el, ctx) {
      const wrap = document.createElement('div');
      wrap.className = 'aurora';
      const field = document.createElement('div');
      field.className = 'aurora__field';

      for (let i = 0; i < BLOBS; i++) {
        const b = document.createElement('div');
        b.className = 'aurora__blob';
        const s = b.style;
        s.setProperty('--c', `var(--au-c${i + 1})`);
        // Three random waypoints per blob (in vmax), looped.
        for (let k = 0; k < 3; k++) {
          s.setProperty(`--x${k}`, rand(-38, 38).toFixed(1) + 'vmax');
          s.setProperty(`--y${k}`, rand(-28, 28).toFixed(1) + 'vmax');
          s.setProperty(`--s${k}`, rand(0.7, 1.35).toFixed(2));
        }
        s.setProperty('--size', rand(70, 105).toFixed(0) + 'vmax');
        s.animationDuration = rand(40, 90).toFixed(1) + 's';
        s.animationDelay = (-rand(0, 90)).toFixed(1) + 's';
        field.appendChild(b);
      }

      const grain = document.createElement('div');
      grain.className = 'aurora__grain';
      wrap.append(field, grain);
      el.appendChild(wrap);

      let p = Math.floor(Math.random() * PALETTES.length);
      applyPalette(wrap, PALETTES[p]);
      ctx.every(PALETTE_MS, () => {
        p = Saver.step(p, PALETTES.length, 1);
        applyPalette(wrap, PALETTES[p]);
      });
    }
  });
})();
