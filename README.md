# Electric Dreams

A screensaver for GNOME, built as a GNOME Shell extension. After a set idle time it
covers every monitor with slow, animated modules (a clock, a drifting colour field, a
disc of turning rings) and gets out of the way on any key, click or pointer movement.
After a set run time it hands over to GNOME's own screen blanking and lock.

**Status:** pre-release. Current version: 0.3.0, the Clock over an Aurora background
(milestone 3). On every monitor it shows a large clock drifting over a slowly moving,
colour-blending background, and hides the pointer. It runs until you touch the keyboard
or mouse: there is no time limit, so while it shows, GNOME doesn't blank the screen.

It works in a nested and a real GNOME 50.1 session, and passes an automated test on
GNOME 50.1 and 51.0. It hasn't been seen on a GNOME 51 desktop yet, and some manual
tests (disabling while it shows, locking, hot-plug, the clock format, reduced motion)
haven't been run.

The code on `main` is ahead of that release: one picture across all monitors, with the
Clock drifting over the seams (milestone 4). It works in a nested session and on a
desktop with two monitors, and passes the automated test with a second monitor added
and removed.

A second background, the Rain, joins the Aurora: a garden behind a rainy window, lit by
the time of day. The two take turns, a different one each time the saver starts. The Rain
needs hardware-accelerated graphics; without them, the Aurora always shows. It keeps 30
frames a second on a desktop with two 4K screens.

## Supported GNOME versions

GNOME Shell 50 (Ubuntu 26.04 LTS) and 51, on Wayland. GNOME 50 is tested by hand on a
real desktop and automatically on every push. GNOME 51 is only tested automatically, in
a headless session with no screen or real input, so it hasn't been tried on a GNOME 51
desktop yet.

## Requirements

GNOME Shell 50 or 51. The tools used to pack and install it (`gnome-extensions`,
`glib-compile-schemas`) come with GNOME. Testing in a window needs the `mutter-dev-bin`
package. For development: the unit tests need only `gjs` (part of GNOME); linting needs
Node and npm.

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
| [Design study: Clock over Aurora](design/clock-over-aurora.html) | The Clock over the Aurora, open in a browser |
| [Design study: Spanning](design/spanning.html) | One picture across several monitors (milestone 4, decided 2026-12-18), open in a browser |
| [Design study: Rain](design/rain.html) | The Rain, with its tuning panel (milestone 4, settled 2026-12-21), open in a browser |

## Browser prototype

[`prototype/`](prototype/) holds the browser version that came first: the three modules
in plain HTML, CSS and JavaScript. It's kept as the reference for the module designs.
Open `prototype/index.html` in a browser to see it; its [README](prototype/README.md)
explains the controls.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
