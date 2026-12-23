// SPDX-License-Identifier: GPL-3.0-or-later
//
// A stand-in for extension/lib/host.js, with a clock the test moves by hand, so tests
// never wait and never depend on timing. advance(ms) runs timers, finishes eases and runs
// monitor updates in time order. It throws where GLib or Clutter would complain:
// removing a timer twice, easing a destroyed actor.
//
// Its monitors update as Mutter 50's do (clutter-frame-clock.c): asked for an update while
// idle, a monitor updates at once; asked while its last frame is still on the way to the
// screen, it updates its own estimate (est) before the first refresh after that frame's
// that it can still make (calculate_next_update_time_us), so a later one when it's asked
// late. A monitor with no refresh signal (vsync: false, as in a headless Shell) instead
// updates a refresh after its last update began, or at once if that has passed (the same
// function's first branch). A frame drawn in an update reaches the screen at the first
// refresh after drawing (RENDER_MS). An update for beforeFrame() draws; one for requestUpdate() doesn't. The
// update that runs a step takes stepCost ms, as a long step does on Shell's main thread.
// One 60 Hz monitor unless a test sets others with setMonitors().

const RENDER_MS = 2;

// Mutter's least time it will start an update before a refresh, with triple buffering:
// SYNC_DELAY_FALLBACK_FRACTION of a refresh plus one refresh (clutter-frame-clock.c, 50.0).
const LEAST_REFRESHES = 0.875 + 1;

// Ease parameters that aren't actor properties.
const NOT_PROPS = new Set(['duration', 'delay', 'mode', 'repeatCount', 'autoReverse',
    'onComplete', 'onStopped', 'animationRequired']);

export class FakeActor {
    constructor(name, props = {}) {
        this.name = name;
        this.opacity = 255;
        this.width = 0;
        this.height = 0;
        Object.assign(this, props);
        this.children = [];
        this.parent = null;
        this.destroyed = false;
        this._handlers = new Map();
        this._nextId = 1;
    }

    add_child(child) {
        child.parent = this;
        this.children.push(child);
    }

    connect(signal, fn) {
        const id = this._nextId++;
        this._handlers.set(id, {signal, fn});
        return id;
    }

    disconnect(id) {
        if (!this._handlers.delete(id))
            throw new Error(`disconnect: no handler ${id}`);
    }

    emit(signal, ...args) {
        for (const {signal: s, fn} of [...this._handlers.values()]) {
            if (s === signal)
                fn(this, ...args);
        }
    }

    get handlerCount() {
        return this._handlers.size;
    }
}

export class FakeHost {
    constructor() {
        this.ms = 0;
        this.layers = new Set();
        this.fades = [];
        this._timers = new Map();
        this._nextTimer = 1;
        this._eases = [];
        this._requests = new Map(); // laters: run at the start of the next update
        this._nextRequest = 1;
        this._watchers = new Map();
        this._nextWatcher = 1;
        this._events = []; // monitor updates and frames reaching a screen, by time
        this.shown = []; // {key, ms}: every frame a monitor showed
        this.updates = 0; // monitor updates so far
        this.reportUpdates = true; // false: watchers hear nothing
        this.lateness = () => 0; // ms a timer fires late, asked for each timer
        this.stepCost = 0; // ms the update that runs a frame request takes
        this.setMonitors([{key: 'main', hz: 60}]);
    }

    /**
     * @param {object[]} monitors - each {key, hz, phase, est, vsync}: refreshes a second, ms
     *   after 0 of a refresh, how long before a refresh Mutter starts an update for it, and
     *   false for no refresh signal
     */
    setMonitors(monitors) {
        this._monitors = monitors.map(m => ({
            phase: 0, est: 4, vsync: true, ...m, onTheWay: null, update: null, began: -Infinity,
        }));
    }

    now() {
        return this.ms / 1000;
    }

    has() {
        return {hardware: true};
    }

    // Tests answer by calling this.answerSun(sunrise, sunset).
    askSun(fn) {
        this.sunAsked = (this.sunAsked ?? 0) + 1;
        this.answerSun = fn;
        return () => {
            this.answerSun = null;
        };
    }

    timeout(ms, fn, repeat) {
        const id = this._nextTimer++;
        this._timers.set(id, {due: this.ms + ms + this.lateness(), ms: Math.max(1, ms), fn, repeat});
        return id;
    }

    clearTimeout(id) {
        if (!this._timers.delete(id))
            throw new Error(`clearTimeout: no timer ${id}`);
    }

    createLayer(parent, {name, width, height, opacity}) {
        if (parent.destroyed)
            throw new Error('createLayer: parent is destroyed');
        const actor = new FakeActor(name, {width, height, opacity});
        parent.add_child(actor);
        this.layers.add(actor);
        return actor;
    }

