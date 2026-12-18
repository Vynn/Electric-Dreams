# Development

How the project is laid out, built and tested, and how the extension works. Milestone 2
(the skeleton) is written; see "Verification status" for how far it has been checked.

## Folder layout

```
extension/                    what gets packed and installed
  metadata.json
  extension.js                enable/disable; owns the Saver
  stylesheet.css              St styling
  schemas/                    GSettings schema (idle-delay)
  lib/
    saver.js                  controller: idle -> show -> close on input
    idle.js                   Mutter idle and user-active watches
    inhibitor.js              gnome-session idle inhibitor while showing
    overlay.js                one actor per monitor, modal grab, hidden pointer, fades
tests/shell/                  headless Shell smoke test (not shipped)
  smoke.js                    automation script run inside Shell
  run-shell-test.sh           CI wrapper (installs packages: CI only)
tools/                        pack, install, uninstall, nested session, version check
.github/workflows/ci.yml      GitHub checks
docs/plan/                    approved plans: the extension, and GitHub CI
docs/research/                background research, with sources
docs/manual-tests.md          what only a real session can show
prototype/                    the browser prototype, kept as a reference
build/                        packed zip and test logs (git-ignored)
private/                      git-ignored: personal notes and data, never committed
```

## Building

```bash
tools/pack.sh
```

Writes `build/electric-dreams@vynn.github.io.shell-extension.zip`. `gnome-extensions pack`
includes the schema source but doesn't compile it; `gnome-extensions install` compiles it
(`glib-compile-schemas --strict`) when the zip is installed.

To check the schema alone:

```bash
glib-compile-schemas --strict --dry-run extension/schemas
```

## Releasing

The version is set in one place: `version-name` in `extension/metadata.json`.
`tools/check-version.sh` fails unless the README's "Current version", the newest
version in `CHANGELOG.md` and the newest released milestone in `ROADMAP.md` agree with
it. CI runs it on every push. To release x.y.z:

1. Set `version-name` to x.y.z.
2. In `CHANGELOG.md`, turn "Unreleased" into "x.y.z (date)", with the day the tag is
   made. For a milestone (x.y.0), also mark it "(released date)" in `ROADMAP.md`, with
   the same date.
3. Update the README's status line and "Current version".
4. Run `tools/check-version.sh` and the other checks, and commit as "x.y.z: title",
   with a title in the theme from `CLAUDE.md`.
