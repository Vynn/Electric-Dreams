// SPDX-License-Identifier: GPL-3.0-or-later
//
// Writes the Rain's images into extension/modules/rain/images/. Run it after changing
// tools/rain-images.js or the trail settings it reads, look at the new ones, and commit
// them. Plain gjs, not inside Shell:
//
//     gjs -m tools/make-rain-images.js

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {rainImages} from './rain-images.js';

const folder = Gio.File.new_for_uri(import.meta.url)
    .resolve_relative_path('../../extension/modules/rain/images').get_path();
GLib.mkdir_with_parents(folder, 0o755);
for (const {name, width, height, data} of rainImages()) {
    GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(data), GdkPixbuf.Colorspace.RGB, true, 8, width, height, width * 4)
        .savev(GLib.build_filenamev([folder, name]), 'png', [], []);
}
print(`Written to ${folder}`);
