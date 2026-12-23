#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Checks the project's own rules (CLAUDE.md), the ones extensions.gnome.org review and
# the unit tests depend on. Needs only bash, grep and gjs. Run from anywhere:
#
#     tools/check-rules.sh
#
# 1. Every source file starts with the SPDX licence line (JSON can't hold comments).
# 2. No Gtk, Gdk or Adw in what runs inside Shell (extension.js, lib/, modules/).
#    GdkPixbuf is another library, without them; Shell's own code imports it.
# 3. No Clutter, St, Meta, Shell, Cogl or Shell UI in prefs.js.
# 4. The core and the modules' arithmetic import nothing from gi:// or Shell, so the
#    unit tests run them under plain gjs.
# 5. No private Shell API: nothing reached through an underscore on Main or global.
# 6. Every JavaScript file parses as a module.
set -uo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root" || exit 1
problems=0
fail() {
    echo "FAIL: $*"
    problems=$((problems + 1))
}

# Files that must stay free of gi:// and Shell imports (rule 4).
PURE=(
    extension/lib/registry.js
    extension/lib/lineup.js
    extension/lib/theme.js
    extension/lib/timebase.js
    extension/lib/context.js
    extension/lib/context/*.js
    extension/lib/track.js
    extension/lib/scene.js
    extension/modules/*/palettes.js
    extension/modules/*/field.js
    extension/modules/*/shader.js
    extension/modules/*/logic.js
    extension/modules/*/settings.js
    extension/modules/*/light.js
    extension/modules/*/drops.js
    extension/modules/*/mesh.js
)

mapfile -t sources < <(find extension tests tools design spikes .github eslint.config.js .npmrc \
    -type f \( -name '*.js' -o -name '*.sh' -o -name '*.css' -o -name '*.xml' \
    -o -name '*.html' -o -name '*.yml' -o -name '.npmrc' \) | sort)

# 1
for f in "${sources[@]}"; do
    head -n 3 "$f" | grep -q 'SPDX-License-Identifier: GPL-3.0-or-later' ||
        fail "$f: no SPDX line in its first three lines"
done

# 2
shell_side=(extension/extension.js)
mapfile -t -O 1 shell_side < <(find extension/lib extension/modules -name '*.js' | sort)
for f in "${shell_side[@]}"; do
    grep -qE "from 'gi://(Gtk|Gdk|Adw)[?']" "$f" && fail "$f: Gtk, Gdk or Adw inside Shell"
done

# 3
if [ -f extension/prefs.js ] &&
    grep -qE "from 'gi://(Clutter|St|Meta|Shell|Cogl)|resource:///org/gnome/shell/ui" extension/prefs.js; then
    fail "extension/prefs.js imports Shell-only libraries"
fi

# 4
for f in ${PURE[*]}; do
    [ -f "$f" ] || continue
    grep -qE "from '(gi|resource)://" "$f" && fail "$f: imports from gi:// or Shell, but must stay plain JavaScript"
done

# 5
if grep -rnE '\b(Main|global)(\.[A-Za-z0-9]+)*\._[A-Za-z]' extension; then
    fail "private Shell API (above)"
fi

# 6
mapfile -t scripts < <(printf '%s\n' "${sources[@]}" | grep '\.js$')
parse_errors="$(gjs -c '
for (const path of ARGV) {
    const [, bytes] = imports.gi.Gio.File.new_for_path(path).load_contents(null);
    try {
        Reflect.parse(new TextDecoder().decode(bytes), {target: "module", source: path});
    } catch (e) {
        print(`${path}: ${e}`);
    }
}' "${scripts[@]}")"
if [ -n "$parse_errors" ]; then
    echo "$parse_errors" | sed 's/^/FAIL: /'
    problems=$((problems + 1))
fi

if [ "$problems" -ne 0 ]; then
    echo "Rules check: $problems problem(s)"
    exit 1
fi
echo "Rules check: ${#sources[@]} files, all rules met"
