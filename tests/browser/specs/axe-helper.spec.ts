// SPDX-License-Identifier: MIT
//
// helpers/axe.ts: axe runs in every engine after a query by name, and still reads the names it should.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

const violations = (page: Page, rule: string) => page.evaluate(async (id) => {
  const { violations, passes } = await (window as any).axe.run(document, { runOnly: [id] });
  return { violations: violations.length, passes: passes.length };
}, rule);

test('axe reads aria-labelledby after getByRole has', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(() => {
    document.body.innerHTML = '<main><p id="t">Title</p><div role="dialog" aria-labelledby="t">Text</div></main>';
  });
  await expect(page.getByRole('dialog', { name: 'Title' })).toHaveCount(1);
  await addAxe(page);
  expect(await violations(page, 'aria-dialog-name')).toEqual({ violations: 0, passes: 1 });
  // And it does look at the attribute: one that points at nothing is a violation.
  await page.evaluate(() => document.querySelector('[role=dialog]')!.setAttribute('aria-labelledby', 'nothing'));
  expect(await violations(page, 'aria-dialog-name')).toEqual({ violations: 1, passes: 0 });
});

test('axe reads a name set through ariaLabelledByElements', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(() => {
    document.body.innerHTML = '<main><p>Title</p><div role="dialog">Text</div></main>';
  });
  await addAxe(page);
  await page.evaluate(() => {
    (document.querySelector('[role=dialog]') as any).ariaLabelledByElements = [document.querySelector('p')];
  });
  await settle(page);
  expect(await violations(page, 'aria-dialog-name')).toEqual({ violations: 0, passes: 1 });
});
