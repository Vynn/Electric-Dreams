// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway spike for plan decision 11, option C ("Rain: ways to simulate the drops" in
// docs/research/gnome-shell-extension.md). Not shipped and not part of the tests. The
// shared part of the two runners: spike.js (a nested Shell, run.sh) and ext/extension.js
// (your own session, install.sh).
//
// What it tries:
// 1. Drops as small actors: each drop is an St.Widget drawing a soft white disc (a CSS
//    radial gradient at one fixed size, so St draws it once), scaled and turned to the
//    drop's size and shape, with optional lobes for uneven shapes. They sit in a hidden
//    "water" layer, one per monitor.
// 2. The water layer's shader reads its own picture at neighbouring points
//    (cogl_sampler0, documented in Cogl 50.0 and 51.0) for each drop's thickness and
//    slope, and draws a plain test scene bent through the drops.
// 3. A simple simulation, in units where the primary monitor is 800 high, so drops are
//    the same share of the screen on any monitor: rain keeps spattering at a steady
//    rate; a drop spreads a little and pulls back; drops that touch merge; past a size
//    threshold a drop's chance of running rises; running drops pick up others and leave
//    droplets behind. Over the stage's count, the oldest resting drops dry up (small
//    ones first), so the picture never stands still.
// 4. The cost: frames Shell drew a second on each monitor and the longest gap between
//    them (the stage's after-paint signal; the view's layout and refresh rate, mutter
//    50.0 and 51.0), and the JavaScript time a step (simulation and actor updates).
// 5. That taking it all down leaves nothing behind, naming anything new it finds.
// The look is not the point here; design/rain.html is where the look is settled.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Mtk from 'gi://Mtk';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BASE = 64;                 // the sprite's own size, logical pixels
const SIM_HEIGHT = 800;          // the primary monitor's height, in simulation units
const SIM_GAP = 1 / 30 - 0.004;  // the simulation steps 30 times a second
const DRY_RATE = 40;             // units² a second a drying drop loses

/* ---------- the water layer's shader ---------- */
const DECLARATIONS = `
uniform vec2 u_size;    // the layer's size in logical pixels
uniform float u_scale;  // logical pixels a simulation unit

float ed_t(vec2 uv) {
  return texture2D(cogl_sampler0, uv).a;
}

// A plain test scene with edges, so bending shows: soft sky, green bands, bars.
vec3 ed_scene(vec2 p) {
  vec3 col = mix(vec3(0.78, 0.82, 0.8), vec3(0.18, 0.36, 0.2), smoothstep(0.1, 0.6, p.y / u_size.y));
  col *= 0.75 + 0.25 * step(0.5, fract(p.x / (160.0 * u_scale)));
  return col;
}
`;

const CODE = `
vec2 uv = cogl_tex_coord_in[0].xy;
vec2 px = 2.0 * u_scale / u_size;
float t = ed_t(uv);
vec2 slope = vec2(ed_t(uv + vec2(px.x, 0.0)) - ed_t(uv - vec2(px.x, 0.0)),
                  ed_t(uv + vec2(0.0, px.y)) - ed_t(uv - vec2(0.0, px.y)));
vec2 p = uv * u_size;
vec3 fogged = mix(ed_scene(p), vec3(0.75, 0.78, 0.77), 0.45);
float water = smoothstep(0.42, 0.5, t);
// Through a drop: the scene bent by its slope, upside down; darker where it is steep.
vec3 through = ed_scene(p - slope * 140.0 * u_scale) * (1.0 - 0.6 * smoothstep(0.1, 0.5, length(slope)));
cogl_color_out = vec4(mix(fogged, through, water), 1.0);
`;

/* ---------- the simulation, in units ---------- */
let nextId = 1;

class Sim {
    constructor(canvas, rain, runMass) {
        this.canvas = canvas;
        this.rain = rain;          // spatters a second
        this.runMass = runMass;    // units²: past this a drop may run
        this.drops = new Map();
        this.target = 100;
        this.rainDue = 0;
        this.resetCounts();
    }

