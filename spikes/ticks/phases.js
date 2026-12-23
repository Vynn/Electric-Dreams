// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: what keeps GNOME Shell busy while the saver shows, and whether the fix holds.
//
// First run (owner's session, 2026-12-22: two 4K screens at 120 Hz and a 60 Hz mirror):
// a running Clutter timeline made each 120 Hz monitor's frame clock go round about 45,000
// times a second on frames with nothing to draw. Timelines alone took 100% of a core; the
// Aurora 81% (11% stepped by a timer instead), the Rain 102% (43%). So the extension now
// steps on a beat (extension/lib/context/beat.js) and has no timelines.
//
// Second run (same day, the beat): the Aurora 11%, the Rain 39%. The Aurora's frames
// were 4 refreshes apart, the Rain's 4 or 5. Two fixes since: the beat counts a step's
// refreshes from the step, and the overlay has an empty reactive actor on top, so
// Clutter's pointer pick stops at it instead of working through every drop (a fifth of
// Shell's time in the Rain, from build/tmp/profile-shell.sh). Third run, with both: the
// Aurora 11%, the Rain 32%, frames 4 refreshes apart 92 to 99% of the time.
//
// This run checks the fix in the installed extension, with its own overlay, scene,
// modules and stepping:
//   nothing          your desktop as it is, no cover
//   cover            the saver's own overlay, plain black (modal grab, pointer hidden)
//   aurora           the Aurora and the Clock
//   rain             the Rain and the Clock, from dry glass
//   rain, profiled   the same, carrying on; build/tmp/profile-shell.sh 245 samples it
//
// What it measures, over each phase after a settling time:
// - Shell's CPU (all threads) and its main thread's, from /proc/self (in clock ticks of
//   1/100 s, Linux's USER_HZ on x86-64), its wake-ups (schedstat) and read and write
//   system calls (io): many of those for little work means a spinning main loop.
// - Per monitor (stage view): updates a second (after-update) and frames drawn
//   (after-paint), and the gaps between frames shown, in whole refreshes: whether motion
//   stays even on screen. GJS can't read when a frame was shown (extension/lib/host.js),
//   so after each frame drawn this asks for one update that draws nothing; Mutter starts
//   it a fixed time (its estimate) before the refresh after the one the frame is shown at
//   (clutter-frame-clock.c). The gaps between those updates (skipped-paint) are the gaps
//   between frames shown. The beat does the same once a step; these join it.
// - Steps a second and the time they take, by timing the extension's own frame requests.
// - Per monitor, how long from each step to the end of the update that drew it: on the
//   lead monitor, that update's length. Longer than a refresh, and Mutter puts the beat's
//   update after it a refresh later (clutter-frame-clock.c, calculate_next_update_time_us),
//   which before the fix put the Rain's steps 5 refreshes apart, not 4.
//
// Checked in Mutter 50.1 (clutter/clutter/clutter-stage.c): the stage's after-update,
// after-paint and skipped-paint signals. Only 50 was checked: this runs on the owner's
// machine only and is never shipped.
//
// Not shipped and not part of the tests. ext/extension.js runs it in your own session
// (install.sh). Taking it down leaves nothing behind.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Mtk from 'gi://Mtk';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'electric-dreams@vynn.github.io';

export const PHASES = [
    {name: 'nothing', settle: 10, measure: 35},
    {name: 'cover', cover: true, settle: 10, measure: 35},
    {name: 'aurora', cover: true, background: 'aurora', settle: 10, measure: 60},
    {name: 'rain', cover: true, background: 'rain', settle: 10, measure: 60},
    {name: 'rain, profiled', cover: true, background: 'rain', keep: true, settle: 10, measure: 30},
];

/** @returns {Promise<object>} what the run needs from the installed Electric Dreams */
export async function loadLib() {
    const extension = Main.extensionManager.lookup(UUID);
    if (!extension)
        throw new Error(`${UUID} isn't installed`);
    const load = path => import(`${extension.dir.get_uri()}/${path}`);
    const lib = {
        ...await load('lib/overlay.js'), ...await load('lib/inhibitor.js'), ...await load('lib/host.js'),
        ...await load('lib/registry.js'), ...await load('lib/scene.js'), ...await load('lib/timebase.js'),
        ...await load('modules/index.js'),
    };
    if (!lib.createHost().requestUpdate)
        throw new Error('the installed Electric Dreams still steps with timelines: run tools/install-dev.sh, then log out and in');
    return lib;
}

