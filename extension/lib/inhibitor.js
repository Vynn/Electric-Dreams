// SPDX-License-Identifier: GPL-3.0-or-later
//
// Holds a gnome-session idle inhibitor while the saver shows, so GNOME doesn't blank the
// screen under it. Released when the saver closes.
//
// D-Bus calls, from gnome-session's org.gnome.SessionManager.xml:
//   Inhibit(app_id s, ignored u, reason s, flags u) -> inhibit_cookie u
//   Uninhibit(inhibit_cookie u)
// Flag 8 (1 << 3) is "idle", as in GNOME Shell's js/misc/gnomeSession.js at 50.0 and
// 51.0. Plain Gio.DBus calls are used rather than a proxy wrapper, because
// Gio.DBusProxy.makeProxyWrapper() changed its calling convention in GNOME 51.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const BUS_NAME = 'org.gnome.SessionManager';
const OBJECT_PATH = '/org/gnome/SessionManager';
const INTERFACE = 'org.gnome.SessionManager';
const INHIBIT_IDLE = 1 << 3;

export class Inhibitor {
    constructor() {
        this._cookie = 0;
        this._wanted = false;
        this._pending = false;
    }

    hold() {
        this._wanted = true;
        if (this._cookie || this._pending)
            return;

        this._pending = true;
        Gio.DBus.session.call(BUS_NAME, OBJECT_PATH, INTERFACE, 'Inhibit',
            new GLib.Variant('(susu)', ['Electric Dreams', 0, 'Screensaver is showing', INHIBIT_IDLE]),
            new GLib.VariantType('(u)'), Gio.DBusCallFlags.NONE, -1, null,
            (connection, result) => {
                this._pending = false;
                try {
                    [this._cookie] = connection.call_finish(result).deepUnpack();
                } catch (e) {
                    // The saver still shows; GNOME may then blank on its own schedule.
                    console.warn(`Electric Dreams: couldn't take an idle inhibitor: ${e.message}`);
                    return;
                }
                // Released (or destroyed) while the call was in flight.
                if (!this._wanted)
                    this._uninhibit();
            });
    }

    release() {
        this._wanted = false;
        if (this._cookie)
            this._uninhibit();
    }

    // A pending Inhibit call is deliberately not cancelled: gnome-session may already have
    // granted it, and only the reply carries the cookie needed to give it back. Its
    // callback sees _wanted === false and releases it.
    destroy() {
        this.release();
    }

    _uninhibit() {
        const cookie = this._cookie;
        this._cookie = 0;
        Gio.DBus.session.call(BUS_NAME, OBJECT_PATH, INTERFACE, 'Uninhibit',
            new GLib.Variant('(u)', [cookie]), null, Gio.DBusCallFlags.NONE, -1, null,
            (connection, result) => {
                try {
                    connection.call_finish(result);
                } catch (e) {
                    console.warn(`Electric Dreams: couldn't release the idle inhibitor: ${e.message}`);
                }
            });
    }
}