    resetCounts() {
        this.merges = 0;
        this.runs = 0;
        this.drips = 0;
        this.dried = 0;
    }

    add(x, y, mass, extra = {}) {
        const id = nextId++;
        this.drops.set(id, {
            id, x, y, mass, age: 0, running: false, vy: 0, wander: Math.random() * 6.28,
            turn: Math.random() * 360, stretch: 0.75 + Math.random() * 0.5, sinceDrip: 0,
            changed: true, ...extra,
        });
        return id;
    }

    // Rain spatters: one drop and a few small ones around it.
    spatter() {
        const x = Math.random() * this.canvas.width, y = Math.random() * this.canvas.height;
        this.add(x, y, 8 + Math.random() * 40);
        const bits = Math.floor(Math.random() * 4);
        for (let i = 0; i < bits; i++) {
            const a = Math.random() * 6.28, d = 6 + Math.random() * 14;
            this.add(x + Math.cos(a) * d, y + Math.sin(a) * d, 1 + Math.random() * 4);
        }
    }

    step(dt) {
        // Rain keeps falling at the same rate, whatever the count.
        this.rainDue += dt * this.rain;
        for (; this.rainDue >= 1; this.rainDue--)
            this.spatter();
        this._dry();

        for (const d of this.drops.values()) {
            d.age += dt;
            if (d.age < 0.5)
                d.changed = true;   // still spreading and pulling back
            if (d.drying) {
                d.mass -= dt * DRY_RATE;
                d.changed = true;
                if (d.mass < 0.5) {
                    this.drops.delete(d.id);
                    this.dried++;
                }
                continue;
            }
            if (!d.running && d.mass > this.runMass &&
                Math.random() < dt * 0.4 * (d.mass / this.runMass - 1)) {
                d.running = true;
                this.runs++;
            }
            if (d.running) {
                d.vy = Math.min(d.vy + dt * 220, 40 + d.mass * 0.6);
                d.y += d.vy * dt;
                d.x += Math.sin(d.y * 0.03 + d.wander) * 0.4;
                d.sinceDrip += d.vy * dt;
                if (d.sinceDrip > 14) {   // a droplet left behind
                    d.sinceDrip = 0;
                    const m = Math.min(d.mass * 0.05, 4);
                    d.mass -= m;
                    this.add(d.x + (Math.random() - 0.5) * 4, d.y - Math.sqrt(d.mass), m);
                    this.drips++;
                }
                if (d.mass < this.runMass * 0.6) {
                    d.running = false;
                    d.vy = 0;
                }
                d.changed = true;
                if (d.y > this.canvas.height + 50)
                    this.drops.delete(d.id);
            }
        }
        this._merge();
    }

    // Over the stage's count, the oldest resting drops start drying up: small ones
    // first, then any. Map order is the order drops were made, so oldest first.
    _dry() {
        let drying = 0;
        for (const d of this.drops.values()) {
            if (d.drying)
                drying++;
        }
        let over = this.drops.size - drying - this.target;
        for (const smallOnly of [true, false]) {
            for (const d of this.drops.values()) {
                if (over <= 0)
                    return;
                if (d.drying || d.running || (smallOnly && d.mass >= this.runMass / 2))
                    continue;
                d.drying = true;
                over--;
            }
        }
    }

