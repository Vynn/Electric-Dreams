#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Installs the throwaway ticks spike as its own extension in your GNOME session
# (~/.local/share/gnome-shell/extensions/), to find what keeps Shell busy while the saver
# shows on your real monitors. It uses the Electric Dreams installed there, which stays
# enabled: run tools/install-dev.sh first. Run this yourself: it writes outside the
# project folder. Undo with spikes/ticks/uninstall.sh. Running it again replaces an
# earlier install.
#
# On Wayland, GNOME Shell only loads a newly installed or changed extension after you
# log out and back in. Then:
#   gnome-extensions enable electric-dreams-ticks-spike@vynn.github.io
# The run starts 5 seconds later and takes about four and a half minutes. The first
# phase leaves your desktop as it is; then every monitor is covered, and any key or click
# stops it early. To profile the Rain as well, start this first, in a terminal; it waits
# for the run and samples Shell during the last phase:
#   sudo build/tmp/profile-shell.sh 245
# (a git-ignored helper). Keep your hands off the keyboard and mouse until it ends. Run
# uninstall.sh straight after, or it runs again at your next login. The results are the
# "tick-spike:" lines in Shell's log:
#   journalctl --user -o cat /usr/bin/gnome-shell | grep 'tick-spike:'
set -euo pipefail

uuid=electric-dreams-ticks-spike@vynn.github.io
root="$(cd "$(dirname "$0")/../.." && pwd)"

stage="$root/build/ticks-spike"
rm -rf "$stage"
mkdir -p "$stage"
cp "$root/spikes/ticks/ext/metadata.json" "$root/spikes/ticks/ext/extension.js" \
    "$root/spikes/ticks/phases.js" "$stage/"
gnome-extensions pack "$stage" --force --out-dir="$root/build" --extra-source=phases.js

# Off Shell's list of enabled extensions first, so an earlier install that was enabled
# doesn't make this one start by itself at the next login.
gjs -m "$root/spikes/rain/forget.js" "$uuid"
gnome-extensions install --force "$root/build/$uuid.shell-extension.zip"
echo "Installed. Log out and back in, then: gnome-extensions enable $uuid"
