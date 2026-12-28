#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# What the Containerfile installs, one step per layer:
#   install.sh system                 system packages (root)
#   install.sh toolchain <checkout>   the tools of mise.toml and tools/voidable/mise.toml
#   install.sh browsers <version>     Playwright's three engines at that version (root)
#   install.sh caches <checkout>      pnpm store, Go modules, Hex and Rebar
# <checkout> needs only the files the Containerfile copies.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

system() {
  echo 'Acquire::Retries "3";' > /etc/apt/apt.conf.d/80-retries
  # What the tasks call; what PHP is compiled with and Ruby gems compile against.
  apt-get update
  apt-get install -y --no-install-recommends \
    ca-certificates curl file fontconfig fonts-liberation git jq procps python3 unzip xz-utils zip zstd \
    autoconf bison build-essential pkg-config re2c \
    libbz2-dev libcurl4-openssl-dev libffi-dev libgmp-dev libicu-dev libncurses-dev libonig-dev \
    libreadline-dev libsqlite3-dev libssl-dev libxml2-dev libxslt1-dev libyaml-dev libzip-dev zlib1g-dev
  rm -rf /var/lib/apt/lists/*
  # The checkout may belong to another user than the one that runs the tasks.
  git config --system --add safe.directory '*'
}

toolchain() {
  cd "$1"
  # PHP is compiled. Leave out what nothing here uses; installing PEAR would also
  # make the build depend on pear.php.net.
  export PHP_EXTRA_CONFIGURE_OPTIONS="--without-pear --disable-gd --disable-fpm --disable-cgi --disable-phpdbg"
  mise install
  (cd tools/voidable && mise install)
  mise reshim
  # Every tool answers, so a broken one fails the build and not a test run.
  node --version
  pnpm --version
  ruby --version
  elixir --version
  php --version
  composer --version
  cd tools/voidable
  go version
  golangci-lint --version
}

browsers() {
  local cache
  cache="$(mktemp -d)"
  export PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npm_config_cache="$cache"
  apt-get update
  mise exec node -- npx -y "playwright@$1" install --with-deps chromium firefox webkit
  # Firefox's WebGL without a GPU, as in .mise/tasks/test/browser/install.
  apt-get install -y --no-install-recommends libegl1
  rm -rf /var/lib/apt/lists/* "$cache"
  # The theme's and the evals' tests look for a system Chromium here.
  ln -s "$(ls /opt/ms-playwright/chromium-*/chrome-linux*/chrome)" /usr/bin/chromium
  fc-cache -f
}

caches() {
  local work
  work="$(mktemp -d)"
  cp -a "$1/." "$work/"
  cd "$work"
  pnpm fetch
  (cd tools/voidable && go mod download)
  mix local.hex --force
  mix local.rebar --force
  cd /
  rm -rf "$work"
}

"$@"
