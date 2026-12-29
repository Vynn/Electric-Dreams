# Development

How the project is laid out, built and tested, and how the extension works. Milestone 4
(Spanning and Rain) is released as 0.4.0: it works in GNOME 50.1 sessions, nested and
real, and passes CI on 50.1 and 51.0. See "Verification status" for how far each part is
checked.

## Folder layout

```
extension/                    what gets packed and installed
  metadata.json
  extension.js                enable/disable; owns the Saver
  stylesheet.css              St styling
  schemas/                    GSettings schema (idle-delay)
  lib/
    saver.js                  controller: idle -> show -> close on input
    idle.js                   Mutter idle and user-active watches
    inhibitor.js              gnome-session idle inhibitor while showing
    overlay.js                one actor per monitor, modal grab, hidden pointer, fades
    scene.js                  the layers (background, face) on every monitor     *
    track.js                  one layer: shows a module, cross-fades, cycles     *
    registry.js               the modules, each a background or a face           *
    lineup.js                 what each layer shows this time: alternates, and leaves
                              out what the computer can't run                    *
    context.js, context/      a module's context; one helper per file            *
    timebase.js               shared start time and seed, the virtual canvas     *
    theme.js                  values shared between layers (the accent colour)   *
    host.js                   what the files marked * need from Shell
    motion.js                 reduced motion, from GNOME's settings
    compat.js                 GNOME 50/51 differences: the shader effect
  modules/
    index.js                  every module, and what the scene shows
    aurora/                   background: module.js; shader.js, palettes.js, field.js *
    rain/                     background: module.js, water.js (drawing), images/;
                              drops.js (the simulation), mesh.js (the drops'
                              mesh), light.js, shader.js, settings.js            *
    clock/                    face: module.js; logic.js *
tests/unit/                   unit tests for the files marked *, plain gjs
tests/shell/                  headless Shell smoke test (not shipped)
  smoke.js                    automation script run inside Shell
  run-shell-test.sh           CI wrapper (installs packages: CI only)
tools/                        pack, install, uninstall, nested session, version and
                              rules checks; make-rain-images.js, with rain-images.js,
                              writes the Rain's images
design/                       design studies: standalone HTML, open in a browser
spikes/                       throwaway experiments that answer a question (not shipped)
  rain/                       measures the Rain on real monitors (plan decision 12)
  ticks/                      what keeps Shell busy while the saver shows
  drops/                      the Rain's drops two ways, side by side
package.json, package-lock.json, .npmrc, eslint.config.js   ESLint (development only)
.github/workflows/ci.yml      GitHub checks
docs/plan/                    approved plans: the extension, and GitHub CI
docs/research/                background research, with sources
docs/manual-tests.md          what only a real session can show
prototype/                    the browser prototype, kept as a reference
build/                        packed zip, test logs, npm cache (git-ignored)
node_modules/                 ESLint and its packages (git-ignored)
private/                      git-ignored: personal notes and data, never committed
```

Files marked * import nothing from GNOME Shell or `gi://`, so the unit tests run them
under plain `gjs`; `tools/check-rules.sh` keeps them that way.

## Building

```bash
tools/pack.sh
```

Writes `build/electric-dreams@vynn.github.io.shell-extension.zip`. `gnome-extensions pack`
includes the schema source but doesn't compile it; `gnome-extensions install` compiles it
(`glib-compile-schemas --strict`) when the zip is installed.

To check the schema alone:

```bash
glib-compile-schemas --strict --dry-run extension/schemas
```

## Releasing

The version is set in one place: `version-name` in `extension/metadata.json`.
`tools/check-version.sh` fails unless the README's "Current version", the newest
version in `CHANGELOG.md` and the newest released milestone in `ROADMAP.md` agree with
it. CI runs it on every push. To release x.y.z:

1. Set `version-name` to x.y.z.
2. In `CHANGELOG.md`, turn "Unreleased" into "x.y.z (date)", with the day the tag is
   made. For a milestone (x.y.0), also mark it "(released date)" in `ROADMAP.md`, with
   the same date.
3. Update the README's status line and "Current version".
4. Run `tools/check-version.sh` and the other checks, and commit as "x.y.z: title",
   with a title in the theme from `CLAUDE.md`.
