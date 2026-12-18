// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Clock's arithmetic: what the digits say, where the face drifts, what size it is
// and what colour. No Shell imports, so the unit tests cover it.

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
 * @param {number} width - monitor width, logical pixels
 * @param {number} height - monitor height
 * @returns {number} the face's font size in pixels (15 % of the width, 26 % of the height,
 *   whichever is smaller, as in the prototype)
 */
export function faceFont(width, height) {
    return Math.round(Math.min(0.15 * width, 0.26 * height));
}

/**
 * @param {number} width - monitor width
 * @param {number} height - monitor height
 * @param {number} faceWidth - the face's width
 * @param {number} faceHeight - the face's height
 * @returns {object} {ax, ay}: how far the face may move each way from the centre
 */
export function driftRange(width, height, faceWidth, faceHeight) {
    return {
        ax: Math.max(0, (width * (1 - 2 * MARGIN) - faceWidth) / 2),
        ay: Math.max(0, (height * (1 - 2 * MARGIN) - faceHeight) / 2),
    };
}

/**
 * @param {number} t - seconds of motion
 * @param {number} ax - range each way, x
 * @param {number} ay - range each way, y
 * @returns {object} {x, y}: offset from the centre
 */
export function drift(t, ax, ay) {
    const swing = period => {
        const u = (((t / period) % 2) + 2) % 2; // 0 to 2: out and back
        return ease(u < 1 ? u : 2 - u);
    };
    return {x: -ax + 2 * ax * swing(X_PERIOD), y: -ay + 2 * ay * swing(Y_PERIOD)};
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
