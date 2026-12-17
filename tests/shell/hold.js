// SPDX-License-Identifier: GPL-3.0-or-later
//
// Automation script for tools/nested.sh: keeps a nested Shell open for an hour so the
// extension can be tried by hand. Not shipped in the extension zip.

import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

// js/ui/scripting.js reads METRICS after run(); nothing is measured here.
export const METRICS = {};

export async function run() {
    await Scripting.sleep(60 * 60 * 1000);
}
