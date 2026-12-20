// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway spike for plan decision 11, option C: the nested runner. run.sh opens a
// nested GNOME Shell (a window on your desktop) with this script, the way the CI smoke
// test runs, and Shell exits when it ends. What it measures is in bench.js; this steps
// the drops up to SPIKE_DROPS (500 by default) and logs "spike: ..." lines. A screenshot
// at the end of each stage goes to SPIKE_OUT (run.sh: build/tmp/).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

import {createShaderEffect} from '../../extension/lib/compat.js';
import {Bench} from './bench.js';

// js/ui/scripting.js reads METRICS after run(); the results are in the log instead.
export const METRICS = {};

const MAX_DROPS = Number(GLib.getenv('SPIKE_DROPS') ?? 500) || 500;
const LOBES = Number(GLib.getenv('SPIKE_LOBES') ?? 2);
const RAIN = Number(GLib.getenv('SPIKE_RAIN') ?? 30) || 30;     // spatters a second
const RUN_MASS = Number(GLib.getenv('SPIKE_RUN') ?? 60) || 60;  // units²: past this a drop may run
const OUT = GLib.getenv('SPIKE_OUT');
const say = text => console.log(`spike: ${text}`);

// The whole stage as a PNG in SPIKE_OUT, to see whether the water bends the scene.
// Shell.Screenshot.screenshot() and its _finish: shell-screenshot.h, Shell 50.0 and
// 51.0; Shell's own screenshot.js closes the stream afterwards, so this does too.
function shoot(name) {
    if (!OUT)
        return Promise.resolve();
    const file = Gio.File.new_for_path(GLib.build_filenamev([OUT, name]));
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    return new Promise(resolve => {
        new Shell.Screenshot().screenshot(false, stream, (shooter, result) => {
            try {
                shooter.screenshot_finish(result);
                say(`screenshot: ${name}`);
            } catch (e) {
                say(`screenshot failed: ${e.message}`);
            }
            stream.close(null);
            resolve();
        });
    });
}

export async function run() {
    // No perf helper is installed outside Shell's own test setup. Without this, Shell
    // logs "Failed to exit helper" when the script ends and exits with status 1.
    // disableHelperAutoExit(): js/ui/scripting.js:154, Shell 50.0 and 51.0.
    await Scripting.disableHelperAutoExit();

    const bench = new Bench({createShaderEffect, say, rain: RAIN, runMass: RUN_MASS});
    bench.start();
    say(`lobes ${LOBES}`);

    // Up to MAX_DROPS in steps: a second to settle, 15 measured, then a screenshot.
    for (const target of [100, Math.round(MAX_DROPS * 0.6), MAX_DROPS]) {
        bench.setStage({target, lobes: LOBES});
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep(1000);
        bench.resetCounters();
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep(15000);
        bench.report(`target ${target}`);
        // eslint-disable-next-line no-await-in-loop
        await shoot(`spike-${target}.png`);
    }

    bench.stop();
    await Scripting.sleep(1000);
    say('done');
}
