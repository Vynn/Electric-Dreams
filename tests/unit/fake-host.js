// SPDX-License-Identifier: GPL-3.0-or-later
//
// A stand-in for extension/lib/host.js, with a clock the test moves by hand, so tests
// never wait and never depend on timing. advance(ms) runs timers, finishes eases and
// calls frame callbacks (60 a second) in time order. It throws where GLib or Clutter
// would complain: removing a timer twice, easing a destroyed actor.

const FRAME_MS = 1000 / 60;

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
        this._frames = new Map();
        this._nextFrame = 1;
        this._phases = new Map();
        this._eases = [];
    }

    // Frames for this actor come this many ms after the others', as the frames of two
    // real monitors do: each monitor refreshes at its own moments.
    framePhase(actor, ms) {
        this._phases.set(actor, ms);
    }

    // When this frame callback is next due, after the current time.
    _frameDue({actor}) {
        const phase = this._phases.get(actor) ?? 0;
        return (Math.floor((this.ms - phase) / FRAME_MS + 1e-9) + 1) * FRAME_MS + phase;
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
        this._timers.set(id, {due: this.ms + ms, ms: Math.max(1, ms), fn, repeat});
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

    frames(actor, fn) {
        const id = this._nextFrame++;
        this._frames.set(id, {actor, fn});
        return () => {
            if (!this._frames.delete(id))
                throw new Error('frames: stopped twice');
        };
    }

    /** @param {number} ms - how far to move the clock */
    advance(ms) {
        const end = this.ms + ms;
        for (;;) {
            const timer = [...this._timers.entries()].sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0];
            const ease = [...this._eases].sort((a, b) => a.due - b.due)[0];
            const frames = [...this._frames.values()].map(f => ({...f, due: this._frameDue(f)}));
            const frameAt = Math.min(Infinity, ...frames.map(f => f.due));
            const next = Math.min(timer ? timer[1].due : Infinity, ease ? ease.due : Infinity, frameAt);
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
                for (const {fn} of frames.filter(f => Math.abs(f.due - next) < 1e-6))
                    fn();
            }
        }
        this.ms = end;
    }

    /** @returns {object} what is still running: timers, frames, eases, layers */
    get live() {
        return {
            timers: this._timers.size,
            frames: this._frames.size,
            eases: this._eases.filter(e => e.due !== Infinity).length,
            layers: this.layers.size,
        };
    }
}
