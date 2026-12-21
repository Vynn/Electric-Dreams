// SPDX-License-Identifier: GPL-3.0-or-later
//
// Rain, a background: a lush private garden out of focus behind a wet window, lit by the
// time of day. Rain spatters on fogged glass, gathers, and runs down it, clearing the fog
// (design/rain.html; decisions 9 to 11). It starts on dry glass, and again after a
// monitor is added or removed.
//
// The drops are simulated in drops.js, once for all monitors when the picture spans;
// water.js draws each monitor's part, with the shader in shader.js. light.js has the
// light through the day, between GNOME's own sunrise and sunset when it knows them.
//
// It needs hardware-accelerated drawing: software rendering is far too slow for a
// full-screen garden worked out for every pixel.

import GLib from 'gi://GLib';

import {makeRain} from './drops.js';
import {lightAt} from './light.js';
import {Water} from './water.js';

const FPS = 30;
const GRAIN_STEP = 0.2; // seconds between grain patterns; held still with reduced motion

function hourNow() {
    const now = GLib.DateTime.new_now_local();
    return now.get_hour() + now.get_minute() / 60 + now.get_second() / 3600;
}

// What the copies on every monitor share: the rain, which garden it is, and the light.
function begin(ctx, primaryHeight) {
    const common = {
        seed: ctx.random(),
        rain: makeRain({random: ctx.random, primaryHeight}),
        light: null,
        lightAt: -1,
    };
    common.sun = ctx.sun(sun => {
        common.sun = sun;
        common.lightAt = -1; // work the light out again on the next frame
    });
    return common;
}

export default {
    id: 'rain',
    kind: 'background',
    name: 'Rain',
    blurb: 'A garden through a rainy window',
    modes: ['per-monitor', 'span'],
    needs: ['hardware'],

    start(ctx, surface) {
        const {width, height} = surface;
        const span = surface.mode === 'span';
        const canvas = span ? {width: surface.canvas.width, height: surface.canvas.height} : {width, height};
        const place = span ? {x: surface.canvas.x, y: surface.canvas.y} : {x: 0, y: 0};
        const shared = span ? surface.shared : {};
        const common = shared.common ??= begin(ctx, span ? surface.primary.height : height);
        const {rain} = common;
        rain.addMonitor({...place, width, height});

        const water = new Water({
            actor: surface.actor, width, height, canvas, place, rain, seed: common.seed,
        });
        ctx.onStop(() => water.destroy());

        let lit = null;
        const draw = t => {
            // The light moves slowly; once a second is plenty.
            if (Math.floor(t) !== common.lightAt) {
                common.lightAt = Math.floor(t);
                common.light = lightAt(hourNow(), common.sun);
                // The face takes its tint from here: leaves in the light.
                ctx.theme.set({accent: common.light.leafHi});
            }
            if (lit !== common.light) {
                lit = common.light;
                water.setLight(lit);
            }
            const motion = t * ctx.motion.speed;
            rain.advance(motion);
            water.draw(motion, ctx.motion.reduced ? 1 : Math.floor(t / GRAIN_STEP) % 97);
        };

        draw(ctx.time());
        ctx.frame((_dt, t) => draw(t), {fps: FPS});
    },
};
