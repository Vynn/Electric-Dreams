# Electric Dreams

A screensaver for GNOME, built as a GNOME Shell extension. After a set idle time it
covers every monitor with slow, animated modules (a clock, a drifting colour field, a
disc of turning rings) and gets out of the way on any key, click or pointer movement.
After a set run time it hands over to GNOME's own screen blanking and lock.

**Status:** pre-release. Current version: 0.4.0, Spanning and Rain (milestone 4). One
picture covers all your monitors, with a large clock drifting over it and across the
seams, and the mouse pointer is hidden. Two backgrounds take turns, a different one each
time the saver starts:

- **The Aurora:** slowly moving, blending colours.
- **The Rain:** a garden behind a rainy window, lit by the time of day. It needs
  hardware-accelerated graphics; without them, the Aurora always shows.

It runs until you touch the keyboard or mouse: there is no time limit, so while it shows,
GNOME doesn't blank the screen.

It works on a GNOME 50.1 desktop with two 4K screens, where it keeps 30 frames a second
and has run overnight. It passes an automated test on GNOME 50.1 and 51.0, but hasn't been
seen on a GNOME 51 desktop yet. Some things haven't been tried by hand in this version:
locking the screen or changing monitors while it shows, monitors of different sizes or
heights, the clock format, and reduced motion. Fixes for anything found there will come in
0.4.1.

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

## Known issue: GNOME Shell's memory with NVIDIA's driver

With NVIDIA's graphics driver 620.73.04 and two or more monitors, GNOME Shell's memory
grows by about 10 MB an hour while anything on screen keeps moving: the saver, a video,
an animation. The driver keeps small records as Shell switches from drawing one monitor
to the next, and never lets go of them. Logging out and back in gives the memory back.

The saver makes it easier to notice, because for now it runs until you touch the keyboard
or mouse: over 8 hours, Shell grows by about 65 to 80 MB. From milestone 5 the saver
hands over to GNOME's screen blanking after 30 minutes.

It was reproduced without GNOME, so the leak is in the driver. With one monitor it
probably doesn't happen; that hasn't been tested. Details are in the
[research notes](docs/research/gnome-shell-extension.md).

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
