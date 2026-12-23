// SPDX-License-Identifier: GPL-3.0-or-later
//
// The beat (extension/lib/context/beat.js): steps lined up with the fastest monitor's
// refreshes, a fixed beat without them, and nothing left once stopped.

import {test, ok, equal} from './harness.js';
import {FakeHost} from './fake-host.js';

import {Beat} from '../../extension/lib/context/beat.js';

// A beat on the host, recording the time of each step.
function beatOn(host, {rate = () => 30, step = () => {}} = {}) {
    const steps = [];
    const beat = new Beat(host, {
        rate,
        step: () => {
            steps.push(host.ms);
            step();
        },
    });
    beat.start();
    return {beat, steps};
}

// The gaps between the frames a monitor showed from `from` ms, in whole refreshes.
function gaps(host, key, hz, from = 0, to = Infinity) {
    const times = host.shown.filter(s => s.key === key && s.ms >= from && s.ms < to).map(s => s.ms);
    return times.slice(1).map((t, i) => Math.round((t - times[i]) * hz / 1000));
}

const all = (list, n) => list.length > 0 && list.every(x => x === n);

test('beat: at 120 Hz, 30 steps a second, each shown exactly 4 refreshes after the last', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120, phase: 3}]);
    const {beat, steps} = beatOn(host);
    host.advance(1000);
    const before = steps.length;
    host.advance(3000);
    ok(Math.abs(steps.length - before - 90) <= 1, `about 90 steps in 3 s, got ${steps.length - before}`);
    ok(all(gaps(host, 'a', 120, 100), 4), `gaps ${gaps(host, 'a', 120, 100)}`);
    ok(host.live.timers <= 1, 'one timer at a time');
    beat.stop();
});

// An update asked for while one is coming joins it (Mutter's laters), so a monitor that
// hasn't drawn the step yet takes the update that draws nothing in its step's update.
test('beat: at most one update that draws nothing for each step and monitor', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120}, {key: 'b', hz: 120, phase: 3}]);
    const {beat, steps} = beatOn(host);
    host.advance(1000);
    const [updates, count] = [host.updates, steps.length];
    host.advance(1000);
    const each = (host.updates - updates) / (steps.length - count);
    ok(each >= 2 && each <= 4, `updates a step on two monitors: ${each}`);
    beat.stop();
});

test('beat: timers that fire up to 1 ms late still give even steps', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120, phase: 5}]);
    const late = [0, 0.8, 0.3, 1, 0.5, 0.9, 0.1, 0.6];
    let n = 0;
    host.lateness = () => late[n++ % late.length];
    const {beat} = beatOn(host);
    host.advance(3000);
    ok(all(gaps(host, 'a', 120, 100), 4), `gaps ${gaps(host, 'a', 120, 100)}`);
    beat.stop();
});

// The Rain in the owner's session: its step's update ran longer than a refresh, so Mutter
// put the update asked for after it a refresh later, and counting from that one gave 5.
test('beat: a step whose update takes longer than a refresh still shows 4 refreshes apart', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120, phase: 3, est: 12}]);
    host.stepCost = 9;
    const {beat, steps} = beatOn(host);
    host.advance(1000);
    const before = steps.length;
    host.advance(3000);
    ok(Math.abs(steps.length - before - 90) <= 1, `about 90 steps in 3 s, got ${steps.length - before}`);
    ok(all(gaps(host, 'a', 120, 100), 4), `gaps ${gaps(host, 'a', 120, 100)}`);
    beat.stop();
});

// Without a refresh signal (a headless Shell), or with an estimate over 1.875 refreshes,
// Mutter runs the update asked for after a long step at once; its time says nothing, and
// counting from it drifts. With no refresh signal there are no refreshes to count gaps in.
test('beat: when Mutter runs the update after a step at once, still exactly 30 steps a second', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120, phase: 3, vsync: false}]);
    host.stepCost = 9;
    const {beat, steps} = beatOn(host);
    host.advance(1000);
    const before = steps.length;
    host.advance(3000);
    ok(Math.abs(steps.length - before - 90) <= 1, `about 90 steps in 3 s, got ${steps.length - before}`);
    const apart = steps.slice(-60).map((t, i, a) => i ? t - a[i - 1] : 100 / 3);
    ok(apart.every(ms => Math.abs(ms - 100 / 3) < 1), `steps ${apart.map(ms => ms.toFixed(1))} ms apart`);
    beat.stop();
});