const decoder = new TextDecoder();
const read = path => decoder.decode(GLib.file_get_contents(path)[1]);
const field = (text, key) => Number(text.match(new RegExp(`^${key}:\\s*(\\d+)`, 'm'))[1]);
const now = () => GLib.get_monotonic_time();
const clock = () => GLib.DateTime.new_now_local().format('%H:%M:%S');

// Shell's own counters at one moment. Fields of stat from the state on (after "comm) "):
// utime is the 12th, stime the 13th.
function sample(tid) {
    const stat = text => text.slice(text.lastIndexOf(') ') + 2).split(' ');
    const all = stat(read('/proc/self/stat'));
    const main = stat(read(`/proc/self/task/${tid}/stat`));
    const io = read(`/proc/self/task/${tid}/io`);
    const status = read(`/proc/self/task/${tid}/status`);
    return {
        at: now(),
        all: Number(all[11]) + Number(all[12]),
        user: Number(main[11]),
        system: Number(main[12]),
        runs: Number(read(`/proc/self/task/${tid}/schedstat`).trim().split(' ')[2]),
        forced: field(status, 'nonvoluntary_ctxt_switches'),
        reads: field(io, 'syscr'),
        writes: field(io, 'syscw'),
    };
}

// Counts per monitor, and Shell's counters between begin() and end().
class Meters {
    constructor(host) {
        this._host = host; // the extension's own, for requestUpdate()
        this._tid = read('/proc/self/stat').split(' ')[0]; // the main thread's id is the pid
        this._views = new Map();
        this._measuring = false;
        this._probe = 0;
        this._cancelProbe = null;
        this.steps = 0;
        this.stepUs = 0;
        this.longestStepUs = 0;
        this._stepAt = 0; // when the last step started
        const on = (signal, fn) => global.stage.connect(signal, (_stage, view) => {
            if (this._measuring)
                fn(this._view(view));
        });
        this._ids = [
            on('after-update', v => {
                v.updates++;
                // The first update to end on this monitor after a step drew it.
                if (this._stepAt && v.stepSeen !== this._stepAt) {
                    v.stepSeen = this._stepAt;
                    v.stepUpdates.push(now() - this._stepAt);
                }
            }),
            on('after-paint', v => {
                v.paints++;
                v.drawn = true;
                // Once the update has ended: the frame is then on its way to the screen.
                this._probe ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, 0, () => {
                    this._probe = 0;
                    this._cancelProbe?.();
                    this._cancelProbe = this._host.requestUpdate();
                    return GLib.SOURCE_REMOVE;
                });
            }),
            on('skipped-paint', v => {
                if (!v.drawn)
                    return;
                v.drawn = false;
                const t = now();
                if (v.last) {
                    const gap = t - v.last;
                    v.longest = Math.max(v.longest, gap);
                    const refreshes = Math.max(1, Math.round(gap * v.rate / 1e6));
                    v.gaps.set(refreshes, (v.gaps.get(refreshes) ?? 0) + 1);
                }
                v.last = t;
                v.shown++;
            }),
        ];
    }

    _view(view) {
        let v = this._views.get(view);
        if (!v) {
            const r = new Mtk.Rectangle(); // get_layout() fills a rectangle passed in
            view.get_layout(r);
            v = {label: `${r.width}x${r.height}+${r.x}+${r.y}`, rate: view.get_refresh_rate()};
            this._views.set(view, v);
            this._zero(v);
        }
        return v;
    }

    _zero(v) {
        Object.assign(v, {
            updates: 0, paints: 0, shown: 0, drawn: false, last: 0, longest: 0, gaps: new Map(),
            stepUpdates: [], stepSeen: 0,
        });
    }

    // A step ran from t0 (µs) for us µs.
    stepped(t0, us) {
        this._stepAt = t0;
        this.stepUs += us;
        this.longestStepUs = Math.max(this.longestStepUs, us);
        this.steps++;
    }

    begin() {
        this._views.forEach(v => this._zero(v));
        this.steps = 0;
        this.stepUs = 0;
        this.longestStepUs = 0;
        this._stepAt = 0;
        this._start = sample(this._tid);
        this._measuring = true;
    }

    end() {
        this._measuring = false;
        const a = this._start, b = sample(this._tid);
        const s = (b.at - a.at) / 1e6;
        const rate = (x, y) => (y - x) / s;
        return {
            seconds: s,
            shell: rate(a.all, b.all), // clock ticks a second = % of a core
            user: rate(a.user, b.user),
            system: rate(a.system, b.system),
            runs: rate(a.runs, b.runs),
            forced: rate(a.forced, b.forced),
            reads: rate(a.reads, b.reads),
            writes: rate(a.writes, b.writes),
            steps: this.steps / s,
            stepMs: this.stepUs / 1000 / s,
            longestStepMs: this.longestStepUs / 1000,
            views: [...this._views.values()].map(v => ({
                label: v.label, rate: v.rate, updates: v.updates / s, paints: v.paints / s, shown: v.shown / s,
                longest: v.longest / 1000, gaps: new Map(v.gaps),
                stepUpdates: v.stepUpdates.map(us => us / 1000).sort((x, y) => x - y),
            })),
        };
    }

    destroy() {
        this._ids.forEach(id => global.stage.disconnect(id));
        if (this._probe)
            GLib.Source.remove(this._probe);
        this._cancelProbe?.();
        this._views.clear();
    }
}

