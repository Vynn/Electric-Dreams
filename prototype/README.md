# Screensaver prototype

The browser prototype of Electric Dreams, kept as a reference for the GNOME Shell
extension. See the [project README](../README.md).

A modular, web-based screensaver: plain HTML, CSS and a little JavaScript, with no
framework, no build step and no dependencies. Open `index.html` in a browser, from a web
server or straight from disk (`file://`).

Version 0.1.0. See `DESIGN.md` for the design study behind the three modules.

## Using it

| Control | What it does |
| --- | --- |
| Left / Right arrow, or the arrow buttons | Previous / next module |
| 1–9, or the dots | Jump to a module |
| Space, or the ring button | Pause or resume cycling (the ring shows time left) |
| Interval menu | Cycle every 30 s to 30 min, or stay on one |
| F, or the corner button | Fullscreen |
| `index.html#clock` | Open on a given module |

The bar and the cursor hide after 2.5 s without input. Settings (module, interval, paused)
are remembered in `localStorage` when the browser allows it.

## Layout

```
index.html            shell page: stage + control bar
src/config.js         which modules load, in cycle order, and the defaults
src/core.js           registry, module context, player (cross-fade + cycling)
src/shell.js          loads modules, wires controls, keys, idle hiding, settings
src/shell.css         shell and control bar styles
modules/<id>/module.js   one module: registers itself
modules/<id>/style.css   its styles (optional)
tests/index.html      browser tests, nothing to install
```

## How a module works

A module is a folder under `modules/` with a `module.js` that calls `Saver.register`:

```js
Saver.register({
  id: 'rain',                     // lowercase a-z, 0-9, hyphen; must match the folder name
  name: 'Rain',                   // shown in the bar
  blurb: 'Slow rain on glass',    // one line, shown in the bar

  start(el, ctx) {
    // el: an empty full-window <div> that belongs to this module.
    // Build your DOM inside it. Prefer CSS animations on transform and opacity.
    el.innerHTML = '<div class="rain"></div>';
    ctx.every(5000, () => { /* occasional change */ });
  },

  stop(el, ctx) {
    // Optional. Anything scheduled through ctx is already cleaned up for you,
    // and el is removed after the cross-fade.
  }
});
```

The player calls `start` when the module comes on screen, fades it in over the old one,
then tears the old one down. Anything a module schedules through `ctx` is cancelled
automatically, so a module can't leak timers when it's swapped out:

| `ctx` member | Use |
| --- | --- |
| `ctx.after(ms, fn)` | One-shot timer |
| `ctx.every(ms, fn)` | Repeating timer |
| `ctx.frame(fn)` | Per-frame callback `fn(dtSeconds, timeSeconds)`; returns a remover |
| `ctx.on(target, type, fn)` | Event listener, removed on stop |
| `ctx.onResize(fn)` | Called with `(width, height)` now and on every resize |
| `ctx.onStop(fn)` | Any other teardown |
| `ctx.reducedMotion` | `true` when the system asks for reduced motion |
| `ctx.alive` | `false` once the module has been stopped |

Use `ctx` rather than `setTimeout`, `setInterval` or `requestAnimationFrame` directly.

## Adding a module

1. Copy `modules/clock/` to `modules/<your-id>/`.
2. Change the `id`, `name` and `blurb` in `module.js` and write `start`.
3. Put its CSS in `style.css`. Prefix classes with the id (`.rain__drop`) so modules
   don't collide. Name `@keyframes` the same way.
4. Add the id to `modules` in `src/config.js`. Its position there is its place in the cycle.
5. Add a `<link>` and `<script>` for it in `tests/index.html` and open that page:
   the title ends in PASS when every module starts, animates and stops cleanly.

Guidelines that keep a module screensaver-safe:

- Keep every bright element moving; nothing should sit still for minutes (burn-in).
- Animate `transform` and `opacity`; avoid animating large gradients, filters or layout.
- Size in `vmin`/`vmax`, or measure with `ctx.onResize`, so any window size works.

## Running the tests

Open `tests/index.html` in a browser. If your browser blocks `file://` pages from loading
each other's scripts, serve the folder instead, for example with `python3 -m http.server`
from this directory, and open `http://localhost:8000/tests/`.

## Not covered yet

- Running as a real screensaver on Ubuntu/GNOME (Wayland): something has to notice the idle
  session and show this page fullscreen, then close it on input. That integration is the
  next stage and isn't part of this prototype.
- Per-module settings (for example 12/24-hour on the clock; it currently follows the
  system locale).
