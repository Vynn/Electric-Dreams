# Plan: Electric Dreams as a GNOME Shell extension

Status: approved. Milestone 3 (the Clock over an Aurora background) is released as
0.3.0. See ROADMAP.md. Revised 2026-12-18: a saver is now layers (a background, a face
over it), and the milestones after 3 were reordered.
Targets: GNOME Shell 50 and 51 (Ubuntu 26.04 ships 50).
Background: [../research/gnome-shell-extension.md](../research/gnome-shell-extension.md).

## 1. Scope of version 1

In:
- Starts after a set idle time, covers every monitor, and ends on any key, click or
  real pointer movement.
- Shows a face (the Clock) over a background (Aurora), as one picture across all
  monitors by default, or a copy on each monitor. Each layer
  cycles its own list of modules with cross-fades, as the browser prototype does.
  The second background, rain on a window, comes in milestone 4; more come later
  (other simple effects), rotating or one chosen.
- Hands over to GNOME: after a set time running, it lets GNOME blank the screen, and
  locks first if GNOME's lock setting is on.
- Does not start while an app has asked to keep the screen awake (video, presentations).
- Preferences window: idle delay, run time before blanking, backgrounds and faces,
  spanning or per monitor, and a "Preview now" button.
- Ported from the prototype: Clock (a face), Aurora (a background), Orbits.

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
  -> the scene starts a background and a face on every monitor
any input (user-active watch, or an event on the modal actor)
  -> fade out, popModal, release inhibitor, destroy actors
run time M reached (milestone 5; until then it runs until input)
  -> if lock is enabled: Main.screenShield.lock(true)
  -> release our inhibitor so GNOME blanks as usual, then tear down
```

Monitor hot-plug while showing: rebuild the per-monitor actors from
`Main.layoutManager.monitors`, keeping the shared start time. From milestone 4 the
picture re-forms across the new layout and fades back in.

## 3. Compatibility between GNOME 50 and 51

Rule: write against APIs present in both. Where they differ, keep the difference in
`lib/compat.js` and pick the path by checking which API exists, not by version number.

| Area | GNOME 50 | GNOME 51 | Plan |
| --- | --- | --- | --- |
| Shaders | `Shell.GLSLEffect` | `Clutter.ShaderEffect` + `Cogl.Snippet` (`GLSLEffect` removed) | `compat.createShaderEffect(name, declarations, code)` returns the right subclass, chosen by whether `Shell.GLSLEffect` exists (milestone 3; research in [the research notes](../research/gnome-shell-extension.md#shaders-on-gnome-50-and-51)). The GLSL is shared, kept as JavaScript strings |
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
│   │   ├── compat.js             50/51 differences only (shaders)
│   │   ├── registry.js           the modules, each a background or a face
│   │   ├── context.js, context/  per-module ctx with automatic cleanup; one helper
│   │   │                         per file (timers, signals, time, theme, ease, frame)
│   │   ├── track.js              one layer: show/next, cycling, cross-fade, hot-plug
│   │   ├── scene.js              the layers stacked on every monitor, shared theme
│   │   ├── theme.js              values one layer shares with another (accent colour)
│   │   ├── timebase.js           shared seed and start time, virtual canvas maths
│   │   ├── host.js               what the core needs from Shell (timers, actors, eases)
│   │   ├── motion.js             reduced motion from GNOME's settings
│   │   ├── idle.js               idle and user-active watches, inhibitor check
│   │   ├── inhibitor.js          our own session inhibitor while showing
│   │   ├── overlay.js            per-monitor actors, modal grab, hot-plug
│   │   └── saver.js              idle -> show -> close
│   └── modules/
│       ├── index.js              every module, and what the scene shows
│       ├── clock/module.js, logic.js
│       ├── aurora/module.js, shader.js, palettes.js, field.js
│       └── orbits/module.js      (milestone 7)
├── tests/unit/                   plain gjs tests, no Shell needed
├── tests/shell/                  headless Shell smoke test (CI)
├── design/                       design studies (HTML)
├── tools/                        build and install scripts (zip, compile schemas)
├── prototype/                    the browser prototype, kept as a reference
├── docs/
│   ├── research/
│   └── plan/
├── README.md, CHANGELOG.md, ROADMAP.md, LICENSE
└── .gitignore
```

