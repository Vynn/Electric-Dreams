# Changelog

## Unreleased

Repo set up for the GNOME Shell extension. No extension code yet.

### Added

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
