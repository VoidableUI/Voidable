#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Decide whether this run may deploy the docs: only when no newer version is
# released, so that repeating an older run never puts the older docs back.
#
#   TAG=v0.8.0 scripts/release/pages-check.sh
#
# TAG is the version this run's commit belongs to: the one it releases, or,
# when it releases nothing (a docs-only push), the last one before it.
# Prints deploy=true or deploy=false (and appends it to $GITHUB_OUTPUT when
# set). An older version is not an error; tags that cannot be read are.
# It runs right before the deploy and not in the plan job, because "Re-run
# failed jobs" keeps the plan of the first attempt.
set -euo pipefail

TAG="${TAG:?set TAG}"
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

highest="$(scripts/release/highest-version.sh)"
if [ "$TAG" = "v$highest" ]; then
  deploy=true
  result="deploying the docs of $TAG, the highest version"
else
  deploy=false
  result="skipped: the docs are not deployed, because this run is for $TAG and v$highest is released"
fi
echo "$result"
echo "deploy=$deploy"
[ -z "${GITHUB_OUTPUT:-}" ] || echo "deploy=$deploy" >> "$GITHUB_OUTPUT"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || printf '### Pages\n\n%s\n' "$result" >> "$GITHUB_STEP_SUMMARY"
