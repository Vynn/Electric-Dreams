#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Removes the throwaway rain spike from your GNOME session. The opposite of install.sh.
# It keeps no settings, so nothing is left in dconf.
set -euo pipefail

uuid=electric-dreams-rain-spike@vynn.github.io
gnome-extensions uninstall "$uuid"
echo "Uninstalled. GNOME Shell drops it fully at your next login."