const pct = x => `${x.toFixed(0)}%`;
const per = x => x.toFixed(x < 10 ? 1 : 0);

export class Run {
    /**
     * @param {object} params
     * @param {object} params.lib - from loadLib()
     * @param {Function} params.say - logs one line
     * @param {number} [params.scale] - multiplies every phase's times (shorter test runs)
     * @param {Function} [params.onDone] - after it's all taken down
     */
    constructor({lib, say, scale = 1, onDone}) {
        this._lib = lib;
        this._say = say;
        this._scale = scale;
        this._onDone = onDone;
        this._stopped = false;
        this._timer = 0;
        this._overlay = null;
        this._teardown = null;
        this._results = [];
    }

    start() {
        this._go().catch(e => {
            console.error(e);
            this.stop(`failed: ${e.message}`);
        });
    }

    async _go() {
        const {Inhibitor} = this._lib;
        this._meters = new Meters(this._lib.createHost());
        // Keeps GNOME from blanking, and pauses Electric Dreams' own idle watch (idle.js),
        // so the saver doesn't show during the run. profile-shell.sh waits for it.
        this._inhibitor = new Inhibitor();
        this._inhibitor.hold();
        const total = PHASES.reduce((a, p) => a + p.settle + p.measure, 0) * this._scale;
        this._say(`${clock()}: ${PHASES.length} phases, about ${Math.ceil(total / 60)} minutes`);
        this._say(`monitors: ${Main.layoutManager.monitors.map(m => `${m.width}x${m.height}+${m.x}+${m.y}`).join(', ')}; ` +
            `hardware accelerated: ${global.backend.is_rendering_hardware_accelerated()}`);

        for (const [i, phase] of PHASES.entries()) {
            if (phase.cover && !this._overlay)
                this._cover();
            if (!phase.keep) {
                this._teardown?.();
                this._teardown = this._begin(phase);
            }
            // One phase after the other, on purpose.
            // eslint-disable-next-line no-await-in-loop
            await this._sleep(phase.settle * this._scale);
            this._meters.begin();
            // eslint-disable-next-line no-await-in-loop
            await this._sleep(phase.measure * this._scale);
            const result = {phase, ...this._meters.end()};
            this._results.push(result);
            this._report(`[${i + 1}/${PHASES.length}] ${phase.name}`, result);
            this._checkSaver();
        }
        this._summary();
        this.stop('done');
    }

