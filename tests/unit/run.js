// SPDX-License-Identifier: GPL-3.0-or-later
//
// Unit tests, run with plain gjs from the repository root:
//
//     gjs -m tests/unit/run.js
//
// Prints one line per test and exits with 1 if any failed. Nothing to install, and no
// GNOME Shell: these test the parts of the extension that don't import from Shell.

import System from 'system';

import {tests} from './harness.js';
import './core.test.js';
import './scene.test.js';
import './modules.test.js';
import './rain.test.js';
import './beat.test.js';

let failed = 0;
for (const {name, fn} of tests) {
    try {
        fn();
        print(`ok      ${name}`);
    } catch (e) {
        failed++;
        print(`FAILED  ${name}\n        ${e.message}`);
    }
}
print(`\n${tests.length - failed} of ${tests.length} passed`);
System.exit(failed ? 1 : 0);
