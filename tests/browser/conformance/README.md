# Conformance suite

Holds Voidable to two outside sources, one entry per recommendation:

- [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance-src) (Chrome): each guide has an `expectations.md`, a list of recommendations.
- [Custom Elements Everywhere](https://github.com/webcomponents/custom-elements-everywhere): the cases a framework must pass to work with custom elements.

| Path | What |
| --- | --- |
| `vendor/` | The upstream text, unchanged, at the commits in `vendor/*/SOURCE.json` (Apache-2.0, licences beside it). Never edit it |
| `manifest.json` | The decision for every guide, recommendation and case |
| `manifest.test.mjs` | Holds the manifest to the vendored text and to the specs: `mise run test:conformance`, part of `mise run ci` |
| `specs/` | The tests written for this suite. They run with the browser suite: `mise run test:browser -- conformance` |
| `cee/` | One small app per framework: React, React through `@voidable/ui-react`, Vue, Svelte, Solid 1 and Angular |

## Manifest

`guides` has every upstream guide: `mapped` (its text is vendored and each recommendation has an entry), `n/a` (with a reason) or `pending` (applies, not mapped yet).

`recommendations` and `cases` have one entry each:

| Status | Meaning |
| --- | --- |
| `covered` | A spec in `tests/browser/specs/` proves it. `tests` names the file and the full title (describe blocks joined with ` › `). Read the spec before you write this |
| `test` | A test in `specs/` here, whose title starts with the entry's id (or with the id of another entry that says the same) |
| `failing` | That test exists and is an `expectedFailure`: a real defect, with a reason. The entry may also name tests of the part that works |
| `n/a` | It does not apply, or the library departs from it on purpose. A one-line reason |

`note` says where a test differs from the letter of the recommendation. An id ends in a hash of the text, so a reworded recommendation is a new one and has to be looked at again.

## Mapping a pending guide

1. Set its status to `mapped` in `guides`, and run `scripts/vendor.mjs` with checkouts at the pinned commits.
2. `mise run test:conformance` lists the recommendations without an entry, with their ids.
3. Add an entry for each, and tests where no spec proves it.

## Moving a pin

Run `node tests/browser/conformance/scripts/vendor.mjs <modern-web-guidance-src> <custom-elements-everywhere>` with checkouts at the new commits, then `mise run test:conformance`: it lists what is new, reworded and gone. A guide that is not mapped only shows as a changed line in `vendor/modern-web-guidance/index.json`.
