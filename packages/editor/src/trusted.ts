// SPDX-License-Identifier: MIT
//
// A page can refuse strings where HTML is read (Trusted Types). This package reads HTML only into documents that
// run nothing and load nothing, under a policy a page can allow by its name.
interface Policy {
  createHTML(text: string): unknown;
}

let policy: Policy | null | undefined;

/** Reads HTML into a document of its own. Throws on a page that does not allow the policy. */
export function readHtml(text: string): Document {
  if (policy === undefined) {
    try {
      policy = (globalThis as { trustedTypes?: { createPolicy(name: string, rules: Policy): Policy } }).trustedTypes?.createPolicy('voidable-editor', { createHTML: (given) => given }) ?? null;
    } catch {
      policy = null;
    }
  }
  return new DOMParser().parseFromString((policy ? policy.createHTML(text) : text) as string, 'text/html');
}
