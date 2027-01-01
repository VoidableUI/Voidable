// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import '../../src/components/checklist-task.js';
import '../../src/messages/fr.js';
import type { VoidChecklistTask } from '../../src/components/checklist-task.js';

// What it looks like, the checkbox beside it and morphs need a real engine: tests/browser/specs/checklist.spec.ts.
async function mount(html: string) {
  document.body.innerHTML = html;
  const el = document.querySelector('void-checklist-task') as VoidChecklistTask;
  await el.updateComplete;
  return { el, mark: () => el.querySelector('[role="img"]')! };
}

afterEach(() => document.body.replaceChildren());

describe('void-checklist-task', () => {
  it('says its state in a word before the text, and is no control', async () => {
    const { el, mark } = await mount('<void-checklist-task>Run the tests</void-checklist-task>');
    expect(mark().getAttribute('aria-label')).toBe('To do');
    expect(mark().querySelector('svg')).toBeNull();
    expect(mark().compareDocumentPosition([...el.childNodes].find((n) => n.textContent === 'Run the tests')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    for (const name of ['role', 'tabindex', 'aria-disabled']) expect(el.hasAttribute(name), name).toBe(false);

    el.done = true;
    await el.updateComplete;
    expect(el.hasAttribute('done')).toBe(true);
    expect(mark().getAttribute('aria-label')).toBe('Done');
    expect(mark().querySelector('svg')).not.toBeNull();
  });

  it('takes the word from the messages of its language', async () => {
    const { mark } = await mount('<div lang="fr"><void-checklist-task done>Tester</void-checklist-task></div>');
    expect(mark().getAttribute('aria-label')).toBe('Terminé');
  });
});
