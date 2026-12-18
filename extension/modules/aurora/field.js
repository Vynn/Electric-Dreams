// SPDX-License-Identifier: GPL-3.0-or-later
//
// Where Aurora's soft blobs are: the motion of the browser prototype, worked out here
// each frame and handed to the shader. No Shell imports, so the unit tests cover it.
//
// Each blob loops through three random waypoints (in hundredths of the canvas's longer
// side, from its centre) over 40 to 90 seconds, easing in and out of each, and the whole
// field turns once every four minutes.

export const BLOBS = 5;
export const TURN_SECONDS = 240;

const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t); // close to CSS ease-in-out

/**
 * @param {Function} random - from 0 to 1; ctx.random, so every monitor gets the same field
 * @returns {object[]} the blobs: waypoints, size, loop time and starting phase
 */
export function makeField(random) {
    const rand = (a, b) => a + random() * (b - a);
    return Array.from({length: BLOBS}, () => ({
        wp: Array.from({length: 3}, () => ({x: rand(-38, 38), y: rand(-28, 28), s: rand(0.7, 1.35)})),
        size: rand(70, 105),
        dur: rand(40, 90),
        phase: rand(0, 90),
    }));
}

/**
 * @param {object} blob - from makeField()
 * @param {number} t - seconds of motion
 * @returns {object} {x, y, s}: offset from the centre and scale, before the field turns
 */
export function blobAt(blob, t) {
    const u = ((((t + blob.phase) / blob.dur) % 1) + 1) % 1;
    const k = Math.min(2, Math.floor(u * 3));
    const f = ease(u * 3 - k);
    const a = blob.wp[k];
    const b = blob.wp[(k + 1) % 3];
    return {x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, s: a.s + (b.s - a.s) * f};
}

/**
 * The blobs as the shader wants them: centre and radius in pixels of one surface.
 *
 * @param {object[]} field - from makeField()
 * @param {number} t - seconds of motion (already slowed for reduced motion)
 * @param {object} canvas - {width, height}: what the field is centred in and sized to
 * @param {object} place - {x, y}: where this surface sits in the canvas
 * @returns {number[][]} one [x, y, radius] per blob
 */
export function blobsOn(field, t, canvas, place) {
    const unit = Math.max(canvas.width, canvas.height) / 100;
    const turn = (t / TURN_SECONDS) * Math.PI * 2;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return field.map(blob => {
        const at = blobAt(blob, t);
        const x = at.x * cos - at.y * sin;
        const y = at.x * sin + at.y * cos;
        return [
            canvas.width / 2 + x * unit - place.x,
            canvas.height / 2 + y * unit - place.y,
            (blob.size / 2) * at.s * unit,
        ];
    });
}