    // Drops that touch merge: the bigger one takes the other's water and moves toward it.
    _merge() {
        const cell = 40;
        const grid = new Map();
        for (const d of this.drops.values()) {
            const key = `${Math.floor(d.x / cell)},${Math.floor(d.y / cell)}`;
            if (!grid.has(key))
                grid.set(key, []);
            grid.get(key).push(d);
        }
        for (const d of this.drops.values()) {
            if (!this.drops.has(d.id))
                continue;
            const cx = Math.floor(d.x / cell), cy = Math.floor(d.y / cell);
            for (let i = -1; i <= 1; i++) {
                for (let j = -1; j <= 1; j++) {
                    for (const o of grid.get(`${cx + i},${cy + j}`) ?? []) {
                        if (o === d || !this.drops.has(o.id) || !this.drops.has(d.id))
                            continue;
                        const r = Math.sqrt(d.mass) + Math.sqrt(o.mass);
                        if (Math.hypot(d.x - o.x, d.y - o.y) > r * 0.7)
                            continue;
                        const [big, small] = d.mass >= o.mass ? [d, o] : [o, d];
                        const m = big.mass + small.mass;
                        big.x = (big.x * big.mass + small.x * small.mass) / m;
                        if (!big.running)
                            big.y = (big.y * big.mass + small.y * small.mass) / m;
                        big.mass = m;
                        big.drying = false;                  // fresh water stops it drying
                        big.age = Math.min(big.age, 0.25);   // a little wobble as it settles
                        big.changed = true;
                        this.drops.delete(small.id);
                        this.merges++;
                    }
                }
            }
        }
    }
}

// The drop's size now, in units: spread a little on landing, then pulled back.
const radiusOf = d => Math.sqrt(d.mass) * (1 + 0.35 * Math.exp(-d.age / 0.08));

/* ---------- one monitor's water layer ---------- */
class Water {
    constructor(monitor, index, scale, parent, createShaderEffect) {
        this.monitor = monitor;
        this.scale = scale;
        this.lobes = 0;
        this.actors = new Map();
        this.box = new St.Widget({
            name: `rain-spike-${index}`, x: monitor.x, y: monitor.y,
            width: monitor.width, height: monitor.height, clip_to_allocation: true,
            style: 'background-color: black;',
        });
        // For the cleanup check: set when the box is really destroyed.
        this.destroyed = false;
        this.box.connect('destroy', () => {
            this.destroyed = true;
        });
        // The layer the shader replaces needs a background of its own (see compat.js).
        this.layer = new St.Widget({
            width: monitor.width, height: monitor.height,
            style: 'background-color: rgba(0, 0, 0, 0.004);',
        });
        this.effect = createShaderEffect('RainSpike', DECLARATIONS, CODE);
        this.effect.setUniform('u_size', [monitor.width, monitor.height]);
        this.effect.setUniform('u_scale', [scale]);
        this.layer.add_effect(this.effect);
        this.box.add_child(this.layer);
        parent.add_child(this.box);
    }

    _sprite() {
        return new St.Widget({
            width: BASE, height: BASE,
            style: 'border-radius: 32px; background-gradient-direction: radial; ' +
                'background-gradient-start: rgba(255, 255, 255, 1); ' +
                'background-gradient-end: rgba(255, 255, 255, 0);',
        });
    }

    _make() {
        const drop = new St.Widget({width: BASE, height: BASE, pivot_point: new Graphene.Point({x: 0.5, y: 0.5})});
        drop.add_child(this._sprite());
        for (let i = 0; i < this.lobes; i++) {
            const lobe = this._sprite();
            const a = Math.random() * 6.28;
            lobe.set_position(Math.cos(a) * BASE * 0.22, Math.sin(a) * BASE * 0.22);
            lobe.set_pivot_point(0.5, 0.5);
            lobe.set_scale(0.6, 0.6);
            drop.add_child(lobe);
        }
        this.layer.add_child(drop);
        return drop;
    }

