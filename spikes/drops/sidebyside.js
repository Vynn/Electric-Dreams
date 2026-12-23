// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: the Rain's drops drawn two ways at once, one way on each monitor, to compare
// by eye on your own screens before the extension changes:
//
//   today  as the extension draws them: an St widget a drop, its image a CSS background
//          (extension/modules/rain/water.js, _drawDrops). Each moves only when the change
//          would show: a tenth of a pixel, 2 % of its size, a degree.
//   mesh   every drop on a monitor in one Cogl mesh, drawn by one actor; the nine drop
//          images in one sheet; each drop placed exactly at every step, in the
//          simulation's order.
//
// Headless on two 4K screens with the M key (2026-12-23): Shell 26 to 29 % of a core
// today's way, 17 % with the mesh; painting about 134 ms a second, then 52. Frozen, by
// daylight, the picture differed from today's in 121,960 of 16.6 million pixels, inside
// and at the edges of drops (largest 85 of 255, 47 pixels over 32). A first try that
// took today's poses, thresholds and all, differed in 1,097: most of the difference is
// the exact poses.
//
// Keys, while it shows:
//   Space   swap which monitor shows which
//   1       today's way on both      2  one of each (the start)      3  the mesh on both
//   L       the light: by the clock, then held at night, dawn, day or dusk
//   I       show or hide which is which. Hidden at the start: which monitor starts with
//           the mesh is picked at random, and logged.
//   M       measure: today's way and the mesh on every monitor, twice each, 20 s a turn.
//           The glass starts dry and today's way costs more as it fills, so measure after
//           a couple of minutes.
//   H       these keys again
//   Esc, Q  stop
// It also stops by itself after 30 minutes. It logs "drops-ab: ..." lines to Shell's log:
// every 10 seconds, Shell's CPU and the time spent painting.
//
// How the mesh is drawn, checked in Mutter's source for 50.0, 50.1 and 51.0:
// - clutter_paint_node_add_primitive() is (skip) for introspection, so a paint node can't
//   take a mesh from JavaScript (clutter/clutter/clutter-paint-node.c).
// - So the actor overrides paint(), which Clutter calls after paint_node() for every actor
//   (clutter/clutter/clutter-actor.c, clutter_actor_continue_paint), and draws there
//   with cogl_primitive_draw() into clutter_paint_context_get_framebuffer(). The mesh is
//   made with cogl_attribute_buffer_new() from bytes, cogl_attribute_new() for position
//   and texture coordinates, and cogl_primitive_new_with_attributes() (cogl/cogl/; the
//   same public signatures and annotations in all three). Run headless on 50.1 only.
//
// While it runs, it changes the installed Water class (water.js) for its own monitors
// only, and puts it back when it stops. So it needs the Electric Dreams of commit ac158f4,
// which drew an actor a drop; since then the extension draws the mesh itself. Not
// shipped and not part of the tests.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'electric-dreams@vynn.github.io';

// From water.js as of commit ac158f4: a drop's edge in its image, in half-images, and
// how long a drop spreads when it lands, in seconds.
const EDGE = 0.5;
const LAND = 0.06;
const COLUMNS = 3;           // the drop sheet: nine images, three by three

const LOG_EVERY = 10;        // seconds
const TURN = {settle: 4, measure: 16};   // seconds, for each of the measure key's turns
const LONGEST = 30 * 60;     // seconds before it stops by itself
const NOTE = 2.5;            // seconds a note shows
const HELP = [
    'Rain drops, two ways',
    '',
    'Space  swap sides',
    '1      today\'s way on both',
    '2      one of each',
    '3      the mesh on both',
    'L      light: clock, night, dawn, day, dusk',
    'I      show which is which',
    'M      measure CPU (80 s; once the glass is wet)',
    'H      these keys',
    'Esc    stop',
].join('\n');
const LIGHT_ORDER = [null, 'night', 'dawn', 'day', 'dusk'];
const MODE_NAMES = {today: 'today\'s way on both', split: 'one of each', mesh: 'the mesh on both'};