5. On the owner's sign-off: push, wait for CI to pass, and tag that commit `vx.y.z`
   (annotated, with the commit's subject as its message).

`version`, a whole number, stays out of `metadata.json`: extensions.gnome.org sets it.

## Trying it

- **In a window, leaving your session alone:** `tools/nested.sh`. Needs the
  `mutter-dev-bin` package. It gives the nested Shell a throwaway home in `build/tmp/`
  (deleted at the end) with its own extensions folder and a settings keyfile, installs
  and enables the extension there, and runs `dbus-run-session gnome-shell --devkit
  --wayland`. The idle delay there is 15 seconds (`IDLE_DELAY=60 tools/nested.sh` for
  another; 10 or more); the extension's default and your own setting don't change. Close
  the window to end it. The log prints in the terminal. There is no gnome-session inside,
  so the idle inhibitor isn't available there.
- **In your own session:** `tools/install-dev.sh`, log out and back in, then
  `gnome-extensions enable electric-dreams@vynn.github.io`. Remove with
  `tools/uninstall-dev.sh`. These write outside the project, so you run them yourself.

GNOME Shell can't reload an extension's code in place on Wayland: after a change, start
a new nested session, or log out and in.

## Logs

Your own session's Shell log:

```bash
journalctl --user -f -o cat /usr/bin/gnome-shell
```

A nested session prints to the terminal it was started from.

## Tests

- **Automated, every push (CI):** version check, schema check, pack, and a headless Shell smoke test in
  Ubuntu 26.04 (GNOME 50) and 26.10 (GNOME 51) containers. The smoke test runs
  `tests/shell/smoke.js` inside Shell with `gnome-shell-test-tool --headless --extension`:
  the saver must appear after the idle delay, close on activity, tear down when the
  extension is disabled while it shows, and work again after re-enabling. It doesn't
  check the mouse pointer: headless Shell starts with it hidden, so only the manual
  tests can show that the saver hides it. Activity is
  simulated by resetting Mutter's idle time over D-Bus, which Mutter only allows when
  `MUTTER_DEBUG_RESET_IDLETIME` is set. The run fails on any `JS ERROR`, `JS WARNING` or
  critical log line naming Electric Dreams. So that Shell starts in a container without
  systemd, the script first starts an empty system bus and removes `/run/systemd/seats`
  (the [CI plan](plan/ci-plan.md)'s trial notes say why).
  `tests/shell/run-shell-test.sh` installs packages with apt, so it's for CI containers
  only. Docker could run the same containers here; not set up yet.
- **Manual:** [manual-tests.md](manual-tests.md).
- **Prototype:** open `prototype/tests/index.html` in a browser; the title ends in PASS
  or FAIL. If the browser blocks `file://` pages from loading each other's scripts:

  ```bash
  cd prototype && python3 -m http.server
  ```

  then open `http://localhost:8000/tests/`.

## How the extension works

`extension.js` creates one `Saver` in `enable()` and destroys it in `disable()`; every
other object, watch and signal belongs to the Saver, so tear-down is one call.

1. `IdleWatcher` adds an idle watch on Mutter's core idle monitor for `idle-delay`
   seconds. Mutter pauses that watch while any app holds an idle inhibitor, so the saver
   doesn't start over a video or presentation.
2. When it fires, the Saver opens an `Overlay`: a root actor over the whole stage, added
   with `addTopChrome` (above all windows and popups), with one painted child per
   monitor, and a modal grab so input doesn't reach the windows underneath. It hides
   the mouse pointer the way Shell's lock screen does, and rebuilds on
   `monitors-changed`.
3. The Saver takes a gnome-session idle inhibitor, so GNOME doesn't blank the screen
   while the saver shows, and adds a one-shot user-active watch.
4. On the next input the watch fires: the inhibitor is released, the grab is dropped and
   the pointer comes back at once, and the overlay fades out and destroys itself.

Milestone 2 has no time limit. The hand-over to GNOME's blanking and lock comes in
milestone 7.

## GNOME 50 and 51

The extension supports both, and `metadata.json` lists `"shell-version": ["50", "51"]`.

- Write against APIs that exist in both versions.
- Where they differ, the difference lives only in `extension/lib/compat.js`.
- `compat.js` picks a path by checking whether an API exists, never by reading the
  version number. For example, `Shell.GLSLEffect` exists on 50 and is gone on 51.
- Check every API against both versions' source before using it, and add it to the
  table below.

Milestone 2 needs no `compat.js`: every API it uses is the same in 50 and 51.

### APIs checked

Checked 2026-12-16 in the sources at tags 50.0 and 51.0 (GNOME's GitHub mirror), unless
noted.

| API | Used in | Source checked | 50 | 51 |
| --- | --- | --- | --- | --- |
| `Extension` base: `getSettings()`, `uuid`, `path`, `metadata` | `extension.js` | gnome-shell `js/extensions/extension.js`, `sharedInternals.js` | yes | yes |
| `global.backend.get_core_idle_monitor()` | `idle.js` | gnome-shell `src/shell-global.c` (50), `js/ui/screenShield.js` (51); mutter `src/meta/meta-backend.h` | yes | yes |
| `Meta.IdleMonitor.add_idle_watch`, `add_user_active_watch`, `remove_watch`; idle watches pause under an idle inhibitor; user-active watches fire once | `idle.js` | mutter `src/meta/meta-idle-monitor.h`, `src/backends/meta-idle-monitor.c` | yes | yes |
| `org.gnome.SessionManager` `Inhibit(susu)→u`, `Uninhibit(u)`; idle flag `1 << 3` | `inhibitor.js` | gnome-session `org.gnome.SessionManager.xml` (main branch); gnome-shell `js/misc/gnomeSession.js` for the flag | flag | flag |
| `Main.layoutManager.addTopChrome`, `monitors`, `monitors-changed`; destroyed chrome is untracked automatically | `overlay.js` | gnome-shell `js/ui/layout.js` | yes | yes |
| `Main.pushModal(actor)` returns a `Clutter.Grab`, never reports failure; `Main.popModal(grab)` | `overlay.js` | gnome-shell `js/ui/main.js`, `js/ui/modalDialog.js`; mutter `clutter/clutter/clutter-grab.h` | yes | yes |
| `global.backend.get_cursor_tracker()`; `inhibit_cursor_visibility()` / `uninhibit_cursor_visibility()`, reference-counted | `overlay.js` | mutter `src/meta/meta-backend.h`, `src/meta/meta-cursor-tracker.h`, `src/backends/meta-cursor-tracker.c`; gnome-shell `js/ui/screenShield.js` | yes | yes |
| `global.stage.context.get_backend().get_default_seat()`; seat `inhibit_unfocus()` / `uninhibit_unfocus()`, reference-counted | `overlay.js` | mutter `clutter/clutter/clutter-seat.c`; gnome-shell `js/ui/screenShield.js` | yes | yes |
| `Clutter.Actor.ease({duration, mode, onStopped})` | `overlay.js` | gnome-shell `js/ui/environment.js` | yes | yes |
| `gnome-shell-test-tool --headless --extension`; automation script `run()` and `METRICS`; `Scripting.sleep`, `waitLeisure` | `tests/shell/` | gnome-shell `src/gnome-shell-test-tool.in`, `js/ui/scripting.js` | yes | yes |
| `Main.extensionManager.lookup`, `enableExtension`, `disableExtension`, `.stateObj` | `tests/shell/smoke.js` | gnome-shell `js/ui/extensionSystem.js` | yes | yes |
| `version-name` in `metadata.json`, shown by `gnome-extensions info`; 1 to 16 letters, digits, spaces and periods (checked 2026-12-17) | `metadata.json` | gnome-shell `subprojects/extensions-tool/src/main.c`, `data/dbus-interfaces/org.gnome.Shell.Extensions.xml`; the format rule from [gjs.guide](https://gjs.guide/extensions/overview/anatomy.html) | yes | yes |
| Mutter `ResetIdletime` over D-Bus, only with `MUTTER_DEBUG_RESET_IDLETIME` | `tests/shell/smoke.js` | mutter `src/backends/meta-idle-manager.c` (51 only); the object path `/org/gnome/Mutter/IdleMonitor/Core` is not checked in source. Both work in CI on 50.1 and 51.0 (2026-12-17) | ran | yes |

n/c: not checked. ran: not checked in source, but works in practice. The gnome-session
XML was read on its main branch, not a release tag.

## Verification status

| Part | How far it's verified |
| --- | --- |
| Extension (milestone 2) | Packs into a zip with every file; the schema compiles with `--strict`; every JavaScript file parses under GJS 1.88. Ran in a nested GNOME Shell 50.1 session on 2026-12-16: the saver showed after the idle delay and closed on input, three times, checked by eye by the owner; no JS errors or warnings in the log. Pointer hiding, added afterwards, checked the same way: the pointer is hidden while the saver shows. In the real session on GNOME 50.1 (2026-12-17, owner): shows after the 3-minute default on every monitor section, edge to edge, including a mirrored output, and closes on a key press and on mouse movement, with no Electric Dreams lines in the Shell log. It stays off while a video plays in a Firefox window (the app's idle inhibitor holds the idle watch, as Mutter's source says). While it shows, its own inhibitor keeps GNOME from blanking past GNOME's delay, and it releases the inhibitor on input (tests 7 and 8, checked with a 20-second log of `gnome-session-inhibit --list` and the lock state). A click alone closes it too. Disabling while it shows, re-enabling, locking and unlocking, and a display change on a mirrored output all behave as intended (tests 9 to 12), and a changed idle delay applies from the next idle period (test 13). Every milestone 2 manual test has passed once on GNOME 50.1. The CI smoke test passes on GNOME 50.1 and 51.0 in a headless session (2026-12-17): shows after the idle delay, closes on simulated activity, tears down when disabled while showing, works again after re-enabling, with no Electric Dreams errors in the log. CI can't test the idle inhibitor (no gnome-session in the container) or pointer hiding (a headless session starts with the pointer already hidden, seen in run 50201106907). Not yet tried on a GNOME 51 desktop. The `version-name` added for 0.2.0 is from the source; not yet seen in `gnome-extensions info` |
| Smoke test and CI workflow | All four jobs (schema, pack, shell-50, shell-51) pass on GitHub since run 50084937744 (2026-12-17), including the 0.2.0 release commit (run 50201106907). The first two runs failed in Shell's startup, before the extension loaded; see the [CI plan](plan/ci-plan.md)'s trial notes |
| `tools/check-version.sh` | Passes on the repo at 0.2.0. Fails as intended for a different README version, a missing `version-name`, and a roadmap date that differs from the changelog's; passes for a patch version (0.2.1) and with an "Unreleased" section on top. Checked here on copies of the files (2026-12-17). Passes in CI since run 50201106907 (2026-12-17) |
| `tools/nested.sh` | Works on GNOME 50.1 (2026-12-16); the throwaway home is removed when the window closes |
| `tools/install-dev.sh`, `uninstall-dev.sh` | Work on GNOME 50.1 in the real session (owner, 2026-12-17) |
| Prototype | All 11 browser tests pass (`prototype/tests/index.html`, served over local HTTP) when the browser pane is on screen, checked 2026-12-16. The context-dispose test fails when the pane is off screen (its first frame callback doesn't come within 60 ms). Opening from `file://` not rechecked |

## Third-party code

The extension has no dependencies. CI uses GitHub's own actions, pinned to the commit of
a release (commits read from the action repositories' tags on 2026-12-16):

| Action | Version | Commit | License |
| --- | --- | --- | --- |
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | MIT |
| `actions/upload-artifact` | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | MIT |

The CI containers are the official `ubuntu:26.04` and `ubuntu:26.10` images from Docker
Hub. Development tools added later (ESLint) will be recorded here with source, version,
hash and license.
