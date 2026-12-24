# The build image

`ghcr.io/voidableui/voidable-build` is a container with every tool and browser the repository's tasks need, so that `mise run ci`, `mise run test:browser`, `mise run test:server` and `mise run shots:compare` run anywhere a container does. It holds nothing of the repository itself: bring a checkout.

```sh
docker run --rm -it --init -v "$PWD:/src:ro" ghcr.io/voidableui/voidable-build:latest \
  bash -c 'cp -a /src ~/checkout && cd ~/checkout && mise run ci'
```

On a machine with few CPUs, set `MISE_JOBS` to their number: mise runs eight tasks at once by default, which can starve tests that have a time limit.

## Contents

- The tools of `mise.toml` (Node, npm, pnpm, Ruby, Erlang, Elixir, PHP with Composer) and of `tools/voidable/mise.toml` (Go, golangci-lint), installed by mise.
- Playwright's Chromium, Firefox and WebKit in `/opt/ms-playwright`, at the version `pnpm-lock.yaml` resolves to, with their system libraries. `/usr/bin/chromium` is that Chromium.
- The Liberation fonts, as `sans-serif`, `system-ui`, `serif` and `monospace`.
- Warm caches: the pnpm store, the Go modules, Hex and Rebar.

The image runs as uid 1000 (`builder`), because Firefox does not start as root in another user's home. Everything is found through `PATH`, `HOME` and fixed paths, so it also works where a runner passes on no other variable. It is linux/amd64 only and has no secrets in it.

## Tag

`tools/build-image/tag` prints the tag: a hash of both `mise.toml` files, the Playwright version and the files of this directory that go into the image. The warm caches are not in the hash: a dependency that is newer than the image is downloaded when it is needed.

Pin a tag or a digest. When `mise.toml` or Playwright changes, use the tag of that commit; with an older image mise downloads the missing tools, and Playwright does not start without its browsers.

## Publishing

`.github/workflows/build-image.yml` runs when one of those inputs changes. A pull request builds the image and runs `tools/build-image/check` in it; `master` also publishes `:<tag>` and `:latest`, unless that tag exists. Starting the workflow by hand on `master` builds and publishes the same tag again, which is how the image gets newer system packages. It gates no release.

## Comparing screenshots in a shallow checkout

`mise run shots:compare -- <base>` needs the base commit. A checkout with only one commit fetches it first:

```sh
git fetch --depth 1 https://github.com/VoidableUI/Voidable.git master
mise run shots:compare -- FETCH_HEAD
```