const decoder = new TextDecoder();
const read = path => decoder.decode(GLib.file_get_contents(path)[1]);
const now = () => GLib.get_monotonic_time();
const clock = () => GLib.DateTime.new_now_local().format('%H:%M:%S');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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
    lib.rain = {
        ...await load('modules/rain/water.js'), ...await load('modules/rain/drops.js'),
        ...await load('modules/rain/settings.js'), ...await load('modules/rain/light.js'),
    };
    lib.images = extension.dir.get_child('modules').get_child('rain').get_child('images');
    return lib;
}

// The nine drop images in one texture, three by three. Their outer 4 pixels are clear,
// so a drop never picks up its neighbour's edge.
function loadSheet(images, count) {
    const pixbuf = i => GdkPixbuf.Pixbuf.new_from_file(images.get_child(`drop-${i}.png`).get_path());
    const cell = pixbuf(0).get_width();
    const sheet = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, cell * COLUMNS,
        cell * Math.ceil(count / COLUMNS));
    sheet.fill(0);
    for (let i = 0; i < count; i++)
        pixbuf(i).copy_area(0, 0, cell, cell, sheet, (i % COLUMNS) * cell, Math.floor(i / COLUMNS) * cell);
    const context = global.stage.context.get_backend().get_cogl_context();
    return Cogl.Texture2D.new_from_data(context, sheet.get_width(), sheet.get_height(),
        Cogl.PixelFormat.RGBA_8888, sheet.get_rowstride(), sheet.get_pixels());
}

// One vertex: where it goes, and where in the sheet.
function put(f, o, x, y, u, v) {
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = u;
    f[o + 3] = v;
    return o + 4;
}

// All of one monitor's drops, as one mesh.
const DropMesh = GObject.registerClass(
class ElectricDreamsDropsSpikeMesh extends Clutter.Actor {
    _init(pipeline, rows, params) {
        super._init(params);
        this._pipeline = pipeline;
        this._rows = rows;
        this._context = global.stage.context.get_backend().get_cogl_context();
        this._data = new Float32Array(24 * 512);
        this._primitive = null;
    }

    // Each drop on this monitor, placed as _drawDrops() in water.js places its actor.
    build(water, {SETTINGS, SHAPES, SETTLE}) {
        const rain = water._rain, {unit, sim} = rain, {x: ox, y: oy} = water._place;
        const width = water._width, height = water._height;
        if (this._data.length < sim.drops.length * 24)
            this._data = new Float32Array(sim.drops.length * 48);
        const f = this._data, cw = 1 / COLUMNS, ch = 1 / this._rows;
        let o = 0;
        for (const d of sim.drops) {
            const spread = 1 + SETTINGS.spread * Math.exp(-d.age / LAND);
            const half = rain.radiusOf(d.m) * spread * unit / EDGE, long = rain.longOf(d.m);
            const x = d.x * unit - ox, y = d.y * unit - oy, reach = half * long * 1.6;
            if (x + reach <= 0 || x - reach >= width || y + reach <= 0 || y - reach >= height)
                continue;
            // Half the drop's width and height, its turn and its image.
            let ax, ay, turn, image;
            if (d.running) {
                // Long when it's fast, round when it catches.
                const fast = 1 + 0.4 * rain.fastOf(d.vy);
                ax = half / Math.sqrt(fast);
                ay = half * fast * long;
                turn = 0;
                image = SHAPES;
            } else {
                // Heavy ones hang a little; a merge stretches one for a moment.
                const sag = (1 + 0.12 * clamp(d.m / SETTINGS.runMass, 0, 1)) * long;
                const squash = 1 + d.squash * Math.exp(-d.squashAge / SETTLE);
                ax = half * d.stretch * squash;
                ay = half / d.stretch * sag / Math.sqrt(squash);
                turn = d.turn;
                image = d.shape;
            }
            // The corners: turned about the middle, then stretched along the screen's
            // axes, as Clutter does an actor (clutter_actor_real_apply_transform).
            const c = Math.cos(turn), s = Math.sin(turn);
            const tlx = x + ax * (s - c), tly = y - ay * (s + c);
            const trx = x + ax * (c + s), tr = y + ay * (s - c);
            const brx = x + ax * (c - s), bry = y + ay * (s + c);
            const blx = x - ax * (c + s), bly = y + ay * (c - s);
            const u0 = (image % COLUMNS) * cw, v0 = Math.floor(image / COLUMNS) * ch, u1 = u0 + cw, v1 = v0 + ch;
            o = put(f, o, tlx, tly, u0, v0);
            o = put(f, o, trx, tr, u1, v0);
            o = put(f, o, brx, bry, u1, v1);
            o = put(f, o, tlx, tly, u0, v0);
            o = put(f, o, brx, bry, u1, v1);
            o = put(f, o, blx, bly, u0, v1);
        }
        this._primitive = null;
        if (o) {
            const buffer = Cogl.AttributeBuffer.new(this._context, new Uint8Array(f.buffer, 0, o * 4));
            this._primitive = Cogl.Primitive.new_with_attributes(Cogl.VerticesMode.TRIANGLES, o / 4, [
                Cogl.Attribute.new(buffer, 'cogl_position_in', 16, 0, 2, Cogl.AttributeType.FLOAT),
                Cogl.Attribute.new(buffer, 'cogl_tex_coord0_in', 16, 8, 2, Cogl.AttributeType.FLOAT),
            ]);
        }
        this.queue_redraw();
    }

    clear() {
        this._primitive = null;
        this.queue_redraw();
    }

    vfunc_paint(paintContext) {
        if (this._primitive)
            this._primitive.draw(paintContext.get_framebuffer(), this._pipeline);
    }
});

