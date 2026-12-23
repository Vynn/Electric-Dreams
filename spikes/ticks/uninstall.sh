#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Removes the throwaway ticks spike from your GNOME session. The opposite of install.sh.
# It also takes the spike off Shell's lists of enabled and disabled extensions
# (../rain/forget.js), so a later install doesn't start by itself at login. It keeps no
# other settings, so nothing is left in dconf. Safe to run when the spike isn't installed.
set -euo pipefail

uuid=electric-dreams-ticks-spike@vynn.github.io
root="$(cd "$(dirname "$0")/../.." && pwd)"

gjs -m "$root/spikes/rain/forget.js" "$uuid"
if gnome-extensions list | grep -qxF "$uuid"; then
    gnome-extensions uninstall "$uuid"
    echo "Uninstalled. GNOME Shell drops it fully at your next login."
else
    echo "The spike isn't installed; nothing to remove."
fi
