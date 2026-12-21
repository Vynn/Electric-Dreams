#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Installs the throwaway rain spike as its own extension in your GNOME session
# (~/.local/share/gnome-shell/extensions/), to measure the Rain on your real monitors.
# Run it yourself: it writes outside the project folder. Undo with
# spikes/rain/uninstall.sh. Electric Dreams itself isn't touched. Running it again
# replaces an earlier install.
#
# On Wayland, GNOME Shell only loads a newly installed or changed extension after you
# log out and back in. Then:
#   gnome-extensions enable electric-dreams-rain-spike@vynn.github.io
# The run starts 5 seconds later and covers every monitor for under a minute and
# a half; any key or click stops it early. Run uninstall.sh straight after, or it runs again at your
# next login. The results are the "spike:" lines in Shell's log:
#   journalctl --user -o cat /usr/bin/gnome-shell | grep 'spike:'
set -euo pipefail

uuid=electric-dreams-rain-spike@vynn.github.io
root="$(cd "$(dirname "$0")/../.." && pwd)"

# Lay the extension out in build/ (the files it imports, the study's code and the drop
# shapes sit beside it), then pack it.
stage="$root/build/rain-spike"
rm -rf "$stage"
mkdir -p "$stage/lib"
cp "$root/spikes/rain/ext/metadata.json" "$root/spikes/rain/ext/extension.js" \
    "$root/spikes/rain/bench.js" "$stage/"
cp "$root/extension/lib/compat.js" "$stage/lib/"
gjs -m "$root/spikes/rain/make-shapes.js" "$stage/shapes"
gjs -m "$root/spikes/rain/make-study.js" "$stage/study.js"
gnome-extensions pack "$stage" --force --out-dir="$root/build" \
    --extra-source=bench.js --extra-source=study.js --extra-source=lib --extra-source=shapes

# Off Shell's list of enabled extensions first, so an earlier install that was enabled
# doesn't make this one start by itself at the next login.
gjs -m "$root/spikes/rain/forget.js" "$uuid"
gnome-extensions install --force "$root/build/$uuid.shell-extension.zip"
echo "Installed. Log out and back in, then: gnome-extensions enable $uuid"
