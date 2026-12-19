// SPDX-License-Identifier: GPL-3.0-or-later
//
// What every monitor shares while the saver shows: one start time and one random seed,
// so the same module draws the same thing on each monitor, and the parts of a spanning
// picture line up. Also the virtual canvas, the box around all monitors, and the
// largest rectangle the monitors fully cover. Plain JavaScript with no Shell imports.

/**
 * A small, fast seeded generator (mulberry32, public domain).
 *
 * @param {number} seed - any 32-bit integer
 * @returns {Function} returns numbers from 0 (included) to 1 (excluded)
 */
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Mixes a key into a seed (FNV-1a), so each module gets its own sequence.
 *
 * @param {number} seed - the shared seed
 * @param {string} key - for example a module id
 * @returns {number} a 32-bit seed
 */
export function seedFor(seed, key) {
    let h = (0x811C9DC5 ^ seed) >>> 0;
    for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
}

export class Timebase {
    /**
     * @param {object} params
     * @param {Function} params.now - the current time in seconds (monotonic)
     * @param {number} params.seed - shared random seed
     */
    constructor({now, seed}) {
        this._now = now;
        this._start = now();
        this.seed = seed >>> 0;
    }

    /** @returns {number} seconds since the saver started */
    time() {
        return this._now() - this._start;
    }

    /**
     * @param {string} key - for example a module id
     * @returns {Function} a generator that gives the same sequence for the same key
     */
    rng(key) {
        return mulberry32(seedFor(this.seed, key));
    }
}

/**
 * @param {object[]} monitors - each with x, y, width and height
 * @returns {object} the box around them all: x, y, width, height
 */
export function canvasFor(monitors) {
    if (!monitors.length)
        return {x: 0, y: 0, width: 0, height: 0};
    const x = Math.min(...monitors.map(m => m.x));
    const y = Math.min(...monitors.map(m => m.y));
    const right = Math.max(...monitors.map(m => m.x + m.width));
    const bottom = Math.max(...monitors.map(m => m.y + m.height));
    return {x, y, width: right - x, height: bottom - y};
}

/**
 * Where one monitor sits in the canvas.
 *
 * @param {object} canvas - from canvasFor()
 * @param {object} monitor - with x and y
 * @returns {object} x and y of the monitor in the canvas, and the canvas size
 */
export function placeIn(canvas, monitor) {
    return {
        x: monitor.x - canvas.x,
        y: monitor.y - canvas.y,
        width: canvas.width,
        height: canvas.height,
    };
}

/**
 * The largest rectangle the monitors fully cover, with no gaps: where a spanning face
 * can go and always be seen (decision 8). Its edges can only be monitor edges, so it's
 * enough to try every pair of edges each way. A tie goes to the rectangle holding the
 * primary monitor's centre, then to the first found. From design/spanning.html.
 *
 * @param {object[]} monitors - each with x, y, width and height
 * @param {object} [primary] - the primary monitor, with x, y, width and height
 * @returns {object} x, y, width and height, in the monitors' coordinates
 */
export function largestCovered(monitors, primary) {
    if (!monitors.length)
        return {x: 0, y: 0, width: 0, height: 0};
    const edges = (pos, size) => [...new Set(monitors.flatMap(m => [m[pos], m[pos] + m[size]]))]
        .sort((a, b) => a - b);
    const xs = edges('x', 'width');
    const ys = edges('y', 'height');
    const inside = (x, y) => monitors.some(m =>
        x > m.x && x < m.x + m.width && y > m.y && y < m.y + m.height);
    // Whether each cell of the grid the edges make is on a monitor.
    const cells = xs.slice(0, -1).map((x, i) => ys.slice(0, -1).map((y, j) =>
        inside((x + xs[i + 1]) / 2, (y + ys[j + 1]) / 2)));
    const centre = primary
        ? {x: primary.x + primary.width / 2, y: primary.y + primary.height / 2}
        : null;
    const holds = r => !!centre && centre.x >= r.x && centre.x <= r.x + r.width &&
        centre.y >= r.y && centre.y <= r.y + r.height;

    let best = null;
    for (let i1 = 0; i1 < xs.length - 1; i1++) {
        for (let i2 = i1 + 1; i2 < xs.length; i2++) {
            for (let j1 = 0; j1 < ys.length - 1; j1++) {
                for (let j2 = j1 + 1; j2 < ys.length; j2++) {
                    let full = true;
                    for (let i = i1; full && i < i2; i++) {
                        for (let j = j1; full && j < j2; j++)
                            full = cells[i][j];
                    }
                    if (!full)
                        continue;
                    const r = {x: xs[i1], y: ys[j1], width: xs[i2] - xs[i1], height: ys[j2] - ys[j1]};
                    const size = r.width * r.height;
                    const hasPrimary = holds(r);
                    if (!best || size > best.size ||
                        (size === best.size && hasPrimary && !best.hasPrimary))
                        best = {r, size, hasPrimary};
                }
            }
        }
    }
    return best.r;
}
