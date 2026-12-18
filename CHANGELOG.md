# Changelog

## Unreleased

Test change only. The extension is the same as in 0.2.0.

### Changed

- CI smoke test no longer checks the mouse pointer.
  - Headless Shell starts with the pointer hidden, so the checks proved nothing.
  - The manual checklist still covers pointer hiding.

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
