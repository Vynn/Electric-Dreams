// SPDX-License-Identifier: GPL-3.0-or-later
//
// What every monitor shares while the saver shows: one start time and one random seed,
// so the same module draws the same thing on each monitor, and spanning (milestone 4)
// can line pictures up. Also the virtual canvas: the box around all monitors. Plain
// JavaScript with no Shell imports.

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