    destroyLayer(actor) {
        if (actor.destroyed)
            throw new Error(`destroyLayer: ${actor.name} is already destroyed`);
        const destroy = a => {
            a.destroyed = true;
            this.layers.delete(a);
            for (const child of a.children)
                destroy(child);
            // Like Clutter: transitions on a destroyed actor stop, unfinished.
            for (const e of this._eases.filter(x => x.actor === a)) {
                this._eases.splice(this._eases.indexOf(e), 1);
                e.params.onStopped?.(false);
            }
        };
        if (actor.parent)
            actor.parent.children.splice(actor.parent.children.indexOf(actor), 1);
        destroy(actor);
    }

    fade(actor, opacity, ms) {
        this.fades.push({actor, opacity, ms});
        this.ease(actor, {opacity, duration: ms});
    }

    ease(actor, params) {
        if (actor.destroyed)
            throw new Error(`ease: ${actor.name} is destroyed`);
        const due = params.repeatCount === -1 ? Infinity : this.ms + (params.duration ?? 0);
        this._eases.push({actor, params, due});
    }

    beforeFrame(fn) {
        return this._ask(fn, true);
    }

    requestUpdate() {
        return this._ask(null, false);
    }

    watchUpdates(fn) {
        const id = this._nextWatcher++;
        this._watchers.set(id, fn);
        return () => {
            if (!this._watchers.delete(id))
                throw new Error('watchUpdates: stopped twice');
        };
    }

    // A later: every monitor gets an update, if it hasn't one coming already.
    _ask(fn, draws) {
        const id = this._nextRequest++;
        this._requests.set(id, fn);
        for (const m of this._monitors) {
            if (m.update) {
                m.update.draws ||= draws;
                continue;
            }
            m.update = {kind: 'update', due: this._updateTime(m), monitor: m, draws};
            this._events.push(m.update);
        }
        return () => this._requests.delete(id);
    }

    // When a monitor's update comes: at once while idle. With a frame on the way, est before
    // the refresh after that frame's, or, if that time has passed, before the first later
    // refresh it can still start in time for (by est, or by the least time if est is longer).
    _updateTime(m) {
        if (m.onTheWay === null || m.onTheWay <= this.ms)
            return this.ms;
        const interval = 1000 / m.hz;
        if (!m.vsync)
            return Math.max(this.ms, m.began + interval);
        let next = m.onTheWay + interval;
        if (next - m.est < this.ms) {
            const least = Math.min(m.est, LEAST_REFRESHES * interval);
            while (next - least < this.ms)
                next += interval;
        }
        return Math.max(this.ms, next - m.est);
    }

    // One monitor's update: the laters run in the first, then it draws if asked to.
    _update(update) {
        const m = update.monitor;
        m.update = null;
        m.began = this.ms;
        this.updates++;
        let stepped = false;
        for (const [id, fn] of [...this._requests]) {
            this._requests.delete(id);
            stepped ||= Boolean(fn);
            fn?.();
        }
        if (stepped)
            this.ms += this.stepCost; // the main thread is busy; everything else waits
        if (update.draws) {
            const interval = 1000 / m.hz;
            const at = m.phase + (Math.floor((this.ms + RENDER_MS - m.phase) / interval + 1e-9) + 1) * interval;
            m.onTheWay = at;
            this._events.push({kind: 'show', due: at, monitor: m});
        }
        if (this.reportUpdates) {
            for (const fn of [...this._watchers.values()])
                fn({key: m.key, at: this.ms / 1000, interval: 1 / m.hz});
        }
    }

    _show({due, monitor: m}) {
        if (m.onTheWay === due)
            m.onTheWay = null;
        this.shown.push({key: m.key, ms: due});
    }

    /** @param {number} ms - how far to move the clock */
    advance(ms) {
        const end = this.ms + ms;
        for (;;) {
            const timer = [...this._timers.entries()].sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0];
            const ease = [...this._eases].sort((a, b) => a.due - b.due)[0];
            const event = [...this._events].sort((a, b) => a.due - b.due)[0];
            const next = Math.min(timer ? timer[1].due : Infinity, ease ? ease.due : Infinity,
                event ? event.due : Infinity);
            if (next > end)
                break;
            this.ms = Math.max(this.ms, next);
            if (timer && timer[1].due === next) {
                const [id, t] = timer;
                if (t.repeat)
                    t.due += t.ms;
                else
                    this._timers.delete(id);
                t.fn();
            } else if (ease && ease.due === next) {
                this._eases.splice(this._eases.indexOf(ease), 1);
                for (const [key, value] of Object.entries(ease.params)) {
                    if (!NOT_PROPS.has(key))
                        ease.actor[key] = value;
                }
                ease.params.onComplete?.();
                ease.params.onStopped?.(true);
            } else {
                this._events.splice(this._events.indexOf(event), 1);
                if (event.kind === 'update')
                    this._update(event);
                else
                    this._show(event);
            }
        }
        this.ms = Math.max(this.ms, end); // a long step can run past the end
    }

    /** @returns {object} what is still running: timers, frame requests and watchers, eases, layers */
    get live() {
        return {
            timers: this._timers.size,
            frames: this._requests.size + this._watchers.size,
            eases: this._eases.filter(e => e.due !== Infinity).length,
            layers: this.layers.size,
        };
    }
}
