# Vendored A2UI conformance data

Test data copied unchanged from https://github.com/a2ui-project/a2ui (Apache-2.0, see `LICENSE`):

- commit: `1ff5fdafe9b0d2d8ea310ef5e7ebc7742e12bd9d`
- `core/adapter_conformance.yaml`, `core/accessibility.yaml` from `conformance/core/`
- `examples/*.json` from `catalogs/basic/v1/examples/`

These files are test data only: they are not in the published package (`files` in `package.json`). Never edit one to make a
case pass; update the commit above and the files together. `tests/conformance/` holds the harness that runs them.
