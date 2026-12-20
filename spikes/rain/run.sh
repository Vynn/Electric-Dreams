#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Runs the throwaway rain spike (spikes/rain/spike.js) in a nested GNOME Shell: a window
# on your desktop, as tools/nested.sh opens, with a throwaway home under build/tmp/.
# The extension isn't installed; the script draws its own drops for about 50 seconds,
# logs "spike: ..." lines, takes everything down and ends, and Shell exits with it.
#
# More monitors: none can be added before the script starts, so this runs on the
# devkit window's own monitor. Options: SPIKE_DROPS (most drops, 500 by default),
# SPIKE_LOBES (lobes a drop, 2), SPIKE_RAIN (spatters a second, 30) and SPIKE_RUN (the
# size in units² past which a drop may run, 60; the primary monitor is 800 units
# high), for example
#   SPIKE_DROPS=800 spikes/rain/run.sh
# To measure on your own monitors instead, see install.sh.
# Needs the mutter-dev-bin package, as tools/nested.sh does.
#
# Everything Shell prints is also saved to build/tmp/spike.log, and a screenshot at the
# end of each stage to build/tmp/spike-<drops>.png (all replaced each run).
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$root/build/tmp"
home="$(mktemp -d "$root/build/tmp/spike-home.XXXXXX")"
trap 'rm -rf "$home"' EXIT

export XDG_CONFIG_HOME="$home/config"
export XDG_DATA_HOME="$home/data"
export XDG_CACHE_HOME="$home/cache"
export GSETTINGS_BACKEND=keyfile
export SPIKE_OUT="$root/build/tmp"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"

log="$root/build/tmp/spike.log"
echo "Rain spike: up to ${SPIKE_DROPS:-500} drops, ${SPIKE_LOBES:-2} lobes each. The window closes when it ends."
echo "Log: $log"
# Shell's own output and errors both go to the terminal and the log.
dbus-run-session -- gnome-shell --devkit --wayland \
    --automation-script "$root/spikes/rain/spike.js" 2>&1 | tee "$log"
