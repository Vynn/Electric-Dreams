#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Runs the throwaway rain spike (spikes/rain/spike.js) in a nested GNOME Shell: a window
# on your desktop, as tools/nested.sh opens, with a throwaway home under build/tmp/.
# The extension isn't installed; the script draws the rain study's glass and drops for
# about 45 seconds in three stages (as tuned; the hardest gust; that, filled to the cap),
# logs "spike: ..." lines, takes everything down and ends, and Shell exits with it.
#
# More monitors: none can be added before the script starts, so this runs on the
# devkit window's own monitor. To measure on your own monitors instead, see install.sh.
# Needs the mutter-dev-bin package, as tools/nested.sh does.
#
# Everything Shell prints is also saved to build/tmp/spike.log, and a screenshot at the
# end of each stage to build/tmp/spike-<stage>.png (all replaced each run). The drop
# shapes and the study's code are written to build/tmp/spike-shapes/ first.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$root/build/tmp"
home="$(mktemp -d "$root/build/tmp/spike-home.XXXXXX")"
trap 'rm -rf "$home"' EXIT

export SPIKE_SHAPES="$root/build/tmp/spike-shapes"
gjs -m "$root/spikes/rain/make-shapes.js" "$SPIKE_SHAPES"
gjs -m "$root/spikes/rain/make-study.js" "$SPIKE_SHAPES/study.js"

export XDG_CONFIG_HOME="$home/config"
export XDG_DATA_HOME="$home/data"
export XDG_CACHE_HOME="$home/cache"
export GSETTINGS_BACKEND=keyfile
export SPIKE_OUT="$root/build/tmp"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"

log="$root/build/tmp/spike.log"
echo "Rain spike: about 45 seconds. The window closes when it ends."
echo "Log: $log"
# Shell's own output and errors both go to the terminal and the log.
dbus-run-session -- gnome-shell --devkit --wayland \
    --automation-script "$root/spikes/rain/spike.js" 2>&1 | tee "$log"
