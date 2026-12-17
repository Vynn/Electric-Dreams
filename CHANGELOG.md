# Changelog

## Unreleased

Repo set up for the GNOME Shell extension, and milestone 1's skeleton. Not yet run in
GNOME Shell.

### Added

- The extension skeleton (`extension/`): after 3 minutes without input it covers every
  monitor with a plain dark field and hides the mouse pointer, and any key, click or
  pointer movement closes it. It
  doesn't start while an app keeps the screen awake (a video, a presentation), and while
  it shows, it keeps GNOME from blanking the screen. No time limit yet. The idle delay is
  a setting (`idle-delay`, in seconds).
- Tools to pack the extension, install it into your session or remove it again, and try
  it in a nested GNOME Shell window (`tools/`).
- A headless GNOME Shell smoke test and a first GitHub CI workflow (schema check, pack,
  smoke test on GNOME 50 and 51). Not yet run on GitHub.
- A manual test checklist (`docs/manual-tests.md`).
- Approved plans for the GNOME Shell extension and for GitHub CI, in `docs/plan/`, and
  the research behind them in `docs/research/`.
- README, roadmap, development guide, project notes for Claude (`CLAUDE.md`) and the
  GPL-3.0 license.

### Changed

- The browser prototype moved into `prototype/`, with its README. It works as before,
  from a browser or from disk.
- Every prototype source file now starts with an SPDX license line.

## 0.1.0 (2026-12-16)

Browser prototype.

### Added

- First prototype: module registry, self-cleaning module context, cross-fading player
  with timed cycling.
- Modules: Aurora (ambient colour field), Orbits (geometric dot rings), Clock (typographic).
- Control bar with module switching, cycle interval, pause, fullscreen; hides when idle.
- Browser tests that need nothing installed.
