# Changelog

## Not released yet

The first version of `<void-editor>`, a Markdown editor that gives back what was not edited byte for byte.

- Markdown goes in and comes out through `value`. `void-input`, `void-change`, `void-selection-change` and `void-headings-change` tell of what happens.
- The Markdown itself in the same place, with the cursor kept (`view="markdown"`), and a read-only view (`readonly`).
- Commands for a toolbar (`run()`, `can()`), and what applies at the cursor (`active`).
- The list of headings of the whole document (`headings`, `headingAt()`, `goTo()`).
- Pictures load only once the application has answered for their address (`resolvePicture`).
- Pasted pages are cleaned. Works under a strict Content Security Policy and with Trusted Types.
- Keys as named actions that can be changed (`keys`). Shortcuts are off until `shortcuts` is set.

There is no toolbar, no search and no menu for tables yet.
