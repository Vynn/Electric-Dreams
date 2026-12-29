# Research: Electric Dreams as a GNOME Shell extension

Status: research only, nothing implemented. Researched 2026-12-16 against GNOME Shell 50
(Ubuntu 26.04 LTS) and 51 (current stable).

## Verdict

No blocking issues for the main goal: an idle-triggered, full-screen animated screensaver
that covers every monitor, dismisses on input, and hands over to GNOME's own blanking and
lock. Every piece of that uses public Shell and Mutter APIs.

One goal is blocked in practice: **showing the saver over the lock screen** (after the
session has locked). It is technically possible, but there is no public hook for it, and
it runs into review rules (see "Lock screen" below). Treat it as optional and later.

Difficulty compared with the hybrid (Shell extension + GTK/WebKit app):

- **Integration is easier:** one process, no window stacking or focus problems, idle and
  input are available directly.
- **Rendering is harder:** there is no web engine in Shell, so every module is rewritten
  with Clutter actors, St styling and GLSL shaders. The core (registry, lifecycle,
  cycling, cleanup) ports almost line for line, since GJS is JavaScript.
- **Upkeep is higher:** Shell APIs change every six months (example below).

Overall: a reasonable, not unreasonable, implementation.

## What an extension can do

| Need | How, in Shell | Confidence |
| --- | --- | --- |
| Detect idle | `global.backend.get_core_idle_monitor()` gives a `Meta.IdleMonitor` with `add_idle_watch(ms, cb)` and `add_user_active_watch(cb)` | Confirmed in Mutter docs |
| Respect "don't sleep" apps (video, presentations) | Mutter's idle monitor appears to hold idle watches while an idle inhibitor is active (GNOME Flashback copied this behaviour "based on mutter commits") | Likely, not confirmed. Test with a playing video |
| Cover every monitor, above all windows | Add a full-stage actor to the top of Shell's UI (Main.layoutManager / uiGroup); monitor geometry and scale from `Main.layoutManager.monitors` | Confirmed pattern, used by Shell itself |
| Take all input, dismiss on any key or move | `Main.pushModal(actor)` grabs keyboard and pointer; release with `Main.popModal` | Confirmed pattern. `pushModal` can fail if something else holds a grab, so handle that |
| Keep the screen on longer than GNOME's blank delay | Take a session idle inhibitor over D-Bus (`org.gnome.SessionManager.Inhibit`) while showing | Standard API |
| Lock when the saver ends | `Main.screenShield.lock(true)` (public method, no underscore) | Confirmed in source |
| Settings UI | `prefs.js` with GTK4/libadwaita in a separate process, values in GSettings | Confirmed |
| Quick Settings toggle | Public QuickSettings API | Confirmed |
| Follow reduced motion | `St.Settings.get().reducedMotion` (GNOME 51) | Confirmed |

## Rendering: what replaces HTML and CSS

| Prototype feature | Shell equivalent |
| --- | --- |
| CSS keyframes | `Clutter.KeyframeTransition` (key frames, values, easing per frame), or chained `ease()` calls |
| `transform` / `opacity` animation | Actor properties: translation, scale, rotation (x, y and z, so 3D tilt works), opacity, all GPU-composited |
| Per-frame JS | `Clutter.Timeline` `new-frame` signal, tied to the monitor's frame clock |
| Gradients, blend modes, filters | GLSL fragment shaders. Up to GNOME 50: `Shell.GLSLEffect`. GNOME 51+: `Clutter.ShaderEffect` with a `Cogl.Snippet` (`Shell.GLSLEffect` was removed) |
| Blur | `Shell.BlurEffect` |
| Text | `St.Label` (Pango, any installed font) |
| Styling | St's CSS subset: colours, borders, radii, simple gradients, shadows. No keyframes, `@property`, blend modes or filters |

Module by module:
- **Aurora:** becomes one fragment shader. Probably better than the CSS version
  (no banding, real blending). Shader extensions such as ShaderPaper (animated
  wallpapers) and Burn My Windows show this runs well.
- **Orbits:** ~500 small actors in rotating group actors, with x-rotation for the tilt.
  Or a shader. Either fits.
- **Clock:** `St.Label` digits in clipped slots, eased on `translation-y`. Straightforward.

## Multi-monitor and spanning

- Shell's stage covers every monitor, so one actor can span all of them.
- But each monitor has its own frame clock. GNOME's own overview animation is known to
  stutter on one monitor when refresh rates differ. Safer design: **one actor per monitor**,
  all drawing from a shared seed and start time, each showing its slice of one virtual
  canvas. Same idea as the hybrid plan, without separate windows.
- Known quirk (GNOME 46–50): an actor with nothing painted gets no allocation on secondary
  monitors. Give every module root a background.
- Mixed scale factors: Shell works in logical pixels, so slices line up in layout terms.
  Exact pixel alignment at the seams across different scales still needs testing.

## Lock screen

- Extensions can stay enabled while locked by declaring the `unlock-dialog` session mode
  (ShaderPaper draws on the lock screen this way).
- Replacing GNOME's fade-to-black with a saver needs private API. The existing
  "Screensavers" extension wraps `ScreenShield._activateFade`, and its author states "there
  is no public hook for this." Private API can break with any release.
- Review rule: "All signals related to keyboard events MUST be disconnected in
  `unlock-dialog` session mode." That conflicts with dismissing the saver by key press
  while locked.
- Conclusion: build for the unlocked session first. The saver hands over to GNOME's lock.

## Risks

- **Crashes take the session with them.** On Wayland, a Shell crash closes every app in
  the session (open Ubuntu bug, no fix planned). JS exceptions are normally caught and
  logged; native crashes come from misusing GObject APIs or private internals. Avoid
  private API.
- **Per-frame JS runs on the compositor's main thread.** Heavy JS per frame stutters the
  whole desktop. Prefer implicit transitions and shaders; keep `new-frame` work tiny.
- **API churn.** Examples: GNOME 50 dropped X11; GNOME 51 removed `Shell.GLSLEffect` and
  deprecated event signals on actors in favour of event controllers. Supporting Ubuntu
  26.04 (GNOME 50) and newer means two shader code paths, or picking one version range.
- **Loading user-added modules.** Running arbitrary JS files inside Shell is a security
  and stability concern. Shipping modules inside the extension is simplest; a plug-in
  folder needs a decision.
- **Development loop.** On Wayland, Shell can't be restarted in place; test in a devkit
  session (`dbus-run-session gnome-shell --devkit`, GNOME 49+, Ubuntu package
  `mutter-dev-bin`) or log out and in.

