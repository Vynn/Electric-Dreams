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
| 12 | Plug in or unplug a monitor while it shows | real | The field covers the new layout. From milestone 4, test 29 replaces this one |
| 13 | Change `idle-delay` while enabled | real | The new delay applies from the next idle period |

## Milestone 3 (0.3.0)

The Clock over Aurora replaces the plain field, so milestone 2's tests 1 to 5 and 9 to
12 are run again with it. Then these:

| # | Test | Where | Expected |
| --- | --- | --- | --- |
| 14 | Look at every monitor while it shows | both | The Aurora fills each monitor, dim, with soft colour moving slowly; the Clock in the middle area with a dark shade behind it; no hard edges, flicker or banding |
| 15 | Watch over a minute change | both | Changed digits slide up and fade; the hairline under the time fills over the minute and starts again; the date is right |
| 16 | Watch for 5 minutes | both | The clock drifts slowly and stays inside the monitor; digits stay sharp while moving (no shimmer) |
| 17 | Watch the colours for 12 minutes | real | The Aurora blends through four themes without a jump; the clock's tint follows the colours |
| 18 | `gsettings set org.gnome.desktop.interface clock-format 12h` while it shows, then back to `24h` | real | The hours switch between 12- and 24-hour, with AM/PM on the 12-hour clock |
| 19 | `gsettings set org.gnome.desktop.a11y.interface reduced-motion reduce`, then wait for the saver; set it back to `no-preference` afterwards | real | Everything moves more slowly and digits fade without sliding; nothing stands still |
| 20 | Turn animations off (Settings → Accessibility, or `gsettings set org.gnome.desktop.interface enable-animations false`), then wait for the saver; turn them back on afterwards | real | The same as 19: slower, still moving |
| 21 | Read the time and the date across the room, over the brightest colours | real | Both stay readable |
| 22 | Watch CPU and GPU use while it shows (`top`, or a GPU monitor) | real | Moderate and steady; the fan doesn't ramp up on a laptop. Note the figures |
| 23 | `journalctl` while it shows and after closing | both | No Electric Dreams lines, no `Shader compilation failed` |

## Milestone 4 (0.4.0): spanning

One picture across all monitors. These need two or more monitors side by side, extended
rather than mirrored (Settings → Displays). Tests 1 to 5, 14 to 16 and 23 are run again
with them. Then:

| # | Test | Where | Expected |
| --- | --- | --- | --- |
| 24 | Look across the seams while it shows | real | One Aurora field runs across all the monitors: no copy repeated on each, no step in colour at a seam; the glow rises from the bottom of the whole picture and the vignette darkens its outer edges, not each monitor's |
| 25 | Watch the Clock cross a seam (within about 5 minutes on two monitors) | real | It crosses whole: the halves meet with no gap, step or offset, and stay together while it moves; digits stay sharp (no shimmer) |
| 26 | Watch a minute change while the Clock sits across a seam | real | A changed digit slides as one piece across the seam |
| 27 | Two monitors of different sizes, or one moved up or down in Settings → Displays | real | The Clock stays inside the area both monitors cover; it never drifts where no monitor shows it |
| 28 | Two monitors with different scaling (for example 100 % and 200 %) | real | The Clock's halves still line up at the seam; the field is continuous |
| 29 | Unplug a monitor while it shows, then plug it back in | both | Each time the picture re-forms across the new layout and fades back in over about a second; the Clock moves to its new area. No errors in the log |
| 30 | One monitor only | both | As in milestone 3, except the Clock starts in the middle of the monitor |
| 31 | `tools/nested.sh`, then Monitors → Add monitor in the window's menu, twice | nested | Each new monitor opens in a window of its own. Run 24, 25 and 29 there: adding a monitor plugs it in, closing its window unplugs it, and resizing a window resizes its monitor |
| 32 | With added monitors still open, close the first nested window while the saver shows | nested | If Shell exits, its log has no `already disposed` lines (it had 14 before the fix, 2026-12-19). If Shell keeps running instead, note it: the test needs Shell to exit while the saver shows |

## Milestone 4 (0.4.0): the Rain

The background alternates: the first time the saver shows after the extension is enabled
it's the Aurora, the next time the Rain.

