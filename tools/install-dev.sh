#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Installs the packed extension into your own GNOME session
# (~/.local/share/gnome-shell/extensions/). Run it yourself: it writes outside the
# project folder. Undo with tools/uninstall-dev.sh.
#
# On Wayland, GNOME Shell only loads a newly installed extension after you log out and
# back in. Then enable it with:  gnome-extensions enable electric-dreams@vynn.github.io
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
"$root/tools/pack.sh"
gnome-extensions install --force "$root/build/electric-dreams@vynn.github.io.shell-extension.zip"
echo "Installed. Log out and back in, then: gnome-extensions enable electric-dreams@vynn.github.io"