## Review rules that shape the design (extensions.gnome.org)

- Nothing created before `enable()`; everything destroyed and disconnected in `disable()`,
  including main-loop sources. The prototype's self-cleaning `ctx` maps onto this well.
- No `Gtk`, `Gdk` or `Adw` in the Shell process; no `Clutter`, `St`, `Meta` or `Shell` in prefs.
  So a live module preview inside prefs isn't possible; a "Preview now" button that asks
  the extension to show it is.
- No bundled binaries; subprocesses strongly discouraged; no telemetry.
- AI-assisted code is allowed if the author can explain it; "imaginary API usage" is
  rejected, so every API above must be checked against the running Shell before use.

## Open questions for testing

1. Do Mutter idle watches stay quiet while a video player holds an idle inhibitor?
2. Does a full-stage modal actor behave with notifications, OSDs and screen recording?
3. Spanned slices on mixed-scale and mixed-refresh monitors.
4. Shader cost on the target GPU.

## Corrections (2026-12-16, from the source checks for milestone 2)

- **Idle watches and inhibitors: confirmed.** In Mutter 50 and 51 a plain idle watch
  pauses while gnome-session reports an idle inhibitor (`src/backends/meta-idle-monitor.c`).
- **`pushModal` can't fail visibly.** In Shell 50 and 51 `Main.pushModal()` returns a
  `Clutter.Grab` and doesn't check it; Clutter has no grab-state query. A later grab can
  revoke ours. So "handle `pushModal` failing" above doesn't apply.
- **Nested session command.** gjs.guide gives `dbus-run-session gnome-shell --devkit
  --wayland` for GNOME 49 and later.

## Shaders on GNOME 50 and 51

