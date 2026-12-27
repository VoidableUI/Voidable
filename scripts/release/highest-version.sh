#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Print the highest released version: the highest vX.Y.Z tag on the remote,
# without its "v". Other tags (step-reader-6, ui-v0.6.1) do not count.
#
#   scripts/release/highest-version.sh     # 0.10.0
#
# Asks the remote, not the checkout: a repeated run of an older release has to
# see the tags made since. Failing to read them, or finding none, is an error.
set -euo pipefail

REMOTE="${REMOTE:-origin}"
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

refs="$(git ls-remote --tags --refs "$REMOTE" 'refs/tags/v*')"
number='(0|[1-9][0-9]*)'
highest="$(sed -nE "s#^[0-9a-f]+[[:space:]]+refs/tags/v($number\.$number\.$number)\$#\1#p" <<<"$refs" \
  | sort -t . -k1,1n -k2,2n -k3,3n | tail -n 1)"
[ -n "$highest" ] || { echo "ERROR: no vX.Y.Z tag on $REMOTE" >&2; exit 1; }
echo "$highest"
