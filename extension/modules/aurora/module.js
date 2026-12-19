// SPDX-License-Identifier: GPL-3.0-or-later
//
// Aurora, a background: soft light drifting and blending, from the browser prototype,
// drawn by a fragment shader (shader.js, through compat.js). JavaScript works out the
// colours (palettes.js) and where the blobs are (field.js), and passes them in.
//
// Settled in the design study (design/clock-over-aurora.html, 2026-12-18): drawn at
// 55 % brightness so a face over it stays readable, redrawn 30 times a second, and the
// colours always blending slowly from one theme to the next.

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

    start(ctx, surface) {
        const {width, height} = surface;
        // The shader replaces what this draws; it needs to draw something.
        const area = new St.Widget({width, height, style: 'background-color: black;'});
        const effect = createShaderEffect('Aurora', DECLARATIONS, CODE);
        area.add_effect(effect);
        surface.actor.add_child(area);

        // Per monitor: the field is centred in, and sized to, this monitor.
        const own = {x: 0, y: 0, width, height};
        const field = makeField(ctx.random);
        const start = Math.floor(ctx.random() * THEMES.length);
        let sharedAt = -1;

        effect.setUniform('u_size', [width, height]);
        effect.setUniform('u_grain', [GRAIN]);
        effect.setUniform('u_level', [LEVEL]);

        const draw = t => {
            const colors = paletteAt({t, start, fixed: FIXED_THEME, reduced: ctx.motion.reduced});
            effect.setUniform('u_base', colors.base);
            effect.setUniform('u_glow', colors.glow);
            colors.c.forEach((c, i) => effect.setUniform(`u_c${i}`, c));
            blobsOn(field, t * ctx.motion.speed, own, own)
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
