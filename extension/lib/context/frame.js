// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.frame(fn, {fps}): calls fn(dt, time) again and again, with time from ctx.time() and
// dt the seconds since this copy's last call. With fps, at most that many times a second
// (the Aurora and the Rain draw 30 times a second); fps may be a function, asked on every
// step (the Clock goes to 60 during a slide). Without it, on every refresh of the fastest
// monitor. Returns a function that stops it early.
//
// Everything steps together: every module's copy on every monitor, one after the other,
// bottom layer first, at the start of the frame the beat asks for (beat.js). Each rate
// steps when its time has come. Each monitor then shows the step at its own next refresh.
// That has two reasons:
// - The parts of a spanning picture show the same moment. When each copy took its own
//   steps, two halves were always a little apart, and the seam showed it (owner,
//   2026-12-19). What is left is up to one refresh: monitors refresh at their own moments.
// - Each monitor draws once a step. A drop or a digit near a seam reaches into the next
//   monitor's area, so moving it makes Shell draw that monitor again. When copies stepped
//   at different moments, two 4K screens drew up to 62 times a second instead of 30, with
//   hitches of 80 to 126 ms (measured 2026-12-21).

import {Beat} from './beat.js';

// Steps don't come exactly on time; this much slack keeps a 60 Hz display at 30 calls a
// second instead of dropping to 20.
const SLACK = 0.004;

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    // The steps live on the timebase, which every copy of every module shares: when each
    // rate last stepped, who steps (bottom layer first), and the beat while anyone does.
    const steps = kit.timebase.steps ??= {times: new Map(), members: new Set(), due: new Map(), beat: null};

    ctx.frame = (fn, {fps = 0} = {}) => {
        if (!kit.alive)
            return () => {};
        const rate = typeof fps === 'function' ? fps : () => fps;
        const member = {
            rate,
            last: null, // the time it last drew
            run(time) {
                if (!kit.alive || (this.last !== null && time <= this.last))
                    return;
                const dt = this.last === null ? 0 : Math.min(time - this.last, 0.25);
                this.last = time;
                try {
                    fn(dt, time);
                } catch (e) {
                    console.error(`Electric Dreams: "${kit.moduleId}" failed to draw: ${e}\n${e.stack}`);
                }
            },
        };
        steps.members.add(member);
        if (!steps.beat) {
            const {timebase} = kit;
            steps.beat = new Beat(kit.host, {
                rate: () => fastest(steps),
                step: () => stepAll(steps, timebase.time()),
            });
            steps.beat.start();
        }

        const handle = kit.hold(() => {
            steps.members.delete(member);
            if (!steps.members.size) {
                steps.beat.stop();
                steps.beat = null;
            }
        });
        return () => kit.release(handle);
    };
}

// The steps a second the beat should keep: the fastest member's, or every refresh if any
// member wants that.
function fastest(steps) {
    let most = 0;
    for (const member of steps.members) {
        const perSecond = member.rate();
        if (!(perSecond > 0))
            return Infinity;
        most = Math.max(most, perSecond);
    }
    return most;
}

// One step: every member whose time has come, each rate asked once.
function stepAll(steps, now) {
    const {due} = steps;
    due.clear();
    for (const member of [...steps.members]) {
        const perSecond = member.rate();
        if (!(perSecond > 0)) {
            member.run(now);
            continue;
        }
        if (!due.has(perSecond)) {
            const before = steps.times.get(perSecond);
            const step = before === undefined || now - before >= 1 / perSecond - SLACK;
            due.set(perSecond, step);
            if (step)
                steps.times.set(perSecond, now);
        }
        if (due.get(perSecond))
            member.run(now);
    }
}