## 5. Module contract

Ported from the prototype, with three changes: a kind, display modes, and a context
built for Shell.

```js
export default {
  id: 'aurora',
  kind: 'background',                 // or 'face', drawn over a background
  name: 'Aurora',
  blurb: '...',
  modes: ['per-monitor'],             // and later 'span'
  start(ctx, surface) { ... },        // surface: {actor, width, height, monitor, canvas}
  stop(ctx, surface) { ... },         // optional; ctx cleans up timers, signals, frames
};
```

`ctx` gives: `after`, `every` (GLib timeouts), `on` (signal connect with automatic
disconnect), `onStop`, `time()` (seconds from the shared start), `random()` (the same
sequence for the module on every monitor), `motion` (`{reduced, speed}`), `theme`
(values shared between layers, such as the background's accent colour), `ease` (always
animates, callbacks dropped after stop), and `frame` (per-frame callbacks on that
monitor, with an optional cap). Each lives in its own file in `lib/context/`; shaders
come through `compat.js`. Everything a module makes through `ctx` is removed when it
stops, and its actors live under its own layer, which is destroyed with it. That is
what review requires of `disable()`.

`canvas` is this monitor's place in the virtual canvas, the box around all monitors. A
spanning module draws its slice; a per-monitor module ignores it.

The core (registry, context, track, scene, timebase, theme) and each module's
arithmetic import nothing from Shell, so the unit tests run them under plain `gjs`.

## 6. Module ports

- **Clock (a face):** St.Label digits in clipped fixed-width slots, eased on
  `translation-y`; a hairline eased on `scale-x` over each minute; the group drifts on
  a Lissajous path, moved each frame. Per monitor in milestone 3; from milestone 4 one
  Clock drifts across all monitors by default, inside the largest rectangle they fully
  cover, moving as one rigid piece (decision 8). Over a background it has a dark
  radial shade behind it and takes its tint from the background's accent colour, and
  the date is at 90 % opacity (design study, 2026-12-18).
- **Aurora (a background):** one fragment shader drawing the ground, five soft blobs
  blended as the prototype's CSS does, grain and a vignette. JavaScript works out the
  colours and where the blobs are each frame and passes them in as uniforms. Colours
  blend slowly through four themes (3 minutes each, never holding), or one stays fixed
  (a setting in milestone 8). 55 % brightness, redrawn 30 times a second (design study,
  2026-12-18). Spans from milestone 4: each monitor draws its part of one field laid
  out on the canvas (decision 8).
- **Rain (a background):** rain on a window, new in milestone 4: a private garden seen
  out of focus through fogged, rainy glass, lit by the time of day, across all monitors
  like the Aurora, with an accent colour for the Clock's tint (decision 10). Its drops
  are simulated in JavaScript and drawn as small actors that a shader turns into water,
  about 500 a monitor at most (decision 11). It needs hardware acceleration. Its look is
  settled in a design study (`design/rain.html`) before it's built.
- **Orbits:** ring groups rotated by eases or a frame callback, dots as small St.Widgets
  with a background colour, tilt through `rotation-angle-x`. Per monitor first; spanning
  later if it looks right.

## 7. Burn-in and reduced motion

Same rules as the prototype: modules cycle, static parts drift, no fixed bright pixels.
Reduced motion (decided 2026-12-18): GNOME's reduced-motion setting, or animations
turned off, both count. Movement runs at 0.4 of its speed and fades take twice as long;
nothing stops. The saver's own eases pass `animationRequired`, because Shell's
`ease()` otherwise finishes at once with animations off.

## 8. Testing

- **Unit tests:** registry, context, track, scene, timebase and the modules'
  arithmetic run under plain `gjs` with a fake host and a hand-moved clock. GJS comes
  with GNOME, so nothing extra to install.
- **Lint:** ESLint with GNOME's own configuration, and `tools/check-rules.sh` for the
  project's rules.
