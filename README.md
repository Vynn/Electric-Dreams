# Electric Dreams

A screensaver for GNOME, built as a GNOME Shell extension. After a set idle time it
covers every monitor with slow, animated modules (a clock, a drifting colour field, a
disc of turning rings) and gets out of the way on any key, click or pointer movement.
After a set run time it hands over to GNOME's own screen blanking and lock.

**Status:** pre-release. Planning is done; there is no extension code yet, so there is
nothing to install. Current version: 0.1.0, the browser prototype.

## Supported GNOME versions

GNOME Shell 50 (Ubuntu 26.04 LTS) and 51, on Wayland. The extension will be tested on
GNOME 50 first; until it has run on a GNOME 51 machine, the GNOME 51 code path is
untested.

## Documents

| Document | What's in it |
| --- | --- |
| [Extension plan](docs/plan/shell-extension-plan.md) | Scope, how it runs, 50/51 compatibility, module contract, milestones |
| [CI plan](docs/plan/ci-plan.md) | GitHub checks, headless Shell test, releases, security |
| [Research](docs/research/gnome-shell-extension.md) | What a Shell extension can and can't do, with sources |
| [Roadmap](ROADMAP.md) | Milestones and their progress |
| [Changelog](CHANGELOG.md) | What changed in each version |
| [Development](docs/development.md) | Layout, testing, logs, compatibility rule |

## Browser prototype

[`prototype/`](prototype/) holds the browser version that came first: the three modules
in plain HTML, CSS and JavaScript. It's kept as the reference for the module designs.
Open `prototype/index.html` in a browser to see it; its [README](prototype/README.md)
explains the controls.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
