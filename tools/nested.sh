#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Opens a nested GNOME Shell (a devkit session in a window) with Electric Dreams
# installed and enabled, without touching your own session's settings or extensions.
# Needs the mutter-dev-bin package.
#
# The nested Shell gets a throwaway home under build/tmp/ (deleted when it ends): its
# own extensions folder, and settings in a keyfile instead of your dconf database. The
# command itself is the one gjs.guide gives for GNOME 49 and later.
# (gnome-shell-test-tool --devkit would also work, but it always uses the Wayland display
# name "gnome-shell-test-display", so it fails while another instance of it is running.)
#
# The idle delay inside the nested session is 15 seconds, so the saver comes up quickly.
# Choose another (10 or more):  IDLE_DELAY=60 tools/nested.sh
# The extension's own default (3 minutes) and your session's setting don't change.
#
# More monitors, for spanning: Monitors -> Add monitor in the window's menu. Each opens
# in a window of its own; resizing a window resizes its monitor, and closing it unplugs
# it (mutter's mdk/ viewer, 50.0 and 51.0). Mutter's --virtual-monitor option isn't used:
# no window shows the monitors it adds (tried 2026-12-19).
#
# No gnome-session runs in the nested session, so the idle inhibitor can't be taken
# (a warning in the log says so) and the "stays quiet during a video" test can't be done
# here. Those need the real session: see docs/manual-tests.md.
#
# Close the window to end the session. Shell's log prints in this terminal.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
uuid='electric-dreams@vynn.github.io'
delay="${IDLE_DELAY:-15}"
if ! [[ "$delay" =~ ^[0-9]+$ ]] || [ "$delay" -lt 10 ]; then
    echo "IDLE_DELAY must be a whole number of seconds, 10 or more" >&2
    exit 1
fi

"$root/tools/pack.sh"

mkdir -p "$root/build/tmp"
home="$(mktemp -d "$root/build/tmp/nested-home.XXXXXX")"
trap 'rm -rf "$home"' EXIT

export XDG_CONFIG_HOME="$home/config"
export XDG_DATA_HOME="$home/data"
export XDG_CACHE_HOME="$home/cache"
export GSETTINGS_BACKEND=keyfile
mkdir -p "$XDG_CONFIG_HOME/glib-2.0/settings" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"

# Installs into $XDG_DATA_HOME/gnome-shell/extensions and compiles the schema there.
gnome-extensions install --force "$root/build/$uuid.shell-extension.zip"

# Enable the extension and set the idle delay, for this throwaway home only.
cat > "$XDG_CONFIG_HOME/glib-2.0/settings/keyfile" <<EOF
[org/gnome/shell]
enabled-extensions=['$uuid']

[org/gnome/shell/extensions/electric-dreams]
idle-delay=uint32 $delay
EOF

echo "Nested session: idle delay $delay s. Close the window to end it."
# A new D-Bus session, so the nested Shell doesn't clash with yours.
dbus-run-session -- gnome-shell --devkit --wayland