// While it runs: the Water class draws the drops of the spike's own monitors the way each
// is set to, and can hold the light at one time of day. Other Waters draw as they always
// do, though the inhibitor keeps the saver itself from showing meanwhile.
class Patch {
    constructor(rain, images, surfaceOf) {
        this._rain = rain;
        this._surfaceOf = surfaceOf;
        const P = this._P = rain.Water.prototype;
        this._drawDrops = P._drawDrops;
        this._setLight = P.setLight;
        this._states = new WeakMap(); // water -> its state, or null when it isn't ours
        this.ours = [];               // {water, surface, way, mesh, light}
        this.held = null;             // a key of LIGHTS, or null for the clock's
        this.onNew = null;            // called with each new state of ours
        this.buildUs = 0;
        this.builds = 0;

        const count = rain.SHAPES + 1;
        const context = global.stage.context.get_backend().get_cogl_context();
        this._pipeline = Cogl.Pipeline.new(context);
        this._pipeline.set_layer_texture(0, loadSheet(images, count));
        this._rows = Math.ceil(count / COLUMNS);

        const patch = this;
        P._drawDrops = function () {
            const state = patch._state(this);
            if (!state || state.way === 'today')
                return patch._drawDrops.call(this);
            const t0 = now();
            state.mesh.build(this, rain);
            patch.buildUs += now() - t0;
            patch.builds++;
            return undefined;
        };
        P.setLight = function (light) {
            const state = patch._state(this);
            if (state)
                state.light = light;
            return patch._setLight.call(this, state && patch.held ? rain.LIGHTS[patch.held] : light);
        };
    }

    _state(water) {
        let state = this._states.get(water);
        if (state === undefined) {
            const surface = this._surfaceOf(water);
            state = null;
            if (surface) {
                const mesh = new DropMesh(this._pipeline, this._rows,
                    {width: water._width, height: water._height, visible: false});
                water._layer.insert_child_above(mesh, water._drops);
                state = {water, surface, way: 'today', mesh, light: null};
                this.ours.push(state);
                this.onNew?.(state);
            }
            this._states.set(water, state);
        }
        return state;
    }

    setWay(state, way) {
        state.way = way;
        state.water._drops.visible = way === 'today';
        state.mesh.visible = way === 'mesh';
        if (way === 'mesh')
            state.mesh.build(state.water, this._rain);
        else
            state.mesh.clear();
    }

    holdLight(key) {
        this.held = key;
        for (const state of this.ours) {
            const light = key ? this._rain.LIGHTS[key] : state.light;
            if (light)
                this._setLight.call(state.water, light);
        }
    }

    restore() {
        this._P._drawDrops = this._drawDrops;
        this._P.setLight = this._setLight;
        this.ours = [];
    }
}

