# Roadmap

The milestones from the [extension plan](docs/plan/shell-extension-plan.md).

Milestone N is version 0.N.0: milestone 1 is the browser prototype (0.1.0), through
milestone 9 at 0.9.0. 1.0.0 is the first release on extensions.gnome.org. Builds between
milestones are patch versions. Until 2026-12-17 the milestones were counted from the
skeleton, so older commits and notes give each milestone one number lower.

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
- [x] Runs until input, with no time limit (for testing; the hand-over comes in milestone 4)
- [x] Clean tear-down: everything made in `enable()` is gone after `disable()`
- [x] CI trial: schema, pack and headless Shell smoke tests on GNOME 50 and 51, run on
      GitHub, with the [CI plan](docs/plan/ci-plan.md)'s open questions settled. One
      question stays open until there are shaders: it moves to milestone 3

## Milestone 3: Clock over Aurora, 0.3.0 (not released)

The first real saver: the Clock as the prototype designed it, over an Aurora
background, with no settings yet. Decided on 2026-12-18, with a design study
(`design/clock-over-aurora.html`). Code written 2026-12-18. Works and looks as designed
in a nested and a real GNOME 50.1 session (2026-12-18): installs, enables, shows, and
closes on input. The edge cases (disabling while it shows, locking, hot-plug, clock
format, reduced motion) aren't tested yet, and it hasn't run in CI.

- [x] Registry, context, timebase, track and scene, ported from the prototype, with
      layers (a background, a face) and room for more of each
- [x] Unit tests under plain `gjs`
- [ ] Lint (ESLint with GNOME's configuration), unit tests and a rules check in CI
- [ ] Shader path in `compat.js` for GNOME 50 and 51 (works on 50.1; 51 not yet run)
- [x] Aurora background: colours blending slowly through four themes, 55 % brightness,
      30 frames a second
- [x] Clock face: as designed, with a dark shade behind it and its tint from the
      background
- [ ] Reduced motion: slower, never still (built, not yet tested)
- [ ] CI: shaders compile on 50 and 51. Whether they draw correctly with software
      rendering is the open question from the CI plan; until then, checked by hand

## Milestone 4: Hand-over, 0.4.0 (not released)

- [ ] After a run time (30 minutes, fixed until preferences): lock first if GNOME's
      lock setting is on, then let GNOME blank the screen

## Milestone 5: Backgrounds, 0.5.0 (not released)

- [ ] More backgrounds: rain on a window, or other simple effects
- [ ] Rotating between backgrounds

## Milestone 6: Orbits module, 0.6.0 (not released)

- [ ] Orbits, per monitor

## Milestone 7: Preferences, 0.7.0 (not released)

- [ ] Preferences window: idle delay, run time before blanking, backgrounds (which,
      rotating or one, Aurora's themes cycling or one fixed), faces, span mode
- [ ] Preview now

## Milestone 8: Spanning, 0.8.0 (not released)

- [ ] Modules that support it span all monitors as one canvas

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
