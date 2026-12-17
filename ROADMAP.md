# Roadmap

The milestones from the [extension plan](docs/plan/shell-extension-plan.md). None is
released yet. The browser prototype (0.1.0) came before them and is kept in
`prototype/` as a reference.

## Milestone 1: Skeleton (not released)

Proves the session side.

- [ ] `enable()` and `disable()`
- [ ] Idle trigger, skipped while an app holds an idle inhibitor
- [ ] One overlay per monitor, showing a plain colour
- [ ] Dismiss on any key, click or real pointer movement
- [ ] Own idle inhibitor while showing, released on dismiss
- [ ] Clean tear-down: everything made in `enable()` is gone after `disable()`
- [ ] CI trial: settle the open questions in the [CI plan](docs/plan/ci-plan.md)
      (headless Shell in a container, software rendering, clean exit), then add the checks

## Milestone 2: Core port (not released)

- [ ] Registry, context, player and timebase ported from the prototype
- [ ] Unit tests under plain `gjs`

## Milestone 3: Clock module (not released)

- [ ] Clock, per monitor

## Milestone 4: Shaders and Aurora (not released)

- [ ] Shader path in `compat.js` for GNOME 50 and 51
- [ ] Aurora module

## Milestone 5: Orbits module (not released)

- [ ] Orbits, per monitor

## Milestone 6: Preferences (not released)

- [ ] Preferences window: idle delay, cycle interval, modules and order, span mode,
      run time before blanking
- [ ] Preview now

## Milestone 7: Spanning (not released)

- [ ] Modules that support it span all monitors as one canvas

## Milestone 8: Packaging and review (not released)

- [ ] Packed zip for extensions.gnome.org
- [ ] Check against the extensions.gnome.org review rules

## Under consideration

Not scheduled.

- Drawing over the lock screen (needs private Shell API, so unlikely)
- Modules added by users from outside the extension
- Quick Settings toggle
- Per-module settings (clock 12/24-hour, Aurora palettes, Orbits density)
- More modules
- Power: lower frame rates, or pause on battery
