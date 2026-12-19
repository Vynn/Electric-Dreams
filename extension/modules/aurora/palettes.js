// SPDX-License-Identifier: GPL-3.0-or-later
//
// Aurora's colour themes, from the browser prototype, and how the colours move between
// them. No Shell imports, so the unit tests cover it.
//
// Chosen in the design study (2026-12-18): the colours blend from one theme to the next
// all the time, slowly and at a constant pace, never holding on one; or one theme stays
// fixed (a setting once there are preferences, milestone 8).

export const THEMES = Object.freeze([
    {name: 'Boreal', base: '#02060c', glow: '#06231f', colors: ['#00e0a4', '#1b7cff', '#7a3cff', '#00b3ff', '#2affd5']},
    {name: 'Tide', base: '#020812', glow: '#071a2b', colors: ['#2dd4bf', '#0ea5e9', '#4f5bea', '#22d3ee', '#93c5fd']},
    {name: 'Ember', base: '#0a0405', glow: '#2a0b08', colors: ['#ff4d2e', '#ff9a3c', '#c2185b', '#ff2d6f', '#ffcc66']},
    {name: 'Bloom', base: '#08040e', glow: '#1f0a24', colors: ['#f472b6', '#c084fc', '#fb7185', '#818cf8', '#fda4af']},
]);

// Seconds for one theme to blend fully into the next; doubled with reduced motion.
export const THEME_SECONDS = 180;

/**
 * @param {string} hex - '#rrggbb'
 * @returns {number[]} [r, g, b], 0 to 1
 */
export function hexToRgb(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * @param {number} index - a theme index (wraps round)
 * @returns {object} {base, glow, c}: [r, g, b] colours, c holding the five blob colours
 */
export function themeColors(index) {
    const n = THEMES.length;
    const theme = THEMES[((index % n) + n) % n];
    return {base: hexToRgb(theme.base), glow: hexToRgb(theme.glow), c: theme.colors.map(hexToRgb)};
}

/**
 * The colours at a point in the loop of themes: 2.25 is a quarter of the way from
 * theme 2 to theme 3.
 *
 * @param {number} position - place in the loop
 * @returns {object} {base, glow, c}
 */
export function colorsAt(position) {
    const n = THEMES.length;
    const p = ((position % n) + n) % n;
    const i = Math.floor(p);
    const a = themeColors(i);
    const b = themeColors(i + 1);
    const t = p - i;
    return {base: mix(a.base, b.base, t), glow: mix(a.glow, b.glow, t), c: a.c.map((v, k) => mix(v, b.c[k], t))};
}

/**
 * @param {object} params
 * @param {number} params.t - seconds since the saver started
 * @param {number} params.start - the theme it started on
 * @param {?number} params.fixed - a theme index to hold, or null to keep blending
 * @param {boolean} params.reduced - reduced motion: half the pace
 * @returns {object} {base, glow, c}
 */
export function paletteAt({t, start, fixed, reduced}) {
    if (fixed !== null && fixed !== undefined)
        return themeColors(fixed);
    return colorsAt(start + t / (THEME_SECONDS * (reduced ? 2 : 1)));
}
