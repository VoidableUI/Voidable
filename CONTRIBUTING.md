# Contributing

Thanks for helping. This guide covers the workflow, the tests and releases. The conventions are in the docs: [API conventions](docs/src/content/docs/guides/conventions.mdx), [composition](docs/src/content/docs/guides/composition.mdx) (how a component is written with parts), [theming](docs/src/content/docs/getting-started/theming.mdx) and [skins](docs/src/content/docs/getting-started/skins.mdx).

## Workflow

All tooling runs through [mise](https://mise.jdx.dev). Do not call npm or pnpm directly.

```bash
mise run install   # install dependencies
mise run build     # build all packages
mise run test      # run tests
mise run lint      # ESLint with lit-a11y
mise run ci        # everything CI runs
mise run storybook # develop components in Storybook
mise run docs      # docs dev server
```

The first build downloads the STEP reader of `@voidable/model-viewer` (7 MB of WebAssembly, too large to commit) from a GitHub release and checks its SHA-256. It stays in `packages/model-viewer/step/.reader`, so later builds need no network.

Run `mise tasks` for the complete list. Run `mise run ci` before opening a pull request.

## Browser tests

`tests/browser` is a [Playwright](https://playwright.dev) suite that loads the built packages into Chromium, Firefox and WebKit and drives them with real input. CI runs it in parallel jobs, two shards for Chromium and four each for Firefox and WebKit (`browser (chromium 1/2)` and so on) and one for the performance budgets (`browser (perf)`), and the `browser` job passes when all of them do; `mise run ci` does not run it, because it would need browsers. To run one of those jobs locally, name the project: `VOID_BROWSERS=chromium mise run test:browser -- --project=chromium --shard=1/2`, or `--project=perf --no-deps`. Without `--project`, the first Chromium shard runs every test and the second none, because `perf` depends on `chromium` and Playwright does not shard a project another one depends on.

```bash
mise run test:browser:install                 # once: download the browsers (add -- --with-deps on Debian/Ubuntu)
mise run test:browser                         # build, then run every spec on every engine, then the perf budgets
VOID_BROWSERS=chromium mise run test:browser  # one engine
mise run test:browser -- specs/forms.spec.ts --project=firefox
mise run test:server                          # server-backed: starts the Rails, Phoenix and Laravel demos and drives each (needs Ruby, Erlang/Elixir and PHP from mise.toml)
VOID_SERVER_APPS=phoenix mise run test:server # one app (rails, phoenix, laravel)
mise run test:gem                             # the voidable-hotwire gem's own tests (needs Ruby)
mise run test:coverage                        # unit-test coverage per package (reported, not enforced)
```

Locally, an engine that is not installed or cannot load its system libraries is skipped with a warning; in CI every engine must run. If WebKit cannot run on your distribution, run Playwright's server in its Docker image and point the suite at it: `docker run --rm --network host --init mcr.microsoft.com/playwright:v1.66.1-noble npx -y playwright@1.66.1 run-server --port 3333 --host 127.0.0.1`, then `VOID_WEBKIT_WS=ws://127.0.0.1:3333/ mise run test:browser`. On a Linux machine with only a few fonts (a minimal Debian, a container) fontconfig may have no default `sans-serif`; WebKit then measures every inline element in the fallback font as 0px tall, and tests that hover or click an inline link time out as "element is not visible". Install the Playwright system libraries with `--with-deps` or a font such as `fonts-dejavu-core`, or alias `sans-serif`, `serif`, `monospace` and `system-ui` to an installed font in `~/.config/fontconfig/fonts.conf`. Without a GPU, Firefox draws WebGL (`specs/model-viewer.spec.ts`) only through EGL with Mesa's software driver, which Playwright does not install; without it those tests fail with `WEBGL_UNAVAILABLE`. On Debian and Ubuntu `mise run test:browser:install -- --with-deps` adds it (`libegl1`) when Firefox is among the engines; elsewhere install your distribution's Mesa EGL package, for example `mesa-libEGL` on Fedora. A failing run leaves traces and screenshots in `tests/browser/test-results/`; open one with `tests/browser/node_modules/.bin/playwright show-trace <trace.zip>`.

**Adding a test.** Put the markup in `tests/browser/pages/<name>.html` (a fragment; the server wraps it with the theme and `ui.js`, served at `/<name>`), or `pages/<name>.mjs` for a page that keeps server state. Write `specs/<area>.spec.ts` with `test`, `expect`, `load` and `settle` from `helpers/test.ts`. Wait on components, never on time: `settle(page)` resolves every `updateComplete` plus two frames, and `expect(...)` and `expect.poll` retry. Page errors and console errors fail a test automatically. So does a request to any host but this machine (`helpers/other-hosts.ts`, in this suite and the server suites): an outage elsewhere must not fail a run, so put the file next to the page or serve it from the app. Any use of browser storage fails it too (`helpers/browser-storage.ts`), and `mise run lint:browser-storage` looks for it in every file, docs and examples included: applications built with the library keep their settings in their database. Performance budgets live in `tests/browser/budgets.ts`: each timed figure is compared with the same work on a published release (the baseline, pinned in `tests/browser/baseline/package.json`), the two taking turns in one browser, so the machine does not decide the result; that file says when to move the baseline. The axe baseline is in `tests/browser/axe-baseline.json` (regenerate it with `VOID_UPDATE_AXE_BASELINE=1` after reviewing the change). A server-backed app is an entry in `tests/browser/server/apps.mjs` plus specs in `tests/browser/server/<app>/`.

**Expected failures.** A test for a known defect asserts the correct behaviour and starts with `expectedFailure('#61', 'what is wrong', { browsers? })`, keyed to `helpers/known-issues.ts`. It runs and is reported but does not turn the suite red, and when the defect is fixed the test passes, which Playwright reports as a failure until the marker is removed. Defects without an issue use an `untracked:` key until one is filed. Do not delete or skip a test because it fails. `VOID_RUN_EXPECTED=1 mise run test:browser` runs the marked tests as ordinary tests, which shows whether each still fails for the reason it names. The `browser`, `server` (Rails), `phoenix` and `laravel` jobs of `.github/workflows/ci.yml` must all pass before a release is tagged, because `release.yml` calls `ci.yml`.

**Conformance.** `tests/browser/conformance/` maps every recommendation of the pinned Modern Web Guidance guides, and every Custom Elements Everywhere case, to a test or a reason (`manifest.json`). Its specs run with the suite above; `mise run test:conformance` (part of `mise run ci`, no browser) fails when a recommendation has no entry or an entry names a test that does not exist, so renaming a spec or a test title it names means updating the manifest. `conformance/README.md` covers the statuses and how to move the pins.

**Overlay coverage.** `specs/overlays.spec.ts` covers each overlay on its own page (`pages/overlays.html`). `specs/overlay-stress.spec.ts` covers what only shows under load, with real input and on all three engines: four overlays nested (`pages/overlay-deep.html`), overlays inside `overflow: hidden`, transformed and scrolled containers, every overlay at all four viewport corners at 1440x900 and 390x844 (`pages/overlay-corners.html`, `?corner=tl|tr|bl|br&only=<kind>`), focus return when the opener was removed, a `void-close` the page cancels, the `detail.reason` of every close route, no leaked nodes, listeners, top-layer entries or scroll lock after fifty open and close cycles, and the same overlays through a Turbo, morphdom and Alpine morph while open. A failure that shows in one engine only is an expected failure whose `{ browsers: [...] }` names it.

**Server toolchains.** `mise run test:server` uses Ruby, Erlang/Elixir and PHP from `mise` when installed, and otherwise from `PATH` (as CI provides them through `ruby/setup-ruby`, `erlef/setup-beam` and `shivammathur/setup-php`, with versions read from `mise.toml`). Steps that touch a package registry (bundler, hex, composer) are retried up to three times, so a registry blip does not fail the run. The apps listen on 4520 (Rails), 4530 (Phoenix) and 4540 (Laravel), and the browser suite's server on 4417; set `VOID_RAILS_PORT`, `VOID_PHOENIX_PORT`, `VOID_LARAVEL_PORT` and `VOID_TEST_PORT` to run two checkouts side by side. A busy port fails the run and an existing server is never reused.

**In a container.** `ghcr.io/voidableui/voidable-build` has every tool and browser these tasks need, WebKit's libraries and the server toolchains included; `tools/build-image/README.md` shows how to run a task in it.

## Screen readers

`tests/browser/screen-readers` drives a real screen reader by script, VoiceOver on macOS and NVDA on Windows through [Guidepup](https://www.guidepup.dev), and asserts on what is spoken. The scenarios are data (a page and steps such as reach the next form control, activate, hear this) and each is replayed twice from the same definition: against the browser's accessibility tree in the normal browser suite (Linux, every engine, gating like any spec), and with the real screen reader.

```bash
mise run test:browser -- specs/screen-reader-tree.spec.ts   # the tree replay, any machine
mise run test:screen-readers:setup                          # once, on a Mac or a Windows machine: configure the OS, fetch the screen reader and browser
mise run test:screen-readers                                # then run the scenarios with the screen reader
mise run test:screen-readers -- --grep dialog               # one scenario
```

Do not type during a run: the screen reader owns the keyboard. A failure says which step, what was expected and the last phrases heard; every test also keeps a transcript (`spoken-phrases.json`), the spoken log, a trace and a video under `tests/browser/test-results-screen-readers/`. If the tree replay of the same scenario passes, the page is right and the wording is the screen reader's: widen the vocabulary in `screen-readers/words.ts`, never match a whole phrase. `tests/browser/screen-readers/README.md` has the tooling and versions, how to read a failure and how to add a scenario (markup on `pages/sr-<area>.html`, a `Scenario` in `scenarios.ts`, tree replay green first).

CI runs the real screen readers in `.github/workflows/screen-readers.yml` (macOS 15 with VoiceOver and WebKit, Windows Server 2025 with NVDA and Chromium) on pull requests that touch `packages/ui`, `packages/theme` or the screen-reader tests, weekly, and on demand. It is separate from `ci.yml`, has no `workflow_call`, and is not part of any release: it never gates a release. After a run, `mise run test:screen-readers:record -- <downloaded artifacts>` merges the results into `docs/src/data/screen-reader-results.json`, which the [accessibility statement](docs/src/content/docs/guides/accessibility-statement.mdx) shows; commit that file.

## Visual review

A component that works can still look wrong on a page. `tests/browser/shots` photographs the reference pages (`packages/storybook/stories/reference/`: dashboard, queue table, form, form with an open dialog, settings, empty states, a page over a photograph, a component sheet with every component in its variants, the three sizes and the eight colours, the interaction states hover, focus, pressed, disabled and invalid, every control in every state it can have, and each open overlay) at 1440x900 and 390x844, in dark and light, in every theme and skin the theme package ships (read from `packages/theme/dist/exports.json`, so a new theme or skin is captured without touching the tooling). The markup lives only in that directory; Storybook (Reference/Screens), the docs theme builder and the capture all render them.

```bash
mise run test:browser:install                 # once; VOID_BROWSERS=chromium fetches only Chromium
mise run shots                                # the whole matrix, then the gallery: tmp/shots/gallery/index.html
mise run shots -- --page sheet,form --theme void,paper --scheme dark --width 390   # filters (comma lists): --page --theme --skin --look --scheme --width
mise run shots -- --smoke                     # a few pages in the default theme and Loft
mise run shots:compare -- master              # before/after: master against the working tree
mise run shots:compare -- v0.3.0 master       # or two refs; add the same filters
mise run shots:check                          # check a gallery in Chromium: layout, keyboard, every view, axe
```

`shots:compare` builds each ref in a temporary git worktree (`mise run build` there), photographs it with this checkout's tooling (the ref needs none of this code) and writes `tmp/shots/compare/gallery/index.html`: the images that changed, worst first, each as side by side, an overlay slider and a highlighted difference, with a count of how many changed, plus `summary.md`. It retakes differing images and marks unstable ones in the same way as CI (below). Nothing but the gallery is a baseline: no screenshot is committed.

**States.** `reference/controls.js` works out every control and every state it can have (disabled alone, in a disabled group or in a disabled fieldset, invalid, keyboard focus, checked, pressed, selected or chosen, loading, open) from the Custom Elements Manifest, and makes the four `states-*` pages from them. A new control needs no entry: its attributes give its states, and the manifest's skeleton of its parts gives its markup. Write a sample in `SAMPLES` when that markup does not show the control as an application would. `tests/browser/specs/control-states.spec.ts` photographs each control at rest and in each state and fails when the two look the same, because the comparison of pull requests cannot: a state that was never drawn does not change. A state that is not drawn on purpose is listed there in `NOT_DRAWN` with the reason, and a known fault in `DEFECTS`; an entry whose state is drawn after all fails the test.

**Variants.** A few pages are also photographed right to left, in forced colours and with the browser's text at 200%, in the default theme (`VARIANTS` in `tests/browser/shots/pages.mjs`): `--page rtl-form`, `contrast-form`, `text-200-form`.

**Determinism.** A capture is repeatable on one machine: byte-identical, which two consecutive runs of the whole matrix (648 images) confirm, at any `--jobs`. It uses Chromium with software rendering (no GPU), hinting and LCD text off, sRGB, scale 1; partial raster off (it makes the antialiasing of a curve depend on earlier frames); a photograph during which Chromium collapsed the page to a 1x1 viewport for a moment (it can flip an anchored overlay to the other side) is discarded and taken again on a fresh page, at most four takes; when all four go wrong, the last one is kept and compared, and the run names it as not reliably taken (it happens on most photographs of a page many screens long, and on a busy machine on most photographs of any page taller than the viewport, so the long pages and the tooltip page are photographed in a viewport as tall as the page: `fit` in `pages.mjs`); animations and transitions finished, reduced motion, caret and scrollbars hidden; the Inter, JetBrains Mono and (for Paper's serif stack) Source Serif 4 faces bundled from `@fontsource-variable` and awaited with `document.fonts.ready`, so no network is used; a story photographed after its `play` function has run, and code after every grammar it needs has coloured it; images awaited, and the background of a box always painted under an image that covers it (Chromium leaves it out or not depending on when the image arrives, which shows in rounded corners); a fixed clock (2026-01-15T12:00:00Z), `en-US` and UTC; the data is in the HTML. It is not identical across machines (font rasterisation and the Chromium build differ), which is why nothing is stored.

**Pull requests.** CI's `visual` check photographs the pull request's base commit and the merged head on the same runner and compares them; so whatever the machine draws like is the same on both sides. The images are divided over parallel jobs, `visual (pages-dark)`, `visual (pages-light)`, `visual (stories-1-of-2)` and so on (`PARTS` in `tests/browser/shots/parts.mjs`, which the matrix in `ci.yml` repeats), each with the base and the head of its own images, and `visual` passes when all of them do. `BASE_SHA=<sha> mise run shots:ci -- --part pages-dark` runs one of them locally. An image that differs is photographed again, five times for the base and five times for the head: if any rendering of the base equals any rendering of the head, the page is unstable, not changed, and it is named in a warning and in the summary without failing the job; if none does, it changed. An image whose pixels differ, but none beyond the comparison's tolerance (a colour shifted by a few steps, say), changed slightly: it is named in a warning, the summary and the gallery with the largest difference in a channel, is not retaken, and does not fail the job. An image not reliably taken (see Determinism) is named in a warning and in the summary with the side it is about, whatever the comparison says about it, because two wrong pictures can be equal; it does not change the verdict. (More than 30 differing images in one job are a change, not noise: they are not retaken and all count as changed.) The before/after gallery of each job is uploaded as the `visual-review-<part>` artifact (unzip, open `index.html`) and a summary is written to the run page. The verdict: if the change touches `packages/theme/`, `packages/ui/src/`, `packages/storybook/stories/reference/` a difference is expected, the job reports it and passes, with a notice annotation that counts the changed images and names them by page, the most changed first, and the reviewer looks at the gallery. If it touches none of those, a change is an accident and the job fails, with an error annotation on the run that names the changed and removed images (the first twenty, with the size of each difference); a commit message trailer `Visual-Change: <why>` says it is intended and turns that failure into a pass. An image only the head has, such as a new story, has nothing to differ from: it is listed as new and does not fail the job. A removed one does. A change that can alter the look runs the full matrix and the stories, anything else only the smoke subset. The job runs on pull requests only: it is skipped in the release path, so it cannot hold up or fail a release.

The run says where its time went: each phase (install and build of the base, reference pages, Storybook build and stories of each side, comparison, retakes, gallery) prints its duration as it ends, and all of them are in a notice annotation, "Duration of the visual review", which can be read without a login. A phase has a limit of its own (`LIMITS` in `compare.mjs` and `capture.mjs`), and one that takes photographs is also stopped when an image takes three minutes or nothing has moved for three minutes (`STALLED` in `phases.mjs`). The job then fails with an error annotation that names the phase and the images it was still working on. Building the head is not among the phases: the mise task does it before the script starts.

**Reviewing a design change.** Run `mise run shots:compare -- <base>` and look at the changed images at both widths, both schemes, the default theme and Loft, before opening the pull request. A pull request that changes the theme says what changed and links or attaches the gallery.

**Stories.** `--stories` also photographs every Storybook story at the default theme (dark and light, both widths) for regression only (`--story charts-donut` takes only the stories whose id starts so, and no reference pages); they stay out of the gallery's main view. A story that throws is reported instead of photographed (Storybook's error screen names a random port and hashed files, so it never repeats): the capture fails, and in a comparison a throwing story fails the head but is only noted for the base. It needs `mise run storybook_build`.

## Lighthouse

`tests/lighthouse` runs [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) on the built docs site and asserts every audit by itself, so a failure names the audit and the page rather than a lower score.

```bash
VOID_BROWSERS=chromium mise run test:browser:install   # once: Chromium (or set CHROME_PATH)
mise run lighthouse                                    # build the docs, then every page
mise run lighthouse -- screens-desktop                 # one run: docs, screens-mobile or screens-desktop
mise run lighthouse:test                               # the levels and the report, no browser
```

It loads five docs pages as a phone and the five reference screens (`/theme/preview/?screen=<overview|table|form|settings|live>`) as a phone and as a desktop, once each. The results are in `tmp/lighthouse/`: `summary.md`, `junit.xml` (one test case per audit per page) and, for each run, Lighthouse's own reports in `.lighthouseci/`.

**Levels.** The base is LHCI's `lighthouse:all`: accessibility, best-practices, SEO and agentic-browsing audits are errors. Performance audits only warn, because `tests/browser/specs/perf.spec.ts` is the gate for speed. Search audits are off on the reference screens, which are `noindex`. Every audit that is a warning or off has its reason in `tests/lighthouse/levels.cjs`, and `lighthouse:test` fails when a new Lighthouse brings an audit with neither a level nor a reason. Lighthouse scores some accessibility audits as passed even when it lists offending elements (`INFORMATIVE` in the same file); those must list none.

**A failure.** Fix the component, the theme or the page. Turn an audit off only when it cannot apply to a static build, with the reason. The pages load Inter and JetBrains Mono from `@voidable/theme/fonts.css`, and layout shift depends on when the fonts arrive. The fallback fonts in `packages/theme/build/fonts.js` keep that shift under the limit; a `cumulative-layout-shift` failure that comes and goes points there first.

`.github/workflows/lighthouse.yml` runs it on pull requests and on pushes to `master`. It is separate from `ci.yml`, has no `workflow_call`, and does not gate a release.

## Tenets

These are enforced in review and partly by `lint:styles`, `lint:tokens`, `lint:undefined-tokens` and `lint:exports`:

- **No visual CSS in `@voidable/ui`.** Components are unstyled without a theme. All styling lives in `@voidable/theme`.
- **Light DOM only.** Components extend `VoidElement`; never use Shadow DOM. The exceptions are `<void-dialog>` and `<void-drawer>`, for the native `<dialog>`, and `<void-toast-container>`, for its two hidden live regions.
- **Tokens, not literals.** Use `var(--void-*)`; never hardcode color values. Tokens have no fallbacks in the component package.
- **Theme CSS uses tag and attribute selectors** (`void-button[color="error"]`), not BEM classes.
- **Idempotent registration.** Guard `customElements.define()` with `customElements.get()`.
- **No CSS imports in the `@voidable/ui` entry point.** Loading a theme is the consumer's job.
- **No external component dependencies.** Everything is built from scratch.
- **Naming:** `--void-*` properties, `void-*` elements and events, `Void*` classes.

## Commits

Use [conventional commits](https://www.conventionalcommits.org) (Angular convention): `feat:`, `fix:`, `docs:`, `chore:`, `ci:`. Scope to the package where possible, for example `feat(ui): add void-dialog`. Reference issues in the body (`Refs #12`).

## Releases

Releasing is automatic on merge, and every package shares one version number: the npm packages, `voidable-hotwire` (RubyGems), `live_voidable` (Hex) and `voidable/laravel` (Composer) are always released together at the same version, even a package with no changes.

**How the version is chosen.** On each push to `master`, `.github/workflows/release.yml` looks at the conventional commits since the last `vX.Y.Z` tag that touch `packages/**` (Storybook excluded) or the release workflow itself:

| Commits | Bump |
|---------|------|
| `feat` | minor |
| `fix`, `perf`, `revert` | patch |
| breaking (`type!:` or a `BREAKING CHANGE:` footer; only with the owner's authorization, see below) | major, but **minor** while the major version is 0 |
| anything else (`docs`, `chore`, `ci`, `test`, ...) | no release |

The highest bump wins. Docs-only pushes release nothing but redeploy the docs site and Storybook. The first unified release is 0.8.0 (above every earlier per-package version); after that the tags are plain `vX.Y.Z`.

**Nothing to bump by hand.** Every `package.json`, the gem's `VERSION` and `mix.exs` carry the placeholder `0.0.0` in the repository. The workflow stamps the computed version into its checkout before building, `pnpm pack` turns each `workspace:*` dependency into that exact version, and the gem's CDN pins derive from its own version. Composer needs no stamp: Packagist reads the tag on the `VoidableUI/laravel` mirror. `mise run lint:versions` (part of `mise run ci`) fails if a manifest holds a real version or a file hand-types one (a CDN URL, a Gemfile or `mix.exs` requirement, a demo pin): link to the latest release, derive the number, or leave it out. The entries `@voidable/ui/version` and `@voidable/theme/version` are stamped too, with the version and the oldest version compatible with it (see [Breaking changes](#breaking-changes)).

**What a release does**, in order: CI once; create and push the `vX.Y.Z` tag; publish `@voidable/theme` and `@voidable/ui`; publish the four npm adapters; push the gem, publish the Hex package and split `voidable/laravel` to its mirror; create the GitHub release with notes generated from the commits since the previous release; deploy the docs and Storybook.

### How to cut a release

1. Merge to `master` with at least one releasing commit (`feat:`, `fix:`, ...) under `packages/`. That is all: the push releases.
2. To see what would happen first, run `mise run release:plan` locally (prints the version and why), or `mise run release:dry-run` to build, pack and verify every package at that version without publishing anything.
3. To dry-run on GitHub, run the **Release** workflow manually (Actions, Release, Run workflow) with *dry run* ticked. It builds and packs everything, prints what would be published to the run summary, and publishes nothing.

### When a release fails partway

Fix the cause, then either use **Re-run failed jobs** on the failed run, or run the **Release** workflow manually on `master` with *dry run* unticked. The tag is created before anything is published, so the commit resolves to the same version again, and every step skips what is already on its registry. If `master` has moved on since, run the workflow from the release tag instead (*Use workflow from*: `v0.8.0`), which resumes exactly that release; the next push to `master` then releases the newer commits as the next version. Repeating the run of an older version is safe: only the highest version is marked as the latest GitHub release and deploys the docs, and the older run says in its summary that it skipped the deploy. Do not delete a published tag: a version number is never reused.

### Breaking changes

Do not mark commits with `type!:` or a `BREAKING CHANGE:` / `BREAKING-CHANGE:` footer. Those markers fail CI (the `breaking-changes` job, on the pull request and on the push) and stop the release before it tags, unless the owner has authorized the change by setting the admin-only repository variable `ALLOW_MAJOR_BUMP=true` (unset again after that release). Describe a breaking change with a `Breaking (0.x):` line in the commit body and an ordinary `feat:` or `fix:` subject; the release notes and the upgrade guide carry it from there.

**A missing line has a cost.** The release derives `compatibleSince` from these lines: the last release with a breaking commit under a published package. Applications read it from `@voidable/ui/version` and `@voidable/theme/version` to warn when a separately delivered bundle does not suit the Voidable they run. Leave the line out of a commit that renames, removes or changes documented API, and they show no warning for a bundle that breaks. The published version cannot be corrected afterwards, only followed by another.

- Start the line with `Breaking (0.x):`, in the body of a commit that touches the published package. In a pull request description alone, or in a commit that changes only docs or tests outside `packages/`, it does not count.
- Write no such line when nothing breaks, not even `Breaking (0.x): none`: every line counts, and one too many makes applications show a needless warning for bundles that work.
- `node scripts/release/version.mjs compatible-since` prints what the next release would say.

Check a branch before pushing with `mise run check:breaking` (default range `origin/master..HEAD`; pass another as `mise run check:breaking -- <range>`).

## Security

Please report vulnerabilities privately; see [SECURITY.md](SECURITY.md).
