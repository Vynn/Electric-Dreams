// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway spike for plan decisions 11 and 12: the nested runner. run.sh opens a
// nested GNOME Shell (a window on your desktop) with this script, the way the CI smoke
// test runs, and Shell exits when it ends. What it runs and measures is in bench.js;
// this runs the stages ext/extension.js runs, shorter, and logs "spike: ..." lines. A
// screenshot at the end of each stage goes to SPIKE_OUT (run.sh: build/tmp/). The drop
// shapes and the study's code come from SPIKE_SHAPES (run.sh makes them with
// make-shapes.js and make-study.js). SPIKE_STAGES, if set, names the stages to run,
// separated by commas.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

import {createShaderEffect} from '../../extension/lib/compat.js';
import {Bench, STAGES} from './bench.js';

// js/ui/scripting.js reads METRICS after run(); the results are in the log instead.
export const METRICS = {};

const OUT = GLib.getenv('SPIKE_OUT');
const SHAPES = GLib.getenv('SPIKE_SHAPES');
const SETTLE = 3000;    // ms after a stage change before measuring
const MEASURE = 8000;   // ms measured a stage
const ONLY = GLib.getenv('SPIKE_STAGES')?.split(',');
const say = text => console.log(`spike: ${text}`);

// The whole stage as a PNG in SPIKE_OUT, to see the picture as Shell draws it.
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
    if (!SHAPES)
        throw new Error('SPIKE_SHAPES is not set; run this through run.sh');

    const study = await import(`file://${SHAPES}/study.js`);
    const bench = new Bench({createShaderEffect, say, study, shapesDir: SHAPES});
    bench.start();
    for (const stage of STAGES.filter(s => !ONLY || ONLY.includes(s.name))) {
        bench.setStage(stage);
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep(SETTLE);
        bench.resetCounters();
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep(MEASURE);
        bench.report(stage.label);
        // eslint-disable-next-line no-await-in-loop
        await shoot(`spike-${stage.name}.png`);
    }
    bench.stop();
    await Scripting.sleep(1000);
    say('done');
}
