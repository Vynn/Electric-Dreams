#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Packs extension/ into build/electric-dreams@vynn.github.io.shell-extension.zip.
# gnome-extensions includes metadata.json, extension.js, stylesheet.css and the schema
# by itself; everything else has to be named with --extra-source.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$root/build"
gnome-extensions pack "$root/extension" \
    --force \
    --out-dir="$root/build" \
    --extra-source=lib \
    --extra-source=modules
echo "Packed: $root/build/electric-dreams@vynn.github.io.shell-extension.zip"