test('beat: after a step that stalls Shell, no burst of steps to catch up', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120, phase: 3}]);
    let n = 0;
    const {beat, steps} = beatOn(host, {
        step: () => {
            host.stepCost = ++n === 40 ? 300 : 0;
        },
    });
    host.advance(3000);
    const stall = steps[39];
    const after = steps.filter(t => t > stall && t <= stall + 300 + 1000).length;
    ok(Math.abs(after - 30) <= 1, `about 30 steps in the second after the stall, got ${after}`);
    ok(all(gaps(host, 'a', 120, stall + 400), 4), `gaps ${gaps(host, 'a', 120, stall + 400)}`);
    beat.stop();
});

test('beat: follows the fastest rate wanted, as it changes', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120}]);
    let fps = 30;
    const {beat} = beatOn(host, {rate: () => fps});
    host.advance(1000);
    fps = 60;
    host.advance(1000);
    fps = 30;
    host.advance(1000);
    ok(all(gaps(host, 'a', 120, 1100, 1990), 2), `every 2 refreshes at 60: ${gaps(host, 'a', 120, 1100, 1990)}`);
    ok(all(gaps(host, 'a', 120, 2100), 4), `back to 4: ${gaps(host, 'a', 120, 2100)}`);
    beat.stop();
});

test('beat: steps on every refresh when a rate asks for that', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 60}]);
    const {beat, steps} = beatOn(host, {rate: () => Infinity});
    host.advance(1000);
    const before = steps.length;
    host.advance(1000);
    equal(steps.length - before, 60);
    ok(all(gaps(host, 'a', 60, 100), 1), `gaps ${gaps(host, 'a', 60, 100)}`);
    beat.stop();
});

// A monitor that isn't the lead shows each step at its own next refresh. When that refresh
// falls right where a step finishes drawing, it can tip either way (as with timelines);
// here it doesn't.
test('beat: leads on the fastest monitor; a 60 Hz one shows every step 2 refreshes apart', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'slow', hz: 60, phase: 12}, {key: 'fast', hz: 120, phase: 1}]);
    const {beat} = beatOn(host);
    host.advance(2000);
    ok(all(gaps(host, 'fast', 120, 200), 4), `fast: ${gaps(host, 'fast', 120, 200)}`);
    ok(all(gaps(host, 'slow', 60, 200), 2), `slow: ${gaps(host, 'slow', 60, 200)}`);
    beat.stop();
});

test('beat: with no updates seen, keeps a fixed beat of 30 a second', () => {
    const host = new FakeHost();
    host.reportUpdates = false;
    const {beat, steps} = beatOn(host);
    host.advance(10000);
    ok(steps.length >= 299 && steps.length <= 301, `about 300 steps in 10 s, got ${steps.length}`);
    const between = steps.slice(1).map((t, i) => t - steps[i]);
    ok(between.every(d => d >= 33 && d <= 34.5), `even: ${Math.min(...between)} to ${Math.max(...between)} ms`);
    beat.stop();
});

test('beat: when the lead monitor goes, another leads and steps stay even', () => {
    const host = new FakeHost();
    host.setMonitors([{key: 'a', hz: 120, phase: 2}, {key: 'b', hz: 120, phase: 6}]);
    const {beat} = beatOn(host);
    host.advance(1000);
    host.setMonitors([{key: 'b', hz: 120, phase: 6}]);
    host.advance(3000);
    ok(all(gaps(host, 'b', 120, 2500), 4), `b: ${gaps(host, 'b', 120, 2500)}`);
    beat.stop();
});

test('beat: stopping at any point leaves nothing running', () => {
    for (const ms of [0, 1, 2, 5, 8, 9, 20, 33, 34, 40, 100, 1000]) {
        const host = new FakeHost();
        host.setMonitors([{key: 'a', hz: 120}]);
        const {beat, steps} = beatOn(host);
        host.advance(ms);
        beat.stop();
        const count = steps.length;
        equal(host.live.timers, 0, `timers after stopping at ${ms} ms`);
        equal(host.live.frames, 0, `frame requests and watchers after stopping at ${ms} ms`);
        host.advance(1000);
        equal(steps.length, count, `no steps after stopping at ${ms} ms`);
    }
});

test('beat: a step that throws doesn\'t stop it; a step that stops it is the last', () => {
    const host = new FakeHost();
    let calls = 0;
    const {beat} = beatOn(host, {
        step: () => {
            calls++;
            throw new Error('expected in this test');
        },
    });
    host.advance(1000);
    ok(calls >= 29, `it goes on, got ${calls}`);
    beat.stop();

    let last = 0;
    const box = {};
    box.beat = beatOn(host, {
        step: () => {
            if (++last === 3)
                box.beat.beat.stop();
        },
    });
    host.advance(1000);
    equal(last, 3);
    equal(host.live.timers, 0);
    equal(host.live.frames, 0);
});
