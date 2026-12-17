// SPDX-License-Identifier: GPL-3.0-or-later
/* Orbits: a tilted disc of dot rings turning at Kepler speeds. CSS turns the rings; JS lays out dots and flares. */
(function () {
  'use strict';

  const RINGS = 8;
  const INNER = 6;       // vmin, radius of the first ring
  const GAP = 5.2;       // vmin between rings
  const SPACING = 2.4;   // vmin between dots on a ring
  const BASE_PERIOD = 38; // seconds for the inner ring
  const BODIES = [
    { ring: 2, angle: 40, tone: 'coral' },
    { ring: 4, angle: 200, tone: 'teal' },
    { ring: 5, angle: 310, tone: 'coral' },
    { ring: 7, angle: 120, tone: 'teal' }
  ];

  Saver.register({
    id: 'orbits',
    name: 'Orbits',
    blurb: 'Rings of light turning at their own speeds',

    start(el, ctx) {
      const wrap = document.createElement('div');
      wrap.className = 'orbits';
      wrap.innerHTML =
        '<div class="orbits__x"><div class="orbits__y"><div class="orbits__tilt"><div class="orbits__system">' +
        '<div class="orbits__core"></div></div></div></div></div>';
      const system = wrap.querySelector('.orbits__system');
      const dots = [];

      for (let i = 0; i < RINGS; i++) {
        const r = INNER + i * GAP;
        const ring = document.createElement('div');
        ring.className = 'orbits__ring';
        const period = BASE_PERIOD * Math.pow(r / INNER, 1.5);
        ring.style.setProperty('--r', r + 'vmin');
        ring.style.animationDuration = period.toFixed(1) + 's';
        ring.style.animationDirection = i % 2 ? 'reverse' : 'normal';
        ring.style.animationDelay = (-Math.random() * period).toFixed(1) + 's';

        const count = Math.max(8, Math.round((2 * Math.PI * r) / SPACING));
        const fade = 1 - i / (RINGS + 2);
        for (let d = 0; d < count; d++) {
          const dot = document.createElement('i');
          dot.className = 'orbits__dot';
          dot.style.setProperty('--a', ((360 / count) * d).toFixed(2) + 'deg');
          dot.style.opacity = (fade * (0.45 + 0.55 * Math.random())).toFixed(2);
          ring.appendChild(dot);
          dots.push(dot);
        }
        BODIES.filter((b) => b.ring === i).forEach((b) => {
          const body = document.createElement('i');
          body.className = `orbits__body orbits__body--${b.tone}`;
          body.style.setProperty('--a', b.angle + 'deg');
          ring.appendChild(body);
        });
        system.appendChild(ring);
      }
      el.appendChild(wrap);

      // Every few seconds a random dot flares, so there is always a point of interest.
      ctx.every(ctx.reducedMotion ? 9000 : 3500, () => {
        const dot = dots[Math.floor(Math.random() * dots.length)];
        dot.classList.remove('is-flare');
        void dot.offsetWidth;
        dot.classList.add('is-flare');
        ctx.after(2600, () => dot.classList.remove('is-flare'));
      });
    }
  });
})();
