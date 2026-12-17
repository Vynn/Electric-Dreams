# Roadmap

The milestones from the [extension plan](docs/plan/shell-extension-plan.md). None is
released yet. The browser prototype (0.1.0) came before them and is kept in
`prototype/` as a reference.

Each milestone is a minor version: milestone 1 is 0.2.0, through milestone 8 at 0.9.0.
1.0.0 is the first release on extensions.gnome.org.

## Milestone 1: Skeleton, 0.2.0 (not released)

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
- [x] Runs until input, with no time limit (for testing; the hand-over comes in milestone 6)
- [x] Clean tear-down: everything made in `enable()` is gone after `disable()`
- [x] CI trial: schema, pack and headless Shell smoke tests on GNOME 50 and 51, run on
      GitHub, with the [CI plan](docs/plan/ci-plan.md)'s open questions settled. One
      question stays open until there are shaders: it moves to milestone 4

## Milestone 2: Core port, 0.3.0 (not released)

- [ ] Registry, context, player and timebase ported from the prototype
- [ ] Unit tests under plain `gjs`
- [ ] Lint and unit jobs in CI

## Milestone 3: Clock module, 0.4.0 (not released)

- [ ] Clock, per monitor

## Milestone 4: Shaders and Aurora, 0.5.0 (not released)

- [ ] Shader path in `compat.js` for GNOME 50 and 51
- [ ] Aurora module
- [ ] CI: shaders compile and draw with software rendering, or their output is checked
      by hand on real hardware (the open question from the CI plan)

## Milestone 5: Orbits module, 0.6.0 (not released)

- [ ] Orbits, per monitor

## Milestone 6: Preferences and hand-over, 0.7.0 (not released)

- [ ] Preferences window: idle delay, cycle interval, modules and order, span mode,
      run time before blanking
- [ ] Preview now
- [ ] Hand-over after the run time (default 30 minutes): lock first if GNOME's lock
      setting is on, then let GNOME blank the screen

## Milestone 7: Spanning, 0.8.0 (not released)

- [ ] Modules that support it span all monitors as one canvas

## Milestone 8: Packaging and review, 0.9.0 (not released)

- [ ] Packed zip for extensions.gnome.org
- [ ] Check against the extensions.gnome.org review rules
- [ ] Release workflow, CodeQL, Dependabot and `SECURITY.md` from the CI plan

## Under consideration

Not scheduled.

- Drawing over the lock screen (needs private Shell API, so unlikely)
- Modules added by users from outside the extension
- Quick Settings toggle
- Per-module settings (clock 12/24-hour, Aurora palettes, Orbits density)
- More modules
- Power: lower frame rates, or pause on battery