Checked 2026-12-18 in the sources at tags 50.0 and 51.0 (GNOME's GitHub mirror).

Documented:

- GNOME Shell 51 removed `Shell.GLSLEffect` (`src/shell-glsl-effect.c` is gone).
- Mutter 51 rebuilt `Clutter.ShaderEffect` on Cogl snippets: a `get_static_snippet`
  virtual function, `new_with_snippet()`, and uniforms set by name
  (`clutter/clutter/clutter-shader-effect.h`). Mutter 50's `Clutter.ShaderEffect` is
  the old one, taking whole GLSL source (`CoglShader`, `CoglProgram`). No shader effect
  class works in both.
- GNOME Shell's own vignette (`js/ui/lightbox.js`) shows the swap: on 50 it subclasses
  `Shell.GLSLEffect` (`vfunc_build_pipeline`, `add_glsl_snippet`, uniforms by
  location); on 51, `Clutter.ShaderEffect` (`vfunc_get_static_snippet`, `Cogl.Snippet`,
  uniforms by name). The GLSL is the same.
- Burn My Windows (GPL-3.0; supports GNOME 45 to 51) does the same split in
  [`src/Shader.js`](https://github.com/Schneegans/Burn-My-Windows/blob/main/src/Shader.js),
  chosen by whether `Shell.GLSLEffect` exists. Its notes: on 51, `set_uniform_float`
  takes the uniform's size from the length of the values passed, not from the count.
- A lower-level path exists in both: an actor painting itself with its own Cogl
  pipeline (`vfunc_paint_node`, `Clutter.PipelineNode`, `Cogl.Pipeline`, `Cogl.Snippet`)
  or `Clutter.OffscreenEffect` with `vfunc_create_pipeline`. Neither Shell nor Burn My
  Windows draws shaders this way.
- Cogl logs `Shader compilation failed` or `Failed to link GLSL program` when a shader
  fails (`cogl/cogl/driver/gl/cogl-pipeline-*-glsl.c`); the CI smoke test looks for them.
- St can draw radial gradients from CSS (`background-gradient-direction: radial`, two
  colours, a circle as wide as the actor's shorter side) in both versions.

Analysis, not measured: a shader is no more work for the GPU than St gradients for a
picture like Aurora (five overlapping full-screen gradients blend five textures per
pixel), and it can do what St can't (`screen` blending, grain, a vignette). Cogl and
Clutter make no stable-API promise and change between releases, so the less of them the
extension touches, the less breaks later. That is why it uses GNOME Shell's own split
(decision S1, 2026-12-18) rather than its own Cogl pipeline.

## Rain: ways to simulate the drops (2026-12-19)

What the owner asked for after the first rain study (`design/rain.html`, whose drops are
drawn by the shader from the time alone): rain should spatter on the glass, spread a
little, merge with drops already there and pull back into itself; clinging drops should
be uneven in size and shape; past a size threshold a drop gets an ever higher chance of
running down, leaving a trail, merging with drops on its way and cascading; highlights
must agree with the scene's light. A saver may need particular hardware (such as
hardware acceleration) and be unavailable without it, but it must work as a GNOME
extension.

That needs drops that remember what happened to them, which a shader working from the
time alone can't do.

Documented, checked in the sources at tags 50.0 and 51.0 (GNOME's GitHub mirror):

- **Hardware acceleration can be checked.** `meta_backend_is_rendering_hardware_accelerated()`
  is public (`src/meta/meta-backend.h:87` in Mutter 50.0 and 51.0). GNOME Shell calls it
  as `global.backend.is_rendering_hardware_accelerated()` (`js/ui/main.js:1035` at 50.0,
  `:1033` at 51.0).
- **Lists of values in a shader:** `Shell.GLSLEffect.set_uniform_float` (50) takes a
  count and passes arrays on to Cogl (`src/shell-glsl-effect.c:180-189` at 50.0).
  Mutter 51's `Clutter.ShaderEffect` sets every float uniform with a count of 1
  (`clutter/clutter/clutter-shader-effect.c:175-178` at 51.0), so arrays don't work
  there. Separately named uniforms (`u_d0`, `u_d1`, …) work on both, as the Aurora's
  five blobs do.
- **Cogl's offscreen drawing is public and introspected in both:** `cogl-offscreen.h`
  (`cogl_offscreen_new_with_texture`, line 91), `cogl-texture-2d.h`
  (`cogl_texture_2d_new_with_size`, line 129), `cogl-framebuffer.h`
  (`cogl_framebuffer_clear4f`, `cogl_framebuffer_draw_rectangle`,
  `cogl_framebuffer_draw_textured_rectangle`), `cogl-pipeline-layer-state.h`
  (`cogl_pipeline_set_layer_texture`, line 147) and `cogl-pipeline-state.h`
  (`cogl_pipeline_set_blend`) are all in `cogl_headers`, which `cogl/cogl/meson.build`
  introspects. The Cogl context comes from `clutter_backend_get_cogl_context()`
  (`clutter/clutter/clutter-backend.h:55` at 50.0, `:53` at 51.0).
- **A shader snippet can read a texture, at any point:** Cogl declares
  `uniform sampler2D cogl_sampler0` (one per layer) in the generated fragment shader
  (`cogl/cogl/driver/gl/cogl-pipeline-fragend-glsl.c:261` at 50.0, `:259` at 51.0),
  with `#define COGL_VERSION 100` and `gl_FragColor`
  (`cogl/cogl/cogl-glsl-shader-boilerplate.h`), so `texture2D (cogl_sampler0, p)` can
  be read at neighbouring points, as a surface slope needs.
- **An effect can supply its own pipeline:** `ClutterOffscreenEffect` has a
  `create_pipeline (effect, texture)` virtual function (`clutter-offscreen-effect.h:62`,
  both versions), so a JavaScript effect can add a second texture as another layer.
  `clutter_texture_content_new_from_texture()` shows a Cogl texture in an actor
  (`clutter-texture-content.h:45`, both). `clutter_paint_context_get_framebuffer()` is
  public (`clutter-paint-context.h:60`, both).
- **An offscreen effect draws its actor again on every frame** (`pre_paint` in
  `clutter-offscreen-effect.c` at 51.0): an effect on a layer of drop actors sees the
  drops as they are now.

The options:

| | How | The look asked for | Across seams | Risk | Cost |
| --- | --- | --- | --- | --- | --- |
| A | Shader only, each drop's life scripted from the time | No real merging or cascades; repeats | Yes | Lowest | Lowest |
| B | JS simulation; drops as named uniforms; the shader draws merging blobs | Yes; shapes from a few lobes a drop | Yes, one simulation | Low, as the Aurora | Every pixel checks every drop; about 48 drops a monitor at most |
| C | JS simulation; each drop a small actor showing one shared drop image, in a hidden layer; that layer's shader turns it into water (merging, surface slope, light) | Yes; uneven shapes from lobes, rotation and stretch | Yes, one simulation | Low: actors and effects, as Shell uses everywhere | One extra pass a monitor; hundreds of actors, most of them still |
| D | As C, but JS draws the drops straight into one Cogl texture | Yes | Yes, one texture shared by every monitor (one Cogl context) | Medium: direct Cogl drawing from JS, untried | Cheapest of the simulated ones |
| E | The simulation on the GPU: a water map, updated each frame from the last | The most physical; shapes and timing emerge, hard to direct | Yes, one texture | Highest: feedback between textures, perhaps high-precision formats, untried | Heaviest on the GPU |
| F | JS simulation drawn by Cairo on the CPU | Yes | Yes | Low | Too slow at full resolution in Shell's own process |

Analysis, not measured:

- B, C and D keep the simulation in plain JavaScript, so it can be unit-tested like the
  rest of the core, and the rules the owner described (spatter, spread and pull back,
  merge, a rising chance of running past a size, cascades) are written out directly.
  One simulation on the shared canvas means drops cross seams.
- In every option the light in a drop comes from its surface slope: the garden seen
  through it, upside down (the sky at its bottom), with the edge toward the light lit
  and the moon at night, so it always agrees with the scene.
- Everything made (textures, effects, actors) can be destroyed in `disable()`.
- With a hardware-acceleration gate the Rain never runs in CI, which renders in
  software; CI could only check that it is skipped cleanly.

Decision (owner, 2026-12-19): **C**, proved first by a throwaway spike in the nested
session (the drop layer, texture reads at neighbouring points, the frame rate with 500
drops, and that `disable()` leaves nothing). If C falls short, D next; B if both do; E
stays the richest but riskiest.

### The spike for C (2026-12-19)

`spikes/rain/` draws drops as actors in a water layer whose shader bends a plain test
scene (stripes and a sky, not the garden). The simulation steps 30 times a second. Rain
keeps falling at 30 spatters a second, and over each stage's drop count the oldest
resting drops dry up, so the picture changes on every step. Drops are sized in units of
1/800 of the primary monitor's height, so they take the same share of any screen. Each
drop is one sprite, or three where marked (a main sprite and two lobes). It ran in the
nested window (`run.sh`) and, as a throwaway extension, in the owner's own GNOME 50.1
session on two side-by-side 3840×2160 screens at 120 Hz, scale 1 (`install.sh`).

Measured:

| Where | Drops | Sprites a drop | Actors | Frames drawn a second | Longest gap | JavaScript a step, mean (worst) |
| --- | --- | --- | --- | --- | --- | --- |
| Nested window, 1280×800 | 515 | 1 | 1,016 | 59.1 | not measured | 2.51 ms (5.9) |
| Nested window, 1280×800 | 505 | 3 | 2,008 | 45.6 | not measured | 2.88 ms (5.3) |
| Nested window, 1280×800 | 812 | 3 | 3,200 | 32.3 | not measured | 3.75 ms (9.0) |
| Own session, two 4K screens | 500 a monitor | 1 | 2,024 | 30.3 on each | 41 ms | 1.88 ms (4.1) |
| Own session, two 4K screens | 500 a monitor | 3 | 4,060 | 29.5 to 30.1 | 65 ms | 3.33 ms (5.8) |
| Own session, two 4K screens | 800 a monitor | 1 | 3,192 | 22.2 to 30.6 | 168 ms | 4.96 ms (107.4) |

- In the own session the drops change 30 times a second, so 30 frames drawn a second
  means every change was shown. The time to spare shows in the primary screen's frame
  clock: 128 ticks a second in the first stage (its full 120 Hz), 84.5 in the second
  and 56.6 in the third, so frames were taking longer than one refresh there. The
  nested window drew more often than the drops changed, so its figures only compare
  with each other.
- Shell reported a third view, at the first screen's place and at 60 Hz; this desktop
  has a mirrored output (verification status in `docs/development.md`), which is
  probably it. Not checked.
- The water layer reads its own picture at neighbouring points (`cogl_sampler0`) as
  planned: drops bend the scene, and neighbours fuse into one uneven shape (screenshots
  from the nested window; seen on the owner's screens).
- Hardware acceleration was reported in both.
- Taking it down leaves nothing: every water layer was destroyed, and nothing of the
  spike's stayed in Shell's top-level group. (In the nested window, seven labels that
  Shell's dash adds after startup appear in that group; `js/ui/dash.js:64-66` at 50.0.)
- `Scripting.disableHelperAutoExit()` (`js/ui/scripting.js:154`, 50.0 and 51.0) lets an
  automation script end with status 0 where no perf helper is installed; without it,
  Shell logs "Failed to exit helper" and exits with status 1.

Analysis:

- The cost follows the number of actors Shell draws, not the JavaScript (under 5 ms a
  step on average) and not the screen size: two 4K screens, 16 times the nested window's
  pixels, kept up with at least as many actors as the window did.
- C holds for the Rain at about 500 drops a monitor, one sprite a drop: 30 frames a
  second on two 4K screens with time to spare. Three sprites a drop, or 800 drops a
  monitor, run out of time. So uneven shapes come from stretching, turning and merging.
- The worst step at 800 drops a monitor, 107 ms, may be garbage collection after making
  and destroying thousands of actors. Not verified; reusing a fixed set of drop actors
  avoids it either way.

The garden's cost was still open here (the spike's test scene is cheap); it was measured
next.

### The third study, measured (2026-12-20)

The spike was rebuilt to run the third rain study (`design/rain.html`) as the module
would: the study's glass shader word for word, with the garden worked out for every
pixel and the water layer as its only texture; the study's simulation; one actor a
drop, showing one of eight irregular drop images (St `background-image` with
`background-size: contain`), and one a trail piece; all actors reused from pools. It
ran in the owner's GNOME 50.1 session on the same two 4K screens, in two stages of 20
measured seconds: steady rain with drops running sometimes, then heavy rain with drops
running often.

| Version | Stage | Frames drawn a second | Longest gap | Frame clock (of 120) | JavaScript a step, mean (worst) |
| --- | --- | --- | --- | --- | --- |
| Before the fixes below | Steady | 29.9 to 30.0 | 38 ms | 111.5 | 3.08 ms (5.7) |
| Before the fixes below | Heavy | 20.4 to 30.3 | 95 ms | 47.1 | 6.55 ms (14.1) |
| After them | Steady | 29.9 to 30.0 | 40 ms; 55 ms on the 60 Hz mirrored view | 118.8 | 2.44 ms (7.0) |
| After them | Heavy | 29.9 to 30.0 | 40 ms | 91.9 | 4.12 ms (6.3) |

The simulation itself took about 1 ms a step of those. The fixes, made in the study and
the spike alike: on nearly full glass, rain lands on drops already there instead of
making new ones that others must dry up for; at most 20 drops run at once on a monitor;
trail pieces twice as long, at most 200 a monitor, and narrowed in steps instead of
faded every frame; actors changed only where the change would show (a tenth of a pixel,
2 % of size, a degree). Before them, heavy rain had about 70 runners at once and
churned through hundreds of actor changes a second.

Documented, checked in the sources at 50.0 and 51.0 (GNOME's GitHub mirror):

- **St takes an image file for a background** from an absolute path or a URI in an
  inline style (`_st_theme_resolve_url`, `src/st/st-theme.c:1073-1095` at 50.0,
  `:1070-1092` at 51.0), and `background-size` takes `contain`, `cover` or lengths
  (`src/st/st-theme-node.c:2401-2420` at 50.0, `:2382-2401` at 51.0). Seen working
  on 50.1: the drop images show, turned and stretched.
- **Clutter turns an actor before it scales it** (`clutter_actor_real_apply_transform`,
  `clutter/clutter/clutter-actor.c`: rotations, then the scale, at 50.0 and 51.0), so
  an actor stretches along its parent's axes, not its own. Stretched trail pieces must
  stay upright; turned and stretched pieces came out as short bars across the trail.

Analysis:

- The garden worked out for every pixel is affordable on two 4K screens: steady rain
  left the frame clock at 119 of 120 ticks a second. No second texture is needed.
- What runs out of time is the number of actors changing each step, not the drawing of
  the garden. The budgets that hold, per monitor: 375 drops, 20 of them running, 200
  trail pieces; actors reused and only changed where the change would show.
- In both stages the drops running sat at the cap (38 and 40 of 40), so the cap, not
  the chance of letting go, sets how many run. To look at when the Rain's density is
  tuned.

Not verified yet: that texture reads and St background images behave the same on a
GNOME 51 desktop. (Drawing with Clutter's paint nodes from GJS works: next section.)

### Trails and smudges as one actor (2026-12-21)

The look pass wanted more trail pieces than the 200 a monitor above, and smudges as
well: short streaks and clear spots left by drops that don't run. The spike, now running
the study's own simulation and shader (`make-study.js` takes them from the page), ran
three times in the owner's GNOME 50.1 session on the same two 4K screens and mirrored
output, with 375 drops a monitor and 3 or 4 runners. "Pieces" are trail pieces and
smudges (in the first two runs, stand-ins for smudges), a monitor. "Slowest" is the
slowest of the three views.

| Run | Pieces | Drawn as | Frames drawn a second, slowest | Longest gap | Frame clock (of 120) | JavaScript a step, mean (worst) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 199 | An actor each | 29.9 | 40 ms | 90.5 | 4.98 ms (6.9) |
| 1 | 400 | An actor each | 17.7 | 77 ms | 37.1 | 5.20 ms (6.8) |
| 1 | 600 | An actor each | 10.7 | 102 ms | 21.4 | 5.52 ms (7.5) |
| 1 | 1,000 | An actor each | 5.8 | 195 ms | 11.6 | 6.79 ms (27.5) |
| 1 | 190, capped as before | An actor each | 29.8 | 58 ms | 88.0 | 5.00 ms (7.0) |
| 2 | 194 | An actor each | 29.9 | 77 ms | 89.4 | 4.68 ms (12.1) |
| 2 | 204 | One actor a monitor | 29.9 | 38 ms | 119.7 | 5.14 ms (7.4) |
| 2 | 600 | One actor a monitor | 29.9 | 76 ms | 107.7 | 6.93 ms (47.8) |
| 2 | 1,000 | One actor a monitor | 30.0 | 38 ms | 97.8 | 7.74 ms (11.2) |
| 2 | 1,500 | One actor a monitor | 29.6 | 77 ms | 88.9 | 9.92 ms (51.4) |
| 2 | 600 | An actor each | 10.3 | 112 ms | 20.6 | 5.02 ms (6.9) |
| 3 | 388, the study as tuned | One actor a monitor | 29.9 | 45 ms | 119.9 | 4.12 ms (14.8) |
| 3 | 521, the hardest gust held | One actor a monitor | 29.9 | 39 ms | 119.2 | 4.83 ms (7.1) |
| 3 | 800, that filled to the cap | One actor a monitor | 29.8 | 122 ms | 99.6 | 6.48 ms (74.8) |

In run 3 the smudges are the study's own, with the owner's third tuning. Painting the
pieces took 0.8 to 1.7 ms of JavaScript a step there, for all three views. Heavy drops
that rest and slip, instead of creeping all the time, cut the drop actors changed a step
from about 480 to 72 on both monitors.

Documented, checked in the sources at 50.0 and 51.0 (GNOME's GitHub mirror):

- **An actor can paint many rectangles itself.** `vfunc_paint_node(root)` on a
  `Clutter.Actor` subclass adds a `Clutter.TextureNode` with one
  `add_texture_rectangle()` a piece, all from one texture
  (`clutter/clutter/clutter-paint-nodes.c`, `clutter-paint-node.c`). Seen working on
  50.1.
- **Not `add_texture_rectangles()` from JavaScript:** its introspection says the list is
  `n_rects` long, but it holds 8 numbers a rectangle, so GJS would pass the wrong count
  and Clutter would read past the end (`clutter-paint-node.c`, both).
- **The texture** comes from `Cogl.Texture2D.new_from_data()`
  (`cogl/cogl/cogl-texture-2d.h`), colours multiplied by alpha, with the Cogl context
  Shell's own `js/ui/screenshot.js` uses:
  `global.stage.context.get_backend().get_cogl_context()`.
- **Moving an actor by position lays out its parent again**
  (`clutter_actor_real_queue_relayout`, `clutter/clutter/clutter-actor.c`);
  `set_translation()` only redraws. `set_no_layout(true)` on the parent keeps showing
  and hiding to the one actor; Shell sets it on its `uiGroup` (`js/ui/layout.js:223` at
  50.0, `:211` at 51.0). In the nested window, with 600 pieces, the change took the
  frame clock from 28.7 to 69.2 ticks a second (one run each).
- **An uninstalled extension stays on Shell's enabled list**
  (`js/ui/extensionSystem.js`, 50.1 and 51.0), so installing it again starts it at the
  next login. The spike's scripts take it off the list.

Analysis:

- An actor a piece costs too much to paint, whatever its size: every actor is painted
  separately, once for each view, and the mirrored output adds a view. One actor with
  many rectangles doesn't have that cost, so the drops stay one actor each and
  everything under them is drawn by one. (Until 2026-12-23: the drops are one mesh now,
  "The drops as one mesh".)
- The budgets that hold, per monitor: 375 drops, 20 of them running, 800 trail pieces
  and smudges together. (20 runners was measured on 2026-12-20, with 200 pieces; with
  the new drawing, at most 5.)
- A few single steps took 48 to 75 ms, with a gap of 76 to 122 ms between frames. The
  cause isn't known; garbage collection is a guess.

Not verified yet: any of this on a GNOME 51 desktop.

### The module itself, and hitches (2026-12-21)

The Rain module, with the Clock over it, ran for 90 seconds on the owner's two 4K screens
(GNOME 50.1, with the mirrored output). It drew more often than it needed to, and hitched:

| Seconds from the start | Frames drawn a second, by view | Longest gap | Frame clock (of 120) |
| --- | --- | --- | --- |
| 0 to 10 | 53.0, 37.7, 37.3 | 126 ms | 102.3 |
| 10 to 50 | 62.1, 45.3, 42.0 | 89 ms | 102.1 |
| 60 to 90 | 52.9, 39.4, 48.9 | 111 ms | 97.7 |

Looked into in a headless session with two virtual 4K monitors at 120 Hz, on the same
computer. Two causes, both measured there:

- **Copies stepping at different moments.** A drop near a seam reaches into the next
  monitor's area, so moving it makes Clutter draw that monitor again. In the spike one
  handler had moved everything at once; in the module each copy, and the Clock, took its
  own steps. Now everything with the same frame rate steps together
  (`context/frame.js`): 31.0 and 31.3 frames a second, from 60.3 and 31.2.
- **Garbage collection.** GNOME Shell stops for a full JavaScript collection about every
  10 seconds, also with nothing of the extension's running (GJS schedules one 10 seconds
  after any wrapped object loses its last other reference: `ObjectInstance::toggle_down`,
  `gi/object.cpp`, GJS 1.88 and 1.90). With the Aurora that was a stall of about 20 ms;
  with the Rain about 55, from the lists and objects it made anew each step. Reusing
  them brought it to 38 to 47. Part of the rest is JavaScript running slowly for the
  first step after a collection.

A first guess, that the saver's own timelines set off the collections, was wrong: they
come just the same without them.

After these changes, on the owner's two 4K screens again (the same day):

| Seconds from the start | Frames drawn a second, by view | Longest gap | Gaps over 50 ms | JavaScript a step | Frame clock (of 120) |
| --- | --- | --- | --- | --- | --- |
| 0 to 10 | 31.1, 30.1, 29.6 | 153 ms | 1 on each view | 1.87 ms | 116.5 |
| 10 to 50 | 30.0, 30.0, 30.0 | 47 ms | 0 | 3.10 ms | 115.5 |
| 60 to 90 | 30.0, 30.0, 30.0 | 43 ms | 0 | 3.93 ms | 92.7 |

The one long gap comes in the first 10 seconds. In the headless runs it was in the first
0.2 seconds, as the scene starts, when the saver is still fading in from black.

## Rain: the time of day (2026-12-21)

The Rain's light follows the time of day. Documented, checked in gnome-settings-daemon's
sources at 50.0 and 51.0 (GNOME's GitHub mirror). On the owner's GNOME 50.1 desktop the
service answers as described, with both times unknown (2026-12-21):

- **GNOME publishes today's sunrise and sunset**, in hours from midnight, as the
  properties `Sunrise` and `Sunset` of `org.gnome.SettingsDaemon.Color` on the session
  bus, at `/org/gnome/SettingsDaemon/Color` (`plugins/color/gsd-color-manager.c:49-50`).
  They are only times: reading them gives away no location and uses no network.
- **They are often missing.** GNOME works them out when Location Services finds a
  location, or when Night Light is on, follows the sun, and has a location from earlier
  (`update_cached_sunrise_sunset`, `night_light_recheck` and `on_location_notify` in
  `plugins/color/gsd-night-light.c`). Until then both are -1.
- GNOME Shell's own description of that interface leaves the two properties out
  (`data/dbus-interfaces/org.gnome.SettingsDaemon.Color.xml`), so they are read by name.

Decision (owner, 2026-12-21): GNOME's times when it has them, else the study's fixed
hours, which amount to a sunrise at 6:45 and a sunset at 18:45. Turned down: fixed hours
for everyone, and working the times out from the time zone's main city.

## Shell busy while the saver shows (2026-12-22)

Measured in the owner's session (GNOME 50.1, two 4K screens at 120 Hz and a 60 Hz
mirror) with `spikes/ticks/`; the causes are read from Mutter's source at 50.0, 50.1
and 51.0 (`clutter/clutter/clutter-frame-clock.c`, `clutter-pick-stack.c`).

- **Timelines spin on 50.** A running `Clutter.Timeline` whose frames draw nothing made
  each 120 Hz monitor's frame clock dispatch about 45,000 times a second: after an idle
  spell `should_update_now()` says "now", and a frame that draws nothing leaves the clock
  idle. Timelines alone took a whole core. Mutter 51.0 throttles them
  (`clutter_frame_clock_schedule_update_throttled`).
- **The fix, a beat** (`context/beat.js`): a timer wakes Shell only to step, and the step
  draws in a frame it asks for. GJS can't read presentation times on 50 (the stage's
  `presented` signal passes a raw pointer; `ClutterFrame.get_expected_presentation_time`
  lacks an out annotation), so the beat asks for an empty update after each step and
  takes Mutter's timing from when it runs.
- **Mutter skips ahead.** It schedules that update for the first refresh it can still
  make (`calculate_next_update_time_us`), a refresh later when the step's update was
  longer than one; counting from it put the Rain's frames 5 refreshes apart instead
  of 4. The beat now counts refreshes from the step.
- **The pointer pick.** After a frame where actors moved, Clutter finds the reactive
  actor under the pointer and subtracts from its box the box of every actor above it
  (`calculate_clear_area`). The overlay's root was the only reactive actor, under every
  drop: 22% of Shell's main thread in the Rain. An empty reactive actor on top ends it
  (1.2%).

| | Shell, % of a core | Frames 4 refreshes apart at 120 Hz |
| --- | --- | --- |
| Timelines (0.3.0 to 0.4.0 builds) | Aurora 81, Rain 102 | not measured |
| Beat | Aurora 11, Rain 39 | Aurora 97 %, Rain 42 % (51 % at 5) |
| Beat counting from the step, top actor | Aurora 11, Rain 32 | Aurora 97–99 %, Rain 92–96 % |

What's left in the Rain: its JavaScript step (42% of the main thread), drawing (16%) and
the graphics driver (14%).

## The drops as one mesh (2026-12-23)

Measured headless on two 4K screens at 120 Hz on the owner's computer (GNOME 50.1; the
headless session draws on the graphics card, not in software: its driver was loaded),
and in the owner's own session with `spikes/drops/`. The APIs are read from Mutter's source at 50.0, 50.1 and
51.0.

**Where the Rain's step goes.** Headless, seed fixed, from 20 to 60 seconds in, both
monitors together: 3.8 ms a step (longest 16). The simulation 1.3 ms, posing the
drop actors 1.0, smudges and spots 0.9, trails 0.5. Each monitor painted about 350
trail and smudge rectangles and about 380 drop actors; of those actors only about 17
changed a step. From JavaScript, `Clutter.ActorBox.init()` costs about 1.65 µs a call
(it returns the box, which GJS wraps each time) and `init_rect()` about 0.38 µs, but
`init_rect()` adds the width in single precision, so 43 % of random 4K boxes differ in
an edge's last bit (`clutter/clutter/clutter-actor-box.c`).

**Painting the drops cost the most.** Headless, hiding the drops' actors took the paint
from 2.0 ms to 0.6 ms a monitor a frame, and Shell from 26 % of a core to 17 %. A
profile of 1,000 samples in the owner's session (paint 16 % of Shell's time) had
suggested less.

**Drawing them another way**, from JavaScript:

- `clutter_paint_node_add_primitive()` is marked `(skip)`, so a paint node can't take a
  mesh (`clutter/clutter/clutter-paint-node.c`).
- An actor can override `paint()`, which Clutter calls for every actor after
  `paint_node()` (`clutter_actor_continue_paint`, `clutter/clutter/clutter-actor.c`),
  and draw there with `cogl_primitive_draw()` into
  `clutter_paint_context_get_framebuffer()`. The mesh comes from
  `cogl_attribute_buffer_new()` (bytes), `cogl_attribute_new()` with
  `cogl_position_in` and `cogl_tex_coord0_in`, and
  `cogl_primitive_new_with_attributes()` (`cogl/cogl/`). The public signatures and
  annotations are the same in 50.0, 50.1 and 51.0. Run on 50.1 only.
- The other ways, measured headless: a transform node a drop costs about 12 µs a drop to
  build from JavaScript, about 4.5 ms a monitor a frame, more than it would save. A
  plain `Clutter.Actor` a drop with a shared `Clutter.TextureContent` painted slower than
  the St widgets (2.6 to 2.8 ms a monitor a frame, against 2.0 to 2.2).

| Headless, two 4K screens | Shell, % of a core | Paint a monitor a frame |
| --- | --- | --- |
| An St widget a drop (the builds until now) | 26 to 29 | 2.0 to 2.2 ms |
| The drops hidden, their actors still posed | 17 | 0.6 to 0.7 ms |
| A first mesh, the hidden actors still posed | 20 | 0.7 to 0.8 ms |
| The spike's mesh (`spikes/drops/`, its measure key) | 17 | about 0.85 ms |
| The extension's own mesh, 40 to 70 s in | 14 to 15 | not measured |

**The picture.** Screenshots of the frozen Rain, both screens, 16.6 million pixels:

- A mesh built from the actors' own positions differed in 1,097 pixels at night,
  single ones at drop edges, the largest by 26 of 255. The mesh's corners matched Clutter's own
  (`get_abs_allocation_vertices()`) to 0.003 pixels.
- The mesh as built, each drop placed exactly on every step, differed in 121,960 pixels
  by day (98,587 at night), inside drops and at their edges: the largest by 85, 47 pixels by more than
  32. The actors moved only past a tenth of a pixel, 2 % of their size or a degree, so
  most of the difference is that.
- At 4× zoom the two look the same.

**In the owner's session** (2026-12-23, the drops spike: one way on each 4K screen, then
the measure key twice): Shell at 36 and 34 % of a core with an actor a drop, 25 and 22 %
with the mesh; painting 140 to 161 ms a second, then 57 to 69, for 90 frames a second
over the three outputs. The owner couldn't tell the two apart side by side. Building the
mesh took 0.15 to 0.19 ms a monitor a step.

Analysis: every actor is painted separately on every frame and every view, and an St
widget also paints its theme node; one mesh draws all the drops in one call. Headless,
the first monitor painted in a frame took nearly all the paint time, which looks like a
wait for the GPU there; so paint was compared over all monitors together.

**The extension's own mesh in the owner's session** (2026-12-23, 17:12 to 20:00,
`2049107`, a recorder reading `/proc` every 5 s): no errors in the journal. Shell at 13
to 15 % of a core in the first minute (dry glass), 24 % over the first ten minutes, 27 to
28 % in the last hour. Its memory went from 599 MB to 888 in the first ten minutes and
988 by the end (its own data, `RssAnon`, 297 to 682), and stayed at 950 to 974 after
the show. A virtual machine used about 2.3 cores throughout. A 3¾-hour Rain run on
2026-12-21, with an actor a drop, had grown about 110 MB and came back near its start
some time after the show.

**Memory, headless** (2026-12-24; each time 135 s of Rain with a full garbage collection
at 90 s, then teardown and another collection; Shell's own data):

| Headless, two 4K screens | 50 to 70 s in | Kept after teardown |
| --- | --- | --- |
| An actor a drop (`ac158f4`) | +39 MB | +102 MB |
| A new mesh buffer every step (`2049107`) | +128 MB | +181 MB |
| One buffer a monitor, filled every step | +79 MB | +104 MB |

A full collection freed about 10 MB each time, so the extra memory wasn't waiting for the
collector. Each monitor now makes one buffer, `cogl_attribute_buffer_new_with_size()`
marked `COGL_BUFFER_UPDATE_HINT_DYNAMIC`, fills it every step with
`cogl_buffer_set_data()` and sets `cogl_primitive_set_n_vertices()`; it makes a new one
only when the mesh needs more room (`cogl/cogl/cogl-buffer.h` and `.c`,
`cogl-primitive.h` and `.c`, the same in 50.0, 50.1 and 51.0). `set_data()`'s bytes
have no length in the introspection data; GJS passes a `Uint8Array`, and the size goes in
on its own. The same frozen frame, drawn from the one buffer and from a new buffer,
differed in 0 pixels (in 355,448 with no drops). Shell at 13.8 to 14.8 % of a core.

Analysis: the rise of about 1 MB a second in the first minutes is the same with an actor
a drop, so it isn't the mesh; the Rain starts on dry glass and fills in over minutes. Why
a new buffer a step held on to memory isn't known; the graphics driver keeping freed
buffers is a guess.

Not verified yet: any of it on a GNOME 51 desktop. One buffer a monitor has since run in
the owner's session (next section). The slow rise over hours (about 100 MB and 4 points
of a core in 2.6 hours) is in the next section; what causes the memory part is in the one
on the graphics driver.

## Rain: the slow rise over hours (2026-12-24)

**Method.** The simulation alone, in GJS with no Shell: 3 hours of rain time on two 4K
monitors, 30 steps a second as the extension takes them, seed 12345, writing both
monitors' meshes each step. A step's time is the simulation and both meshes.

| Rain time | Step, before | Step, fixed | Drops, before | Drops, fixed |
| --- | --- | --- | --- | --- |
| 1 min | 1.08 ms | 1.03 ms | 774 | 761 |
| 1 h | 1.45 ms | 1.13 ms | 889 | 745 |
| 2 h | 1.65 ms | 1.21 ms | 993 | 747 |
| 3 h | 2.02 ms | 1.17 ms | 1,103 | 749 |

**Cause.** Before the fix, the clinging drops counted on the monitors' budgets stayed at
about 370 each; the extra drops were on no monitor. The step that dries drops to keep a
monitor within its budget skipped them, so nothing ever dried them. After 30 minutes there
were 78:
- 49 above the top, 10 past the left, 3 past the right: small, splashed past the edge
  by rain landing near it;
- 16 below the bottom, larger (30.7 on average, in the simulation's units of water):
  analysis, slipped or stopped there; not traced one by one.

Their mean age was about 14 minutes. 21 were near enough an edge to partly show. It has
been so since the Rain was built (`a89f6da`), with an actor a drop too.

**Fix.** A clinging drop on no monitor dries up at once, leaving a clear spot like any
drop that dries. A unit test runs a minute of rain on two equal monitors and on a 1080p
beside a 720p one, and no drop may cling off the glass; before the fix it failed within
about 3 seconds.

**A second fix the first turned up.** The fix changed the random sequence, and a unit test
then caught a critical drop slowing down. A running drop can catch on the glass in the
same step a merge makes it critical; it stayed caught, halving its speed every step, for
up to 0.75 s. Now a critical drop lets go at once. At the default settings on two 4K
monitors, over 3 runs of 20 minutes: 22 critical drops slowed before, none after.

Analysis: 0.9 ms more a step, 30 steps a second, is about 3 points of a core, close to
the 4 points Shell gained in the owner's session. It doesn't explain Shell's memory: the
extra drops are small objects, under a megabyte in all, and the simulation's own process
grew 4 MB less over the 3 hours once fixed.

**In the owner's session** (2026-12-25 and 26, `9daf304`, a recorder reading `/proc`; two
4K screens at 120 Hz and a 60 Hz mirror):

| Rain | Length | Shell, share of a core |
| --- | --- | --- |
| Before the fix, 2026-12-23 | 2 h 48 min | 24 %, then 27 to 28 % in the last hour |
| Fixed, 2026-12-25 | 3 h 39 min | 24.3 % at the start, 25.6 % at the end |
| Fixed, overnight to 2026-12-26 | at least 7 h 55 min | 24.9 to 25.2 % in every hour |

Shell logged nothing during either fixed run. Its memory:
- **First show:** 735 MB before, 987 at the end, 944 after closing. The main heap took
  104 MB in the first 6 minutes, while the glass filled, then 54 more in small steps, and
  stayed flat for the last 50 minutes.
- **Overnight, in the same session:** the main heap reused what it had (11 MB more at the
  start, one step of 58 MB five hours in, then flat). Memory outside it rose steadily by
  65 MB, about 8 MB an hour.

The figures are from notes made at the time; the recorder's own logs weren't kept. The
steady part is the graphics driver (next section).

Not verified yet: a GNOME 51 desktop.

## Shell's memory over hours: the graphics driver (2026-12-27)

**Finding.** The steady rise is in NVIDIA's graphics driver, 620.73.04, not in Shell or
the extension. Most times a GL context is made current on a different surface, the driver
adds a 16-byte record to an array that it never trims or frees. Mutter does that for each
monitor on every frame it draws (analysis, from the call stack), so with two or more
monitors Shell grows whenever anything keeps redrawing. The saver only makes it faster:
it redraws every monitor 30 times a second for as long as it shows.

**Method.**
- **Headless Shell**, with virtual monitors, for 2 hours: no block of memory grew after
  the first 7 minutes. An earlier 3-hour run rose by about 4 MB an hour outside the main
  heap; that wasn't traced.
- **A reader run as root** in the owner's session, reading Shell's memory only. One block
  held all the growth: an array of {start, end} pairs of wall-clock times in nanoseconds.
  Beside it was a {pointer, length, capacity} header, and the array grew by half each
  time it filled.
- **A hardware watchpoint on the array's length** (gdb, attached for 2 s while a video
  played). 3 of 3 writes came from the driver's `libnvidia-eglcore.so.620.73.04`, called
  through `eglMakeCurrent` from Cogl, on Shell's main thread. Shell paused for 0.01 to
  0.02 s at each stop and kept running.
- **A Python script with no GNOME**, using one context on the GPU.
  - Switching between two surfaces adds 12 to 16 bytes a call, written by the same driver
    instruction.
  - Using the same surface every call adds nothing.
  - `eglTerminate` doesn't give the memory back.

| Where | Records | Memory |
| --- | --- | --- |
| Shell, redrawing all the time (saver, animation) | about 180 a second | about 10 MB an hour |
| Shell, playing a video | about 510 a second | about 30 MB an hour |
| Shell, idle desktop | about 6 a minute | almost none |
| Shell after 46 hours in the owner's session | 23.8 million | about 380 MB |
| Script, two surfaces in turn | 0.7 to 1 a call | 12 to 16 bytes a call, 57 to 75 MB in 5 million calls |
| Script, one surface | none | none |

Analysis: the record spans follow how heavy a frame is to draw: about 4 µs for the
desktop, 12 to 156 µs for the Aurora and 741 µs for the Rain. That suggests GPU timing.
The driver's bookkeeping also holds a value of −60 s, like a one-minute window, yet the
oldest record dated from the start of the session, 28 hours before the reading. The
script gave the same result after a restart on a newer kernel (2026-12-28).

Not reported to NVIDIA yet: that waits for a retest on the next driver Ubuntu ships.

**Not verified yet:**
- other driver versions: 620.85.02 is out, and its notes
  [say little](https://phoronix.com/news/NVIDIA-620.85.02-Linux) ("minor bug fixes");
- one monitor (analysis: one surface, nothing to switch);
- a GNOME 51 desktop;
- the one-off growth of Shell's own heap, 158 MB in the first show and 58 MB overnight,
  which then levelled off (section above).

## Sources

- Review guidelines: https://gjs.guide/extensions/review-guidelines/review-guidelines.html
- Session modes: https://gjs.guide/extensions/topics/session-modes.html
- Porting to GNOME 51: https://gjs.guide/extensions/upgrading/gnome-shell-51.html
- Porting to GNOME 50: https://gjs.guide/extensions/upgrading/gnome-shell-50.html
- Debugging: https://gjs.guide/extensions/development/debugging.html
- Meta.Backend: https://mutter.gnome.org/meta/class.Backend.html
- Meta.IdleMonitor: https://mutter.gnome.org/meta/class.IdleMonitor.html
- Clutter.ShaderEffect: https://mutter.gnome.org/clutter/class.ShaderEffect.html
- Burn My Windows, shader split for GNOME 45 to 51: https://github.com/Schneegans/Burn-My-Windows/blob/main/src/Shader.js
- Clutter.KeyframeTransition: https://mutter.gnome.org/clutter/class.KeyframeTransition.html
- Frame clocks per monitor: https://blogs.gnome.org/shell-dev/2020/07/02/splitting-up-the-frame-clock/
- Mutter's frame clock and pick stack, 50.0 and 51.0: https://github.com/GNOME/mutter/blob/51.0/clutter/clutter/clutter-frame-clock.c, https://github.com/GNOME/mutter/blob/51.0/clutter/clutter/clutter-pick-stack.c
- Meshes from an actor, 50.0, 50.1 and 51.0 (`clutter/clutter/clutter-paint-node.c`, `clutter-actor.c`, `clutter-paint-context.c`, `clutter-actor-box.c`; `cogl/cogl/cogl-primitive.h` and `.c`, `cogl-attribute.h` and `.c`, `cogl-attribute-buffer.h` and `.c`, `cogl-buffer.h` and `.c`, `cogl-pipeline.h`, `cogl-pipeline-layer-state.h`, `cogl-types.h`): https://github.com/GNOME/mutter/tree/50.1/cogl/cogl and https://github.com/GNOME/mutter/tree/51.0/clutter/clutter
- "Screensavers" extension review: https://extensions.gnome.org/review/76192
- Mutter at 50.0 and 51.0 (`src/meta/meta-backend.h`, `cogl/cogl/meson.build`, `cogl/cogl/cogl-offscreen.h`, `cogl-texture-2d.h`, `cogl-framebuffer.h`, `cogl/cogl/driver/gl/cogl-pipeline-fragend-glsl.c`, `clutter/clutter/clutter-offscreen-effect.h` and `.c`, `clutter-shader-effect.c`, `clutter-texture-content.h`): https://github.com/GNOME/mutter/tree/50.0 and https://github.com/GNOME/mutter/tree/51.0
- GNOME Shell at 50.0 and 51.0 (`js/ui/main.js`, `js/ui/scripting.js`, `src/shell-screenshot.h`; `js/ui/dash.js` and `src/shell-glsl-effect.c` at 50.0 only): https://github.com/GNOME/gnome-shell/tree/50.0 and https://github.com/GNOME/gnome-shell/tree/51.0
- Mutter's stage signals and views at 50.0 and 51.0 (`clutter/clutter/clutter-stage.c`, `after-paint`; `clutter-stage-view.h`, `get_layout`, `get_refresh_rate`), and the devkit (`mdk/mdk-stream.c`, `mdk-monitor.c`): same links as Mutter above
- "Always On Display" extension review: https://extensions.gnome.org/review/73887
