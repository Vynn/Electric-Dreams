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

The nested session uses a 15-second idle delay (`IDLE_DELAY=<seconds> tools/nested.sh`
for another). For quick runs in the real session, shorten it there:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/electric-dreams@vynn.github.io/schemas set org.gnome.shell.extensions.electric-dreams idle-delay 30
```

GNOME's own blank delay (Settings → Power → Screen Blank) must be longer than this, or
GNOME blanks the screen first.

In the nested session, the window only gets input while it has focus or the pointer is
over it, so keep the pointer outside while waiting for the saver. `gnome-extensions`
and `gsettings` typed in your own terminal act on your real session, not the nested
one, which is why tests 9, 10 and 13 are real-session only (CI covers 9 and 10).

Keep a log open while testing:

```bash
journalctl --user -f -o cat /usr/bin/gnome-shell
```

## Milestone 2 (0.2.0)

| # | Test | Where | Expected |
| --- | --- | --- | --- |
| 1 | Leave the computer alone for the idle delay | both | Every monitor fades to a near-black field |
| 2 | Each monitor section | real | Every section is covered edge to edge; no gaps or overlaps at the seams. A mirrored output shows the same field |
| 3 | Press a key while it shows | both | It fades out; the key doesn't reach the window underneath |
| 4 | Click while it shows | both | It fades out; the click doesn't reach the window underneath |
| 5 | Move the mouse while it shows | both | It fades out |
| 5a | Look for the mouse pointer while it shows, then move the mouse | both | No pointer over the field; it reappears as soon as the mouse moves |
| 6 | Play a video (a player that keeps the screen awake), wait past the idle delay | real | The saver doesn't start |
| 7 | Leave it showing past GNOME's own blank delay | real | The screen stays on: the saver holds GNOME's blanking off while it shows (milestone 2 has no time limit) |
| 8 | Dismiss it, then run `gnome-session-inhibit --list` | real | No "Electric Dreams" entry: the saver's inhibitor was released. (Waiting for GNOME to blank doesn't show this, because the saver comes back first.) |
| 9 | `gnome-extensions disable electric-dreams@vynn.github.io` while it shows | real | It disappears at once; the log has no `JS ERROR` or `JS WARNING` |
| 10 | Enable it again and wait | real | It shows again after the idle delay |
| 11 | Lock the screen (Super+L) | real | The extension is disabled on lock and enabled on unlock; nothing left over; no errors in the log |
| 12 | Plug in or unplug a monitor while it shows | real | The field covers the new layout |
| 13 | Change `idle-delay` while enabled | real | The new delay applies from the next idle period |

## Results

| Date | GNOME | Where | Tests | Result |
| --- | --- | --- | --- | --- |
| 2026-12-16 | 50.1 | nested | 1, 3–5 | Pass: shows after the idle delay (15 s) and closes on input. Pointer stayed visible: pointer hiding (5a) was added after this run |
| 2026-12-16 | 50.1 | nested | 5a | Pass: the pointer is hidden while the saver shows |
| 2026-12-17 | 50.1 | real | 1, 2, 3, 5 | Pass: shows after the 3-minute default; every monitor section covered edge to edge, including a mirrored output; closes on a key press and on mouse movement. No Electric Dreams lines in the Shell log. Click (4) not tried. GNOME's own blank delay was set to Never on the test machine, so 7 and 8 weren't covered |
| 2026-12-17 | 50.1 | real | 6 | Pass: a video longer than 4 minutes playing in a Firefox window (YouTube) kept the saver from starting |
| 2026-12-17 | 50.1 | real | 7, 8 | Pass, from a log of inhibitors, idle time and lock state every 20 s: the saver showed at 180 s idle with its inhibitor listed, stayed on past GNOME's 600 s blank delay (to 725 s) with no blank or lock, and its inhibitor was gone in the sample after the input that closed it. No Electric Dreams lines or JS errors in the Shell log |
| 2026-12-17 | 50.1 | real | 4 | Pass: a click alone closed it (second try; the first time, mouse movement during the click couldn't be ruled out) |
| 2026-12-17 | 50.1 | real | 9, 10 | Pass: disabled while showing (command run without touching input), it vanished at once, went INACTIVE and released its inhibitor; re-enabled, it came back after the 3-minute delay. Nothing in the Shell log |
| 2026-12-17 | 50.1 | real | 11 | Pass: locking while it showed (`loginctl lock-session`) tore it down and released its inhibitor; after unlocking it was ACTIVE again and returned 3 minutes after the last input. No Electric Dreams lines in the Shell log |
| 2026-12-17 | 50.1 | real | 12 | Pass: power-cycling the AV receiver on a mirrored output while it showed; that display lost signal and came back, and the field stayed edge to edge on every section throughout. Whether Shell saw a layout change isn't certain; a Tiling Shell work-area message at the same moment suggests it did |
| 2026-12-17 | 50.1 | real | 13 | Pass: `idle-delay` changed from 180 to 60 while it showed; after a click closed it, it came back 59 s later. Set back to 180 afterwards |
