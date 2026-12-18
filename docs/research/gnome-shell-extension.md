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
- "Screensavers" extension review: https://extensions.gnome.org/review/76192
- "Always On Display" extension review: https://extensions.gnome.org/review/73887
