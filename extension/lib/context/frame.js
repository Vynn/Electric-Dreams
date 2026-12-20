// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.frame(fn, {fps}): calls fn(dt, time) on this monitor's frames, with time from
// ctx.time() and dt the seconds since this copy's last call. With fps, at most that many
// times a second (the Aurora redraws 30 times a second); fps may be a function, asked
// on every frame (the Clock goes to 60 during a slide). Returns a function that stops it
// early.
//
// A module's copies on several monitors share one clock (surface.shared), so the parts
// of a spanning picture show the same moment. Each monitor has its own frames, at its
// own moments. Whichever copy's frame comes first once a step has passed sets the time,
// and every copy draws that time on its next frame. Before, each copy took its own time
// and its own steps, so two halves were always a little apart, up to two frames, and
// the seam showed it (owner, 2026-12-19). What is left is up to one refresh while the
// other monitor catches up: monitors refresh at their own moments.

// Frames don't arrive exactly on time; this much slack keeps a 60 Hz display at 30
// calls a second instead of dropping to 20.
const SLACK = 0.004;

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    // Copies make their frame callbacks in the same order, so the n-th of one copy
    // shares a clock with the n-th of the others.
    let count = 0;

    ctx.frame = (fn, {fps = 0} = {}) => {
        if (!kit.alive)
            return () => {};
        const rate = typeof fps === 'function' ? fps : () => fps;
        const shared = kit.surface.shared ?? {};
        const clock = shared[`frame ${count++}`] ??= {time: null};
        let last = null; // the time this copy last drew
        const stop = kit.host.frames(kit.surface.actor, () => {
            if (!kit.alive)
                return;
            const now = kit.timebase.time();
            const perSecond = rate();
            const gap = perSecond > 0 ? 1 / perSecond - SLACK : 0;
            if (clock.time === null || now - clock.time >= gap)
                clock.time = now;
            if (clock.time === last)
                return;
            const dt = last === null ? 0 : Math.min(clock.time - last, 0.25);
            last = clock.time;
            fn(dt, clock.time);
        });
        const handle = kit.hold(stop);
        return () => kit.release(handle);
    };
}
