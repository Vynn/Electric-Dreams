#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Installs the throwaway drops spike as its own extension in your GNOME session
# (~/.local/share/gnome-shell/extensions/): the Rain with its drops drawn today's way on
# one monitor and as one mesh on the other, to compare by eye. It uses the Electric
# Dreams installed there, which stays enabled, and needs it at commit ac158f4 (an actor
# a drop; later versions draw the mesh themselves): run tools/install-dev.sh from there. Run this
# yourself: it writes outside the project folder. Undo with spikes/drops/uninstall.sh.
# Running it again replaces an earlier install.
#
# On Wayland, GNOME Shell only loads a newly installed or changed extension after you
# log out and back in. Then:
#   gnome-extensions enable electric-dreams-drops-spike@vynn.github.io
# Every monitor is covered 3 seconds later. Keys: Space swaps sides; 1, 2 and 3 show
# today's way on both, one of each, or the mesh on both; L steps the light through the
# clock's, night, dawn, day and dusk; I shows which is which; M measures Shell's CPU
# both ways (80 s; best after a couple of minutes, once the glass has filled); H shows
# the keys; Esc stops. To see it again:
#   gnome-extensions disable electric-dreams-drops-spike@vynn.github.io
#   gnome-extensions enable electric-dreams-drops-spike@vynn.github.io
# Run uninstall.sh when you're done, or it shows again at your next login. What it logs
# (which side was which, Shell's CPU, time spent painting):
#   journalctl --user -o cat /usr/bin/gnome-shell | grep 'drops-ab:'
set -euo pipefail

uuid=electric-dreams-drops-spike@vynn.github.io
root="$(cd "$(dirname "$0")/../.." && pwd)"

stage="$root/build/drops-spike"
rm -rf "$stage"
mkdir -p "$stage"
cp "$root/spikes/drops/ext/metadata.json" "$root/spikes/drops/ext/extension.js" \
    "$root/spikes/drops/sidebyside.js" "$stage/"
gnome-extensions pack "$stage" --force --out-dir="$root/build" --extra-source=sidebyside.js

# Off Shell's list of enabled extensions first, so an earlier install that was enabled
# doesn't make this one start by itself at the next login.
gjs -m "$root/spikes/rain/forget.js" "$uuid"
gnome-extensions install --force "$root/build/$uuid.shell-extension.zip"
echo "Installed. Log out and back in, then: gnome-extensions enable $uuid"
