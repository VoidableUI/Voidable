#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Write release notes and (unless DRY_RUN) create or update the GitHub release.
#
#   VERSION=0.8.0 PREVIOUS_TAG=v0.7.0 scripts/release/github-release.sh [files...]
#
# Notes come from the conventional commits since PREVIOUS_TAG (for the first
# unified release, the newest legacy per-package tag). Re-running updates the
# existing release instead of failing, and publishes a draft that a failed run
# left behind. A server error or a lost connection is tried again (gh-retry.sh).
# At the end the release has to be published and hold the files. Needs GH_TOKEN
# with contents: write.
#
# Only the highest vX.Y.Z on the remote is marked as the latest release, which
# docs/public/install.sh downloads from. It is always said explicitly: left to
# itself, GitHub can pick an older version whose run is repeated.
set -euo pipefail

VERSION="${VERSION:?set VERSION}"
DRY_RUN="${DRY_RUN:-true}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${OUT:-$ROOT/release-artifacts}"
cd "$ROOT"
TAG="v$VERSION"
# shellcheck source=scripts/release/gh-retry.sh
source scripts/release/gh-retry.sh

mkdir -p "$OUT"
notes="$OUT/release-notes.md"
node scripts/release/notes.mjs "$VERSION" "${PREVIOUS_TAG:-}" "${SHA:-HEAD}" > "$notes"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo "### Release notes for $TAG"; echo; cat "$notes"; } >> "$GITHUB_STEP_SUMMARY"

if [ "$DRY_RUN" = "true" ]; then
  cat "$notes"
  echo "would    create GitHub release $TAG with $# file(s): $*"
  exit 0
fi

highest="$(scripts/release/highest-version.sh)"
latest=false
[ "$VERSION" != "$highest" ] || latest=true

# Looks again on every try: a failed one may have left a release or a draft.
# `gh release create` uploads to a draft and publishes it last, so a release that
# is there can be a draft with some of the files. It gets the files first and is
# published after them; --draft=false changes nothing on a published release.
publish_release() {
  find_release || return
  if [ "$release_found" = true ]; then
    [ "$#" -eq 0 ] || gh release upload "$TAG" "$@" --clobber || return
    gh release edit "$TAG" --draft=false --latest="$latest" --title "$TAG" --notes-file "$notes" || return
    result="updated  GitHub release $TAG"
  else
    gh release create "$TAG" --verify-tag --latest="$latest" --title "$TAG" --notes-file "$notes" "$@" || return
    result="created  GitHub release $TAG"
  fi
}

with_retry publish_release "$@"
check_release "$@"
echo "$result (latest: $latest, highest version: v$highest)"