    // A wait that stop() cancels: the run then never resumes.
    _sleep(seconds) {
        return new Promise(resolve => {
            this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, seconds * 1000, () => {
                this._timer = 0;
                if (!this._stopped)
                    resolve();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _cover() {
        const {Overlay, OVERLAY_NAME} = this._lib;
        const uiGroup = Main.layoutManager.uiGroup;
        const before = new Set(uiGroup.get_children());
        let made = false;
        this._overlay = new Overlay({
            // Also called once while the overlay is made; after that, the monitors changed.
            beforeLayout: () => {
                if (made)
                    this._abort('the monitors changed');
            },
            onSurfaces: surfaces => {
                // Painted even without Electric Dreams' stylesheet (an unpainted actor gets
                // no allocation on secondary monitors).
                surfaces.forEach(s => s.actor.set_style('background-color: black;'));
                this._surfaces = surfaces;
            },
            onDestroy: () => {
                this._teardown?.();
                this._teardown = null;
            },
        });
        made = true;
        const root = uiGroup.get_children().find(a => a.name === OVERLAY_NAME && !before.has(a));
        const stop = () => {
            this._abort('stopped by a key or click');
            return Clutter.EVENT_STOP;
        };
        root?.connect('key-press-event', stop);
        root?.connect('button-press-event', stop);
    }

    // Stops from a timeout, not inside a signal handler of something it destroys.
    _abort(why) {
        if (this._stopped || this._aborting)
            return;
        this._aborting = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 0, () => {
            this._aborting = 0;
            this.stop(why);
            return GLib.SOURCE_REMOVE;
        });
    }

    _checkSaver() {
        const {OVERLAY_NAME} = this._lib;
        const overlays = Main.layoutManager.uiGroup.get_children().filter(a => a.name === OVERLAY_NAME).length;
        if (overlays > (this._overlay ? 1 : 0))
            this._abort('the saver itself showed: the last phase measured it too');
    }

    // Starts a phase's scene, if it has one; returns what takes it down.
    _begin(phase) {
        if (!phase.background)
            return null;
        const {createHost, Registry, Scene, Timebase, MODULES, MODE} = this._lib;
        const host = createHost();
        // Each step runs in a frame the beat asks for: timed and counted here.
        const {beforeFrame} = host;
        host.beforeFrame = fn => beforeFrame(() => {
            const t0 = now();
            fn();
            this._meters?.stepped(t0, now() - t0);
        });
        const registry = new Registry();
        MODULES.forEach(m => registry.register(m));
        const scene = new Scene({
            registry, host, mode: MODE,
            timebase: new Timebase({now: () => host.now(), seed: Math.floor(Math.random() * 2 ** 32)}),
            motion: {reduced: false, speed: 1},
            layers: [
                {kind: 'background', ids: [phase.background], cycleSeconds: 0},
                {kind: 'face', ids: ['clock'], cycleSeconds: 0},
            ],
            onError: (id, e) => this._say(`"${id}" failed to start: ${e.message}`),
        });
        scene.setSurfaces(this._surfaces);
        scene.start();
        return () => scene.destroy();
    }

    _report(label, r) {
        this._say(`${label}, ended ${clock()}: Shell ${pct(r.shell)} of a core; main thread ` +
            `${pct(r.user)} user + ${pct(r.system)} system, ran ${per(r.runs)} times a second ` +
            `(${per(r.forced)} forced off), ${per(r.reads)} reads and ${per(r.writes)} writes a second`);
        if (r.steps) {
            this._say(`  ${per(r.steps)} steps a second, taking ${r.stepMs.toFixed(1)} ms a second ` +
                `(longest ${r.longestStepMs.toFixed(1)} ms)`);
        }
        for (const v of r.views) {
            const total = [...v.gaps.values()].reduce((a, b) => a + b, 0);
            const gaps = [...v.gaps.entries()].sort((a, b) => b[1] - a[1])
                .map(([n, c]) => `${n}: ${(100 * c / total).toFixed(1)}%`).join(', ');
            const even = total ? `; gaps between frames shown, in refreshes: ${gaps}; longest ${v.longest.toFixed(0)} ms` : '';
            this._say(`  ${v.label} at ${v.rate.toFixed(0)} Hz: ${per(v.updates)} updates and ` +
                `${per(v.paints)} frames drawn a second (${per(v.shown)} timed on screen)${even}`);
            const d = v.stepUpdates;
            if (d.length) {
                const at = q => d[Math.min(d.length - 1, Math.floor(q * d.length))].toFixed(1);
                const refresh = 1000 / v.rate;
                const over = 100 * d.filter(x => x > refresh).length / d.length;
                this._say(`    from a step to the end of its update: median ${at(0.5)} ms, 90% within ` +
                    `${at(0.9)} ms, longest ${d[d.length - 1].toFixed(1)} ms; ${over.toFixed(0)}% longer ` +
                    `than a refresh (${refresh.toFixed(1)} ms)`);
            }
        }
    }

    _summary() {
        this._say('summary: phase | Shell | main thread runs a second | updates a second (all monitors) | frames drawn a second (all monitors)');
        for (const r of this._results) {
            const updates = r.views.reduce((a, v) => a + v.updates, 0);
            const paints = r.views.reduce((a, v) => a + v.paints, 0);
            this._say(`  ${r.phase.name} | ${pct(r.shell)} | ${per(r.runs)} | ${per(updates)} | ${per(paints)}`);
        }
    }

    // Takes everything down. Safe to call more than once, and partway through.
    stop(why) {
        if (this._stopped)
            return;
        this._stopped = true;
        if (this._timer)
            GLib.Source.remove(this._timer);
        if (this._aborting)
            GLib.Source.remove(this._aborting);
        this._timer = this._aborting = 0;
        this._teardown?.();
        this._teardown = null;
        this._overlay?.destroy();
        this._overlay = null;
        this._surfaces = null;
        this._meters?.destroy();
        this._meters = null;
        this._inhibitor?.destroy();
        this._inhibitor = null;
        this._say(`${clock()}: ${why}`);
        this._onDone?.();
    }
}
