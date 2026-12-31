# shellcheck shell=bash
# SPDX-License-Identifier: MIT
#
# Sourced by github-release.sh and binaries-attach.sh, which both set TAG:
# try GitHub again when it fails for a moment, and check what the release holds.

# The pauses are for the whole script, not for each call: at most four more
# tries, and none that would start later than RETRY_WITHIN seconds after the
# first failure.
RETRY_WITHIN="${RETRY_WITHIN:-120}"
retry_pauses=(5 10 20 40)
retry_since=

# Whether an error message of gh is worth another try: a server error or a lost
# connection. The first HTTP status counts; gh adds later ones when it fails to
# clean up after the error.
is_transient() {
  local lost='error connecting to|connection (reset|refused|timed out)|broken pipe|unexpected EOF|: EOF|timeout|deadline exceeded|no such host|network is unreachable|stream error|server closed|GOAWAY'
  if [[ "$1" =~ HTTP\ ([0-9]{3}) ]]; then
    [[ "${BASH_REMATCH[1]}" == 5* ]]
  else
    grep -qiE "$lost" <<<"$1"
  fi
}

# with_retry <command...>: run it again as long as it fails with a transient
# error. A function given to it has to end with `|| return` after each step,
# because `set -e` does not work in here, and has to be safe to repeat.
with_retry() {
  local errors message status pause
  errors="$(mktemp)"
  while :; do
    status=0
    "$@" 2>"$errors" || status=$?
    message="$(<"$errors")"
    [ -z "$message" ] || printf '%s\n' "$message" >&2
    [ "$status" -ne 0 ] || break
    is_transient "$message" || break
    retry_since="${retry_since:-$SECONDS}"
    pause="${retry_pauses[0]:-}"
    if [ -z "$pause" ] || [ $((SECONDS - retry_since + pause)) -gt "$RETRY_WITHIN" ]; then
      echo "GitHub still fails; giving up" >&2
      break
    fi
    retry_pauses=("${retry_pauses[@]:1}")
    echo "GitHub failed; trying again in $pause s" >&2
    sleep "$pause"
  done
  rm -f "$errors"
  return "$status"
}

# Set release_found to true or false. A draft counts as found. Any other error
# than "not found" is a failure: it does not say that there is no release.
# shellcheck disable=SC2034 # read by the scripts
find_release() {
  local message
  if message="$(gh release view "$TAG" 2>&1 >/dev/null)"; then
    release_found=true
  elif [[ "$message" == *"release not found"* ]]; then
    release_found=false
  else
    printf '%s\n' "$message" >&2
    return 1
  fi
}

read_release() {
  release_json="$(gh release view "$TAG" --json isDraft,assets)"
}

# check_release [files...]: fail unless the release is published and holds these
# files, completely uploaded.
check_release() {
  with_retry read_release
  node scripts/release/github-release-check.mjs "$TAG" "$@" <<<"$release_json"
}
