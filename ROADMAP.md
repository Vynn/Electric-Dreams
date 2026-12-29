# Roadmap

The milestones from the [extension plan](docs/plan/shell-extension-plan.md).

Milestone N is version 0.N.0: milestone 1 is the browser prototype (0.1.0), through
milestone 9 at 0.9.0. 1.0.0 is the first release on extensions.gnome.org. Builds between
milestones are patch versions. Until 2026-12-17 the milestones were counted from the
skeleton, so older commits and notes give each milestone one number lower. On
2026-12-18 spanning moved from milestone 8 to 4, and the hand-over, backgrounds, Orbits
and preferences each moved one later. The same day, rain on a window moved from the
backgrounds milestone into 4.

## Milestone 1: Browser prototype, 0.1.0 (released 2026-12-16)

A browser version to settle the look and the module design, kept in `prototype/` as a
reference. No new work goes into it.

- [x] Module registry, self-cleaning module context, cross-fading player with timed
      cycling
- [x] Modules: Aurora, Orbits and Clock
- [x] Control bar, and browser tests that need nothing installed

## Milestone 2: Skeleton, 0.2.0 (released 2026-12-17)

Proves the session side. Code written 2026-12-16. Shows and closes as intended in a
nested GNOME 50.1 session, and passes every manual test in the real session on GNOME
50.1 (2026-12-17). The CI smoke test passes on GNOME 50.1 and 51.0 (2026-12-17); not yet
tried on a GNOME 51 desktop.

- [x] `enable()` and `disable()`
- [x] Idle trigger, which waits while an app holds an idle inhibitor
- [x] One overlay per monitor, showing a plain colour
- [x] Dismiss on any key, click or pointer movement
- [x] Mouse pointer hidden while the saver shows, back at once on input
- [x] Own idle inhibitor while showing, released on dismiss
- [x] Runs until input, with no time limit (for testing; the hand-over comes in milestone 5)
- [x] Clean tear-down: everything made in `enable()` is gone after `disable()`
- [x] CI trial: schema, pack and headless Shell smoke tests on GNOME 50 and 51, run on
      GitHub, with the [CI plan](docs/plan/ci-plan.md)'s open questions settled. One
      question stays open until there are shaders: it moves to milestone 3

## Milestone 3: Clock over Aurora, 0.3.0 (released 2026-12-18)

The first real saver: the Clock as the prototype designed it, over an Aurora
background, with no settings yet. Decided on 2026-12-18, with a design study
(`design/clock-over-aurora.html`). Code written 2026-12-18. Works and looks as designed
in a nested and a real GNOME 50.1 session (2026-12-18): installs, enables, shows, and
closes on input. The CI smoke test passes on GNOME 50.1 and 51.0 (2026-12-18). Not yet
tested by hand: disabling while it shows, locking, hot-plug, clock format, reduced
motion; not yet seen on a GNOME 51 desktop.

- [x] Registry, context, timebase, track and scene, ported from the prototype, with
      layers (a background, a face) and room for more of each
- [x] Unit tests under plain `gjs`
- [x] Lint (ESLint with GNOME's configuration), unit tests and a rules check in CI
- [x] Shader path in `compat.js` for GNOME 50 and 51 (draws on 50.1; on 51 it runs
      in CI without errors, not yet seen)
- [x] Aurora background: colours blending slowly through four themes, 55 % brightness,
      30 frames a second
- [x] Clock face: as designed, with a dark shade behind it and its tint from the
      background
- [ ] Reduced motion: slower, never still (built, not yet tested)
- [x] CI: shaders compile on 50 and 51. Whether they draw correctly with software
      rendering is the open question from the CI plan; until then, checked by hand

## Milestone 4: Spanning and Rain, 0.4.0 (released 2026-12-29)

All monitors show one picture by default, instead of a copy on each, and a second
background joins the Aurora: rain on a window. Spanning was decided on 2026-12-18, with
the details settled the same day in a design study; rain joined the milestone the same
day. Spanning is built first, so the Rain spans from the start. Spanning was built and
unit-tested on 2026-12-18. On 2026-12-19 it looked right in a nested session with three
monitors and on a desktop with two, and passed CI with a second monitor added and
removed. A slight stutter along the seam, seen that day, is much reduced since the
monitors' copies share their frame times. Shell's memory grows over hours with two or
more monitors on NVIDIA's driver 620.73.04; the leak is in the driver (known issue in
the README).

Released with some tests by hand still to do, among them the two open items below. Fixes
for anything they find will come in 0.4.1.

- [x] Design study: the span over several monitor layouts, including mixed sizes
- [x] Span by default: one Aurora field across all monitors, one Clock drifting across
      them and over the seams. Per monitor stays as a mode, to choose in preferences
- [ ] The Clock stays inside the largest area the monitors fully cover, so it never
      drifts where no monitor shows it
- [ ] After a monitor is added or removed, the picture re-forms and fades back in
      (passes in CI; not yet seen by eye)
- [x] Design study: rain on a window
- [x] Rain background: drops running down glass, across all monitors like the Aurora,
      with an accent colour for the Clock's tint
- [x] The background alternates each time the saver starts: the Aurora, then the Rain.
      Choosing one waits for preferences (milestone 8), rotating during a run for
      milestone 6
- [x] CI: a second monitor of a different size, added and removed while the saver
      shows, on GNOME 50.1 and 51.0
- [x] CI: the smoke test accepts either background
- [x] Shell rests between steps, instead of keeping a processor core busy: on two 4K
      screens, 11% of a core with the Aurora and 32% with the Rain
- [x] The Rain draws its drops as one mesh a screen: about a third less of a core on
      two 4K screens, looking the same

## Milestone 5: Hand-over, 0.5.0 (not released)

- [ ] After a run time (30 minutes, fixed until preferences): lock first if GNOME's
      lock setting is on, then let GNOME blank the screen

## Milestone 6: Backgrounds, 0.6.0 (not released)

- [ ] More backgrounds: other simple effects
- [ ] Rotating between backgrounds during a run

## Milestone 7: Orbits module, 0.7.0 (not released)

- [ ] Orbits, per monitor (spanning if it looks right)

## Milestone 8: Preferences, 0.8.0 (not released)

- [ ] Preferences window: idle delay, run time before blanking, backgrounds (which,
      rotating or one, Aurora's themes cycling or one fixed), faces, spanning or per
      monitor
- [ ] Preview now

## Milestone 9: Packaging and review, 0.9.0 (not released)

- [ ] Packed zip for extensions.gnome.org
- [ ] Check against the extensions.gnome.org review rules
- [ ] Release workflow, CodeQL, Dependabot and `SECURITY.md` from the CI plan

## Under consideration

Not scheduled.

- Drawing over the lock screen (needs private Shell API, so unlikely)
- Modules added by users from outside the extension
- Quick Settings toggle
- Per-module settings (Orbits density, the Clock's date)
- More modules
- Power: lower frame rates, or pause on battery