5. On the owner's sign-off: push, wait for CI to pass, and tag that commit `vx.y.z`
   (annotated, with the commit's subject as its message).

`version`, a whole number, stays out of `metadata.json`: extensions.gnome.org sets it.

## Trying it

- **In a window, leaving your session alone:** `tools/nested.sh`. Needs the
  `mutter-dev-bin` package. It gives the nested Shell a throwaway home in `build/tmp/`
  (deleted at the end) with its own extensions folder and a settings keyfile, installs
  and enables the extension there, and runs `dbus-run-session gnome-shell --devkit
  --wayland`. The idle delay there is 15 seconds (`IDLE_DELAY=60 tools/nested.sh` for
  another; 10 or more); the extension's default and your own setting don't change.
  For spanning, add monitors from the window's menu (Monitors → Add monitor): each
  opens in a window of its own, resizing a window resizes its monitor, and closing it
  unplugs it (mutter `mdk/` at 50.0 and 51.0). Mutter's `--virtual-monitor` option
  isn't used: no window shows the monitors it adds (tried 2026-12-19). Close the window
  to end it. The log prints in the terminal. There is no gnome-session inside, so the
  idle inhibitor isn't available there.
- **In your own session:** `tools/install-dev.sh`, log out and back in, then
  `gnome-extensions enable electric-dreams@vynn.github.io`. Remove with
  `tools/uninstall-dev.sh`. These write outside the project, so you run them yourself.

GNOME Shell can't reload an extension's code in place on Wayland: after a change, start
a new nested session, or log out and in.

## Spikes

A spike is throwaway code that answers one question before a design is settled. It
lives in `spikes/`, follows the same lint and rules check as the extension, and is
never packed into it. Its results go into the research notes.

The rain spike (`spikes/rain/`) measures the extension's own Rain, with the Clock over it,
on every monitor: frames drawn a second and the longest gap on each, and the time its
JavaScript takes (plan decision 12). `bench.js` is shared by its two runners. It covers the
first 10 seconds, as the glass fills, then 10 to 50, then 60 to 90, when as many trails
fade as are made. (Until 2026-12-21 it ran the design study's code; the results are in the
research notes.)

- **In a window:** `spikes/rain/run.sh` packs the extension and runs `spike.js` in a nested
  Shell with it (needs `mutter-dev-bin`) for about a minute and a half. It ends by itself;
  `SPIKE_UNTIL=10 spikes/rain/run.sh` ends it sooner. Shell's output is also saved to
  `build/tmp/spike.log`, and screenshots to `build/tmp/spike-<name>.png`.
- **In your own session, on your real monitors:** first install Electric Dreams there
  (`tools/install-dev.sh`), since that's what it measures. `spikes/rain/install.sh` then
  installs the spike as its own throwaway extension
  (`electric-dreams-rain-spike@vynn.github.io`). Log out and back in, then enable it: 5
  seconds later it covers every monitor for about 90 seconds, and any key or click stops
  it. Then run `spikes/rain/uninstall.sh`, or it runs again at your next login. Both
  scripts also take the spike off Shell's list of enabled extensions (`forget.js`), so a
  new install doesn't start until you enable it. The results are the `spike:` lines in
  Shell's log. These scripts write outside the project, so you run them yourself.

The ticks spike (`spikes/ticks/`) measures what keeps Shell busy while the saver shows:
your desktop, the plain cover, the Aurora and the Rain, with Shell's CPU, how often each
monitor updates and draws, how evenly frames reach the screen, and how long each step's
update takes. Install it like the rain spike (`spikes/ticks/install.sh`, log out and in,
enable it, about four and a half minutes hands off, then `uninstall.sh`); the results are
the `tick-spike:` lines in Shell's log. `sudo build/tmp/profile-shell.sh 245`, run before
enabling it, profiles the Rain at the end (`perf`; git-ignored helper).

The drops spike (`spikes/drops/`) showed the Rain with its drops drawn two ways at once,
one on each monitor: an actor a drop, and one mesh a monitor, for the owner to compare by
eye before the mesh replaced the actors (2026-12-23). Keys swap the sides, show one way
on both, hold the light at a time of day, and measure Shell's CPU both ways; the results
are the `drops-ab:` lines in Shell's log. Install it like the others
(`spikes/drops/install.sh`, log out and in, enable it; Esc ends it; then
`uninstall.sh`). It needs the Electric Dreams of commit `ac158f4`, with an actor a drop:
it changes that version's drawing while it runs.

## Logs

Your own session's Shell log:

```bash
journalctl --user -f -o cat /usr/bin/gnome-shell
```

A nested session prints to the terminal it was started from.

## Tests

- **Automated, every push (CI):** version check, schema check, pack, lint, unit tests
  with the rules check, and a headless Shell smoke test in Ubuntu 26.04 (GNOME 50) and
  26.10 (GNOME 51) containers. The smoke test runs `tests/shell/smoke.js` inside Shell
  with `gnome-shell-test-tool --headless --extension`: the saver must appear after the
  idle delay with both layers (the Aurora and the Clock) on each monitor, close on
  activity, tear down when the extension is disabled while it shows, and work again
  after re-enabling. The second time it shows, the background must be the Rain, or the
  Aurora again where drawing isn't hardware-accelerated, as in CI. So that the Rain's
  shader and drawing still run on both versions there, the test ends by running the
  extension's Rain module by itself on a small actor. It doesn't check the mouse pointer: headless Shell starts with it
  hidden, so only the manual tests can show that the saver hides it. Activity is
  simulated by resetting Mutter's idle time over D-Bus, which Mutter only allows when
  `MUTTER_DEBUG_RESET_IDLETIME` is set. The run fails on any `JS ERROR`, `JS WARNING` or
  critical log line naming Electric Dreams, and on any shader that fails to compile or
  link. So that Shell starts in a container without systemd, the script first starts an
  empty system bus and removes `/run/systemd/seats` (the [CI plan](plan/ci-plan.md)'s
  trial notes say why). `tests/shell/run-shell-test.sh` installs packages with apt, so
  it's for CI containers only. Docker could run the same containers here; not set up
  yet.
- **Unit tests, any time:** `gjs -m tests/unit/run.js`. Covers the files marked * in the
  layout, with a fake host (`tests/unit/fake-host.js`) whose clock the tests move by
  hand, so nothing waits and nothing depends on timing. Some tests read the design
  studies, to check they still match: the Aurora's shader, and the Rain's shader,
  settings, light and simulation, which are run side by side from the same random
  numbers. Another makes the Rain's images again and compares them pixel by pixel (it
  needs `gir1.2-gdkpixbuf-2.0`), and one checks that the drops' mesh puts every drop
  where Clutter put an actor a drop before. CI runs them in an `ubuntu:26.04` container.
- **The Rain's images:** after a change to `tools/rain-images.js`, or to the trails'
  softness or taper in `modules/rain/settings.js`, write them again, look at them, and
  commit them with the change:

  ```bash
  gjs -m tools/make-rain-images.js
  ```
- **Rules check:** `tools/check-rules.sh`. SPDX lines, no Gtk/Gdk/Adw inside Shell, no
  Shell libraries in `prefs.js`, the * files free of Shell imports, no private Shell
  API on `Main` or `global`, and every JavaScript file parses. CI runs it with the unit
  tests.
- **Lint:** ESLint with GNOME's own configuration (`eslint.config.js`, the same rules as
  GNOME Shell's). Needs Node and npm. From the repository root:

  ```bash
  npm ci
  ```

  ```bash
  npx --no-install eslint .
  ```

  `npm ci` installs the exact versions in `package-lock.json` and checks each against
  its hash there; `.npmrc` stops packages running install scripts. npm keeps its cache
  in your home folder unless told otherwise; to keep it in `build/`, put
  `npm_config_cache=build/npm-cache` before the command.
- **Manual:** [manual-tests.md](manual-tests.md).
- **Prototype:** open `prototype/tests/index.html` in a browser; the title ends in PASS
  or FAIL. If the browser blocks `file://` pages from loading each other's scripts:

  ```bash
  cd prototype && python3 -m http.server
  ```

  then open `http://localhost:8000/tests/`.

