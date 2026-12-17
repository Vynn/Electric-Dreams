# Electric Dreams: project notes

Working preferences and general conventions are in the general `CLAUDE.md` one level up
(`Dev/CLAUDE.md`). This file adds what's specific to this project, and wins where the two
differ.

## The project

- A screensaver as a pure GNOME Shell extension, for GNOME Shell 50 and 51.
- Extension ID (UUID): `electric-dreams@vynn.github.io`. Public and permanent.
- Plans: `docs/plan/shell-extension-plan.md` and `docs/plan/ci-plan.md`. Research and
  sources: `docs/research/gnome-shell-extension.md`.
- `prototype/` is the browser prototype, kept as a reference. No new work goes into it.

## Rules for extension code

- **No private Shell API.** Nothing whose name starts with an underscore, and no
  replacing or wrapping Shell's own methods. It breaks between releases and fails review.
- **extensions.gnome.org review rules:**
  - Nothing is created or connected before `enable()`.
  - Everything made in `enable()` is destroyed, disconnected or removed in `disable()`,
    including main-loop sources (GLib timeouts and idles).
  - No `Gtk`, `Gdk` or `Adw` in the Shell process (`extension.js`, `lib/`, `modules/`).
  - No `Clutter`, `St`, `Meta` or `Shell` in `prefs.js`.
  - `enable()` and `disable()` stay synchronous.
  - No bundled binaries, no subprocesses, no telemetry.
- **Verify every API against GNOME 50 and 51 before using it**, in the documentation or
  the source for each version. Say where it was checked. Review rejects code that calls
  APIs that don't exist.
- **50/51 differences live only in `extension/lib/compat.js`**, chosen by checking
  whether an API exists, not by version number.
- Every source file starts with `SPDX-License-Identifier: GPL-3.0-or-later` in a comment.

## Tests

- Prototype: open `prototype/tests/index.html` in a browser; the title ends in PASS or
  FAIL.
- Extension unit tests: plain `gjs`, no Shell needed. The command comes with milestone 2.
- Nested session: `dbus-run-session gnome-shell --devkit` (needs `mutter-dev-bin`).
- Shell log: `journalctl --user -f -o cat /usr/bin/gnome-shell`.

What only a real session can show goes in a manual checklist in `docs/`.

## Release titles

Theme: not chosen yet. The owner picks it, and it is recorded here.