    sync(sim) {
        const m = this.monitor, k = this.scale;
        const seen = new Set();
        for (const d of sim.drops.values()) {
            const r = radiusOf(d) * 2 * k;   // the sprite fades out, so it's twice the drop
            const x = d.x * k, y = d.y * k;
            if (x + r < m.x || x - r > m.x + m.width || y + r < m.y || y - r > m.y + m.height)
                continue;
            seen.add(d.id);
            let a = this.actors.get(d.id);
            if (!a) {
                a = this._make();
                this.actors.set(d.id, a);
                d.changed = true;
            }
            if (d.changed) {
                const s = (2 * r) / BASE;
                a.set_position(x - m.x - BASE / 2, y - m.y - BASE / 2);
                a.set_scale(s * d.stretch, (d.running ? s * 1.3 : s) / d.stretch);
                a.rotation_angle_z = d.running ? 0 : d.turn;
            }
        }
        for (const [id, a] of this.actors) {
            if (!seen.has(id)) {
                a.destroy();
                this.actors.delete(id);
            }
        }
    }

    // Every drop's actor goes; the next sync makes them again (for a change of lobes).
    clear() {
        for (const a of this.actors.values())
            a.destroy();
        this.actors.clear();
    }

    get actorCount() {
        let n = 0;
        for (const a of this.actors.values())
            n += 1 + a.get_n_children();
        return n;
    }

    destroy() {
        this.layer.remove_effect(this.effect);
        this.box.destroy();
        this.actors.clear();
    }
}

/* ---------- the bench ---------- */
// start() covers every monitor; setStage() changes the drop count and lobes; after
// resetCounters() and a wait, report() logs what it measured; stop() takes it all down.
// With modal, it takes the keyboard and pointer (Main.pushModal, Shell 50.0 and 51.0)
// and calls onInput on any key or click.
export class Bench {
    constructor({createShaderEffect, say, rain = 30, runMass = 60, modal = false, onInput = null}) {
        this._createShaderEffect = createShaderEffect;
        this._say = say;
        this._rain = rain;
        this._runMass = runMass;
        this._modal = modal;
        this._onInput = onInput;
    }

    get monitorCount() {
        return this._waters.length;
    }

    start() {
        const layout = Main.layoutManager;
        const monitors = layout.monitors;
        const primary = monitors[layout.primaryIndex] ?? monitors[0];
        const width = Math.max(...monitors.map(m => m.x + m.width));
        const height = Math.max(...monitors.map(m => m.y + m.height));
        const scale = primary.height / SIM_HEIGHT;   // logical pixels a unit

        this._say(`hardware accelerated: ${global.backend.is_rendering_hardware_accelerated()}`);
        this._say(`monitors: ${monitors.map(m => `${m.width}x${m.height}+${m.x}+${m.y} (scale ${m.geometry_scale})`).join(', ')}; ` +
            `${scale.toFixed(2)} px a unit; rain ${this._rain} spatters a second; may run past ${this._runMass} units²`);

        this._uiGroup = layout.uiGroup;
        this._before = new Set(this._uiGroup.get_children());
        this._root = new St.Widget({name: 'rain-spike', reactive: true, width, height});
        this._uiGroup.add_child(this._root);

        this._sim = new Sim({width: width / scale, height: height / scale}, this._rain, this._runMass);
        this._waters = monitors.map((m, i) => new Water(m, i, scale, this._root, this._createShaderEffect));
        const primaryWater = this._waters[layout.primaryIndex] ?? this._waters[0];

        if (this._modal) {
            this._grab = Main.pushModal(this._root);
            const stop = () => {
                this._onInput?.();
                return Clutter.EVENT_STOP;
            };
            this._root.connect('key-press-event', stop);
            this._root.connect('button-press-event', stop);
        }

        // Frames each monitor drew: after-paint comes once a view.
        this._views = new Map();
        this._paintId = global.stage.connect('after-paint', (_stage, view) => {
            const now = GLib.get_monotonic_time();
            let v = this._views.get(view);
            if (!v) {
                v = {count: 0, last: 0, gap: 0};
                this._views.set(view, v);
            }
            if (v.last)
                v.gap = Math.max(v.gap, now - v.last);
            v.last = now;
            v.count++;
        });

        this.resetCounters();
        let last = GLib.get_monotonic_time() / 1e6;
        this._timeline = new Clutter.Timeline({actor: primaryWater.layer, duration: 1000, repeat_count: -1});
        this._frameId = this._timeline.connect('new-frame', () => {
            this._ticks++;
            const now = GLib.get_monotonic_time() / 1e6;
            if (now - last < SIM_GAP)
                return;
            const t0 = GLib.get_monotonic_time();
            this._sim.step(Math.min(now - last, 0.1));
            this._syncAll();
            last = now;
            const ms = (GLib.get_monotonic_time() - t0) / 1000;
            this._jsTotal += ms;
            this._jsMax = Math.max(this._jsMax, ms);
            this._steps++;
        });
        this._timeline.start();
    }

