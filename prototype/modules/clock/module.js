// SPDX-License-Identifier: GPL-3.0-or-later
/* Clock: a large light clock that wanders the screen. JS sets the time and measures the drift range. */
(function () {
  'use strict';

  const MARGIN = 0.06; // keep this share of the window clear at the edges

  function hour12() {
    try {
      const hc = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
      return hc === 'h11' || hc === 'h12';
    } catch (e) {
      return false;
    }
  }

  Saver.register({
    id: 'clock',
    name: 'Clock',
    blurb: 'The time, drifting slowly so nothing burns in',

    start(el, ctx) {
      const twelve = hour12();
      const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

      const wrap = document.createElement('div');
      wrap.className = 'clock';
      wrap.innerHTML =
        '<div class="clock__x"><div class="clock__y"><div class="clock__face">' +
        '<div class="clock__time"><span class="clock__group" data-g="h"></span>' +
        '<span class="clock__colon">:</span><span class="clock__group" data-g="m"></span>' +
        '<span class="clock__ampm"></span></div>' +
        '<div class="clock__minute"><i></i></div>' +
        '<div class="clock__date"></div>' +
        '</div></div></div>';
      el.appendChild(wrap);

      const face = wrap.querySelector('.clock__face');
      const groups = { h: wrap.querySelector('[data-g="h"]'), m: wrap.querySelector('[data-g="m"]') };
      const ampm = wrap.querySelector('.clock__ampm');
      const minuteBar = wrap.querySelector('.clock__minute i');
      const dateEl = wrap.querySelector('.clock__date');
      ampm.hidden = !twelve;

      // One fixed-width slot per digit; a changed digit slides up and out, the new one in.
      function setGroup(g, text) {
        const slots = groups[g].children;
        if (slots.length !== text.length) {
          groups[g].innerHTML = Array.from(text, (c) => `<span class="clock__slot"><span class="clock__digit">${c}</span></span>`).join('');
          return;
        }
        Array.from(text).forEach((c, i) => {
          const slot = slots[i];
          const cur = slot.querySelector('.clock__digit:not(.is-leaving)');
          if (cur && cur.textContent === c) return;
          if (cur) {
            cur.classList.add('is-leaving');
            ctx.after(700, () => cur.remove());
          }
          const next = document.createElement('span');
          next.className = 'clock__digit is-entering';
          next.textContent = c;
          slot.appendChild(next);
          void next.offsetWidth;
          next.classList.remove('is-entering');
        });
      }

      // Drift range: as far as the face can travel without leaving the window.
      function measure() {
        const w = el.clientWidth;
        const h = el.clientHeight;
        wrap.style.setProperty('--ax', Math.max(0, (w * (1 - 2 * MARGIN) - face.offsetWidth) / 2).toFixed(0) + 'px');
        wrap.style.setProperty('--ay', Math.max(0, (h * (1 - 2 * MARGIN) - face.offsetHeight) / 2).toFixed(0) + 'px');
      }

      let lastMinute = -1;
      let hue = Math.floor(Math.random() * 360);

      function tick() {
        const now = new Date();
        let h = now.getHours();
        const m = now.getMinutes();
        if (twelve) {
          ampm.textContent = h < 12 ? 'AM' : 'PM';
          h = h % 12 || 12;
          setGroup('h', String(h));
        } else {
          setGroup('h', String(h).padStart(2, '0'));
        }
        setGroup('m', String(m).padStart(2, '0'));

        if (m !== lastMinute) {
          lastMinute = m;
          dateEl.textContent = dateFmt.format(now);
          // Restart the minute hairline, offset to the current second.
          const into = now.getSeconds() + now.getMilliseconds() / 1000;
          minuteBar.style.animation = 'none';
          void minuteBar.offsetWidth;
          minuteBar.style.animation = '';
          minuteBar.style.animationDelay = `-${into.toFixed(2)}s`;
          hue += 7; // unbounded, so the transition never swings back round the wheel
          wrap.style.setProperty('--clock-hue', hue);
          measure(); // digit count can change (9:59 to 10:00)
        }
      }

      tick();
      ctx.onResize(measure);
      // Align ticks to the second boundary.
      ctx.after(1000 - (Date.now() % 1000) + 5, () => {
        tick();
        ctx.every(1000, tick);
      });
    }
  });
})();
