# Plan: Electric Dreams as a GNOME Shell extension

Status: approved. Milestone 2 (the skeleton) is done; see ROADMAP.md for what is
released.
Targets: GNOME Shell 50 and 51 (Ubuntu 26.04 ships 50).
Background: [../research/gnome-shell-extension.md](../research/gnome-shell-extension.md).

## 1. Scope of version 1

In:
- Starts after a set idle time, covers every monitor, and ends on any key, click or
  real pointer movement.
- Cycles modules with cross-fades, as the browser prototype does.
- Hands over to GNOME: after a set time running, it lets GNOME blank the screen, and
  locks first if GNOME's lock setting is on.
- Does not start while an app has asked to keep the screen awake (video, presentations).
- Preferences window: idle delay, cycle interval, which modules and in what order,
  span mode, run time before blanking, and a "Preview now" button.
- Three ported modules: Clock, Aurora, Orbits.

Out of version 1:
- Drawing over the lock screen (needs private Shell API).
- Modules added by users from outside the extension.
- A Quick Settings toggle (easy to add later).

## 2. How it runs

```
idle for N minutes (Meta.IdleMonitor watch)
  -> skip if an idle inhibitor is active
  -> build one actor per monitor, add them above everything in Shell's UI
  -> Main.pushModal() to take keyboard and pointer (it can't report failure in 50 or 51)
  -> take our own idle inhibitor so GNOME doesn't blank under us
  -> player starts the first module on every monitor
any input (user-active watch, or an event on the modal actor)
  -> fade out, popModal, release inhibitor, destroy actors
run time M reached (milestone 7; milestone 2 runs until input)
  -> if lock is enabled: Main.screenShield.lock(true)
  -> release our inhibitor so GNOME blanks as usual, then tear down
```

Monitor hot-plug while showing: rebuild the per-monitor actors from
`Main.layoutManager.monitors`, keeping the shared start time.

## 3. Compatibility between GNOME 50 and 51

Rule: write against APIs present in both. Where they differ, keep the difference in
`lib/compat.js` and pick the path by checking which API exists, not by version number.

| Area | GNOME 50 | GNOME 51 | Plan |
| --- | --- | --- | --- |
| Shaders | `Shell.GLSLEffect` | `Clutter.ShaderEffect` + `Cogl.Snippet` (`GLSLEffect` removed) | `compat.createShaderEffect(source, uniforms)` returns the right subclass. Shader source in `.glsl` files is shared |
| Input on actors | event signals | event signals deprecated, event controllers preferred | Dismiss through the idle monitor's user-active watch first; any actor event handling goes through `compat` |
| Box orientation | `orientation` or `vertical` | `vertical` removed | Use `orientation` only |
| `disable()` | may be async | async throws | Keep `enable()` and `disable()` synchronous |

The exact shape of the GNOME 51 event-controller API is not yet checked against source.
It gets checked before any code relies on it.

`metadata.json` lists `"shell-version": ["50", "51"]`.

## 4. Proposed file layout

```
Electric-Dreams/                  (repo root)
├── extension/                    (what gets zipped and installed)
│   ├── metadata.json
│   ├── extension.js              enable/disable, wires the parts below
│   ├── prefs.js                  Adw preferences (separate process, no Clutter/St)
│   ├── stylesheet.css            St styling
│   ├── schemas/
│   │   └── org.gnome.shell.extensions.electric-dreams.gschema.xml
│   ├── lib/
│   │   ├── compat.js             50/51 differences only
│   │   ├── registry.js           port of core.js register/get/list
│   │   ├── context.js            per-module ctx with automatic cleanup
│   │   ├── player.js             show/next/prev, cycling, cross-fade
│   │   ├── idle.js               idle and user-active watches, inhibitor check
│   │   ├── inhibitor.js          our own session inhibitor while showing
│   │   ├── overlay.js            per-monitor actors, modal grab, hot-plug
│   │   └── timebase.js           shared seed and start time, virtual canvas maths
│   └── modules/
│       ├── clock/module.js
│       ├── aurora/module.js, aurora.glsl
│       └── orbits/module.js
├── tests/                        plain gjs tests, no Shell needed
├── tools/                        build and install scripts (zip, compile schemas)
├── prototype/                    the browser prototype, kept as a reference
├── docs/
│   ├── research/
│   └── plan/
├── README.md, CHANGELOG.md, ROADMAP.md, LICENSE
└── .gitignore
```