## How the extension works

`extension.js` creates one `Saver` in `enable()` and destroys it in `disable()`; every
other object, watch and signal belongs to the Saver, so tear-down is one call.

1. `IdleWatcher` adds an idle watch on Mutter's core idle monitor for `idle-delay`
   seconds. Mutter pauses that watch while any app holds an idle inhibitor, so the saver
   doesn't start over a video or presentation.
2. When it fires, the Saver opens an `Overlay`: a root actor over the whole stage, added
   with `addTopChrome` (above all windows and popups), with one painted child per
   monitor, and a modal grab so input doesn't reach the windows underneath. It hides
   the mouse pointer the way Shell's lock screen does, and rebuilds on
   `monitors-changed`. Each monitor actor says whether it's the primary. An empty
   reactive actor lies on top of them all, so Clutter's pointer check stops there
   instead of working through every actor drawn above the root.
3. The Saver takes a gnome-session idle inhibitor, so GNOME doesn't blank the screen
   while the saver shows, and adds a one-shot user-active watch.
4. On the next input the watch fires: the inhibitor is released, the grab is dropped and
   the pointer comes back at once, and the overlay fades out and destroys itself.

5. While it shows, a `Scene` draws in the overlay's monitor actors: on each monitor, a
   slot per layer (the background below, the face above), and in each slot the
   layer's current module. Each module gets its own context per monitor; everything it
   starts through the context, and every actor under its layer, goes when it stops.
   The overlay calls the scene before its monitor actors go (hot-plug, closing), so
   modules always stop first. After a hot-plug the scene fades its slots back in.
   **Spanning** (the default from milestone 4): every monitor still has its own copy of
   each module, and each copy draws its own part of one picture (the "slices" option of
   decision 8). The scene gives every copy the same canvas (the box around all
   monitors), the largest area the monitors fully cover (`largestCovered` in
   `timebase.js`), the primary monitor and its own place in the canvas; the copies
   share the start time and seed, and one `shared` object per module, so their parts
   line up. One beat steps every copy of every module together (`context/frame.js`,
   `context/beat.js`), so the halves at a seam show the same moment, up to one refresh
   apart, and each monitor draws once a step. Between steps Shell rests: a timer wakes
   it every N refreshes of the fastest monitor (4 at 120 Hz for 30 steps a second), and
   the step draws in a frame it asks for. To keep steps evenly spaced, the beat takes
   Mutter's own timing from an empty update it asks for after each step. Modules used
   to run Clutter timelines, which kept Shell busy on GNOME 50 (research notes, "Shell
   busy while the saver shows"). A module that can't span is
   shown per monitor.
6. **Aurora** (background): a `St.Widget` with a shader effect from `compat.js`. Thirty
   times a second, JavaScript works out the colours (blending slowly through four
   themes) and where the five blobs are, and sets them as uniforms. Spanning, the blobs
   are laid out on the canvas, and the shader's `u_origin` and `u_canvas` put the glow
   and vignette over the whole picture. Once a second it shares its accent colour
   through the theme.
7. **Clock** (face): St labels in fixed-width slots for the digits, a hairline and the
   date, in a group that drifts on a Lissajous path, across the covered area when
   spanning, or within the monitor. Each copy places the face in canvas coordinates,
   and its monitor actor clips it, so each shows its part. It moves as one rigid piece:
   only the group moves, in whole pixels; the drift plan and the face's size are worked
   out once and shared by every copy; and on every frame the digit slides, the
   hairline and the colon are worked out from the wall clock and the shared time,
   rather than run as animations of their own. It draws 30 times a second, 60 while
   digits slide, and reads the wall clock once for each step. It takes its tint from the background's
   accent and follows GNOME's 12/24-hour setting.
8. **Rain** (background): a garden behind a wet window, in four parts.
   - `drops.js` simulates the rain in plain JavaScript, about 30 steps a second, in units
     where the primary monitor is 800 high. When the picture spans, one simulation, made
     by the first copy, covers every monitor; each copy asks it for the shared frame time,
     and it steps once. It starts on dry glass.
   - `water.js` draws one monitor's part into a hidden water layer: one actor for all
     the trails and smudges, which paints a rectangle for each from one image, and one
     for all the drops over them, which draws them as one mesh. `mesh.js` works out
     that mesh in plain JavaScript: two triangles a drop over its image in `drops.png`,
     placed as Clutter placed an actor a drop before, in the simulation's order. The
     mesh goes into one buffer a monitor, filled again every step.
   - `shader.js` turns that layer into the picture: the garden worked out for every pixel,
     fog, and each drop as a small lens.
   - `light.js` has the light for the time of day, between today's sunrise and sunset.
     `ctx.sun()` asks GNOME for them (Night Light's service, by D-Bus) without waiting,
     and gives 6:45 and 18:45 when GNOME doesn't know.
   Its settings, in `settings.js`, are the design study's defaults. It shares the colour of
   leaves in the light as the Clock's accent.
9. **Which background:** the Saver counts how many times it has shown, and `lineup.js`
   starts one further along the list each time: the Aurora, then the Rain. It leaves out a
   module whose `needs` the computer lacks; the Rain needs hardware-accelerated drawing. If
   a module fails to start, the track shows the next one. The count is kept in memory, so
   it starts from the Aurora when the extension is enabled.
10. **Reduced motion:** `motion.js` reads GNOME's reduced-motion and animation settings
   each time the saver shows. Either one makes modules move at 0.4 speed with
   twice-as-long fades; nothing stops. Eases pass `animationRequired`, because Shell's
   `ease()` otherwise jumps to the end when animations are off.

It has no time limit yet. The hand-over to GNOME's blanking and lock comes in
milestone 5.

## GNOME 50 and 51

The extension supports both, and `metadata.json` lists `"shell-version": ["50", "51"]`.

- Write against APIs that exist in both versions.
- Where they differ, the difference lives only in `extension/lib/compat.js`.
- `compat.js` picks a path by checking whether an API exists, never by reading the
  version number. For example, `Shell.GLSLEffect` exists on 50 and is gone on 51.
- Check every API against both versions' source before using it, and add it to the
  table below.

`compat.js` holds one difference so far: the shader effect (`Shell.GLSLEffect` on 50,
`Clutter.ShaderEffect` on 51). See the [research notes](research/gnome-shell-extension.md#shaders-on-gnome-50-and-51).

### APIs checked

Checked 2026-12-16 in the sources at tags 50.0 and 51.0 (GNOME's GitHub mirror), unless
noted.

| API | Used in | Source checked | 50 | 51 |
| --- | --- | --- | --- | --- |
| `Extension` base: `getSettings()`, `uuid`, `path`, `metadata` | `extension.js` | gnome-shell `js/extensions/extension.js`, `sharedInternals.js` | yes | yes |
| `global.backend.get_core_idle_monitor()` | `idle.js` | gnome-shell `src/shell-global.c` (50), `js/ui/screenShield.js` (51); mutter `src/meta/meta-backend.h` | yes | yes |
| `Meta.IdleMonitor.add_idle_watch`, `add_user_active_watch`, `remove_watch`; idle watches pause under an idle inhibitor; user-active watches fire once | `idle.js` | mutter `src/meta/meta-idle-monitor.h`, `src/backends/meta-idle-monitor.c` | yes | yes |
| `org.gnome.SessionManager` `Inhibit(susu)→u`, `Uninhibit(u)`; idle flag `1 << 3` | `inhibitor.js` | gnome-session `org.gnome.SessionManager.xml` (main branch); gnome-shell `js/misc/gnomeSession.js` for the flag | flag | flag |
| `Main.layoutManager.addTopChrome`, `monitors`, `monitors-changed`; destroyed chrome is untracked automatically | `overlay.js` | gnome-shell `js/ui/layout.js` | yes | yes |
| `Main.pushModal(actor)` returns a `Clutter.Grab`, never reports failure; `Main.popModal(grab)` | `overlay.js` | gnome-shell `js/ui/main.js`, `js/ui/modalDialog.js`; mutter `clutter/clutter/clutter-grab.h` | yes | yes |
| `global.backend.get_cursor_tracker()`; `inhibit_cursor_visibility()` / `uninhibit_cursor_visibility()`, reference-counted | `overlay.js` | mutter `src/meta/meta-backend.h`, `src/meta/meta-cursor-tracker.h`, `src/backends/meta-cursor-tracker.c`; gnome-shell `js/ui/screenShield.js` | yes | yes |
| `global.stage.context.get_backend().get_default_seat()`; seat `inhibit_unfocus()` / `uninhibit_unfocus()`, reference-counted | `overlay.js` | mutter `clutter/clutter/clutter-seat.c`; gnome-shell `js/ui/screenShield.js` | yes | yes |
| `Clutter.Actor.ease({duration, mode, onStopped})` | `overlay.js` | gnome-shell `js/ui/environment.js` | yes | yes |
| `gnome-shell-test-tool --headless --extension`; automation script `run()` and `METRICS`; `Scripting.sleep`, `waitLeisure` | `tests/shell/` | gnome-shell `src/gnome-shell-test-tool.in`, `js/ui/scripting.js` | yes | yes |
| `Main.extensionManager.lookup`, `enableExtension`, `disableExtension`, `.stateObj` | `tests/shell/smoke.js` | gnome-shell `js/ui/extensionSystem.js` | yes | yes |
| `version-name` in `metadata.json`, shown by `gnome-extensions info`; 1 to 16 letters, digits, spaces and periods (checked 2026-12-17) | `metadata.json` | gnome-shell `subprojects/extensions-tool/src/main.c`, `data/dbus-interfaces/org.gnome.Shell.Extensions.xml`; the format rule from [gjs.guide](https://gjs.guide/extensions/overview/anatomy.html) | yes | yes |
| GLib `timeout_add` (`g_timeout_add_full`), `source_remove`, `get_monotonic_time`, `PRIORITY_DEFAULT`, `SOURCE_REMOVE` / `SOURCE_CONTINUE`; `DateTime.new_now_local`, `format`, `get_hour` / `minute` / `second` / `microsecond` (2026-12-18) | `host.js`, `clock/module.js` | glib `glib/gmain.h`, `glib/gdatetime.h` at 2.88.0 (Ubuntu 26.04) and 2.90.0 (26.10) | yes | yes |
| `global.compositor.get_laters()`, `add(Meta.LaterType.BEFORE_REDRAW, fn)`, `remove(id)` (2026-12-22) | `host.js` | mutter `src/meta/compositor.h`, `src/meta/meta-later.h`, `src/compositor/meta-later.c`; gnome-shell `src/shell-global.c` | yes | yes |
| Stage `after-update` (view, frame); `Clutter.StageView.get_refresh_rate()` (2026-12-22). Not usable from GJS: `presented` (its frame info is a raw pointer) and `ClutterFrame.get_expected_presentation_time` (no out annotation), tried on 50.1 | `host.js` | mutter `clutter/clutter/clutter-stage.c`, `clutter-stage-view.c`, `clutter-frame.h` | yes | yes |
| Frame clock timing the beat relies on: an update asked for after an idle spell runs at once; with a frame on its way, it starts Mutter's estimate before the first refresh it can still make, or at once if that has passed (`should_update_now`, `calculate_next_update_time_us`; 51.0 adds throttled timelines) (2026-12-22) | `context/beat.js` | mutter `clutter/clutter/clutter-frame-clock.c` | yes | yes |
| Pointer pick: subtracts the box of every actor above the one found (`calculate_clear_area`); `global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y)` (2026-12-22) | `overlay.js`, `tests/shell/smoke.js` | mutter `clutter/clutter/clutter-pick-stack.c`, `clutter-actor.c`, `clutter-stage.c`, `clutter-enums.h` | yes | yes |
| `ease()` with `animationRequired`, `repeatCount`, `autoReverse`; durations become 0 with animations off unless `animationRequired` (2026-12-18; the Clock stopped using eases in milestone 4) | `host.js` | gnome-shell `js/ui/environment.js`, `js/misc/animationUtils.js` | yes | yes |
| `Shell.GLSLEffect`: `vfunc_build_pipeline`, `add_glsl_snippet`, `get_uniform_location`, `set_uniform_float`; gone in 51 (2026-12-18) | `compat.js` | gnome-shell `src/shell-glsl-effect.h`, `js/ui/lightbox.js` | yes | gone |
| `Clutter.ShaderEffect`: `vfunc_get_static_snippet`, `set_uniform_float` by name; `Cogl.Snippet.new`, `set_replace`, `Cogl.SnippetHook.FRAGMENT` (2026-12-18) | `compat.js` | mutter `clutter/clutter/clutter-shader-effect.h` and `.c`, `cogl/cogl/cogl-snippet.h`; gnome-shell `js/ui/lightbox.js` | old API | yes |
| `Clutter.Effect.queue_repaint`; actor `remove_all_transitions`, `pivot-point`, `scale-x`, `translation-x`/`-y`, `clip-to-allocation`, `get_last_child`, `set_size` (-1 unsets a size); animation modes `LINEAR`, `EASE_IN_OUT_QUAD`, `EASE_OUT_QUART`, `EASE_IN_OUT_SINE` (2026-12-18) | `aurora/module.js`, `clock/module.js`, `host.js` | mutter `clutter/clutter/clutter-effect.h`, `clutter-actor.h`, `clutter-actor.c`, `clutter-enums.h` | yes | yes |
| St CSS: `font-weight` (numbers), `margin-*`, `background-gradient-direction: radial`, `-start`, `-end`; `St.Widget` `style`; `St.BoxLayout` `orientation` (`vertical` gone in 51) (2026-12-18) | `clock/module.js` | gnome-shell `src/st/st-theme-node.c`, `st-widget.c`, `st-box-layout.c` | yes | yes |
| `Main.layoutManager.monitors[i].index` (2026-12-18) | `overlay.js` | gnome-shell `js/ui/layout.js` | yes | yes |
| `Main.layoutManager.primaryIndex` (-1 with no monitors), set before `monitors-changed` is emitted (2026-12-18) | `overlay.js` | gnome-shell `js/ui/layout.js` | yes | yes |
| `MetaTest.TestMonitor.new(context, width, height, refresh_rate)`, which throws on failure, and `destroy()`; works under `--headless`, as Shell's own multi-monitor test runs. Packaged as `libmutter-test-18` (Ubuntu 26.04) and `libmutter-test-51` (26.10), per Launchpad (2026-12-18) | `tests/shell/` | mutter `src/tests/meta-test/meta-test-monitor.h`; gnome-shell `tests/shell/multiMonitor.js`, and `tests/meson.build` at 50.1 | yes | yes |
| Clutter actor `destroy` signal: its handlers run before the class handler that destroys the children (`G_SIGNAL_RUN_CLEANUP`, `clutter_actor_real_destroy`) (2026-12-19) | `host.js` | mutter `clutter/clutter/clutter-actor.c` | yes | yes |
| GSettings `org.gnome.desktop.a11y.interface reduced-motion` (`'no-preference'`, `'reduce'`), `org.gnome.desktop.interface enable-animations` and `clock-format` (2026-12-18) | `motion.js`, `clock/module.js` | gsettings-desktop-schemas `schemas/*.gschema.xml.in`, `headers/gdesktop-enums.h` at 50.0 and 51.0 | yes | yes |
| Mutter `ResetIdletime` over D-Bus, only with `MUTTER_DEBUG_RESET_IDLETIME` | `tests/shell/smoke.js` | mutter `src/backends/meta-idle-manager.c` (51 only); the object path `/org/gnome/Mutter/IdleMonitor/Core` is not checked in source. Both work in CI on 50.1 and 51.0 (2026-12-17) | ran | yes |

| `global.backend.is_rendering_hardware_accelerated()` (2026-12-19) | `host.js` | mutter `src/meta/meta-backend.h`; gnome-shell `js/ui/main.js` | yes | yes |
| `Sunrise` and `Sunset` of `org.gnome.SettingsDaemon.Color`, in hours, -1 when unknown (2026-12-21) | `host.js` | gnome-settings-daemon `plugins/color/gsd-color-manager.c`, `gsd-night-light.c` | yes | yes |
| An actor painting itself: `vfunc_paint_node`, `Clutter.TextureNode.new`, `add_texture_rectangle`, `add_child`, `Clutter.ScalingFilter.LINEAR`, `Clutter.ActorBox.init`. Not `add_texture_rectangles`, whose introspection gives the wrong length (2026-12-21) | `rain/water.js` | mutter `clutter/clutter/clutter-paint-node.h` and `.c`, `clutter-paint-nodes.c`, `clutter-actor.h`, `clutter-types.h`, `clutter-enums.h` | yes | yes |
| `Cogl.Texture2D.new_from_data`, which multiplies colours by alpha itself; `Cogl.PixelFormat.RGBA_8888`; `Cogl.Color`; the Cogl context from `global.stage.context.get_backend()` (2026-12-21) | `rain/water.js` | mutter `cogl/cogl/cogl-texture-2d.h`, `cogl-texture.c`, `cogl-pixel-format.h`, `cogl-color.h`; gnome-shell `js/ui/screenshot.js`, `background.js` | yes | yes |
| An actor is turned before it's scaled (`clutter_actor_real_apply_transform`), which the drops' mesh copies; `clip-to-allocation` also bounds what an effect on the actor covers (2026-12-21; the drops were actors, moved by `set_translation`, until 2026-12-23) | `rain/water.js`, `rain/mesh.js` | mutter `clutter/clutter/clutter-actor.h` and `.c` | yes | yes |
| `GdkPixbuf` in Shell's own process, as Shell's `notificationDaemon.js` imports it (2026-12-21) | `rain/water.js` | gnome-shell `js/ui/notificationDaemon.js` | yes | yes |
| An actor drawing a mesh: `vfunc_paint`, which Clutter calls after `paint_node` for every actor (`clutter_actor_continue_paint`); the paint context's `get_framebuffer()`; `Cogl.AttributeBuffer.new_with_size`, `Cogl.Attribute.new` with `cogl_position_in` and `cogl_tex_coord0_in`, `Cogl.AttributeType.FLOAT`, `Cogl.Primitive.new_with_attributes`, `Cogl.VerticesMode.TRIANGLES`, `primitive.draw(framebuffer, pipeline)`; `Cogl.Pipeline.new`, `set_layer_texture`. Not `clutter_paint_node_add_primitive`, left out of introspection (`skip`). Run on 50.1 only (2026-12-23) | `rain/water.js` | mutter `clutter/clutter/clutter-actor.h` and `.c`, `clutter-paint-context.c`, `clutter-paint-node.c`; `cogl/cogl/cogl-attribute-buffer.h` and `.c`, `cogl-attribute.h` and `.c`, `cogl-primitive.h` and `.c`, `cogl-pipeline.h`, `cogl-pipeline-layer-state.h`, `cogl-types.h`; the same public signatures and annotations in 50.0, 50.1 and 51.0 | yes | yes |
| Filling the mesh's one buffer again every step: `buffer.set_data(offset, bytes, size)`, `buffer.set_update_hint(Cogl.BufferUpdateHint.DYNAMIC)`, `primitive.set_n_vertices(n)`. `set_data`'s bytes are an array with no length in the introspection data (50.1's `Cogl-18.typelib`, read with GIRepository); GJS passes a `Uint8Array` and the size goes in on its own. Headless, `set_data` returned true and the picture matched a new buffer pixel for pixel. Run on 50.1 only (2026-12-24) | `rain/water.js` | mutter `cogl/cogl/cogl-buffer.h` and `.c`, `cogl-primitive.h` and `.c`; the same public signatures and annotations in 50.0, 50.1 and 51.0 (51.0's `set_data` differs only in how it frees an ignored error) | yes | yes |

n/c: not checked. ran: not checked in source, but works in practice. gone: removed in
that version. old API: present, but not the one used. The gnome-session XML was read on
its main branch, not a release tag.

## Verification status

| Part | How far it's verified |
| --- | --- |
| Extension (milestone 2) | Packs into a zip with every file; the schema compiles with `--strict`; every JavaScript file parses under GJS 1.88. Ran in a nested GNOME Shell 50.1 session on 2026-12-16: the saver showed after the idle delay and closed on input, three times, checked by eye by the owner; no JS errors or warnings in the log. Pointer hiding, added afterwards, checked the same way: the pointer is hidden while the saver shows. In the real session on GNOME 50.1 (2026-12-17, owner): shows after the 3-minute default on every monitor section, edge to edge, including a mirrored output, and closes on a key press and on mouse movement, with no Electric Dreams lines in the Shell log. It stays off while a video plays in a Firefox window (the app's idle inhibitor holds the idle watch, as Mutter's source says). While it shows, its own inhibitor keeps GNOME from blanking past GNOME's delay, and it releases the inhibitor on input (tests 7 and 8, checked with a 20-second log of `gnome-session-inhibit --list` and the lock state). A click alone closes it too. Disabling while it shows, re-enabling, locking and unlocking, and a display change on a mirrored output all behave as intended (tests 9 to 12), and a changed idle delay applies from the next idle period (test 13). Every milestone 2 manual test has passed once on GNOME 50.1. The CI smoke test passes on GNOME 50.1 and 51.0 in a headless session (2026-12-17): shows after the idle delay, closes on simulated activity, tears down when disabled while showing, works again after re-enabling, with no Electric Dreams errors in the log. CI can't test the idle inhibitor (no gnome-session in the container) or pointer hiding (a headless session starts with the pointer already hidden, seen in run 50201106907). Not yet tried on a GNOME 51 desktop. The `version-name` added for 0.2.0 is from the source; not yet seen in `gnome-extensions info` |
| Core: registry, context and helpers, timebase, theme, track, scene | Unit tests pass under GJS 1.88 (70 in all with the modules', 2026-12-21), with a fake host: cleanup leaves nothing, cross-fades, cycling, hot-plug, a module failing on one monitor, layers in order, the shared theme; from milestone 4 also the display modes, the shared object, the covered area on the study's seven layouts and the fade after a hot-plug, and copies on monitors with frames 8 ms apart drawing the same moments. Runs inside Shell as part of the saver (below) |
| Aurora, Clock, `compat.js`, `host.js`, `motion.js`, wiring in `saver.js` and `overlay.js` (milestone 3) | Every API checked in the 50.0 and 51.0 sources (table above); every file parses; the modules' arithmetic is unit-tested; packs into the zip. Works in a nested and a real GNOME 50.1 session (owner, 2026-12-18): installs, enables, shows the Clock over the Aurora after the idle delay, looks as designed, and closes on input. The CI smoke test passes on GNOME 50.1 and 51.0 (run 50434062397, 2026-12-18): both layers show, no shader fails to compile or link, no Electric Dreams errors in the log, and it tears down and comes back when disabled and re-enabled while it shows. So the GNOME 51 shader path compiles and runs; what it draws there hasn't been seen (headless, software rendering), and it hasn't been tried on a GNOME 51 desktop. Not yet tested by hand: disabling while it shows, locking, hot-plug, the clock format and reduced-motion settings, CPU and GPU use (tests 9 to 12 and 17 to 22) |
| Spanning (milestone 4): `scene.js`, `track.js`, `timebase.js`, `overlay.js`, the Aurora and the Clock | Built 2026-12-18. The arithmetic is unit-tested: the covered area, the spread field (the same as milestone 3 on one monitor up to 16:9), the Clock's drift plan, whole-pixel positions, slides and colon. Every file parses, lint is clean, and the new APIs are checked in the sources (table above). In a nested GNOME 50.1 session with three monitors added from the window's menu (owner, 2026-12-19): one picture across the three windows, as designed, and no errors in the log; monitors were added and removed in that session, but whether the saver was showing at the time wasn't noted. In the real session on GNOME 50.1 with two monitors (owner, 2026-12-19): tests 1 to 5, 14 to 16, 24 and 25 pass, with a very slight stutter along the seam while things move; 23 and 26 to 30 not yet run. With shared frame times, the fix for that stutter (2026-12-19), it is much better on the same desktop (owner), and the Shell journal has no Electric Dreams lines. In CI on 50.1 and 51.0 (run 50538379726, 2026-12-19): a second monitor of another size added while it shows gets both layers and the fade, and removing it leaves one monitor with both layers. The fade hasn't been seen by eye. The frame updates stopping with their actors when Shell exits (`host.js`, 2026-12-19) is from the source only, not yet tried (test 32). What only a real session can show is in tests 24 to 32 |
| Lint and rules check | ESLint (GNOME's configuration) passes on the repository, and `tools/check-rules.sh` passes; each of its six rules fails as intended on a copy with one break each (2026-12-18). Both pass in CI since run 50434062397 (2026-12-18) |
| Design study `design/clock-over-aurora.html` | Runs in a browser with no console errors (2026-12-18). Worst contrast over the shader with the chosen settings, two runs with different window sizes and random fields, each over one loop of the four themes: time 5.5:1 and 7.4:1; date at 85 % opacity 4.75:1 and 5.7:1, at 90 % (chosen) 6.2:1 (second run only). 36 points sampled under each line per step; thin strokes and anti-aliasing aren't modelled |
| Design study `design/spanning.html` | Runs in a browser with no console errors (2026-12-18). Checked by eye in Claude's browser pane: all seven layouts, span and per-monitor modes, both field layouts, and unplugging a monitor with the fade. Its arithmetic is ported to the extension (`timebase.js`, `aurora/field.js`, `clock/logic.js`) and unit-tested there; its shader is the extension's, checked by a unit test |
| Design study `design/rain.html` (third version, after the look pass) | The rain simulated drop by drop, one sprite a drop as the extension's actors will be, with trails and smudges, into a water layer that the glass shader turns into water over the garden worked out for every pixel (plan decision 11). Its defaults are the owner's third tuning (2026-12-21). Runs in a browser with no console errors at 30 frames a second, the simulation 0.3 to 0.9 ms a step (2026-12-21, Chromium in Claude's browser pane; all seven layouts). Trail pieces and smudges a monitor: about 420, at most 543 in 4 simulated minutes; in the hardest gust about 570, at most 648. The garden's faint vertical seams between tree trunks are gone in 24 gardens measured. Contrast with the defaults, one garden, 64 readings over the day, 45 % shade: the font Clock lowest 7.1:1 (time) and 6.4:1 (date); wiped in the fog 1.0:1 at the lowest, 1.1:1 typically. Earlier versions are in the history (362a51a for the first). With the two drop fixes of 2026-12-24 (drops off the glass dry up, critical runners let go), it runs with no console errors and the unit test finds the same drops as the extension's |
| Rain (milestone 4): `modules/rain/`, `lineup.js`, `context/sun.js`, `host.js` | Built 2026-12-21. Unit-tested: the budgets in the hardest rain, critical runners never slowing, no drop clinging off the glass, one step for every monitor's copy, the light through five kinds of day, the alternation, the fallbacks, and the same shader, settings, light and drops as the design study. Every new API is checked in the sources (table above). In a nested GNOME 50.1 window (1280×800) it runs with the Clock for 90 seconds, starts in about 30 ms, takes 1 to 2 ms of JavaScript for each drawing, and leaves nothing behind; in a headless session with two 1080p monitors, one garden and one rain cross the seam with no step in brightness there (screenshot). The smoke test, without its second-monitor part, passes in a headless 50.1 session on this desktop's graphics: the Aurora, then the Rain, then the Aurora after re-enabling. On the owner's two 4K screens (GNOME 50.1) it ran for 90 seconds without errors, but with hitches of up to 126 ms; two causes were found and fixed (research, "The module itself, and hitches"), and on the same screens it now draws 30 frames a second on every one, with no gap over 50 ms after the first 10 seconds. In the saver itself, in the same session, the backgrounds took turns as expected and the look was generally good (owner, 2026-12-21); the seam, the Clock over the Rain, hot-plug and reduced motion weren't noted one by one (tests 35, 36, 38 and 39). Over 3 hours of rain time, the simulation alone (GJS, no Shell, two 4K monitors) keeps a step of about 1.2 ms; it doubled before drops off the glass dried up (2026-12-24; research, "Rain: the slow rise over hours"). In the owner's session with that fix (2026-12-25 and 26, 3 h 39 min and at least 7 h 55 min): Shell at 24 to 26% of a core throughout, nothing in its log. Not yet run: on a GNOME 51 desktop, or with sun times GNOME knows (the owner's desktop answers that it doesn't) |
| The beat and the overlay's top actor (`context/beat.js`, `context/frame.js`, `host.js`, `overlay.js`), 2026-12-22 | Unit-tested against a fake host that times updates as Mutter 50 does, including its skip ahead and an update run at once: even steps at 120 Hz with long steps, timer lateness, rate changes, a monitor leaving, a stall, and nothing left once stopped (83 tests in all). Headless on two 4K screens: no errors, 30 steps a second, nothing left behind; a pick finds the top actor on both monitors, and screenshots of a frozen Rain with and without it are identical. In the owner's session (GNOME 50.1, two 4K screens at 120 Hz and a 60 Hz mirror): Shell at 11% of a core with the Aurora and 32% with the Rain (81% and 102% with timelines), frames 4 refreshes apart 92 to 99% of the time, the pointer pick down from 22% of Shell's main thread to 1.2%. In CI on 50.1 and 51.0, a pick 3 seconds after a second monitor is added finds the top actor on both monitors (run 51720202151, 2026-12-25); right after the monitor was added it missed (run 51719124737). Not yet run: on a GNOME 51 desktop |
| The drops as one mesh (`rain/mesh.js`, `rain/water.js`, `drops.png`), 2026-12-23 | A unit test puts every drop where Clutter put its actor before, to 0.002 pixels, including running and turned drops, with the same drops left out as off the monitor; it fails if the turn or the squash is wrong. Each square of `drops.png` is the old drop image byte for byte, and a unit test checks their edges are clear (85 tests in all). Headless on two 4K screens: no errors, 30 steps a second of about 3 ms, Shell at 14 to 15% of a core (26 to 29% with an actor a drop, measured through the spike at about the same time after the start), the picture as expected (screenshot), nothing left behind; the smoke test's Rain check, repeated there, passes. In the owner's session, through the drops spike (GNOME 50.1, two 4K screens at 120 Hz and a 60 Hz mirror): Shell at 34 to 36% of a core with an actor a drop and 22 to 25% with the mesh, painting 140 to 161 ms a second down to 57 to 69, and the owner couldn't tell the two apart side by side. The extension's own mesh in the owner's session (2026-12-23, 2 h 48 min): no errors, Shell at 24 to 28% of a core, but its memory up 390 MB and still up after the show. One buffer a monitor, filled every step (2026-12-24, headless): the same frozen frame as a new buffer a step, pixel for pixel; Shell at 14 to 15% of a core; memory kept after the Rain as with an actor a drop (+104 MB, against +102, and +181 with a new buffer a step). In CI on 50.1 and 51.0, the smoke test's Rain check passes with one buffer a monitor: 62 drops in the mesh (run 51720202151, 2026-12-25). In the owner's session (2026-12-25 and 26, the two runs in the Rain row): no errors, and Shell's memory up 209 MB after the first show had closed (351 to 375 MB with a new buffer a step). Not yet run: on a GNOME 51 desktop |
| Drops spike `spikes/drops/` | Throwaway; lint and the rules check pass. Run headless (its keys through a virtual keyboard, the measure key, enabling and disabling it as an extension) and once in the owner's session (2026-12-23). Headless it leaves nothing of its own |
| Ticks spike `spikes/ticks/` | Throwaway; lint and the rules check pass. Run headless and three times in the owner's session (2026-12-22), leaving nothing of its own |
| Rain spike `spikes/rain/` | Throwaway; lint and the rules check pass (2026-12-21). Until 2026-12-21 it ran the design study's code, in a nested session and on the owner's two 4K screens (GNOME 50.1): with the study as tuned, in its hardest gust and filled to 800 pieces, 30 frames a second on every screen; a key or click stopped it once, early, as it should; and after the change to `install.sh` and `uninstall.sh`, a new install stayed off at login until enabled, twice. Results in the research notes, "The spike for C" to "Trails and smudges as one actor". It now measures the extension's own Rain: run in a nested window, in a headless session and twice in the owner's own, leaving nothing of its own |
| Smoke test and CI workflow | All four jobs (schema, pack, shell-50, shell-51) pass on GitHub since run 50084937744 (2026-12-17), including the 0.2.0 release commit (run 50201106907). The first two runs failed in Shell's startup, before the extension loaded; see the [CI plan](plan/ci-plan.md)'s trial notes. The lint and unit jobs, and the smoke test's checks for both layers and shader errors, first ran in run 50434062397 (2026-12-18), and all six jobs passed. The second-monitor step (milestone 4) passes on both since run 50538379726 (2026-12-19); the run before it failed while installing Mutter's test library, which the script now finds from the installed libmutter. With the Rain (run 50761669852, 2026-12-21) lint, unit, schema and pack passed. On 50.1 and 51.0 the smoke test itself passed too: only the Aurora shows there, as drawing is in software, and the Rain drew on its own small actor with no shader error, its first run on 51.0. Both Shell jobs still failed: the test now takes over 30 seconds, by when Shell's test helper has left (`src/shell-perf-helper.c`), and Shell exits with status 1 when it can't ask the helper to leave. Run 50563063829's first try failed the same way after a 22-second stall. `smoke.js` now tells Shell not to ask, and all six jobs pass (run 50762626167, 2026-12-21). The pick check failed on both when it ran right after the second monitor was added (run 51719124737); moved after the fade, all six jobs pass (run 51720202151, 2026-12-25) |
| `tools/check-version.sh` | Passes on the repo at 0.2.0, 0.3.0 and 0.4.0. Fails as intended for a different README version, a missing `version-name`, and a roadmap date that differs from the changelog's; passes for a patch version (0.2.1) and with an "Unreleased" section on top. Checked here on copies of the files (2026-12-17). Passes in CI since run 50201106907 (2026-12-17) |
| `tools/nested.sh` | Works on GNOME 50.1 (2026-12-16); the throwaway home is removed when the window closes. Monitors added from the window's menu show in windows of their own (owner, 2026-12-19) |
| `tools/install-dev.sh`, `uninstall-dev.sh` | Work on GNOME 50.1 in the real session (owner, 2026-12-17) |
| Prototype | All 11 browser tests pass (`prototype/tests/index.html`, served over local HTTP) when the browser pane is on screen, checked 2026-12-16. The context-dispose test fails when the pane is off screen (its first frame callback doesn't come within 60 ms). Opening from `file://` not rechecked |

## Third-party code

The extension has no dependencies. CI uses GitHub's own actions, pinned to the commit of
a release (commits read from the action repositories' tags on 2026-12-16):

| Action | Version | Commit | License |
| --- | --- | --- | --- |
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | MIT |
| `actions/upload-artifact` | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | MIT |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (read 2026-12-18) | MIT |

The CI containers are the official `ubuntu:26.04` and `ubuntu:26.10` images from Docker
Hub.

Development only, never packed into the extension: ESLint, installed by npm into
`node_modules/` from `package.json` and `package-lock.json` (2026-12-18). The versions
match GNOME Shell 51.0's own `tools/package-lock.json`.

| Package | Version | Source | Checked by | License |
| --- | --- | --- | --- | --- |
| `eslint` | 9.38.0 | npm registry | SHA-512 in `package-lock.json` | MIT |
| `eslint-config-gnome` | commit `c479d059e8d9ea99c3b53c2ea43abf7fdb05eb51` | git, gitlab.gnome.org/World/javascript/eslint-config-gnome | the git commit hash only (npm records no file hash for git packages) | MIT OR LGPL-2.1-or-later |
| 103 other packages they need | as in `package-lock.json` | npm registry | SHA-512 in `package-lock.json` | MIT (69), Apache-2.0 (15), ISC (7), BSD-2-Clause (6), BSD-3-Clause (2), and one each of Apache-2.0 AND MIT, CC-BY-3.0 (`spdx-exceptions`, data), 0BSD, CC0-1.0, Python-2.0 (`argparse`) |

This meets the hash rule: `npm ci` checks every registry download against the
SHA-512 hashes in `package-lock.json`, and the git package is pinned to its full
commit. npm marks every ESLint 9 release as no longer supported
(ESLint 10 is current); GNOME's configuration is built for ESLint 9, as GNOME Shell
itself uses it.
