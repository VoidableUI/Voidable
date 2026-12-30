/**
 * Which release of the library is loaded, for a host that checks whether a separately delivered bundle suits it
 * (`@voidable/ui/version`). A bundle built with version X suits when `compatibleSince <= X <= version`, compared as
 * numbers. Otherwise load it and warn that parts of it may look or work wrong. Both are `0.0.0` in a build that is not
 * a release: load the bundle then too, and warn that it could not be checked.
 *
 * No other module imports this one, so a page that does not ask pays nothing. The release writes the values
 * (scripts/release/stamp.mjs). Do not edit them.
 */

/** The version of this release, for example `1.2.3`. */
export const version: string = '0.0.0';

/** The oldest version whose documented API still works unchanged in this one: the last release with a breaking change. */
export const compatibleSince: string = '0.0.0';