| # | Test | Where | Expected |
| --- | --- | --- | --- |
| 33 | Let the saver show, dismiss it, and let it show again; three times | both | The Aurora, then the Rain, then the Aurora |
| 34 | Watch the Rain from the start for 3 minutes | both | Fogged glass, dry at first; it fills with drops in about 10 seconds; heavy drops slip and leave short streaks; some run and leave clear trails that fog over. Smooth throughout |
| 35 | Look across the seams while the Rain shows | real | One garden runs across all the monitors, with no step at a seam; trails and drops are whole where they cross |
| 36 | Read the time and date over the Rain, by day and at night | real | Both stay readable; the Clock's tint is a soft green by day, cooler at night |
| 37 | Note the light, and the time of day | real | Night, dawn, day or dusk, as outside. With Location Services off (Settings → Privacy) dawn is about 6:45 and dusk about 18:45; with them on, about the real sunrise and sunset |
| 38 | Unplug or add a monitor while the Rain shows | both | The picture re-forms and fades back in, on dry glass again. No errors in the log |
| 39 | Test 19 (reduced motion) with the Rain | real | The rain falls and runs at less than half speed |
| 40 | `spikes/rain/install.sh`, for the Rain on your real monitors (docs/development.md, "Spikes") | real | About 30 frames drawn a second on every monitor in each window of time |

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
| 2026-12-18 | 50.1 | nested and real | milestone 3: 1, 14, and closing on input | Pass (owner): installed and enabled, it showed the Clock over the Aurora after the idle delay, looked as designed, and closed on input. Which input, and tests 15 to 23 one by one, weren't noted. Not run: 9 to 12 and 18 to 20 |
| 2026-12-19 | 50.1 | nested | 31, 24 | Pass (owner): two monitors added from the window's menu, three in all; one picture across the three windows, as designed. No errors in the log. A first try with Mutter's `--virtual-monitor` option showed only one monitor: no window shows the ones it adds |
| 2026-12-19 | 50.1 | real, two monitors | 1, 2, 3–5, 14, 15, 16, 24, 25 | Pass (owner). Noted: a very slight stutter along the seam while the Aurora and the Clock move, as if the two halves were a frame apart. Not run: 23 and 26 to 30 |
| 2026-12-19 | 50.1 | real, two monitors | 24, 25 | After shared frame times: the stutter at the seam is much better (owner). No Electric Dreams lines in the Shell journal; the search for `Shader compilation failed` (test 23) wasn't run |
| 2026-12-21 | 50.1 | real, two 4K screens | 33, 34, 40 | Pass (owner): the backgrounds take turns, and the look is generally good. Test 40: 30.0 frames drawn a second on every view from 10 seconds on, no gap over 50 ms; one gap of 153 ms in the first 10 seconds. No Electric Dreams errors in the log |
| 2026-12-21 | 50.1 | real, two 4K screens | 23, 26, 36 at night | Pass (owner): a digit changed while the Clock crossed the seam, with no problem, and the Clock was easy to read over the Rain at night. No Electric Dreams lines or shader errors in the log. More use over days is still needed |
| 2026-12-21 | 50.1 | headless, on the owner's computer | 27, 30, 32 | Pass in part, from screenshots of the Rain and the log, not on a real screen: with 2560×1440 beside 1920×1080, one garden across both and the Clock whole inside the covered area; on one monitor, the Rain and the Clock as designed; and Shell ending while the Rain showed, with no `already disposed` lines. 27 and 30 were single moments, so the Clock's path wasn't watched |
| 2026-12-22 | 50.1 | real, two 4K screens | 22 | Measured by `spikes/ticks/`, not by eye: Shell at 11% of a core with the Aurora and 32% with the Rain, steady (81% and 102% before the beat); 30 steps a second, frames 4 refreshes apart 92 to 99% of the time at 120 Hz. GPU use and fans not noted |
| 2026-12-23 | 50.1 | real, two 4K screens | 22 (the Rain), and the drops side by side | With `spikes/drops/`, before the extension drew the mesh itself: Shell at 34 to 36% of a core with an actor a drop and 22 to 25% with one mesh a screen, by day, in two measurements of 80 s. The owner couldn't tell the two ways apart on screen. No errors in the log |
| 2026-12-23 | 50.1 | real, two 4K screens | 22, the extension's own mesh (`2049107`) | 2 h 48 min of Rain in the evening, measured by a recorder, not by eye: no errors in the log; Shell at 24% of a core in the first ten minutes and 27 to 28% in the last hour; its memory from 599 MB to 988, and 950 to 974 after the show. Found: a new mesh buffer every step held on to memory (fixed before release, see the research notes). A virtual machine was busy throughout |
| 2026-12-25 | 50.1 | real, two 4K screens | 22 and 23, the Rain with one buffer a monitor and drops that dry up off the glass (`9daf304`) | 3 h 39 min of Rain, measured by a recorder, not by eye: Shell at 24.3% of a core at the start and 25.6% at the end, the GPU at 8.5%; its memory 735 MB before, 987 at the end and 944 after closing. The Aurora, for 7 minutes before it: 9.9% of a core, memory flat. Shell logged nothing |
| 2026-12-25 to 26 | 50.1 | real, two 4K screens | 22 and 23, the same build, in the same session | At least 7 h 55 min of Rain overnight; the recorder reached its 8-hour limit while it still showed. Shell at 24.9 to 25.2% of a core in every hour, the GPU at 8.6%; its memory outside the main heap up 65 MB, steadily (NVIDIA's driver, next row). Shell logged nothing |
| 2026-12-26 to 27 | 50.1 | real, two 4K screens | 22, Shell's memory | Measured, not by eye: a reader run as root, then a hardware watchpoint for 2 s while a video played. The steady rise is an array in NVIDIA's driver 620.73.04, about 180 records a second while anything redraws (research notes). Shell paused 0.01 to 0.02 s at each stop and kept running |
