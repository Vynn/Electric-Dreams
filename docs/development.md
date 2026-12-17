# Development

There is no extension code yet. This guide covers what exists now (the plans and the
browser prototype) and the tools the extension work will use from milestone 1.

## Folder layout

```
docs/plan/        approved plans: the extension, and GitHub CI
docs/research/    background research, with sources
prototype/        the browser prototype, kept as a reference (see its README)
private/          git-ignored: personal notes and data, never committed
```

The extension itself will live in `extension/`, with its tests in `tests/` and build
scripts in `tools/`. The full planned layout is in section 4 of the
[extension plan](plan/shell-extension-plan.md).

## Prototype tests

Open `prototype/tests/index.html` in a browser. The page lists each test, and its title
ends in PASS or FAIL. If the browser blocks `file://` pages from loading each other's
scripts, serve the folder instead:

```bash
cd prototype && python3 -m http.server
```

then open `http://localhost:8000/tests/`.

## Testing the extension in a nested session

GNOME Shell can't be restarted in place on Wayland, so the extension is tested in a
nested devkit session: a second GNOME Shell running in a window on the desktop. It needs
the `mutter-dev-bin` package (GNOME 49 and later). Start it from a terminal:

```bash
dbus-run-session gnome-shell --devkit
```

Close the window to end the session. Code changes take effect in the next nested
session. The steps to install and enable the extension for it come with milestone 1.

Without `mutter-dev-bin`, the only way to test is to install the extension and log out
and back in.

## Logs

GNOME Shell writes extension errors (`JS ERROR`, `JS WARNING`) to the user journal. To
follow them live:

```bash
journalctl --user -f -o cat /usr/bin/gnome-shell
```

A nested session started from a terminal should print to that terminal as well. Not yet
checked.

## GNOME 50 and 51

The extension supports both, and `metadata.json` will list `"shell-version": ["50", "51"]`.

- Write against APIs that exist in both versions.
- Where they differ, the difference lives only in `extension/lib/compat.js`.
- `compat.js` picks a path by checking whether an API exists, never by reading the
  version number. For example, `Shell.GLSLEffect` exists on 50 and is gone on 51.
- Check every API against both versions' documentation or source before using it.

The known differences are listed in section 3 of the
[extension plan](plan/shell-extension-plan.md). Until the extension has run on a GNOME 51
machine or in CI's GNOME 51 job, the 51 path is untested.

## How the parts work

- **Extension (planned):** sections 2 and 5 of the [extension plan](plan/shell-extension-plan.md)
  describe the run sequence and the module contract.
- **Prototype:** [prototype/README.md](../prototype/README.md) describes the registry,
  module context and player that the extension ports.

## Verification status

| Part | How far it's verified |
| --- | --- |
| Prototype | All 11 browser tests pass (`prototype/tests/index.html`, served over local HTTP), checked 2026-12-16 after the move into `prototype/`. Opening from `file://` not rechecked |
| Extension | Not written |
| Nested-session and log commands above | Taken from the research; not yet run on this project |

## Third-party code

None. The prototype has no dependencies. Development tools added later (ESLint, in
change list 2) will be recorded here with source, version, hash and license.