## 5. Module contract

Ported from the prototype, with two additions.

```js
export default {
  id: 'aurora',
  name: 'Aurora',
  blurb: '...',
  modes: ['span', 'per-monitor'],     // new: display modes it supports
  start(ctx, surface) { ... },        // surface: { actor, width, height, monitor, canvas }
  stop() { ... },                     // optional; ctx cleans up timers, signals, effects
};
```

`ctx` gives: `after`, `every` (GLib timeouts), `frame` (a Clutter.Timeline tied to that
monitor), `on` (signal connect with automatic disconnect), `ease`, `shader` (through
compat), `time()` (seconds from the shared start), `random()` (from the shared seed),
`reducedMotion`. Everything a module makes through `ctx` is removed in `disable()`,
which is what review requires.

`canvas` is the virtual canvas: the bounding box of all monitors, plus this monitor's
offset in it. A spanning module draws its slice; a per-monitor module ignores it.

## 6. Module ports

- **Clock:** St.Label digits in clipped boxes, eased on `translation-y`; drift by easing
  the group. Per monitor only.
- **Aurora:** one fragment shader with uniforms for time, palette and canvas offset.
  Spans cleanly.
- **Orbits:** ring groups rotated by eases or a frame callback, dots as small St.Widgets
  with a background colour, tilt through `rotation-angle-x`. Per monitor first; spanning
  later if it looks right.

## 7. Burn-in and reduced motion

Same rules as the prototype: modules cycle, static parts drift, no fixed bright pixels.
Reduced motion follows GNOME's setting: slower movement and longer fades, not zero.

## 8. Testing

- **Unit tests:** registry, context, player and timebase run under plain `gjs` with
  stub actors. GJS comes with GNOME, so nothing extra to install.
- **On your machine (GNOME 50):** a nested devkit session
  (`dbus-run-session gnome-shell --devkit --wayland`, or `tools/nested.sh`) needs the
  `mutter-dev-bin` package. Without
  it, testing means installing the extension and logging out and in.
- **GNOME 51:** needs a machine or VM running 51 (for example Ubuntu 26.10). Until then
  the 51 path in `compat.js` is untested, and the README says so.
- **First manual test:** confirm the idle watch stays quiet while a video plays.

## 9. Decisions (made)

1. **Folder and prototype:** the folder is already `Electric-Dreams`, so no rename. The
   browser prototype moved into `prototype/` as a reference.
2. **UUID:** `electric-dreams@vynn.github.io`. Public and permanent.
3. **Testing:** in a nested devkit session on the local machine; `mutter-dev-bin` is
   installed by the owner.

## 10. Milestones

Milestone N is version 0.N.0. (Until 2026-12-17 they were counted from the skeleton, so
older notes give each one number lower.)

1. Browser prototype (0.1.0), made before this plan; kept in `prototype/`.
2. Skeleton: enable/disable, idle trigger, per-monitor overlay with a plain colour,
   dismiss, inhibitor, tear-down. Runs until input, with no time limit, for testing.
   Proves the session side.
3. Core port: registry, context, player, timebase, with unit tests.
4. Clock module.
5. `compat.js` shader path and the Aurora module.
6. Orbits module.
7. Preferences window and Preview now, and the hand-over after the run time (default
   30 minutes).
8. Spanning across monitors.
9. Packaging and a check against the extensions.gnome.org review rules.
