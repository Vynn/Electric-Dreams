# Changelog

## Unreleased

Milestone 4, in progress: one picture across all monitors. Built 2026-12-18. Works in a
nested session with three monitors and on a desktop with two, and passes CI with a
second monitor added and removed (2026-12-19).

### Added

- Spanning, now the default: one picture across all your monitors, not a copy on each.
  - The Aurora is one field over the whole layout. Its glow and vignette cover the whole
    picture.
  - One Clock drifts across the monitors and over the seams.
  - It stays inside the largest area the monitors all cover, so it never drifts where
    no monitor shows it.
  - It starts on the primary monitor.
  - One picture per monitor stays as a mode, for preferences later.
- Rain, a second background: a private garden, out of focus, behind a wet window.
  - The glass starts dry. Rain spatters on it, gathers and runs down, clearing trails
    through the fog that slowly fog over again. It comes in gusts, over a few minutes.
  - The light follows the time of day: dawn, an overcast day, dusk and a moonlit night,
    by GNOME's own sunrise and sunset when it knows them. Otherwise the sun rises at
    6:45 and sets at 18:45.
  - One rain falls across all your monitors, and the Clock takes its tint from the
    garden.
  - It needs hardware-accelerated graphics. Without them, only the Aurora shows.
- The background alternates each time the saver starts: the Aurora, then the Rain. If one
  can't start, the other shows.
- After a monitor is added or removed, the picture re-forms on the new layout and fades
  back in: 1.2 s, or 2.4 s with reduced motion.
- Inside:
  - Unit tests for the covered area, the spread field, the Clock's path, its slides and
    its colon, the display modes and the fade.
  - CI: the smoke test adds a second monitor of another size while the saver shows, then
    removes it.
  - Design study `design/rain.html`: a garden through a rainy window, lit by the time
    of day, with the Clock as a font or wiped in the fog. Since its second version the
    rain spatters, merges, runs and leaves trails, simulated drop by drop as the
    extension will do it.
    - A Tuning section sets the rain, drops, trails, fog and garden, and copies the
      settings as text.
    - Heavy drops rest and slip, leaving short streaks. Drops taken in or dried up leave
      clear spots. Both fog over again.
    - The rain comes in gusts, over a few minutes.
    - Runners veer a little toward a drop they take in. The biggest drops grow longer,
      not wider.
  - A throwaway spike, `spikes/rain/`, that measures the Rain on your real monitors or in
    a nested window. Installing it again no longer starts it by itself at the next login.
  - Unit tests for the Rain: its budgets, its light, that drops off the glass dry up, and
    that the design study still has the same shader, settings and drops. The images it
    uses are checked against the tool that makes them, `tools/make-rain-images.js`.
  - CI: the smoke test accepts the Rain as the second background where graphics are
    accelerated, and draws the Rain once on its own on both GNOME versions.
  - The plan sets the performance target: two side-by-side 4K screens.
  - A throwaway spike, `spikes/ticks/`, that measures Shell's CPU, its updates and how
    evenly frames reach your screens while the saver shows.
  - Unit tests for the beat, against a stand-in that times updates as Mutter does. The
    smoke test checks that a pick on any monitor finds the overlay's top actor.
  - A throwaway spike, `spikes/drops/`, that shows the Rain's drops drawn two ways side
    by side on your screens, and measures Shell's CPU each way.
  - A unit test puts each drop of the mesh where its actor used to be. The smoke test
    counts the Rain's drops in the mesh.
  - `tools/nested.sh` explains how to try spanning: add monitors from the nested
    window's menu (Monitors → Add monitor).

### Changed

- The Clock moves as one rigid piece, in whole pixels. Its digit slides, hairline and
  colon are worked out from the time on every frame instead of running as separate
  animations, so the parts on two monitors stay together.
- The Clock starts in the middle of its area, not at the top left.
- Wider than 16:9, on one monitor or across several:
  - The Aurora's blobs keep a 16:9 monitor's size and spread out across the width.
  - The Clock keeps one monitor's speed, so it takes longer to cross.
  - Monitors up to 16:9 look as before.
- Roadmap: rain on a window moved into milestone 4, now "Spanning and Rain".
- The Rain draws all the drops on a screen as one mesh, instead of one actor a drop. It
  looks the same, and on two 4K screens GNOME Shell takes about a third less of a core:
  35% to 23% in a side-by-side on the owner's screens.
  - The nine drop images are one image now, `drops.png`.
  - Each screen fills one buffer for its drops again every step. A new buffer every
    step held on to about 80 MB more of Shell's memory than one actor a drop did.

### Fixed

- While the saver showed, GNOME Shell kept a processor core busy. Each module ran a
  Clutter timeline, and on GNOME 50 a running timeline makes Shell start tens of
  thousands of empty frames a second. Now one beat wakes Shell only to step, 30 times a
  second, evenly spaced. On two 4K screens:
  - the Aurora went from 81% of a core to 11%, the Rain from 102% to 32%;
  - Clutter no longer checks every raindrop for the mouse pointer after each frame, which
    took a fifth of what was left in the Rain.
