#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Opens a nested GNOME Shell (a devkit session in a window) with Electric Dreams
# installed and enabled, without touching your own session's settings or extensions.
# Needs the mutter-dev-bin package.
#
# It borrows gnome-shell-test-tool, which ships with gnome-shell: given --extension, it
# runs Shell with a throwaway home in a temporary folder, installs the zip there and
# enables it through a keyfile. tests/shell/hold.js just keeps the session open for an
# hour; close the window to end it sooner. Shell's log prints in this terminal.
#
# No gnome-session runs in the nested session, so the idle inhibitor can't be taken
# (a warning in the log says so) and the "stays quiet during a video" test can't be done
# here. Those need the real session: see docs/manual-tests.md.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
"$root/tools/pack.sh"

# A new D-Bus session, so the nested Shell doesn't clash with yours.
exec dbus-run-session -- gnome-shell-test-tool --devkit \
    --extension "$root/build/electric-dreams@vynn.github.io.shell-extension.zip" \
    "$root/tests/shell/hold.js"
