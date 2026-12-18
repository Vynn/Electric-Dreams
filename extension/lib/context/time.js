// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.time(): seconds since the saver started, the same on every monitor.
// ctx.random(): numbers from 0 to 1, in the same sequence for this module on every
//   monitor, so each monitor's copy makes the same choices.
// ctx.motion: {reduced, speed}. With reduced motion (GNOME's setting, or animations
//   turned off), speed is below 1: modules move slower and fade longer, never stop.
// ctx.reducedMotion: the same as ctx.motion.reduced.

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    let random = null;

    ctx.time = () => kit.timebase.time();
    ctx.random = () => {
        random ??= kit.timebase.rng(kit.moduleId);
        return random();
    };
    ctx.motion = Object.freeze({
        reduced: !!kit.motion?.reduced,
        speed: kit.motion?.speed ?? 1,
    });
    ctx.reducedMotion = ctx.motion.reduced;
}
