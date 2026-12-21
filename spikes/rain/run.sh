#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Measures the extension's Rain in a nested GNOME Shell: a window on your desktop, as
# tools/nested.sh opens, with a throwaway home under build/tmp/ and Electric Dreams packed
# and installed in it. spike.js shows the Rain and the Clock for about a minute and a half,
# logs "spike: ..." lines, takes everything down and ends, and Shell exits with it.
# SPIKE_UNTIL=10 ends it sooner (10, 50 or 90 seconds).
#
# More monitors: none can be added before the script starts, so this runs on the
# devkit window's own monitor. To measure on your own monitors instead, see install.sh.
# Needs the mutter-dev-bin package, as tools/nested.sh does.
#
# Everything Shell prints is also saved to build/tmp/spike.log, and a screenshot at the
# end of each window of time to build/tmp/spike-<name>.png (all replaced each run).
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
uuid='electric-dreams@vynn.github.io'
"$root/tools/pack.sh"
mkdir -p "$root/build/tmp"
home="$(mktemp -d "$root/build/tmp/spike-home.XXXXXX")"
trap 'rm -rf "$home"' EXIT

export XDG_CONFIG_HOME="$home/config"
export XDG_DATA_HOME="$home/data"
export XDG_CACHE_HOME="$home/cache"
export GSETTINGS_BACKEND=keyfile
export SPIKE_OUT="$root/build/tmp"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"
# Installed but not enabled: the spike shows its own scene, not the saver.
gnome-extensions install --force "$root/build/$uuid.shell-extension.zip"

log="$root/build/tmp/spike.log"
echo "Rain spike: up to a minute and a half. The window closes when it ends."
echo "Log: $log"
# Shell's own output and errors both go to the terminal and the log.
dbus-run-session -- gnome-shell --devkit --wayland \
    --automation-script "$root/spikes/rain/spike.js" 2>&1 | tee "$log"
