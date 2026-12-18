// SPDX-License-Identifier: GPL-3.0-or-later
//
// Whether to reduce motion (decision D5, 2026-12-18): yes if GNOME's reduced-motion
// setting is on, or if animations are turned off. Reduced means slower and with longer
// fades, never still: a screensaver that stops moving can burn in.
//
// Checked in gsettings-desktop-schemas 50.0 and 51.0:
// - org.gnome.desktop.a11y.interface reduced-motion: 'no-preference' or 'reduce'.
//   (St only exposes it from 51, so it's read here with Gio.Settings in both.)
// - org.gnome.desktop.interface enable-animations: a boolean.
// A missing schema or key counts as "not reduced", rather than failing.

import Gio from 'gi://Gio';

const REDUCED_SPEED = 0.4;

function read(schemaId, key, get) {
    const schema = Gio.SettingsSchemaSource.get_default()?.lookup(schemaId, true);
    if (!schema?.has_key(key))
        return null;
    return get(new Gio.Settings({settings_schema: schema}), key);
}

/** @returns {object} {reduced, speed}, read each time the saver shows */
export function readMotion() {
    const reduce = read('org.gnome.desktop.a11y.interface', 'reduced-motion',
        (s, k) => s.get_string(k) === 'reduce');
    const animations = read('org.gnome.desktop.interface', 'enable-animations',
        (s, k) => s.get_boolean(k));
    const reduced = reduce === true || animations === false;
    return {reduced, speed: reduced ? REDUCED_SPEED : 1};
}
