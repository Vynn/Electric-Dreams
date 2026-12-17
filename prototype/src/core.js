// SPDX-License-Identifier: GPL-3.0-or-later
/*
 * Saver core: module registry, a per-module context that cleans up after itself,
 * and a player that cross-fades between modules and cycles them on a timer.
 *
 * Classic script (not an ES module) on purpose: it then also runs from file://,
 * which is how a local screensaver page is most likely opened.
 */
(function (root) {
  'use strict';

  const modules = new Map();
  const ID = /^[a-z][a-z0-9-]*$/;

  /**
   * Register a module.
   * Required: id (lowercase, a-z0-9-), name, start(el, ctx).
   * Optional: blurb, stop(el, ctx).
   */
  function register(def) {
    if (!def || typeof def !== 'object') throw new Error('Saver.register: expected an object');
    for (const key of ['id', 'name', 'start']) {
      if (def[key] == null) throw new Error(`Saver.register: module is missing "${key}"`);
    }
    if (!ID.test(def.id)) throw new Error(`Saver.register: bad id "${def.id}"`);
    if (typeof def.start !== 'function') throw new Error(`Saver.register: "${def.id}" start is not a function`);
    if (def.stop != null && typeof def.stop !== 'function') throw new Error(`Saver.register: "${def.id}" stop is not a function`);
    if (modules.has(def.id)) throw new Error(`Saver.register: duplicate id "${def.id}"`);
    const mod = Object.freeze(Object.assign({ blurb: '' }, def));
    modules.set(def.id, mod);
    return mod;
  }

  const get = (id) => modules.get(id);
  const list = () => Array.from(modules.values());
  const unregister = (id) => modules.delete(id); // for tests

  /** Wrap-around index step. */
  function step(index, count, by) {
    if (count <= 0) return -1;
    return (((index + by) % count) + count) % count;
  }

  /**
   * Everything a module schedules goes through its context, so the player can
   * tear it all down when the module leaves. Modules cannot leak timers.
   */
  function createContext(el, opts) {
    opts = opts || {};
    const win = opts.window || root;
    const timeouts = new Set();
    const intervals = new Set();
    const frameFns = new Set();
    const cleanups = [];
    let rafId = 0;
    let last = 0;
    let alive = true;

    function loop(now) {
      rafId = 0;
      if (!alive || frameFns.size === 0) return;
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      for (const fn of Array.from(frameFns)) fn(dt, now / 1000);
      if (alive && frameFns.size) rafId = win.requestAnimationFrame(loop);
    }

    const ctx = {
      el,
      reducedMotion: !!opts.reducedMotion,
      get alive() { return alive; },

      /** One-shot timer. */
      after(ms, fn) {
        if (!alive) return 0;
        const id = win.setTimeout(() => { timeouts.delete(id); if (alive) fn(); }, ms);
        timeouts.add(id);
        return id;
      },

      /** Repeating timer. */
      every(ms, fn) {
        if (!alive) return 0;
        const id = win.setInterval(() => { if (alive) fn(); }, ms);
        intervals.add(id);
        return id;
      },

      /** Per-frame callback fn(dtSeconds, timeSeconds). Returns a remover. */
      frame(fn) {
        if (!alive) return () => {};
        frameFns.add(fn);
        if (!rafId) { last = 0; rafId = win.requestAnimationFrame(loop); }
        return () => frameFns.delete(fn);
      },

      /** addEventListener that is removed on stop. */
      on(target, type, fn, options) {
        if (!alive) return;
        target.addEventListener(type, fn, options);
        cleanups.push(() => target.removeEventListener(type, fn, options));
      },

      /** Called with the module's element size now and whenever it changes. */
      onResize(fn) {
        if (!alive) return;
        const call = () => { if (alive) fn(el.clientWidth, el.clientHeight); };
        if (typeof win.ResizeObserver === 'function') {
          const ro = new win.ResizeObserver(call);
          ro.observe(el);
          cleanups.push(() => ro.disconnect());
        } else {
          ctx.on(win, 'resize', call);
        }
        call();
      },

      /** Any other teardown. */
      onStop(fn) { if (alive) cleanups.push(fn); }
    };

    function dispose() {
      if (!alive) return;
      alive = false;
      timeouts.forEach((id) => win.clearTimeout(id));
      intervals.forEach((id) => win.clearInterval(id));
      if (rafId) win.cancelAnimationFrame(rafId);
      rafId = 0;
      timeouts.clear(); intervals.clear(); frameFns.clear();
      while (cleanups.length) {
        try { cleanups.pop()(); } catch (err) { console.error('[saver] cleanup failed', err); }
      }
    }

    /** Count of live handles; 0 after dispose. Used by tests. */
    const live = () => timeouts.size + intervals.size + frameFns.size + cleanups.length + (rafId ? 1 : 0);

    return { ctx, dispose, live };
  }

  /**
   * Player: owns the stage, shows one module at a time, cross-fades, cycles.
   * opts: { ids, fadeMs, reducedMotion, onChange(id, index), onError(id, err) }
   */
  function createPlayer(stage, opts) {
    opts = opts || {};
    const doc = stage.ownerDocument;
    const win = doc.defaultView;
    const fadeMs = opts.fadeMs == null ? 1200 : opts.fadeMs;
    let ids = (opts.ids || list().map((m) => m.id)).filter((id) => modules.has(id));
    let index = -1;
    let current = null; // { id, el, dispose, live }
    const leaving = new Set();

    let cycleSec = 0;
    let paused = false;
    let timer = 0;
    let dueAt = 0;
    let remaining = 0;

    stage.style.setProperty('--saver-fade', fadeMs + 'ms');

    function retire(entry) {
      leaving.add(entry);
      entry.el.classList.remove('is-in');
      entry.el.classList.add('is-out');
      entry.timer = win.setTimeout(() => finish(entry), fadeMs);
    }

    function finish(entry) {
      win.clearTimeout(entry.timer);
      leaving.delete(entry);
      const mod = modules.get(entry.id);
      try { if (mod && mod.stop) mod.stop(entry.el, entry.ctx); } catch (err) { console.error(`[saver] ${entry.id} stop failed`, err); }
      entry.dispose();
      entry.el.remove();
    }

    function show(id) {
      const mod = modules.get(id);
      if (!mod) throw new Error(`Saver: unknown module "${id}"`);
      const el = doc.createElement('div');
      el.className = 'saver-module';
      el.dataset.module = id;
      stage.appendChild(el);
      const made = createContext(el, { window: win, reducedMotion: opts.reducedMotion });
      const entry = { id, el, ctx: made.ctx, dispose: made.dispose, live: made.live };
      try {
        mod.start(el, made.ctx);
      } catch (err) {
        console.error(`[saver] ${id} failed to start`, err);
        made.dispose();
        el.remove();
        if (opts.onError) opts.onError(id, err);
        return false;
      }
      if (current) retire(current);
      current = entry;
      index = ids.indexOf(id);
      void el.offsetWidth; // commit opacity 0 before fading in
      el.classList.add('is-in');
      if (opts.onChange) opts.onChange(id, index);
      schedule(cycleSec * 1000);
      return true;
    }

    function go(by) {
      if (!ids.length) return false;
      return show(ids[step(index < 0 ? 0 : index, ids.length, index < 0 ? 0 : by)]);
    }

    function clearTimer() { if (timer) win.clearTimeout(timer); timer = 0; }

    function schedule(ms) {
      clearTimer();
      remaining = ms;
      if (!cycleSec || paused || !ms || ids.length < 2) { dueAt = 0; return; }
      dueAt = Date.now() + ms;
      timer = win.setTimeout(() => { timer = 0; go(1); }, ms);
    }

    return {
      get ids() { return ids.slice(); },
      get current() { return current ? current.id : null; },
      get index() { return index; },
      get cycleSeconds() { return cycleSec; },
      get paused() { return paused; },
      /** ms until the next switch, or 0 when not cycling. */
      get remaining() { return dueAt ? Math.max(0, dueAt - Date.now()) : (paused ? remaining : 0); },
      get liveCount() { return leaving.size + (current ? 1 : 0); },
      show,
      next: () => go(1),
      prev: () => go(-1),
      /** Seconds between modules; 0 turns cycling off. Restarts the countdown. */
      setCycle(sec) { cycleSec = Math.max(0, Number(sec) || 0); schedule(cycleSec * 1000); },
      pause() { if (paused) return; remaining = dueAt ? Math.max(0, dueAt - Date.now()) : cycleSec * 1000; paused = true; clearTimer(); dueAt = 0; },
      resume() { if (!paused) return; paused = false; schedule(remaining || cycleSec * 1000); },
      destroy() {
        clearTimer();
        Array.from(leaving).forEach(finish);
        if (current) { finish(current); current = null; }
        index = -1;
      }
    };
  }

  root.Saver = { register, get, list, unregister, step, createContext, createPlayer, version: '0.1.0' };
})(typeof window !== 'undefined' ? window : globalThis);