// Shell's CPU, from /proc/self in clock ticks of 1/100 s (Linux's USER_HZ on x86-64), and
// the time spent painting, from the stage's before-paint and after-paint. Monitors are
// painted one after the other (clutter-stage-view.c, 50.0), but headless the first one
// painted in a frame took nearly all the time: it seems to wait for the GPU there. So
// paint is counted for all monitors together.
class Meter {
    constructor() {
        this._pid = read('/proc/self/stat').split(' ')[0]; // the main thread's id is the pid
        this._paintUs = 0;
        this._paints = 0;
        let start = 0;
        this._ids = [
            global.stage.connect('before-paint', () => {
                start = now();
            }),
            global.stage.connect('after-paint', () => {
                this._paintUs += now() - start;
                this._paints++;
            }),
        ];
    }

    sample() {
        const ticks = path => {
            const text = read(path);
            const f = text.slice(text.lastIndexOf(') ') + 2).split(' ');
            return Number(f[11]) + Number(f[12]); // utime and stime
        };
        return {
            at: now(),
            all: ticks('/proc/self/stat'),
            main: ticks(`/proc/self/task/${this._pid}/stat`),
            paintUs: this._paintUs,
            paints: this._paints,
        };
    }

    // What happened between two samples.
    static between(a, b) {
        const s = (b.at - a.at) / 1e6;
        return {
            seconds: s,
            shell: (b.all - a.all) / s,
            main: (b.main - a.main) / s,
            paintMs: (b.paintUs - a.paintUs) / 1000 / s,
            paints: (b.paints - a.paints) / s,
        };
    }

    destroy() {
        this._ids.forEach(id => global.stage.disconnect(id));
    }
}

export class Run {
    /**
     * @param {object} params
     * @param {object} params.lib - from loadLib()
     * @param {Function} params.say - logs one line
     * @param {number} [params.scale] - multiplies the measure key's turns (shorter test runs)
     * @param {Function} [params.onDone] - after it's all taken down
     */
    constructor({lib, say, scale = 1, onDone}) {
        this._lib = lib;
        this._say = say;
        this._scale = scale;
        this._onDone = onDone;
        this._stopped = false;
        this._timers = new Set();
        this._mode = 'split';
        this._showWhich = false;
        this._light = 0; // in LIGHT_ORDER
        this._measuring = false;
    }

    start() {
        try {
            this._start();
        } catch (e) {
            console.error(e);
            this.stop(`failed: ${e.message}`);
        }
    }

    _start() {
        const {Inhibitor, rain} = this._lib;
        // Keeps GNOME from blanking, and pauses Electric Dreams' own idle watch, so the
        // saver doesn't show meanwhile.
        this._inhibitor = new Inhibitor();
        this._inhibitor.hold();
        this._cover();
        // Monitors left to right; with one of each, every other one shows the mesh,
        // starting from a random one.
        this._order = [...this._surfaces].sort((a, b) => a.x - b.x || a.y - b.y);
        this._meshFirst = Math.random() < 0.5 ? 0 : 1;
        this._patch = new Patch(rain, this._lib.images, water => {
            // The water's layer is under the module's own, somewhere under a surface.
            for (let a = water._layer.get_parent(); a; a = a.get_parent()) {
                const surface = this._surfaces?.find(s => s.actor === a);
                if (surface)
                    return surface;
            }
            return null;
        });
        this._patch.onNew = state => this._patch.setWay(state, this._wayFor(state.surface));
        this._startScene();
        this._makeLabels();
        this._meter = new Meter();
        this._last = this._meter.sample();
        this._every(LOG_EVERY, () => this._log());
        this._after(LONGEST, () => this.stop('30 minutes are up'));
        this._say(`${clock()}: started; ${this._describeSides()}`);
        this._note(HELP, 10);
    }

