// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: the nested runner. run.sh opens a nested GNOME Shell (a window on your
// desktop) with this script and Electric Dreams installed in it, the way the CI smoke test
// runs, and Shell exits when it ends. What it runs and measures is in bench.js; it logs
// "spike: ..." lines. A screenshot at the end of each of bench.js's windows of time goes
// to SPIKE_OUT (run.sh: build/tmp/). SPIKE_UNTIL, if set, ends it after that many seconds.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

import {Bench, WINDOWS, loadExtension} from './bench.js';

// js/ui/scripting.js reads METRICS after run(); the results are in the log instead.
export const METRICS = {};

const OUT = GLib.getenv('SPIKE_OUT');
const UNTIL = Number(GLib.getenv('SPIKE_UNTIL') ?? Infinity);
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
    const bench = new Bench({extension: await loadExtension(), say});
    bench.start();
    let at = 0;
    for (const {name, from, to} of WINDOWS.filter(w => w.to <= UNTIL)) {
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep((from - at) * 1000);
        bench.resetCounters();
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep((to - from) * 1000);
        bench.report(`${name}, ${from} to ${to} s`);
        // eslint-disable-next-line no-await-in-loop
        await shoot(`spike-${name}.png`);
        at = to;
    }
    bench.stop();
    await Scripting.sleep(1000);
    say('done');
}
