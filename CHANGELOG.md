# Changelog

## 0.3.0 (2026-12-18)

Milestone 3: the Clock over an Aurora background, the first real saver. Works in a
nested and a real GNOME 50.1 session, and passes CI on GNOME 50.1 and 51.0.

### Added

- Clock, over the background on every monitor:
  - Large, light digits; a changed digit slides up and fades.
  - A hairline under the time fills over each minute. The date sits below.
  - Drifts slowly around the monitor, so nothing burns in.
  - 12- or 24-hour, from GNOME's own clock setting.
  - Tinted from the background's colours, with a dark shade behind it for contrast.
- Aurora background: soft light drifting and blending.
  - Drawn by a shader, on GNOME 50 and 51.
  - Colours blend slowly through four themes, 3 minutes each, without stopping.
  - Drawn at 55 % brightness, 30 frames a second.
- Reduced motion. GNOME's reduced-motion setting, or animations turned off, make the
  saver slower, with longer fades. It never stops moving.
- Inside:
  - Modules, layers and a shared clock, ported from the browser prototype. Built so
    more backgrounds and faces can be added.
  - Unit tests that run with plain `gjs`.
  - A check of the project's own rules (`tools/check-rules.sh`).
  - ESLint with GNOME's configuration, for development only.
  - CI: lint and unit test jobs. The smoke test checks both layers show, and fails if
    a shader doesn't compile.
- Design studies: `design/clock-over-aurora.html`, and `design/spanning.html` for
  milestone 4.

### Changed

- The plain dark field is now the Aurora with the Clock over it.
- CI smoke test no longer checks the mouse pointer.
  - Headless Shell starts with the pointer hidden, so the checks proved nothing.
  - The manual checklist still covers pointer hiding.
- Roadmap: spanning moved up from milestone 8 to 4, as the default. The hand-over,
  backgrounds, Orbits and preferences each move one later.

## 0.2.0 (2026-12-17)

The skeleton: a plain dark screensaver in GNOME Shell. No animation yet.

### Added

- GNOME Shell extension (`extension/`):
  - Starts after 3 minutes without input. Setting: `idle-delay`, in seconds.
  - Covers every monitor with a dark field.
  - Hides the mouse pointer.
  - Closes on any key, click or pointer movement.
  - Waits while an app keeps the screen awake (a video, a presentation).
  - Keeps GNOME from blanking the screen while it shows. No time limit yet.
  - Shows its version in `gnome-extensions info`.
- Tools (`tools/`):
  - Pack the extension.
  - Install it into your session, or remove it.
  - Try it in a nested GNOME Shell window.
  - Check that the version matches everywhere it's written.
- Tests:
  - GitHub CI: version and schema checks, pack, headless Shell smoke test. Passes on
    GNOME 50.1 and 51.0.
  - Manual checklist (`docs/manual-tests.md`). All passed on GNOME 50.1.
- Documents:
  - Plans for the extension and CI (`docs/plan/`), with research (`docs/research/`).
  - README, roadmap, development guide, `CLAUDE.md`.
  - GPL-3.0 license.

### Changed

- Browser prototype moved to `prototype/`, with its README. Works as before.
- Prototype source files start with an SPDX license line.

## 0.1.0 (2026-12-16)

Browser prototype.

### Added

- First prototype: module registry, self-cleaning module context, cross-fading player
  with timed cycling.
- Modules: Aurora (ambient colour field), Orbits (geometric dot rings), Clock (typographic).
- Control bar with module switching, cycle interval, pause, fullscreen; hides when idle.
- Browser tests that need nothing installed.
