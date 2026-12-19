// SPDX-License-Identifier: GPL-3.0-or-later
//
// Aurora, a background: soft light drifting and blending, from the browser prototype,
// drawn by a fragment shader (shader.js, through compat.js). JavaScript works out the
// colours (palettes.js) and where the blobs are (field.js), and passes them in.
//
// Settled in the design study (design/clock-over-aurora.html, 2026-12-18): drawn at
// 55 % brightness so a face over it stays readable, redrawn 30 times a second, and the
// colours always blending slowly from one theme to the next.
//
// Spanning (design/spanning.html, 2026-12-18): one field across all monitors. Each
// monitor's copy draws its part of it: the same field, colours and time on every copy,
// with the blobs, glow and vignette laid out on the canvas. Per monitor, the canvas is
// the monitor itself.

import St from 'gi://St';

import {createShaderEffect} from '../../lib/compat.js';
import {DECLARATIONS, CODE} from './shader.js';
import {makeField, blobsOn} from './field.js';
import {THEMES, paletteAt} from './palettes.js';

const LEVEL = 0.55;
const FPS = 30;
const GRAIN = 0.08;
const GRAIN_STEP = 0.2; // seconds between grain patterns; held still with reduced motion
const FIXED_THEME = null; // a theme index to hold just one: a setting in milestone 8

export default {
    id: 'aurora',
    kind: 'background',
    name: 'Aurora',
    blurb: 'Soft light drifting and blending',
    modes: ['per-monitor', 'span'],

    start(ctx, surface) {
        const {width, height} = surface;
        // The shader replaces what this draws; it needs to draw something.
        const area = new St.Widget({width, height, style: 'background-color: black;'});
        const effect = createShaderEffect('Aurora', DECLARATIONS, CODE);
        area.add_effect(effect);
        surface.actor.add_child(area);

        // Where the field is laid out, and where this monitor sits in it.
        const span = surface.mode === 'span';
        const canvas = span ? {width: surface.canvas.width, height: surface.canvas.height} : {width, height};
        const place = span ? {x: surface.canvas.x, y: surface.canvas.y} : {x: 0, y: 0};
        const field = makeField(ctx.random);
        const start = Math.floor(ctx.random() * THEMES.length);
        let sharedAt = -1;

        effect.setUniform('u_size', [width, height]);
        effect.setUniform('u_origin', [place.x, place.y]);
        effect.setUniform('u_canvas', [canvas.width, canvas.height]);
        effect.setUniform('u_grain', [GRAIN]);
        effect.setUniform('u_level', [LEVEL]);

        const draw = t => {
            const colors = paletteAt({t, start, fixed: FIXED_THEME, reduced: ctx.motion.reduced});
            effect.setUniform('u_base', colors.base);
            effect.setUniform('u_glow', colors.glow);
            colors.c.forEach((c, i) => effect.setUniform(`u_c${i}`, c));
            blobsOn(field, t * ctx.motion.speed, canvas, place)
                .forEach((b, i) => effect.setUniform(`u_b${i}`, b));
            const grain = ctx.motion.reduced ? 1 : Math.floor(t / GRAIN_STEP) % 97;
            effect.setUniform('u_grain_seed', [grain]);
            effect.queue_repaint();

            // The face takes its tint from here; once a second is plenty.
            if (Math.floor(t) !== sharedAt) {
                sharedAt = Math.floor(t);
                ctx.theme.set({accent: colors.c[0]});
            }
        };

        draw(ctx.time());
        ctx.frame((_dt, t) => draw(t), {fps: FPS});
    },
};
