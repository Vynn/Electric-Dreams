// SPDX-License-Identifier: GPL-3.0-or-later
//
// How the Rain looks and behaves: the owner's settings (2026-12-21), by the same names as
// the Tuning section of the design study (design/rain.html). A unit test checks that the
// study's defaults are the same. Lengths are in units: the primary monitor is 800 high.

export const SETTINGS = Object.freeze({
    // Rain
    rain: 20,          // rain, spatters a second
    gusts: 0.5,        // gusts (rain and runners drift)
    drops: 375,        // drops a monitor, at most
    size: 0.5,         // drop size
    widest: 1.4,       // widest drop (× a new runner)
    spread: 1,         // spread on landing
    // Heavy drops and smudges
    slips: 6,          // slips a minute, a heavy drop
    slipLen: 0.5,      // slip length (× its width)
    smudge: 0.5,       // smudge strength
    smudgeFog: 11,     // smudges fog over in, seconds
    // Running
    runMass: 40,       // water to run
    runners: 3,        // running at once, a monitor
    knock: 0.65,       // knocked loose by rain
    crit: 2.6,         // critical size (× water to run)
    slowCross: 50,     // slowest, seconds down a screen
    critCross: 3.5,    // critical, seconds down a screen
    veer: 0.9,         // veer on meeting a drop
    beads: 1.45,       // beads left behind
    // Trails
    trailWidth: 0.85,  // width (of the drop)
    fogReturn: 30,     // fog returns in, seconds
    trailSoft: 0.75,   // edge softness
    trailTaper: 0.3,   // older end, as wide as
    // Fog
    fog: 0.56,         // density
    fogUneven: 0.9,    // unevenness
    fogLow: 0.9,       // more low on the glass
    fogGrain: 0.03,    // grain
    fogDrops: 0,       // over the drops
    // Drops
    lens: 0.65,        // lens width
    lensLight: 1.08,   // lens brightness
    rim: 0.35,         // rim darkness
    edge: 0.08,        // edge softness
    // Fine droplets
    mist: 0.25,        // how many
    mistSize: 1.5,     // largest radius, px
    // Garden
    blur: 1.1,         // out of focus
    glints: 0.9,       // light on wet leaves
    level: 0.62,       // brightness
});

// The shader's part of them, by uniform.
export const SHADER_SETTINGS = Object.freeze({
    u_blur: 'blur',
    u_glints: 'glints',
    u_fog_uneven: 'fogUneven',
    u_fog_low: 'fogLow',
    u_fog_grain: 'fogGrain',
    u_fog_drops: 'fogDrops',
    u_lens: 'lens',
    u_lens_light: 'lensLight',
    u_rim: 'rim',
    u_edge: 'edge',
    u_mist: 'mist',
    u_mist_size: 'mistSize',
    u_fog: 'fog',
    u_level: 'level',
});
