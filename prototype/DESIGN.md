# Design study

A screensaver is looked at from across a room, for minutes at a time, by someone who isn't
trying to read it. That sets the brief for every module:

- **Always moving, never busy.** Motion is slow and continuous. Nothing blinks or snaps.
- **Nothing static for long.** Every bright pixel travels, so no area of an OLED or plasma
  panel holds one value for minutes (burn-in).
- **Dark by default.** Mostly near-black grounds, so a screensaver in a dark room doesn't
  light it up.
- **Cheap to run.** Animate `transform` and `opacity` (GPU-composited) rather than layout or
  large repaints, so a laptop fan stays quiet.
- **Distinct from each other.** Three modules cover three moods: colour field, structure,
  information.

## The three modules

### Aurora (ambient)
Soft light fields drifting and blending, like light through cloud.

- Five huge radial-gradient blobs blended with `screen`, each wandering its own randomised
  three-point path (40–90 s loops), inside a field that turns once every four minutes.
- Palettes (Boreal, Tide, Ember, Bloom) cross-fade every minute through registered
  `@property` colours, so the colour changes without a hard cut.
- Film grain and a vignette stop the gradients from banding on 8-bit panels and give
  it depth.
- CSS does the motion; JS only picks random paths and the next palette.

### Orbits (geometric)
A tilted disc of concentric dot rings, each turning at its own speed.

- Ring speed follows Kepler's law (period grows with radius^1.5), alternating direction,
  so the dots form slowly shifting moiré patterns.
- The disc tilts between 48° and 66° and wanders on a Lissajous path, so the centre never
  sits still.
- A few larger coral and teal "bodies" give the eye something to follow; every few seconds a
  random dot flares.
- Built from ~450 small elements inside rotating composited layers; sized in `vmin`, so it
  fits any window.

### Clock (typographic)
A large, light-weight clock that wanders the screen.

- Hours and minutes in a light weight, each digit in a fixed-width slot so nothing jitters
  when digits change. Changed digits slide up and fade.
- A hairline under the time fills over each minute in place of a seconds counter.
- The whole face drifts on a Lissajous path measured to the window, so it never leaves the
  screen at any size. Its tint moves slowly around the colour wheel.
- 12- or 24-hour follows the system locale.

## The shell

- Controls sit in one frosted bar at the bottom. It fades out with the cursor after 2.5 s
  idle, so it never burns in.
- Modules cross-fade over 1.2 s.
- The cycle button's ring shows time left until the next module.
- Type uses the system UI face (Ubuntu on Ubuntu), so it works offline and needs no
  web fonts.
