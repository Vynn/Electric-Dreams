# Plan: GitHub and CI for Electric Dreams

Status: approved. The milestone 1 trial is written (`.github/workflows/ci.yml`: schema,
pack, shell-50, shell-51) and running; the Shell jobs don't pass yet. See "Trial notes"
at the end.
Repo: public, on GitHub. The maintainer creates the repo, pushes, merges and tags.

## 1. Checks on every push and pull request

| Job | What it does | Runs on |
| --- | --- | --- |
| lint | ESLint with GNOME Shell's recommended config | ubuntu-latest, Node (dev only) |
| unit | Core tests (registry, context, player, timebase) under plain `gjs` | `ubuntu:26.04` container |
| schema | `glib-compile-schemas --strict --dry-run extension/schemas` | same container |
| pack | `gnome-extensions pack` into a zip, kept as a workflow artifact | same container |
| shell-50 | Headless GNOME Shell smoke test (section 2) | `ubuntu:26.04` container (GNOME 50) |
| shell-51 | Same test | `ubuntu:26.10` container (GNOME 51) |

The two Shell jobs are what make the GNOME 51 code path testable before the
maintainer's own machine runs 51.

## 2. Headless Shell smoke test

How it works:

1. Install `gnome-shell` and `dbus` in the container (cached between runs).
2. Install the packed extension and a small test-only extension from
   `tests/shell/driver/` into the user's extensions folder, and enable both through
   GSettings before Shell starts.
3. Start `dbus-run-session gnome-shell --headless --virtual-monitor 1920x1080`
   (twice more later with two virtual monitors, for spanning).
4. The driver extension calls Electric Dreams' preview, steps through every module,
   waits a few seconds on each, stops the saver, disables and re-enables the extension
   (checks clean tear-down), then writes a result file and asks Shell to quit.
5. The job fails if the result file is missing or failed, or if the Shell log has any
   `JS ERROR`, `JS WARNING` or critical line that names Electric Dreams.

Keeping the driver separate means the shipped extension has no test hooks in it. The
only thing Electric Dreams needs is a small, documented way to start a preview, which
the preferences window needs anyway.

Not yet confirmed (the first CI work is a spike to settle these):
- That `--headless --virtual-monitor` still starts cleanly in a GNOME 50 and 51
  container without systemd. Missing system services (NetworkManager, UPower and so on)
  will log warnings; the test only fails on lines that name Electric Dreams.
- That shaders compile and draw with software rendering (Mesa llvmpipe), since runners
  have no GPU. If they don't, the test still catches load and API errors; shader output
  then gets checked by hand on real hardware.
- The cleanest way for the driver to make Shell quit at the end. Fallback: the job
  kills Shell after a timeout and judges by the result file and log.

## 3. Releases

On a pushed tag `vX.Y.Z`: run all checks, pack the zip, and attach it to a GitHub
release with notes from CHANGELOG.md. Uploading to extensions.gnome.org stays manual.

## 4. Security for a public repo

- Workflows have `permissions: contents: read` by default; only the release job gets
  `contents: write`.
- Every third-party action pinned to a full commit hash, with the version in a comment.
- Dependabot for GitHub Actions and the npm dev dependencies.
- CodeQL for JavaScript, which is free for public repos.
- No secrets used. Pull requests from forks run the same checks with no write access.
- Branch protection on `main`: checks must pass before merge.
- `SECURITY.md` saying how to report a problem privately.

## 5. Privacy

- Commit with GitHub's no-reply email address in this repo's git config, and turn on
  GitHub's setting that blocks pushes exposing a private email.
- `.gitignore` already covers `private/`, `.claude/`, env files, editor and OS files and
  build output.
- Before the first push, scan the whole history for names, emails, home paths and
  machine names.

## 6. Local use

Contributors can run lint and unit tests with only `gjs` and Node. The Shell test also
runs locally with Podman or Docker using the same container and script as CI, so a
failure can be reproduced without pushing.

## 7. Files this adds (when approved)

```
.github/
├── workflows/ci.yml          lint, unit, schema, pack, shell-50, shell-51
├── workflows/release.yml     on tag
├── workflows/codeql.yml
└── dependabot.yml
tests/shell/
├── driver/                   test-only extension, never shipped
└── run-shell-test.sh         used by CI and locally
eslint.config.js, package.json (dev dependencies only)
SECURITY.md
```

## Sources

- GNOME Shell's own CI runs a full Shell in a container on a fixed-size virtual monitor,
  mocks missing services and fails on any warning:
  https://blogs.gnome.org/shell-dev/?p=2652
- Earlier extension CI with containers (X11 era, archived; shows the approach):
  https://schneegans.github.io/tutorials/2022/03/02/gnome-shell-extensions-ci-03 and
  https://github.com/ddterm/gnome-shell-pod
- `gnome-shell --wayland --headless --virtual-monitor WxH` in use:
  https://bbs.archlinux.org/viewtopic.php?id=280176
- Ubuntu 26.10 ships GNOME 51: https://phoronix.com/news/Ubuntu-26.10-Released

## Trial notes (milestone 1)

Found while checking sources on 2026-12-16, before the first run:

- GNOME Shell ships `gnome-shell-test-tool` (in Ubuntu 26.04's `gnome-shell` package).
  With `--headless --extension <zip> <script>` it starts Shell headless on a 1280×720
  virtual monitor, with a throwaway home, installs and enables the extension, and runs an
  automation script inside Shell. A failing script makes Shell exit with an error code.
  The trial uses this in place of the test-only driver extension in section 2. The driver
  stays the fallback if the tool doesn't work in a container.
- The tool expects an existing D-Bus session, so CI wraps it in `dbus-run-session`.
- Mutter lets a test reset its idle time over D-Bus when `MUTTER_DEBUG_RESET_IDLETIME`
  is set. The smoke script uses that to stand in for a key press.
- The container has no gnome-session, so the idle inhibitor can't be taken there (the
  extension logs a warning). Inhibitor behaviour is covered by the manual tests.
- Lint, unit, CodeQL, Dependabot, the release workflow and `SECURITY.md` come later
  (milestones 2 and 8).

First run (2026-12-17, run 50000293815): `schema` and `pack` passed. Both Shell jobs
failed before the extension loaded: Shell connects to the system D-Bus while starting
(`js/misc/loginManager.js`, `js/misc/timeLimitsManager.js`) and exited with "Could not
connect: No such file or directory", because the container had only a session bus.
`run-shell-test.sh` now starts an empty system bus first (`dbus-daemon --system --fork`).

Second run (2026-12-17, run 50001348133): `schema` and `pack` passed. Shell now starts
on both GNOME 50.1 and 51.0 (software rendering, one virtual monitor), which answers the
software-rendering question above for startup. Both Shell jobs then failed before the
extension loaded: `/run/systemd/seats` exists in the container, so Shell
(`haveSystemd()` in `js/misc/loginManager.js`) asks the system bus to start logind,
which can't run there, and exits. `run-shell-test.sh` now removes that folder first, so
Shell uses its built-in stand-in for logind. A mock logind (`python3-dbusmock`) is the
fallback if Shell changes that check. Shell also warns that Xwayland isn't installed;
that isn't fatal.