- **On your machine (GNOME 50):** a nested devkit session
  (`dbus-run-session gnome-shell --devkit --wayland`, or `tools/nested.sh`) needs the
  `mutter-dev-bin` package. Without
  it, testing means installing the extension and logging out and in.
- **GNOME 51:** needs a machine or VM running 51 (for example Ubuntu 26.10). Until then
  the 51 path in `compat.js` is only tested headless in CI, and the README says so.
- **First manual test:** confirm the idle watch stays quiet while a video plays.
- **Performance:** measured against two side-by-side 4K screens (decision 12), in the
  owner's own session; a throwaway extension can carry a measurement there, as
  `spikes/rain/install.sh` does.

## 9. Decisions (made)

1. **Folder and prototype:** the folder is already `Electric-Dreams`, so no rename. The
   browser prototype moved into `prototype/` as a reference.
2. **UUID:** `electric-dreams@vynn.github.io`. Public and permanent.
3. **Testing:** in a nested devkit session on the local machine; `mutter-dev-bin` is
   installed by the owner.
4. **Layers and the first saver (2026-12-18):** the Clock over an Aurora background, as
   designed, with no settings yet. Backgrounds and faces are separate layers.
5. **Reduced motion (2026-12-18):** see section 7.
6. **Shaders (2026-12-18):** GNOME Shell's own split between 50 and 51 (option S1 of
   three; see the research notes).
7. **Lint (2026-12-18):** ESLint with GNOME's configuration and an own rules check.
8. **Spanning (2026-12-18):** one picture across all monitors is the default; per
   monitor stays as a mode for preferences. Each monitor keeps its own actors and its
   own copy of each module, and each copy draws its part of the shared canvas (the
   "slices" option), rather than one actor across all monitors, whose shader would
   draw into one texture covering the whole canvas. The Clock drifts inside the
   largest rectangle the monitors fully cover. After a monitor is added or removed,
   the picture re-forms and fades back in over 1.2 s. Settled in the design study
   (`design/spanning.html`): the Aurora's blobs spread across the span's width at one
   monitor's size, so a single monitor up to 16:9 looks as it does now; the glow and
   vignette lie across the whole span; the Clock drifts at one monitor's speed, so a
   wider area takes longer to cross; and it starts on the primary monitor. Where the
   largest covered area is taller than wide (a laptop under an ultrawide, say), the
   Clock drifts up and down through it; that rule stays as it is. The Clock moves as
   one rigid piece (owner, 2026-12-18): in whole pixels, with one drift plan and one
   measurement shared by every monitor's copy, and its slides, hairline and colon
   worked out from the time on every frame, so its halves stay together at a seam.
9. **Rain in milestone 4 (2026-12-18):** the second background, rain on a window,
   joins milestone 4 with spanning, and is released with it in 0.4.0. Spanning is built
   first, so the Rain spans from the start. Until preferences, the background
   alternates each time the saver starts: the Aurora, then the Rain. Which one is next
   is kept in memory only, so it starts again from the Aurora when the extension is
   enabled or Shell restarts. Rotating during a run stays in milestone 6.
10. **The Rain's look (2026-12-19, first rain study):** behind the glass, a lush private
    garden out of focus, with light that follows the time of day: dawn, an overcast
    day, dusk and a well-moonlit night. Fogged glass, with trails that clear the fog and
    fog over again. The Clock's tint matches the scene. Code written for the project,
    no third-party shaders. Settled since (owner, 2026-12-21): the Clock is the font, as
    over the Aurora (with the study's defaults, never under 6.4:1 in the readings taken,
    where wiped in the fog gave about 1.1:1, under the 4.5:1 rule); the defaults are the
    study's; and the light follows GNOME's own sunrise and sunset when it has worked
    them out, else a sunrise at 6:45 and a sunset at 18:45, the study's fixed hours
    (research, "Rain: the time of day"). Setting them yourself waits for preferences.
