# Electric Dreams

A screensaver for GNOME, built as a GNOME Shell extension. After a set idle time it
covers every monitor with slow, animated modules (a clock, a drifting colour field, a
disc of turning rings) and gets out of the way on any key, click or pointer movement.
After a set run time it hands over to GNOME's own screen blanking and lock.

**Status:** pre-release. Milestone 1 (the skeleton) is written but hasn't yet run in
GNOME Shell. It shows a plain dark field on every monitor, with no animation yet, and
runs until you touch the keyboard or mouse: there is no time limit, so while it shows,
GNOME doesn't blank the screen. Current version: 0.1.0, the browser prototype.

## Supported GNOME versions

GNOME Shell 50 (Ubuntu 26.04 LTS) and 51, on Wayland. The extension will be tested on
GNOME 50 first; until it has run on a GNOME 51 machine, the GNOME 51 code path is
untested.

## Requirements

GNOME Shell 50 or 51. The tools used to pack and install it (`gnome-extensions`,
`glib-compile-schemas`) come with GNOME. Testing in a window needs the `mutter-dev-bin`
package.

## Trying it

From a clone of this repository:

```bash
tools/install-dev.sh
```

This packs the extension and installs it into your own GNOME session. Log out and back
in, then:

```bash
gnome-extensions enable electric-dreams@vynn.github.io
```

The saver starts after 3 minutes without input. Keep that shorter than GNOME's own
screen blank delay (Settings → Power → Screen Blank), or GNOME blanks the screen first.
To change it, for example to 2 minutes:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/electric-dreams@vynn.github.io/schemas set org.gnome.shell.extensions.electric-dreams idle-delay 120
```

To remove it: `tools/uninstall-dev.sh`.

## Documents

| Document | What's in it |
| --- | --- |
| [Extension plan](docs/plan/shell-extension-plan.md) | Scope, how it runs, 50/51 compatibility, module contract, milestones |
| [CI plan](docs/plan/ci-plan.md) | GitHub checks, headless Shell test, releases, security |
| [Research](docs/research/gnome-shell-extension.md) | What a Shell extension can and can't do, with sources |
| [Roadmap](ROADMAP.md) | Milestones and their progress |
| [Changelog](CHANGELOG.md) | What changed in each version |
| [Development](docs/development.md) | Layout, building, testing, logs, compatibility rule |
| [Manual tests](docs/manual-tests.md) | What only a real GNOME session can show |

## Browser prototype

[`prototype/`](prototype/) holds the browser version that came first: the three modules
in plain HTML, CSS and JavaScript. It's kept as the reference for the module designs.
Open `prototype/index.html` in a browser to see it; its [README](prototype/README.md)
explains the controls.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
