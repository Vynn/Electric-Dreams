#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Headless GNOME Shell smoke test, for CI. It installs packages with apt and expects to
# run as root in a throwaway Ubuntu container (ubuntu:26.04 for GNOME 50, ubuntu:26.10
# for GNOME 51). Don't run it on your own machine; tools/nested.sh is the local way.
#
# Fails if the test script fails or times out, or if Shell's log has a JS error or
# warning, or a critical message, that names Electric Dreams. Other warnings are
# expected: the container has no gnome-session, NetworkManager, UPower and so on.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
log="$root/build/shell-test.log"

export DEBIAN_FRONTEND=noninteractive
apt-get update
# The CI plan's first open question is exactly which packages a headless Shell needs;
# this is the starting guess: libgl1-mesa-dri for software rendering, libglib2.0-bin
# for glib-compile-schemas (gnome-extensions install compiles the schema with it).
apt-get install -y --no-install-recommends \
    gnome-shell dbus libgl1-mesa-dri libglib2.0-bin python3 ca-certificates

# Mutter's test library, for the second monitor in smoke.js (MetaTest.TestMonitor). Its
# name carries Mutter's API version, libmutter-test-18 on 26.04 and libmutter-test-51 on
# 26.10 (Launchpad, 2026-12-18), so it's found from the libmutter Shell came with.
# dpkg-query also lists older libmutters it knows of but hasn't installed (CI run
# 50529051136 picked libmutter-10-0), so only the installed one counts.
mutter_api="$(dpkg-query -W -f='${db:Status-Status} ${Package}\n' 'libmutter-*-0' \
    | sed -n 's/^installed libmutter-\([0-9]*\)-0$/\1/p' | head -n 1)"
if [ -z "$mutter_api" ]; then
    echo "FAIL: can't tell which libmutter is installed"
    exit 1
fi
echo "Mutter API $mutter_api: installing libmutter-test-$mutter_api"
apt-get install -y --no-install-recommends "libmutter-test-$mutter_api"

gnome-shell --version
"$root/tools/pack.sh"

# GNOME Shell connects to the system D-Bus while starting (login manager, time limits)
# and gives up if there is none; a container has only the session bus that
# dbus-run-session starts below. An empty system bus is enough for the time limits.
mkdir -p /run/dbus
dbus-daemon --system --fork

# Shell decides whether logind exists by checking for /run/systemd/seats
# (haveSystemd() in js/misc/loginManager.js, the same at 50.0 and 51.0). If the folder
# exists, Shell asks the system bus for logind, which can't start in a container, and
# Shell exits. Without the folder Shell uses its built-in stand-in for logind.
# This relies on that check: if Shell changes it, this job fails and needs another way
# (for example a mock logind).
rm -rf /run/systemd/seats

# Mutter needs a private runtime dir for its Wayland socket.
XDG_RUNTIME_DIR="$(mktemp -d)"
chmod 700 "$XDG_RUNTIME_DIR"
export XDG_RUNTIME_DIR

# Lets tests/shell/smoke.js stand in for user activity (see resetIdletime() there).
export MUTTER_DEBUG_RESET_IDLETIME=1

status=0
timeout 300 dbus-run-session -- gnome-shell-test-tool --headless \
    --extension "$root/build/electric-dreams@vynn.github.io.shell-extension.zip" \
    "$root/tests/shell/smoke.js" >"$log" 2>&1 || status=$?
cat "$log"

if [ "$status" -ne 0 ]; then
    echo "FAIL: the Shell test exited with status $status (124 means it timed out)"
fi
if grep -E 'JS ERROR|JS WARNING|CRITICAL' "$log" | grep -qi 'electric'; then
    echo "FAIL: Shell's log has an error or warning naming Electric Dreams:"
    grep -E 'JS ERROR|JS WARNING|CRITICAL' "$log" | grep -i 'electric'
    status=1
fi
# An exception's own line doesn't name its file; the stack under it does.
if grep -E -A 12 'JS ERROR|JS WARNING' "$log" | grep -q '@file://.*electric-dreams@'; then
    echo "FAIL: Shell's log has a JavaScript error from Electric Dreams:"
    grep -E -A 12 'JS ERROR|JS WARNING' "$log" | grep -B 12 '@file://.*electric-dreams@'
    status=1
fi
# Cogl's own warnings when a shader fails (mutter cogl-pipeline-*-glsl.c, 50.0 and
# 51.0). They don't name the extension, so any of them fails the run.
if grep -qE 'Shader compilation failed|Failed to (link|compile) GLSL program' "$log"; then
    echo "FAIL: a shader failed to compile or link:"
    grep -A3 -E 'Shader compilation failed|Failed to (link|compile) GLSL program' "$log"
    status=1
fi
if ! grep -q 'smoke: passed' "$log"; then
    echo "FAIL: the test script didn't reach the end"
    status=1
fi
exit "$status"