11. **The Rain's drops (2026-12-19):** rain spatters on the glass, spreads a little,
    merges with drops already there and pulls back into itself; clinging drops are
    uneven in size and shape; past a size threshold a drop's chance of running down
    rises, and it leaves a trail, merging with drops on its way and cascading. The
    light in a drop comes from the garden seen through it, so it agrees with the scene.
    That needs drops that remember, so they are simulated in plain JavaScript on the
    shared canvas and drawn as small actors in a hidden layer that a shader turns into
    water (option C of six; the others and the source checks are in the research,
    "Rain: ways to simulate the drops"). A throwaway spike in the nested session proves
    it first; if it falls short, option D (drawing into one Cogl texture) is next. A
    saver may need particular hardware and be unavailable without it: the Rain needs
    hardware acceleration (`global.backend.is_rendering_hardware_accelerated()`), so it
    doesn't run in CI, which renders in software. The spike (2026-12-19, `spikes/rain/`)
    proved C: on two 4K screens, 500 drops a monitor at one sprite a drop kept 30 frames
    a second with time to spare, while three sprites a drop, or 800 drops a monitor, ran
    out of time (research, "The spike for C"). So the Rain keeps to one actor a drop,
    with uneven shapes from a few drop images, stretching, turning and merging, and it
    reuses its actors instead of making and destroying them. From the third rain study
    (owner, 2026-12-20): a quarter fewer drops than that, half as wide again; the
    garden worked out for every pixel, as the first study drew it; running drops go
    straight down, moved sideways only by drops they meet, and keep their speed by
    size: small ones slow when they merge, and from three times the running size they
    are at a critical speed and sweep their path clear; trails clear all through, with
    the fog closing in from their sides. Measured on two 4K screens with the spike, in
    steady and in heavy rain: 30 frames a second on every screen, with time to spare
    (research, "The third study, measured"). Drop actors change only where the change
    would show, and move by translation, not position. From 2026-12-23 the drops are
    drawn as one mesh a monitor instead of an actor each: on two 4K screens Shell takes
    about a third less of a core, and side by side the owner couldn't tell the two apart
    (research, "The drops as one mesh").
    From the look pass (owner, 2026-12-20 and 21), the study's defaults are the owner's
    settings: past a widest size drops grow longer; runners veer a little toward a drop
    they take in; heavy clinging drops rest and slip, leaving short streaks; drops taken
    in or dried up leave clear spots in their shape; both fog over sooner than a trail;
    and the rain and the number of runners drift over a few minutes. Trail pieces and
    smudges are drawn by one actor a monitor, under the drops: an actor each ran out of
    time at 400 a monitor. Measured on two 4K screens with those settings: 30 frames a
    second on every screen (research, "Trails and smudges as one actor"). The budgets,
    per monitor: 375 drops, 20 of them running, 800 trail pieces and smudges.
    The Rain starts on dry glass each time (owner, 2026-12-21): simulating a minute of
    rain first would freeze the desktop for about a second and a half.
12. **Performance target (owner, 2026-12-19):** every saver is measured against two
    side-by-side 4K screens on reasonable hardware. Figures from the nested window
    (1280×800) are a first check only.

## 10. Milestones

Milestone N is version 0.N.0. (Until 2026-12-17 they were counted from the skeleton, so
older notes give each one number lower.)

1. Browser prototype (0.1.0), made before this plan; kept in `prototype/`.
2. Skeleton: enable/disable, idle trigger, per-monitor overlay with a plain colour,
   dismiss, inhibitor, tear-down. Runs until input, with no time limit, for testing.
   Proves the session side.
3. Clock over Aurora: the core port (registry, context, track, scene, timebase) with
   unit tests, the `compat.js` shader path, the Aurora background and the Clock face.
4. Spanning and Rain: one picture across all monitors, by default (decision 8), and
   rain on a window as the second background (decision 9).
5. Hand-over after the run time (30 minutes until preferences): lock first if GNOME's
   setting says so, then let GNOME blank.
6. More backgrounds (other simple effects) and rotating between them during a run.
7. Orbits module.
8. Preferences window and Preview now.
9. Packaging and a check against the extensions.gnome.org review rules.

Reordered on 2026-12-18: the Clock moved into 3 with its background, and the hand-over
moved up from 7 to 4 so the saver can run unattended sooner. Later the same day,
spanning moved up from 8 to 4, ahead of the hand-over, as the default for every
monitor layout, and rain on a window moved from 6 into 4.
