#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Publish the built STEP reader as the GitHub release step-reader-$NUMBER
# (unless DRY_RUN).
#
#   NUMBER=3 SHA=<commit> scripts/release/step-reader.sh <dir>
#
# <dir> holds what `mise run model-viewer:step` made: step.wasm.gz,
# THIRD-PARTY.txt and checksums.txt. Its files are only checked and uploaded.
#
# A published file is never replaced, because packages pin it by its SHA-256:
# an existing tag or release stops this script. The release is never the
# "latest" one: docs/public/install.sh downloads the voidable tool from that,
# and it has to stay a vX.Y.Z. Needs GH_TOKEN with contents: write.
set -euo pipefail

NUMBER="${NUMBER:?set NUMBER}"
DRY_RUN="${DRY_RUN:-true}"
REMOTE="${REMOTE:-origin}"
DIST="$(cd "${1:?name the directory of the built files}" && pwd)"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
[[ "$NUMBER" =~ ^[1-9][0-9]*$ ]] || { echo "ERROR: not a number: $NUMBER" >&2; exit 1; }
SHA="$(git rev-parse "${SHA:-HEAD}^{commit}")"
TAG="step-reader-$NUMBER"

files=(step.wasm.gz THIRD-PARTY.txt)
[ "$(awk '{print $2}' "$DIST/checksums.txt")" = "$(printf '%s\n' "${files[@]}")" ] \
  || { echo "ERROR: checksums.txt must list exactly: ${files[*]}" >&2; exit 1; }
(cd "$DIST" && sha256sum --check --strict checksums.txt)
sum="$(awk '$2 == "step.wasm.gz" {print $1}' "$DIST/checksums.txt")"

# A failure to ask is a failure, not "there is none".
tags="$(git ls-remote --tags "$REMOTE" "refs/tags/$TAG")"
if [ -n "$tags" ]; then
  echo "ERROR: $TAG already exists; a published file is never replaced. Start a new run" >&2
  exit 1
fi

if [ "$DRY_RUN" = "true" ]; then
  result="would    publish $TAG at $SHA (step.wasm.gz sha256 $sum)"
else
  # Also finds a draft, which has no tag yet.
  if gh release view "$TAG" >/dev/null 2>&1; then
    echo "ERROR: the release $TAG already exists; a published file is never replaced. Start a new run" >&2
    exit 1
  fi
  notes="The STEP reader of \`@voidable/model-viewer\`, built from \`packages/model-viewer/step\` at $SHA. It is not a release of Voidable UI.

- SHA-256 of \`step.wasm.gz\`: \`$sum\`
- Hash of its sources (\`packages/model-viewer/scripts/step-sources.mjs\`): \`$(node packages/model-viewer/scripts/step-sources.mjs)\`

Check where it was built with \`gh attestation verify step.wasm.gz --repo VoidableUI/Voidable\`."
  gh release create "$TAG" --target "$SHA" --latest=false --title "STEP reader $NUMBER" --notes "$notes" \
    "$DIST/step.wasm.gz" "$DIST/THIRD-PARTY.txt" "$DIST/checksums.txt"
  latest="$(gh release view --json tagName --jq .tagName)"
  if [ "$latest" = "$TAG" ]; then
    echo "ERROR: $TAG became the latest release, which breaks install.sh. Mark the newest vX.Y.Z as the latest" >&2
    exit 1
  fi
  result="created  $TAG at $SHA (step.wasm.gz sha256 $sum); the latest release is still $latest"
fi
echo "$result"
# shellcheck disable=SC2016 # literal Markdown fences
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || printf '### STEP reader\n```\n%s\n```\n' "$result" >> "$GITHUB_STEP_SUMMARY"
