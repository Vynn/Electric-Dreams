// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.frame(fn, {fps}): calls fn(dt, time) on this monitor's frames, with dt the seconds
// since the last call and time from ctx.time(). With fps, at most that many times a
// second (the Aurora redraws 30 times a second). Returns a function that stops it early.

// Frames don't arrive exactly on time; this much slack keeps a 60 Hz display at 30
// calls a second instead of dropping to 20.
const SLACK = 0.004;

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    ctx.frame = (fn, {fps = 0} = {}) => {
        if (!kit.alive)
            return () => {};
        const gap = fps > 0 ? 1 / fps - SLACK : 0;
        let last = null;
        const stop = kit.host.frames(kit.surface.actor, () => {
            if (!kit.alive)
                return;
            const now = kit.timebase.time();
            if (last !== null && now - last < gap)
                return;
            const dt = last === null ? 0 : Math.min(now - last, 0.25);
            last = now;
            fn(dt, now);
        });
        const handle = kit.hold(stop);
        return () => kit.release(handle);
    };
}