- The Rain took more of GNOME Shell's time the longer it ran. Drops that splashed or slid
  off the edges of the glass never dried up, about 2 a minute; after 3 hours each step
  took twice as long. Now they dry up at once, and the step stays the same.
- In the Rain, a big drop running at full speed could nearly stop for up to ¾ of a second,
  about once every 3 minutes on two screens. It happened when the drop grew to full size
  just as it caught on the glass. Now it lets go and runs on.
- On a 12-hour clock, the Clock's path no longer jumps when the hour gains a digit
  (9:59 to 10:00).
- Spanning: a very slight stutter along the seam while things move. Each monitor's
  copy drew at its own moments, up to two frames apart from the other's. Now
  everything steps together, on all monitors at once, so the copies show the same moment,
  at most one refresh apart. Each monitor also draws only once a step. Slides run at up to
  60 frames a second instead of every frame.
- When GNOME Shell exits while the saver shows, the saver's frame updates stop with
  its picture. Before, they ran once more on parts already gone, and the log got
  "already disposed" errors.

### Known issues

- With NVIDIA's graphics driver 620.73.04 and more than one monitor, GNOME Shell's memory
  grows by about 10 MB an hour while the saver shows, or while anything else keeps the
  screens moving. The leak is in the driver, not the extension; see the README.

## 0.3.0 (2026-12-18)

Milestone 3: the Clock over an Aurora background, the first real saver. Works in a
nested and a real GNOME 50.1 session, and passes CI on GNOME 50.1 and 51.0.

### Added

- Clock, over the background on every monitor:
  - Large, light digits; a changed digit slides up and fades.
  - A hairline under the time fills over each minute. The date sits below.
  - Drifts slowly around the monitor, so nothing burns in.
  - 12- or 24-hour, from GNOME's own clock setting.
  - Tinted from the background's colours, with a dark shade behind it for contrast.
- Aurora background: soft light drifting and blending.
  - Drawn by a shader, on GNOME 50 and 51.
  - Colours blend slowly through four themes, 3 minutes each, without stopping.
  - Drawn at 55 % brightness, 30 frames a second.
- Reduced motion. GNOME's reduced-motion setting, or animations turned off, make the
  saver slower, with longer fades. It never stops moving.
- Inside:
  - Modules, layers and a shared clock, ported from the browser prototype. Built so
    more backgrounds and faces can be added.
  - Unit tests that run with plain `gjs`.
  - A check of the project's own rules (`tools/check-rules.sh`).
  - ESLint with GNOME's configuration, for development only.
  - CI: lint and unit test jobs. The smoke test checks both layers show, and fails if
    a shader doesn't compile.
- Design studies: `design/clock-over-aurora.html`, and `design/spanning.html` for
  milestone 4.

### Changed

- The plain dark field is now the Aurora with the Clock over it.
- CI smoke test no longer checks the mouse pointer.
  - Headless Shell starts with the pointer hidden, so the checks proved nothing.
  - The manual checklist still covers pointer hiding.
- Roadmap: spanning moved up from milestone 8 to 4, as the default. The hand-over,
  backgrounds, Orbits and preferences each move one later.

## 0.2.0 (2026-12-17)

The skeleton: a plain dark screensaver in GNOME Shell. No animation yet.

### Added

- GNOME Shell extension (`extension/`):
  - Starts after 3 minutes without input. Setting: `idle-delay`, in seconds.
  - Covers every monitor with a dark field.
  - Hides the mouse pointer.
  - Closes on any key, click or pointer movement.
  - Waits while an app keeps the screen awake (a video, a presentation).
  - Keeps GNOME from blanking the screen while it shows. No time limit yet.
  - Shows its version in `gnome-extensions info`.
- Tools (`tools/`):
  - Pack the extension.
  - Install it into your session, or remove it.
  - Try it in a nested GNOME Shell window.
  - Check that the version matches everywhere it's written.
- Tests:
  - GitHub CI: version and schema checks, pack, headless Shell smoke test. Passes on
    GNOME 50.1 and 51.0.
  - Manual checklist (`docs/manual-tests.md`). All passed on GNOME 50.1.
- Documents:
  - Plans for the extension and CI (`docs/plan/`), with research (`docs/research/`).
  - README, roadmap, development guide, `CLAUDE.md`.
  - GPL-3.0 license.

### Changed

- Browser prototype moved to `prototype/`, with its README. Works as before.
- Prototype source files start with an SPDX license line.

## 0.1.0 (2026-12-16)

Browser prototype.

### Added

- First prototype: module registry, self-cleaning module context, cross-fading player
  with timed cycling.
- Modules: Aurora (ambient colour field), Orbits (geometric dot rings), Clock (typographic).
- Control bar with module switching, cycle interval, pause, fullscreen; hides when idle.
- Browser tests that need nothing installed.
