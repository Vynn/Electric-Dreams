// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: takes the glass shader and the simulation out of the rain study
// (design/rain.html) and writes them as a module, so the spike measures the study's own
// code and can't drift from it. Run with plain gjs (not inside Shell):
//   gjs -m spikes/rain/make-study.js <study.js to write>
// install.sh and run.sh run it. The module has GLASS_DECLARATIONS and GLASS_CODE (the
// Cogl snippet), and makeStudy(tune, performance), which returns the simulation: `tune`
// is the study's tuning by key, `performance` anything with a now() in milliseconds.
// Stops with an error if the study no longer has the parts it looks for.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

const [out] = ARGV;
if (!out) {
    printerr('usage: gjs -m make-study.js <study.js to write>');
    System.exit(1);
}

const here = Gio.File.new_for_uri(import.meta.url).get_parent();
const [, bytes] = here.resolve_relative_path('../../design/rain.html').load_contents(null);
const page = new TextDecoder().decode(bytes);

// The page from `from` up to (not including) `to`, each of which must be there.
function part(from, to) {
    const a = page.indexOf(from), b = page.indexOf(to, a);
    if (a < 0 || b < 0)
        throw new Error(`design/rain.html has no "${a < 0 ? from : to}"`);
    return page.slice(a, b);
}

const shader = part('const GARDEN_DECLARATIONS = `', '// This study\'s way of showing "wiped')
    .replace('const GLASS_DECLARATIONS', 'export const GLASS_DECLARATIONS')
    .replace('const GLASS_CODE', 'export const GLASS_CODE');
const simulation = part('const UNIT_H = 800;', '/* =====================================================================================\n * The drop shapes');

GLib.file_set_contents(out, `// SPDX-License-Identifier: GPL-3.0-or-later
// Made by spikes/rain/make-study.js from design/rain.html. Don't edit.
/* eslint-disable */
${shader}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);
// Cells in make-shapes.js's sheet: 32 trail pieces, then each clinging shape's 8 turns.
const spotCell = (shape, turn) => 32 + shape * 8 + turn;
export function makeStudy(tune, performance) {
${simulation}
return { UNIT_H, SHAPES, TAPERS, SETTLE, PREWARM, sim, simLayout, simStep, trailNow, headOf, spotNow, radiusOf, longOf, fastOf };
}
`);
print(`The study's shader and simulation written to ${out}`);
