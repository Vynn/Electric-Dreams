# Electric Dreams: project notes

Working preferences and general conventions are in the general `CLAUDE.md` one level up
(`Dev/CLAUDE.md`). This file adds what's specific to this project, and wins where the two
differ.

## The project

- A screensaver as a pure GNOME Shell extension, for GNOME Shell 50 and 51.
- Extension ID (UUID): `electric-dreams@vynn.github.io`. Public and permanent.
- Public repository: https://github.com/Vynn/Electric-Dreams. Pushes, merges and tags
  happen only on the owner's explicit sign-off.
- Plans: `docs/plan/shell-extension-plan.md` and `docs/plan/ci-plan.md`. Research and
  sources: `docs/research/gnome-shell-extension.md`.
- `prototype/` is the browser prototype, kept as a reference. No new work goes into it.
- Versions: milestone N = 0.N.0, from the browser prototype (milestone 1, 0.1.0) to
  packaging and review (milestone 9, 0.9.0); 1.0.0 = first extensions.gnome.org release.
  Until 2026-12-17 milestones were counted from the skeleton (one number lower).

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
- **Verify every API against GNOME 50 and 51 before using it**, in the source for each
  version, and add it to the "APIs checked" table in `docs/development.md`. GNOME's
  GitHub mirror (`raw.githubusercontent.com/GNOME/<project>/<tag>/…`) serves raw files;
  GitLab's raw URLs refuse automated requests. Review rejects code that calls APIs that
  don't exist.
- **50/51 differences live only in `extension/lib/compat.js`**, chosen by checking
  whether an API exists, not by version number.
- **No test hooks in the shipped extension.** Tests use Shell's own objects and settings.
- **The core stays plain JavaScript.** Registry, context and its helpers, timebase,
  theme, track, scene, and each module's arithmetic (`palettes.js`, `field.js`,
  `shader.js`, `logic.js`) import nothing from `gi://` or Shell; what they need from
  Shell goes through `lib/host.js`. That is what lets the unit tests run them.
- **Modules** live in `extension/modules/<id>/` and are listed in `modules/index.js`.
  A module is a background or a face, and makes everything through its `ctx` or under
  its own layer, so stopping it leaves nothing.
- Every source file starts with `SPDX-License-Identifier: GPL-3.0-or-later` in a comment.

## Tests and commands

- Pack: `tools/pack.sh`. Schema: `glib-compile-schemas --strict --dry-run extension/schemas`.
- Version: `tools/check-version.sh` checks that `version-name` in `metadata.json`, the
  README, CHANGELOG and ROADMAP agree. Run it before every commit; CI runs it too.
- Unit tests: `gjs -m tests/unit/run.js`. Rules check (SPDX, imports, private API,
  every file parses): `tools/check-rules.sh`. Both run in CI.
- Lint: `npm ci`, then `npx --no-install eslint .` (GNOME's ESLint configuration). Use
  `npm_config_cache=build/npm-cache` so npm's cache stays in the project.
- Nested session: `tools/nested.sh` (needs `mutter-dev-bin`). Opens a window on the
  owner's desktop: the owner runs it, or Claude asks first.
- Own session: `tools/install-dev.sh` and `tools/uninstall-dev.sh` write outside the
  project, so only the owner runs them.
- Shell log: `journalctl --user -f -o cat /usr/bin/gnome-shell`.
- CI smoke test: `tests/shell/run-shell-test.sh` runs apt as root; CI containers only.
- Prototype: open `prototype/tests/index.html` in a browser; the title ends in PASS or
  FAIL. In Claude's browser pane, the pane must be on screen or one timing test fails.

What only a real session can show goes in `docs/manual-tests.md`.

## Release titles

Theme: mainly Philip K. Dick (novels, stories, characters, ideas), plus Blade Runner and
80s synth-pop. Nothing that echoes "Electric Sheep", to keep clear of the existing
Electric Sheep screensaver project.

Release steps: "Releasing" in `docs/development.md`.
