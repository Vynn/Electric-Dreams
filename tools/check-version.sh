#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Checks that the version is the same everywhere it's written down. The one source is
# "version-name" in extension/metadata.json. These must agree with it:
#   - README.md: "Current version: x.y.z"
#   - CHANGELOG.md: the newest released heading, "## x.y.z (date)" ("Unreleased" is
#     skipped)
#   - ROADMAP.md: the newest milestone marked "(released date)". Milestones are minor
#     versions (0.N.0) and patch builds don't get a heading, so only x.y is compared.
#     For an x.y.0 release, its date must also match the changelog's.
# Run by CI and before every commit. Needs only grep and sed: CI's schema job has no
# Python or jq.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
status=0
fail() {
    echo "FAIL: $1"
    status=1
}

# metadata.json keeps one key per line, so sed can read it without a JSON parser.
version="$(sed -n 's/^ *"version-name": *"\([^"]*\)".*/\1/p' "$root/extension/metadata.json")"
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "FAIL: extension/metadata.json has no version-name of the form x.y.z (found '$version')"
    exit 1
fi
minor="${version%.*}"

readme="$(grep -o -m1 'Current version: [0-9][0-9.]*[0-9]' "$root/README.md" | sed 's/^Current version: //' || true)"
[ "$readme" = "$version" ] ||
    fail "README.md says the current version is '${readme:-nothing}', metadata.json says $version"

# "## 0.2.0 (2026-12-17)" -> "0.2.0 2026-12-17"
changelog="$(grep -m1 -E '^## [0-9]+\.[0-9]+\.[0-9]+ \(' "$root/CHANGELOG.md" |
    sed -E 's/^## ([0-9.]+) \(([^)]*)\).*/\1 \2/' || true)"
changelog_version="${changelog%% *}"
changelog_date="${changelog#* }"
[ "$changelog_version" = "$version" ] ||
    fail "CHANGELOG.md's newest release is '${changelog_version:-nothing}', metadata.json says $version"

# "## Milestone 2: Skeleton, 0.2.0 (released 2026-12-17)" -> "0.2.0 2026-12-17"
roadmap="$(grep -E '^## Milestone .*\(released ' "$root/ROADMAP.md" | tail -1 |
    sed -E 's/.* ([0-9]+\.[0-9]+\.[0-9]+) \(released ([^)]*)\).*/\1 \2/' || true)"
roadmap_version="${roadmap%% *}"
roadmap_date="${roadmap#* }"
[ "${roadmap_version%.*}" = "$minor" ] ||
    fail "ROADMAP.md's newest released milestone is '${roadmap_version:-nothing}', metadata.json says $version"
if [ "$roadmap_version" = "$version" ] && [ "$roadmap_date" != "$changelog_date" ]; then
    fail "$version is dated $changelog_date in CHANGELOG.md but $roadmap_date in ROADMAP.md"
fi

if [ "$status" -eq 0 ]; then
    echo "Version $version: metadata.json, README.md, CHANGELOG.md and ROADMAP.md agree"
fi
exit "$status"
