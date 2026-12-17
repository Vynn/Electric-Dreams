// SPDX-License-Identifier: GPL-3.0-or-later
/*
 * Which modules to load, in cycle order, and the defaults.
 * To add a module: make modules/<id>/module.js (and optional style.css), then add its id here.
 */
window.SAVER_CONFIG = {
  modules: ['aurora', 'orbits', 'clock'],
  start: 'aurora',          // first module when nothing is saved or in the URL (#clock)
  cycleSeconds: 300,        // 0 = stay on one module
  cycleChoices: [0, 30, 60, 300, 900, 1800],
  fadeMs: 1200,
  idleHideMs: 2500          // controls and cursor hide after this long without input
};
