// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Clock's arithmetic: what the digits say, where the face drifts, what size it is,
// how its parts move and what colour. No Shell imports, so the unit tests cover it.

// Share of each edge the drifting face keeps clear of.
export const MARGIN = 0.06;

// The drift: x and y each swing side to side on their own period (seconds), co-prime so
// the path doesn't repeat for a long time. From the prototype.
const X_PERIOD = 97;
const Y_PERIOD = 71;

const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);

/**
 * @param {number} hour - 0 to 23
 * @param {number} minute - 0 to 59
 * @param {boolean} twelve - 12-hour clock
 * @returns {object} {hours, minutes, pm}: the hours unpadded on a 12-hour clock
 */
export function timeText(hour, minute, twelve) {
    const minutes = String(minute).padStart(2, '0');
    if (!twelve)
        return {hours: String(hour).padStart(2, '0'), minutes, pm: false};
    return {hours: String(hour % 12 || 12), minutes, pm: hour >= 12};
}

/**
 * @param {number} width - the area's width, logical pixels: the monitor, or when
 *   spanning the largest area the monitors fully cover
 * @param {number} height - the area's height
 * @returns {number} the face's font size in pixels (15 % of the width, 26 % of the height,
 *   whichever is smaller, as in the prototype)
 */
export function faceFont(width, height) {
    return Math.round(Math.min(0.15 * width, 0.26 * height));
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * One axis of the drift: 0 to 1 and back, easing at each end.
 *
 * @param {number} t - seconds of motion
 * @param {number} period - seconds each way
 * @returns {number} 0 to 1
 */
export function swing(t, period) {
    const u = (((t / period) % 2) + 2) % 2; // 0 to 2: out and back
    return ease(u < 1 ? u : 2 - u);
}

/**
 * The inverse of swing() on its way out: when it reaches f.
 *
 * @param {number} f - 0 to 1
 * @param {number} period - seconds each way
 * @returns {number} seconds
 */
export function swingTime(f, period) {
    return (Math.acos(1 - 2 * clamp(f, 0, 1)) / Math.PI) * period;
}

/**
 * How the face drifts in an area (design/spanning.html, 2026-12-18). Worked out once for
 * a layout and kept, so the path never jumps; every monitor's copy uses the same one.
 *
 * - Range: the area less a margin, less the face's box, each way from the centre.
 * - Speed: side to side, the same as on one 16:9 monitor as tall as the area, so a wide
 *   area takes longer to cross instead of moving faster. Up and down, as before.
 * - Start: the face's centre starts at startAt (the primary monitor's centre), or as
 *   close as the range allows, on its way out.
 *
 * @param {object} area - {x, y, width, height}: where the face drifts
 * @param {number} faceWidth - the face's box: as wide as it can get
 * @param {number} faceHeight - the face's box height
 * @param {object} startAt - {x, y}: where its centre starts
 * @returns {object} the plan, for faceAt()
 */
export function driftPlan(area, faceWidth, faceHeight, startAt) {
    const ax = Math.max(0, (area.width * (1 - 2 * MARGIN) - faceWidth) / 2);
    const ay = Math.max(0, (area.height * (1 - 2 * MARGIN) - faceHeight) / 2);
    const refWidth = Math.min(area.width, area.height * 16 / 9);
    const axRef = Math.max(0, (refWidth * (1 - 2 * MARGIN) - faceWidth) / 2);
    const px = axRef > 0 ? X_PERIOD * Math.max(1, ax / axRef) : X_PERIOD;
    const py = Y_PERIOD;
    const cx = area.x + area.width / 2;
    const cy = area.y + area.height / 2;
    const tx = ax ? swingTime((clamp(startAt.x - cx, -ax, ax) + ax) / (2 * ax), px) : 0;
    const ty = ay ? swingTime((clamp(startAt.y - cy, -ay, ay) + ay) / (2 * ay), py) : 0;
    return Object.freeze({cx, cy, ax, ay, px, py, tx, ty, width: faceWidth, height: faceHeight});
}

/**
 * Where the face's box is at a time: its top left corner, in whole pixels of the area's
 * coordinates. Whole pixels, so the face moves as one piece: its text and its shapes
 * step together, and every monitor's copy lands on the same pixel.
 *
 * @param {object} plan - from driftPlan()
 * @param {number} t - seconds of motion
 * @returns {object} {x, y}
 */
export function faceAt(plan, t) {
    const x = plan.cx - plan.ax + 2 * plan.ax * swing(t + plan.tx, plan.px) - plan.width / 2;
    const y = plan.cy - plan.ay + 2 * plan.ay * swing(t + plan.ty, plan.py) - plan.height / 2;
    return {x: Math.round(x), y: Math.round(y)};
}

// A changed digit slides up and fades in while the old one slides up and out; with
// reduced motion, a slower fade and no slide. Ease-out quart, as Clutter's.
export const SLIDE_MS = 700;
const easeOutQuart = p => 1 - (1 - p) ** 4;

/**
 * A digit change at some time after it began. Worked out from the clock on the wall, so
 * every monitor's copy is at the same point of it at the same moment.
 *
 * @param {number} ms - since the change, which is the start of the minute
 * @param {number} em - the face's font size, pixels
 * @param {boolean} reduced - reduced motion
 * @returns {object} {done, inOpacity, inY, outOpacity, outY}: opacities 0 to 255,
 *   offsets in whole pixels, so the digits step with the rest of the face
 */
export function slideAt(ms, em, reduced) {
    const duration = reduced ? SLIDE_MS * 2 : SLIDE_MS;
    const p = clamp(ms / duration, 0, 1);
    const e = easeOutQuart(p);
    const shift = reduced ? 0 : 0.6 * em;
    return {
        done: p >= 1,
        inOpacity: Math.round(255 * e),
        inY: Math.round(shift * (1 - e)),
        outOpacity: Math.round(255 * (1 - e)),
        outY: Math.round(-shift * e),
    };
}

// The colon breathes between 35 % and 85 %, two seconds each way, as in the prototype.
export const COLON_DIM = 89;
export const COLON_BRIGHT = 217;
const COLON_SECONDS = 2;

/**
 * @param {number} t - seconds of motion (already slowed for reduced motion)
 * @returns {number} the colon's opacity, 0 to 255
 */
export function colonOpacity(t) {
    return Math.round(COLON_DIM + (COLON_BRIGHT - COLON_DIM) * swing(t, COLON_SECONDS));
}

/**
 * @param {number[]} rgb - [r, g, b], 0 to 1
 * @returns {number} the hue in degrees, 0 for greys
 */
export function hueOf([r, g, b]) {
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (!d)
        return 0;
    let h;
    if (max === r)
        h = ((g - b) / d) % 6;
    else if (max === g)
        h = (b - r) / d + 2;
    else
        h = (r - g) / d + 4;
    return (h * 60 + 360) % 360;
}

/**
 * @param {number} h - hue, degrees
 * @param {number} s - saturation, 0 to 100
 * @param {number} l - lightness, 0 to 100
 * @returns {number[]} [r, g, b], 0 to 1
 */
export function hsl(h, s, l) {
    s /= 100;
    l /= 100;
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map(n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))));
}

const css = (rgb, alpha) => {
    const [r, g, b] = rgb.map(v => Math.round(v * 255));
    return alpha === undefined ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

/**
 * The Clock's colours, tinted by the background (chosen in the design study): text
 * hsl(hue 35% 90%), the minute line's track hsl(hue 30% 90% / 0.12), as designed.
 *
 * @param {number} hue - degrees
 * @returns {object} {ink, track}: CSS colours for St
 */
export function inks(hue) {
    return {ink: css(hsl(hue, 35, 90)), track: css(hsl(hue, 30, 90), 0.12)};
}
