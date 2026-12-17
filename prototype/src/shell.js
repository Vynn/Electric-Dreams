// SPDX-License-Identifier: GPL-3.0-or-later
/* Shell: loads the configured modules, wires the control bar, keys, idle hiding and settings. */
(function () {
  'use strict';

  const cfg = window.SAVER_CONFIG;
  const $ = (id) => document.getElementById(id);
  const ui = {
    stage: $('stage'), bar: $('bar'), name: $('name'), blurb: $('blurb'), dots: $('dots'),
    prev: $('prev'), next: $('next'), cycle: $('cycle'), ring: $('ring'), interval: $('interval'),
    fs: $('fs'), toast: $('toast')
  };
  const STORE = 'saver.settings.v1';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- settings (localStorage may be missing or throw) ---------- */
  function loadSettings() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function saveSettings(patch) {
    try { localStorage.setItem(STORE, JSON.stringify(Object.assign(loadSettings(), patch))); } catch (e) { /* not available */ }
  }

  /* ---------- module loading: classic <script>/<link> tags work from file:// too ---------- */
  function loadModule(id) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = `modules/${id}/style.css`;
    css.onerror = () => css.remove(); // style.css is optional
    document.head.appendChild(css);
    return new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = `modules/${id}/module.js`;
      s.onload = () => resolve(Saver.get(id) ? id : null);
      s.onerror = () => { console.error(`[saver] could not load modules/${id}/module.js`); resolve(null); };
      document.head.appendChild(s);
    });
  }

  /* ---------- toast ---------- */
  let toastTimer = 0;
  function toast(msg) {
    ui.toast.textContent = msg;
    ui.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('is-on'), 2800);
  }

  /* ---------- idle hiding: no control or cursor stays on screen ---------- */
  let idleTimer = 0;
  function wake() {
    document.body.classList.remove('ui-hidden');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(sleep, cfg.idleHideMs);
  }
  function sleep() {
    if (ui.bar.matches(':hover') || ui.bar.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') {
      idleTimer = setTimeout(sleep, cfg.idleHideMs);
      return;
    }
    if (ui.bar.contains(document.activeElement)) document.activeElement.blur();
    document.body.classList.add('ui-hidden');
  }

  function fmtInterval(s) {
    if (!s) return 'Stay';
    if (s < 60) return `${s} s`;
    return `${s / 60} min`;
  }

  async function boot() {
    const ids = (await Promise.all(cfg.modules.map(loadModule))).filter(Boolean);
    if (!ids.length) { ui.name.textContent = 'No modules loaded'; return; }

    const settings = loadSettings();
    const player = Saver.createPlayer(ui.stage, {
      ids,
      fadeMs: cfg.fadeMs,
      reducedMotion,
      onChange(id, index) {
        const mod = Saver.get(id);
        ui.name.textContent = mod.name;
        ui.blurb.textContent = mod.blurb;
        ui.dots.querySelectorAll('.dot').forEach((d, i) => d.setAttribute('aria-current', String(i === index)));
        try { if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id); } catch (e) { /* sandboxed */ }
        saveSettings({ module: id });
      },
      onError(id) { toast(`${Saver.get(id).name} couldn't start`); }
    });

    // Module dots
    ui.dots.innerHTML = ids.map((id, i) =>
      `<button class="dot" type="button" data-id="${id}" aria-label="${Saver.get(id).name} (${i + 1})" title="${Saver.get(id).name} (${i + 1})"></button>`).join('');
    ui.dots.addEventListener('click', (e) => { const b = e.target.closest('.dot'); if (b) player.show(b.dataset.id); });

    // Interval select
    const choices = cfg.cycleChoices.includes(cfg.cycleSeconds) ? cfg.cycleChoices : cfg.cycleChoices.concat(cfg.cycleSeconds).sort((a, b) => a - b);
    ui.interval.innerHTML = choices.map((s) => `<option value="${s}">${s ? 'Every ' + fmtInterval(s) : 'Stay on one'}</option>`).join('');
    const savedCycle = choices.includes(settings.cycleSeconds) ? settings.cycleSeconds : cfg.cycleSeconds;
    ui.interval.value = String(savedCycle);

    function syncCycleButton() {
      const on = player.cycleSeconds > 0;
      ui.cycle.disabled = !on;
      ui.cycle.classList.toggle('is-off', !on);
      ui.cycle.setAttribute('aria-pressed', String(on && !player.paused));
      ui.cycle.setAttribute('aria-label', player.paused ? 'Resume cycling' : 'Pause cycling');
    }

    ui.interval.addEventListener('change', () => {
      const s = Number(ui.interval.value);
      player.setCycle(s);
      if (player.paused) player.resume();
      saveSettings({ cycleSeconds: s, paused: false });
      syncCycleButton();
      toast(s ? `Switching every ${fmtInterval(s)}` : 'Staying on this one');
    });

    function toggleCycle() {
      if (!player.cycleSeconds) return;
      if (player.paused) player.resume(); else player.pause();
      saveSettings({ paused: player.paused });
      syncCycleButton();
      toast(player.paused ? 'Cycling paused' : 'Cycling resumed');
    }

    ui.prev.addEventListener('click', () => player.prev());
    ui.next.addEventListener('click', () => player.next());
    ui.cycle.addEventListener('click', toggleCycle);

    // Fullscreen (may be refused inside a sandboxed frame)
    function syncFs() { document.body.classList.toggle('is-fullscreen', !!document.fullscreenElement); }
    async function toggleFs() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch (e) {
        toast('Fullscreen isn’t available here');
      }
    }
    if (!document.fullscreenEnabled) ui.fs.hidden = true;
    ui.fs.addEventListener('click', toggleFs);
    document.addEventListener('fullscreenchange', syncFs);

    // Keys
    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const inSelect = e.target === ui.interval;
      wake();
      if (e.key === 'ArrowRight' && !inSelect) { player.next(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' && !inSelect) { player.prev(); e.preventDefault(); }
      else if (e.key === ' ' && !inSelect && !(e.target instanceof HTMLButtonElement)) { toggleCycle(); e.preventDefault(); }
      else if (e.key === 'f' || e.key === 'F') { if (!ui.fs.hidden) toggleFs(); }
      else if (/^[1-9]$/.test(e.key) && ids[Number(e.key) - 1]) player.show(ids[Number(e.key) - 1]);
    });

    // Hash deep links (#clock) choose a module
    window.addEventListener('hashchange', () => {
      const id = location.hash.slice(1);
      if (ids.includes(id) && id !== player.current) player.show(id);
    });

    // Countdown ring: only drawn while the bar is visible
    (function ring() {
      if (!document.body.classList.contains('ui-hidden')) {
        const total = player.cycleSeconds * 1000;
        const left = total ? player.remaining : 0;
        ui.ring.style.strokeDashoffset = total ? String(100 - (left / total) * 100) : '100';
      }
      requestAnimationFrame(ring);
    })();

    ['pointermove', 'pointerdown', 'wheel', 'touchstart'].forEach((t) => window.addEventListener(t, wake, { passive: true }));

    // Start
    const fromHash = location.hash.slice(1);
    const first = [fromHash, settings.module, cfg.start, ids[0]].find((id) => ids.includes(id));
    player.setCycle(savedCycle);
    if (settings.paused && savedCycle) player.pause();
    player.show(first);
    syncCycleButton();
    syncFs();
    wake();

    window.saver = player; // handy from the console
  }

  boot();
})();