    // The saver's own overlay, plain black, holding the keyboard.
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
                this._scene?.destroy();
                this._scene = null;
            },
        });
        made = true;
        const root = uiGroup.get_children().find(a => a.name === OVERLAY_NAME && !before.has(a));
        root?.connect('key-press-event', (_actor, event) => this._onKey(event));
    }

    _startScene() {
        const {createHost, Registry, Scene, Timebase, MODULES, MODE} = this._lib;
        const host = createHost();
        const registry = new Registry();
        MODULES.forEach(m => registry.register(m));
        this._scene = new Scene({
            registry, host, mode: MODE,
            timebase: new Timebase({now: () => host.now(), seed: Math.floor(Math.random() * 2 ** 32)}),
            motion: {reduced: false, speed: 1},
            layers: [{kind: 'background', ids: ['rain'], cycleSeconds: 0}],
            onError: (id, e) => this._say(`"${id}" failed to start: ${e.message}`),
        });
        this._scene.setSurfaces(this._surfaces);
        this._scene.start();
    }

    // On every monitor, above the Rain: which way it shows (bottom left, when asked for),
    // and notes in the middle.
    _makeLabels() {
        const style = 'color: rgba(255, 255, 255, 0.9); background-color: rgba(0, 0, 0, 0.6); ' +
            'border-radius: 8px; padding: 10px 14px; font-size: 16px;';
        this._labels = this._surfaces.map(surface => {
            const box = new St.Widget({layout_manager: new Clutter.BinLayout(), width: surface.width, height: surface.height});
            const which = new St.Label({
                style, visible: false,
                x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.END,
                margin_left: 32, margin_bottom: 32,
            });
            const note = new St.Label({
                style: `${style} font-family: monospace;`, visible: false,
                x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            });
            box.add_child(which);
            box.add_child(note);
            surface.actor.add_child(box);
            return {surface, which, note};
        });
        this._updateWhich();
    }

    _wayFor(surface) {
        if (this._mode !== 'split')
            return this._mode;
        return this._order.indexOf(surface) % 2 === this._meshFirst ? 'mesh' : 'today';
    }

    _describeSides() {
        if (this._mode !== 'split')
            return MODE_NAMES[this._mode];
        const ways = this._order.map(s => `${s.width}x${s.height}+${s.x}+${s.y}: ${this._wayFor(s)}`);
        return `one of each (${ways.join(', ')})`;
    }

    _updateWhich() {
        for (const {surface, which} of this._labels ?? []) {
            which.text = this._wayFor(surface) === 'mesh' ? 'Mesh: one mesh a monitor' : 'Today: an actor a drop';
            which.visible = this._showWhich;
        }
    }

    // Shows a note in the middle of every monitor for a while.
    _note(text, seconds = NOTE) {
        for (const {note} of this._labels) {
            note.text = text;
            note.show();
        }
        if (this._noteTimer)
            this._cancel(this._noteTimer);
        this._noteTimer = this._after(seconds, () => {
            this._noteTimer = 0;
            this._labels?.forEach(({note}) => note.hide());
        });
    }

    _setMode(mode) {
        this._mode = mode;
        for (const state of this._patch.ours)
            this._patch.setWay(state, this._wayFor(state.surface));
        this._updateWhich();
        this._restartLog();
    }

    _onKey(event) {
        if (event.get_key_symbol() === Clutter.KEY_Escape) {
            this._abort('stopped by a key');
            return Clutter.EVENT_STOP;
        }
        const key = String(event.get_key_unicode()).toLowerCase(); // GJS: a one-letter string
        if (key === 'q') {
            this._abort('stopped by a key');
            return Clutter.EVENT_STOP;
        }
        if (this._measuring) {
            this._note('Measuring: other keys wait. Esc stops.');
            return Clutter.EVENT_STOP;
        }
        switch (key) {
        case ' ':
            this._meshFirst = 1 - this._meshFirst;
            this._setMode('split');
            this._note('Swapped');
            this._say(`${clock()}: swapped; ${this._describeSides()}`);
            break;
        case '1':
        case '2':
        case '3': {
            const mode = {1: 'today', 2: 'split', 3: 'mesh'}[key];
            this._setMode(mode);
            this._note(MODE_NAMES[mode].replace(/^./, c => c.toUpperCase()));
            this._say(`${clock()}: ${this._describeSides()}`);
            break;
        }
        case 'l': {
            this._light = (this._light + 1) % LIGHT_ORDER.length;
            const held = LIGHT_ORDER[this._light];
            this._patch.holdLight(held);
            this._note(held ? `Light: ${held}` : 'Light: by the clock');
            this._say(`${clock()}: light ${held ?? 'by the clock'}`);
            this._restartLog();
            break;
        }
        case 'i':
            this._showWhich = !this._showWhich;
            this._updateWhich();
            this._say(`${clock()}: which is which ${this._showWhich ? 'shown' : 'hidden'}; ${this._describeSides()}`);
            break;
        case 'm':
            this._measure().catch(e => this._say(`measuring failed: ${e.message}`));
            break;
        case 'h':
            this._note(HELP, 10);
            break;
        }
        return Clutter.EVENT_STOP;
    }

    // Today's way and the mesh on every monitor, twice each.
    async _measure() {
        this._measuring = true;
        const before = this._mode;
        const turns = ['today', 'mesh', 'today', 'mesh'];
        const shell = {today: [], mesh: []};
        const seconds = Math.round(turns.length * (TURN.settle + TURN.measure) * this._scale);
        this._say(`${clock()}: measuring, ${seconds} s`);
        for (const [i, way] of turns.entries()) {
            this._setMode(way);
            this._note(`Measuring, ${i + 1} of ${turns.length}: ${MODE_NAMES[way]}`, (TURN.settle + TURN.measure) * this._scale);
            // One turn after the other, on purpose.
            // eslint-disable-next-line no-await-in-loop
            await this._sleep(TURN.settle * this._scale);
            this._restartLog();
            // eslint-disable-next-line no-await-in-loop
            await this._sleep(TURN.measure * this._scale);
            const r = this._take();
            shell[way].push(r.shell);
            this._say(`  measure ${i + 1}/${turns.length}, ${MODE_NAMES[way]}: ${this._describe(r)}`);
        }
        const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
        const summary = `today's way ${mean(shell.today).toFixed(0)}% of a core, the mesh ${mean(shell.mesh).toFixed(0)}%`;
        this._say(`${clock()}: measured: ${summary}`);
        this._measuring = false;
        this._setMode(before);
        this._note(`Shell: ${summary}`, 10);
    }

    // What happened since the last sample, and the next one starts now.
    _take() {
        const sample = this._meter.sample();
        const r = Meter.between(this._last, sample);
        r.buildMs = this._patch.builds ? this._patch.buildUs / this._patch.builds / 1000 : 0;
        this._last = sample;
        this._patch.buildUs = this._patch.builds = 0;
        return r;
    }

    _restartLog() {
        if (this._meter)
            this._take();
    }

    _describe(r) {
        const build = r.buildMs ? `; the mesh built in ${r.buildMs.toFixed(2)} ms a monitor a step` : '';
        return `Shell ${r.shell.toFixed(0)}% of a core (main thread ${r.main.toFixed(0)}%); painting ` +
            `${r.paintMs.toFixed(0)} ms a second over ${r.paints.toFixed(0)} frames (all monitors)${build}`;
    }

    _log() {
        if (this._measuring)
            return;
        const r = this._take();
        if (r.seconds < LOG_EVERY / 2)
            return;
        const light = LIGHT_ORDER[this._light] ?? 'by the clock';
        this._say(`${clock()} ${this._describeSides()}, light ${light}: ${this._describe(r)}`);
    }

    // Main-loop timers, all removed by stop().
    _after(seconds, fn) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.round(seconds * 1000), () => {
            this._timers.delete(id);
            fn();
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
        return id;
    }

    _every(seconds, fn) {
        const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            fn();
            return GLib.SOURCE_CONTINUE;
        });
        this._timers.add(id);
        return id;
    }

    _cancel(id) {
        if (this._timers.delete(id))
            GLib.Source.remove(id);
    }

    // A wait that stop() cancels: what waits then never resumes.
    _sleep(seconds) {
        return new Promise(resolve => this._after(seconds, resolve));
    }

    // Stops from a timeout, not inside a signal handler of something it destroys.
    _abort(why) {
        if (this._stopped || this._aborting)
            return;
        this._aborting = true;
        this._after(0, () => this.stop(why));
    }

    // Takes everything down. Safe to call more than once, and partway through.
    stop(why) {
        if (this._stopped)
            return;
        this._stopped = true;
        this._timers.forEach(id => GLib.Source.remove(id));
        this._timers.clear();
        this._scene?.destroy();
        this._scene = null;
        this._patch?.restore();
        this._patch = null;
        this._labels = null;
        this._overlay?.destroy();
        this._overlay = null;
        this._surfaces = null;
        this._meter?.destroy();
        this._meter = null;
        this._inhibitor?.destroy();
        this._inhibitor = null;
        this._say(`${clock()}: ${why}`);
        this._onDone?.();
    }
}
