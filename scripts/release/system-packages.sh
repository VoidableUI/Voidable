#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Install Ubuntu packages in CI without depending on one mirror:
#   system-packages.sh <package>...
#
# apt moves on from a mirror that is dead, never from one that is slow, and the
# mirror next to GitHub's runners is at times so slow (100 kB/s) that the
# download takes longer than the job may. So each mirror gets a limited time to
# deliver, and then the next one goes on from there: apt keeps the packages that
# arrived whole. The last mirror gets longer, because there is none after it.
# Only the download is limited. Unpacking starts when everything is there, uses
# no network and is never interrupted.
#
# The mirrors are in a source list of its own in a temporary directory: apt's
# configuration on the machine is not changed.
#
#   VOID_APT_MIRRORS     mirrors to try, in order, separated by spaces
#   VOID_APT_LIMIT       seconds each mirror gets (90)
#   VOID_APT_LIMIT_LAST  seconds the last one gets (240)
#   VOID_APT_CODENAME    the Ubuntu release, instead of the one in /etc/os-release
set -euo pipefail

if [[ $# -eq 0 ]]; then
  echo "system-packages: no packages given" >&2
  exit 2
fi

# The first is what the runners use; the other two are run by others.
read -r -a mirrors <<< "${VOID_APT_MIRRORS:-http://azure.archive.ubuntu.com/ubuntu/ http://archive.ubuntu.com/ubuntu/ http://mirrors.edge.kernel.org/ubuntu/}"
limit="${VOID_APT_LIMIT:-90}"
limit_last="${VOID_APT_LIMIT_LAST:-240}"

sudo=()
if [[ $EUID -ne 0 ]]; then sudo=(sudo); fi
codename="$(. /etc/os-release && echo "${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}")"
codename="${VOID_APT_CODENAME:-$codename}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
chmod 755 "$work" # apt downloads as a user of its own, which reads the mirror's name here

# The address of the source is the file, so the package lists belong to every mirror alike.
signed="[signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg]"
for suite in "$codename" "$codename-updates" "$codename-security"; do
  echo "deb $signed mirror+file:$work/mirror.txt $suite main universe"
done > "$work/sources.list"

options=(
  -o "Dir::Etc::sourcelist=$work/sources.list"
  -o "Dir::Etc::sourceparts=/dev/null"
  -o "APT::Get::List-Cleanup=false" # leave the lists of the machine's own sources
  -o "APT::Update::Error-Mode=any"  # a list that did not arrive is an error, not a warning
  -o "Acquire::Languages=none"
  -o "Acquire::Retries=1"
  -o "Acquire::http::Timeout=15"
  -o "DPkg::Lock::Timeout=60"
)
# --no-upgrade: a runner has compilers and ICU's headers installed. Asking for the
# newest libatomic1 or libicu74 upgrades those with them (87 MB for WebKit), and the
# versions that are there serve the browsers as well.
install=(install -y --no-install-recommends --no-upgrade)

# Run apt-get for at most $1 seconds. `timeout` runs as root, inside sudo, so that it
# may stop apt-get.
bounded() {
  local seconds="$1"
  shift
  "${sudo[@]}" env DEBIAN_FRONTEND=noninteractive timeout -k 10 "$seconds" apt-get "${options[@]}" "$@"
}

# Lists and packages from the mirror in mirror.txt, together in $1 seconds.
download() {
  local end=$((SECONDS + $1)) left
  bounded "$1" update || return
  left=$((end - SECONDS))
  if ((left < 1)); then return 124; fi
  bounded "$left" "${install[@]}" --download-only "${packages[@]}"
}

packages=("$@")
failures=()
used=""
for i in "${!mirrors[@]}"; do
  mirror="${mirrors[i]}"
  seconds="$limit"
  if ((i == ${#mirrors[@]} - 1)); then seconds="$limit_last"; fi
  printf '%s\n' "$mirror" > "$work/mirror.txt"
  echo "system-packages: downloading from $mirror (at most $seconds s)"
  start=$SECONDS
  status=0
  download "$seconds" || status=$?
  if ((status == 0)); then
    used="$mirror"
    break
  fi
  # 124: stopped by timeout; 137: it had to be killed.
  if ((status == 124 || status == 137)); then
    reason="$mirror was too slow: not done after $seconds s"
  else
    reason="$mirror failed after $((SECONDS - start)) s: apt-get exited with $status (its message is above)"
  fi
  failures+=("$reason")
  echo "system-packages: $reason"
done

if [[ -z "$used" ]]; then
  {
    echo "::error title=System packages not installed::No mirror delivered the packages. $(printf '%s. ' "${failures[@]}")"
    echo "system-packages: could not download: ${packages[*]}"
  } >&2
  exit 1
fi

why="the first choice"
if ((${#failures[@]})); then
  why="$(printf '%s; ' "${failures[@]}")"
  why="${why%; }"
  echo "::warning title=Slow or broken package mirror::Used $used because $why"
fi
echo "system-packages: installing what came from $used ($why)"
"${sudo[@]}" env DEBIAN_FRONTEND=noninteractive apt-get "${options[@]}" "${install[@]}" --no-download "${packages[@]}"
