// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: takes the spike's own extension off GNOME Shell's lists of enabled and
// disabled extensions, and touches nothing else in them. Shell keeps an extension on
// those lists after it's uninstalled (js/ui/extensionSystem.js, 50.1 and 51.0), so
// without this a spike installed again starts by itself at the next login. Taking it off
// the enabled list also stops it if it's running. install.sh and uninstall.sh run it:
//   gjs -m spikes/rain/forget.js <extension id>

import Gio from 'gi://Gio';
import System from 'system';

const [uuid] = ARGV;
if (!uuid) {
    printerr('usage: gjs -m forget.js <extension id>');
    System.exit(1);
}

const settings = new Gio.Settings({schema_id: 'org.gnome.shell'});
for (const key of ['enabled-extensions', 'disabled-extensions']) {
    const list = settings.get_strv(key);
    if (list.includes(uuid)) {
        settings.set_strv(key, list.filter(id => id !== uuid));
        print(`Taken off ${key}: ${uuid}`);
    }
}
Gio.Settings.sync();