    _syncAll() {
        for (const w of this._waters) {
            w.sync(this._sim);
            w.effect.queue_repaint();
        }
        for (const d of this._sim.drops.values())
            d.changed = false;
    }

    // A new count (for the whole canvas) and lobes a drop. Every drop's actor is made
    // again at once, so the rebuild isn't counted as a step.
    setStage({target, lobes}) {
        this._sim.target = target;
        for (const w of this._waters) {
            w.lobes = lobes;
            w.clear();
        }
        this._syncAll();
    }

    resetCounters() {
        this._start = GLib.get_monotonic_time();
        this._ticks = 0;
        this._steps = 0;
        this._jsTotal = 0;
        this._jsMax = 0;
        this._sim.resetCounts();
        this._views.clear();
    }

    report(label) {
        const seconds = (GLib.get_monotonic_time() - this._start) / 1e6;
        const actors = this._waters.reduce((n, w) => n + w.actorCount, 0);
        const drops = this._sim.drops;
        const running = [...drops.values()].filter(d => d.running).length;
        const sim = this._sim;
        this._say(`${label}: ${drops.size} drops (${running} running), ${actors} actors, ` +
            `JS ${(this._jsTotal / Math.max(this._steps, 1)).toFixed(2)} ms a step (most ${this._jsMax.toFixed(1)}), ` +
            `${(this._ticks / seconds).toFixed(1)} ticks a second, ` +
            `${sim.merges} merges, ${sim.runs} runs, ${sim.drips} trail droplets, ${sim.dried} dried`);
        for (const [view, v] of this._views) {
            // get_layout() has no out annotation, so it fills a rectangle passed in.
            const r = new Mtk.Rectangle();
            view.get_layout(r);
            this._say(`  monitor at ${r.x},${r.y} (${r.width}x${r.height}, ${view.get_refresh_rate().toFixed(0)} Hz): ` +
                `${(v.count / seconds).toFixed(1)} frames drawn a second, longest gap ${(v.gap / 1000).toFixed(0)} ms`);
        }
    }

    // Take it all down, then name anything new left in uiGroup (Shell's own or ours).
    // Each part is checked, so this also cleans up after a start() that failed midway.
    stop() {
        if (this._timeline) {
            this._timeline.disconnect(this._frameId);
            this._timeline.stop();
            this._timeline = null;
        }
        if (this._paintId) {
            global.stage.disconnect(this._paintId);
            this._paintId = 0;
        }
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        const waters = this._waters ?? [];
        for (const w of waters)
            w.destroy();
        this._root?.destroy();
        this._root = null;
        if (!this._uiGroup)
            return;
        const now = this._uiGroup.get_children();
        this._say(`cleanup: water layers destroyed: ${waters.every(w => w.destroyed) ? 'all' : 'NOT ALL'}; ` +
            `uiGroup had ${this._before.size} children, has ${now.length}`);
        const describe = a => [a.constructor.name, a.name, a.style_class].filter(Boolean).join(' ');
        for (const a of now.filter(c => !this._before.has(c)))
            this._say(`cleanup: new in uiGroup since the start: ${describe(a)}`);
        this._waters = [];
        this._views?.clear();
        this._uiGroup = null;
    }
}
