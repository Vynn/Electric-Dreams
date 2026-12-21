// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Rain's light through the day (decision 10): a well-moonlit night, dawn, an overcast
// day and dusk, each blending into the next. The colours are the design study's
// (design/rain.html, 2026-12-19), and so are the times when the sun rises at 6:45 and
// sets at 18:45. No Shell imports, so the unit tests cover it.

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

// The sky low and high, leaves in shade and in light, the lawn, light caught on wet
// leaves, the fog, and how much the moon glows.
const light = (sky, skyHi, leaf, leafHi, lawn, glint, fog, moon) => Object.freeze({
    sky: rgb(sky), skyHi: rgb(skyHi), leaf: rgb(leaf), leafHi: rgb(leafHi),
    lawn: rgb(lawn), glint: rgb(glint), fog: rgb(fog), moon,
});
export const LIGHTS = Object.freeze({
    night: light('#3a5266', '#1f2f40', '#0e2420', '#2a4d45', '#16352c', '#c4d8e6', '#2c3f4e', 1),
    dawn: light('#dcb49c', '#7d84a3', '#1a3324', '#3d613f', '#29492e', '#ffd8ae', '#a89a96', 0.2),
    day: light('#d5ddd9', '#b6c4c2', '#244a2a', '#5e8e47', '#4b7b37', '#f4f7ec', '#bfcbc5', 0),
    dusk: light('#c98f72', '#4d4a6c', '#16291f', '#375841', '#21392a', '#ffc189', '#877b84', 0.15),
});

// Hours from the night to sunrise, and from sunrise or sunset to the next light.
const BEFORE_DAWN = 1.25;
const AROUND = 1.5;

const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);

/**
 * @param {number} hour - of the day, 0 to 24
 * @param {object} sun - as ctx.sun() gives it: at least 3 and at most 21 hours apart
 * @param {number} sun.sunrise - in hours from midnight
 * @param {number} sun.sunset - the same
 * @returns {object} the light, as in LIGHTS
 */
export function lightAt(hour, {sunrise, sunset}) {
    const {night, dawn, day, dusk} = LIGHTS;
    const keys = [
        [sunrise - BEFORE_DAWN, night], [sunrise, dawn], [sunrise + AROUND, day],
        [sunset - AROUND, day], [sunset, dusk], [sunset + AROUND, night],
    ];
    // After a late sunset, dusk runs on past midnight.
    const h = hour < keys[0][0] ? hour + 24 : hour;
    const next = keys.findIndex(([at]) => h < at);
    if (next < 1)
        return night;
    const [from, a] = keys[next - 1], [to, b] = keys[next];
    if (a === b)
        return a;
    const f = ease((h - from) / (to - from));
    const mix = (x, y) => x + (y - x) * f;
    return Object.fromEntries(Object.keys(a).map(key =>
        [key, Array.isArray(a[key]) ? a[key].map((v, i) => mix(v, b[key][i])) : mix(a[key], b[key])]));
}
