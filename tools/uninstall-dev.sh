#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Removes the extension from your own GNOME session. The opposite of install-dev.sh.
# Its settings stay in dconf; to clear them as well:
#   dconf reset -f /org/gnome/shell/extensions/electric-dreams/
set -euo pipefail

gnome-extensions uninstall electric-dreams@vynn.github.io
echo "Uninstalled. GNOME Shell drops it fully at your next login."
