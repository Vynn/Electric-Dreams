# Manual tests

What the automated checks can't show. Run the list before each release, and the
relevant part after any change to idle handling, the overlay or the inhibitor. Note the
date, GNOME version and result next to each item when you run it.

Two places to test:

- **Nested session** (`tools/nested.sh`, needs `mutter-dev-bin`): quick, and leaves your
  own session alone. There is no gnome-session inside it, so the inhibitor tests can't be
  done there.
- **Real session** (`tools/install-dev.sh`, then log out and back in, then
  `gnome-extensions enable electric-dreams@vynn.github.io`): the only place for the
  inhibitor tests and real monitors.

For quick runs, shorten the idle delay (real session):

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/electric-dreams@vynn.github.io/schemas set org.gnome.shell.extensions.electric-dreams idle-delay 30
```

GNOME's own blank delay (Settings → Power → Screen Blank) must be longer than this, or
GNOME blanks the screen first.

Keep a log open while testing:

```bash
journalctl --user -f -o cat /usr/bin/gnome-shell
```

## Milestone 1

| # | Test | Where | Expected |
| --- | --- | --- | --- |
| 1 | Leave the computer alone for the idle delay | both | Every monitor fades to a near-black field |
| 2 | Each monitor section | real | Every section is covered edge to edge; no gaps or overlaps at the seams. A mirrored output shows the same field |
| 3 | Press a key while it shows | both | It fades out; the key doesn't reach the window underneath |
| 4 | Click while it shows | both | It fades out; the click doesn't reach the window underneath |
| 5 | Move the mouse while it shows | both | It fades out |
| 6 | Play a video full screen (a player that keeps the screen awake), wait past the idle delay | real | The saver doesn't start |
| 7 | Leave it showing past GNOME's own blank delay | real | The screen stays on: the saver holds GNOME's blanking off while it shows (milestone 1 has no time limit) |
| 8 | Dismiss it, then wait past GNOME's blank delay | real | GNOME blanks as usual: the saver's inhibitor was released |
| 9 | `gnome-extensions disable electric-dreams@vynn.github.io` while it shows | both | It disappears at once; the log has no `JS ERROR` or `JS WARNING` |
| 10 | Enable it again and wait | both | It shows again after the idle delay |
| 11 | Lock the screen (Super+L) | real | The extension is disabled on lock and enabled on unlock; nothing left over; no errors in the log |
| 12 | Plug in or unplug a monitor while it shows | real | The field covers the new layout |
| 13 | Change `idle-delay` while enabled | both | The new delay applies from the next idle period |

Not covered yet: the mouse pointer stays visible over the field.
