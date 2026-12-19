// SPDX-License-Identifier: GPL-3.0-or-later
//
// Every module the extension ships, and what the scene shows. Adding a saver is a
// folder in modules/ and a line here.

import aurora from './aurora/module.js';
import clock from './clock/module.js';

export const MODULES = [aurora, clock];

// Bottom first. One of each for now, so nothing cycles; rotating backgrounds comes in
// milestone 6, and choosing them with preferences in milestone 8.
export const LAYERS = Object.freeze([
    {kind: 'background', ids: ['aurora'], cycleSeconds: 0},
    {kind: 'face', ids: ['clock'], cycleSeconds: 0},
]);
