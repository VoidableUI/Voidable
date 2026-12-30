import '@voidable/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VOID_A2UI_CATALOG_IDS, VoidA2uiSurface } from '../src/index.js';
import { fromNativeValue, toNativeValue } from '../src/datetime.js';
import { markdownBlocks } from '../src/markdown.js';

type Json = Record<string, unknown>;

async function flush(el: VoidA2uiSurface): Promise<void> {
  for (let i = 0; i < 2; i++) {
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function show(components: Json[], dataModel: Json = {}) {
  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  el.strict = true;
  const errors: { code: string; message: string }[] = [];
  el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
  document.body.append(el);
  el.processPayload([
    {
      version: '1.0',
      createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components, dataModel, sendDataModel: true },
    },
  ]);
  await flush(el);
  const model = () => (el.getDataModel() as { surfaces: Record<string, Json> }).surfaces.s;
  const update = async (path: string, value: unknown) => {
    el.processPayload([{ version: '1.0', updateDataModel: { surfaceId: 's', path, value } }]);
    await flush(el);
  };
  return { el, errors, model, update };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('accessibility attributes', () => {
  it('names and describes a button, and follows its bindings', async () => {
    const { el, errors, update } = await show(
      [
        {
          id: 'root',
          component: 'Button',
          child: 't',
          action: { event: { name: 'mute' } },
          '@accessibility': { label: { '@path': '/label' }, description: 'Silences this conversation', hidden: { '@path': '/hidden' } },
        },
        { id: 't', component: 'Text', text: 'Mute' },
      ],
      { label: 'Mute audio', hidden: false },
    );
    const button = el.querySelector('void-button')!;
    expect(errors).toEqual([]);
    expect(button.getAttribute('aria-label')).toBe('Mute audio');
    expect(button.getAttribute('aria-description')).toBe('Silences this conversation');
    expect(button.hasAttribute('aria-hidden')).toBe(false);

    await update('/label', 'Unmute audio');
    await update('/hidden', true);
    expect(button.getAttribute('aria-label')).toBe('Unmute audio');
    expect(button.getAttribute('aria-hidden')).toBe('true');
    // Hidden from assistive technology, so it must not take focus.
    expect(button.hasAttribute('inert')).toBe(true);

    await update('/hidden', false);
    expect(button.hasAttribute('aria-hidden')).toBe(false);
    expect(button.hasAttribute('inert')).toBe(false);
  });

  it('gives a named text a role that may be named, and makes it live', async () => {
    const { el } = await show([
      { id: 'root', component: 'Text', text: 'Connection lost', '@accessibility': { label: 'Critical alert', live: 'assertive' } },
    ]);
    const text = el.querySelector('.void-a2ui-text')!;
    expect(text.getAttribute('aria-live')).toBe('assertive');
    expect(text.getAttribute('aria-label')).toBe('Critical alert');
    expect(text.getAttribute('role')).toBe('group');
  });

  it('puts an explicit name and description on the control inside a field, over the visible label', async () => {
    const { el } = await show(
      [
        { id: 'root', component: 'Column', children: ['plain', 'named'] },
        { id: 'plain', component: 'TextField', label: 'Email', value: { '@path': '/a' }, '@accessibility': { description: 'A work address' } },
        { id: 'named', component: 'TextField', label: 'Mail', value: { '@path': '/b' }, '@accessibility': { label: 'Billing email' } },
      ],
      { a: '', b: '' },
    );
    const [plain, named] = el.querySelectorAll('input');
    expect(plain.getAttribute('aria-description')).toBe('A work address');
    expect(plain.hasAttribute('aria-labelledby')).toBe(true);
    expect(named.getAttribute('aria-label')).toBe('Billing email');
    expect(named.hasAttribute('aria-labelledby')).toBe(false);
    expect(el.querySelector('.void-a2ui-field > label[for]')?.textContent).toBe('Mail');
  });

  it('keeps a decorative icon hidden and names one that has a label', async () => {
    const { el } = await show([
      { id: 'root', component: 'Row', children: ['a', 'b'] },
      { id: 'a', component: 'Icon', name: 'star' },
      { id: 'b', component: 'Icon', name: 'star', '@accessibility': { label: 'Favourite' } },
    ]);
    const [a, b] = el.querySelectorAll('.void-a2ui-icon');
    expect(a.getAttribute('aria-hidden')).toBe('true');
    expect(b.getAttribute('role')).toBe('img');
    expect(b.getAttribute('aria-label')).toBe('Favourite');
  });
});

describe('Markdown', () => {
  const render = async (text: string) => (await show([{ id: 'root', component: 'Text', text }])).el;
  const visible = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

  // The cases of conformance/adapter/markdown_subset.yaml.
  it('renders emphasis, headings, lists and code', async () => {
    let el = await render('This is *italic* and **bold** text.');
    expect(visible(el)).toBe('This is italic and bold text.');
    expect([el.querySelector('em')?.textContent, el.querySelector('strong')?.textContent]).toEqual(['italic', 'bold']);
    el = await render('# Header 1\n## Header 2');
    expect([el.querySelector('h1')?.textContent, el.querySelector('h2')?.textContent]).toEqual(['Header 1', 'Header 2']);
    el = await render('- Item 1\n- Item 2\n- Item 3');
    expect([...el.querySelectorAll('ul > li')].map((li) => li.textContent)).toEqual(['Item 1', 'Item 2', 'Item 3']);
    el = await render('Use the `a2ui` command to start.');
    expect(el.querySelector('code')?.textContent).toBe('a2ui');
  });

  it('shows HTML as text, an image as its alternative text and a link as its text', async () => {
    let el = await render('Hello <span onclick="x()">world</span>');
    expect(visible(el)).toBe('Hello <span onclick="x()">world</span>');
    expect(el.querySelector('p span')).toBeNull();
    el = await render('Look at ![photo](https://example.com/pic.png)');
    expect(visible(el)).toBe('Look at photo');
    expect(el.querySelector('img')).toBeNull();
    el = await render('Visit [Documentation](https://example.com) for details.');
    expect(visible(el)).toBe('Visit Documentation for details.');
    expect(el.querySelector('a')).toBeNull();
  });

  it('leaves ordinary text alone', async () => {
    for (const text of ['2 * 3 * 4 = 24', 'snake_case_name and a_b_c', 'a [note] (aside)', '5 ** 2', '#hashtag']) {
      const el = await render(text);
      expect(visible(el), text).toBe(text);
      expect(el.querySelector('em, strong, h1, li'), text).toBeNull();
    }
    expect(visible(await render('\\*not italic\\*'))).toBe('*not italic*');
  });

  it('nests emphasis, numbers lists from where they start and keeps fenced code literal', async () => {
    let el = await render('**bold with *italic* inside**');
    expect(el.querySelector('strong > em')?.textContent).toBe('italic');
    el = await render('3. three\n4. four\n\n```js\nconst a = "**";\n```');
    expect(el.querySelector('ol')?.getAttribute('start')).toBe('3');
    expect(el.querySelector('pre code')?.textContent).toBe('const a = "**";');
  });

  it('stays fast on hostile input', () => {
    const started = performance.now();
    for (const unit of ['*a ', '**a ', '_a ', '`a ``', '[a](', '![', '*a **b ']) markdownBlocks(unit.repeat(5000));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('can be switched off', async () => {
    const { el } = await show([{ id: 'root', component: 'Text', text: '**raw**' }]);
    el.markdownRenderer = null;
    await flush(el);
    expect(visible(el)).toBe('**raw**');
  });
});

describe('date and time', () => {
  it('converts between ISO 8601 and what native inputs take', () => {
    const local = toNativeValue('2026-12-20T10:00:00Z', 'datetime-local');
    expect(new Date(local).getTime()).toBe(Date.UTC(2026, 11, 20, 10));
    expect(toNativeValue('2026-12-20T10:00', 'datetime-local')).toBe('2026-12-20T10:00');
    expect(toNativeValue('2026-12-20', 'datetime-local')).toBe('2026-12-20T00:00');
    expect(toNativeValue('2026-12-20', 'date')).toBe('2026-12-20');
    expect(toNativeValue('09:30:15Z', 'time')).toBe('09:30');
    expect(toNativeValue('tomorrow', 'datetime-local')).toBe('');

    // With the reader's offset, so the same moment comes back.
    const back = fromNativeValue(local, 'datetime-local', '2026-12-20T10:00:00Z');
    expect(back).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);
    expect(new Date(back).getTime()).toBe(Date.UTC(2026, 11, 20, 10));
    expect(fromNativeValue('2026-12-20T10:00', 'datetime-local', '2026-01-01T00:00')).toBe('2026-12-20T10:00:00');
    expect(fromNativeValue('', 'datetime-local', '')).toBe('');
  });

  it('shows a value with a zone, applies min and max, and writes ISO 8601 back', async () => {
    const { el, errors, model } = await show(
      [
        {
          id: 'root', component: 'DateTimeInput', label: 'When', enableDate: true, enableTime: true,
          value: { '@path': '/at' }, min: '2026-12-01T00:00:00Z', max: '2026-12-31T00:00:00Z',
        },
      ],
      { at: '2026-12-20T10:00:00Z' },
    );
    const input = el.querySelector('input')!;
    expect(errors).toEqual([]);
    expect(input.value).toBe(toNativeValue('2026-12-20T10:00:00Z', 'datetime-local'));
    expect(input.min).toBe(toNativeValue('2026-12-01T00:00:00Z', 'datetime-local'));
    expect(input.max).toBe(toNativeValue('2026-12-31T00:00:00Z', 'datetime-local'));
    const host = el.querySelector('void-input')!;
    host.dispatchEvent(new CustomEvent('void-change', { detail: { value: '2026-12-24T18:30' } }));
    expect(new Date(String(model().at)).getTime()).toBe(new Date('2026-12-24T18:30').getTime());
    expect(String(model().at)).toMatch(/[+-]\d{2}:\d{2}$/);
  });
});

describe('checks, choices and links', () => {
  it('shows a warning without marking the field invalid', async () => {
    const field = (severity: string) =>
      show([{ id: 'root', component: 'TextField', label: 'Plan', value: { '@path': '/n' }, '@checks': [{ condition: { '@path': '/v' } }] }], {
        n: 'a',
        v: { valid: false, message: 'Over budget', severity },
      });
    let { el } = await field('warning');
    expect(el.querySelector('void-field-helper')?.textContent).toBe('Over budget');
    expect(el.querySelector('input')?.getAttribute('aria-invalid')).not.toBe('true');
    ({ el } = await field('error'));
    expect(el.querySelector('.void-field-error')?.textContent).toBe('Over budget');
    expect(el.querySelector('input')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('adds, changes and removes the warning of a field that stays', async () => {
    const check = (message: string, severity = 'warning') => ({ valid: !message, message, severity });
    const { el, update } = await show(
      [{ id: 'root', component: 'TextField', label: 'Plan', value: { '@path': '/n' }, '@checks': [{ condition: { '@path': '/v' } }] }],
      { n: 'a', v: check('') },
    );
    const input = el.querySelector('input')!;
    const helper = () => el.querySelector('void-field-helper');
    expect(helper()).toBeNull();
    for (const text of ['Over budget', 'Far over budget']) {
      await update('/v', check(text));
      expect(el.querySelectorAll('void-field-helper')).toHaveLength(1);
      expect(helper()!.textContent).toBe(text);
      expect(input.getAttribute('aria-describedby')).toBe(helper()!.id);
    }
    await update('/v', check('Too much', 'error'));
    expect(helper()).toBeNull();
    expect(el.querySelector('.void-field-error')?.textContent).toBe('Too much');
    await update('/v', check(''));
    expect(helper()).toBeNull();
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(el.querySelector('input')).toBe(input);
  });

  const options = [
    { label: 'Small', value: 's,m' },
    { label: 'Large', value: 'l' },
  ];

  it('renders a single choice as radio buttons', async () => {
    const { el, model, update } = await show(
      [{ id: 'root', component: 'ChoicePicker', label: 'Size', options, value: { '@path': '/size' }, '@accessibility': { label: 'Shirt size' } }],
      { size: ['l'] },
    );
    const group = el.querySelector('void-radio-group')!;
    const radios = [...el.querySelectorAll('void-radio')];
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(group.getAttribute('aria-label')).toBe('Shirt size');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    (radios[0] as HTMLElement).click();
    await flush(el);
    expect(model().size).toEqual(['s,m']);
    await update('/size', ['l']);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
  });

  it('renders chips as toggles, one or several', async () => {
    for (const variant of ['mutuallyExclusive', 'multipleSelection']) {
      const { el, model } = await show(
        [{ id: 'root', component: 'ChoicePicker', label: 'Size', displayStyle: 'chips', variant, options, value: { '@path': '/size' } }],
        { size: ['l'] },
      );
      const chips = [...el.querySelectorAll<HTMLElement>('void-toggle')];
      expect(el.querySelector('void-toggle-group')?.getAttribute('aria-label')).toBe('Size');
      expect(chips.map((c) => c.getAttribute('aria-pressed')), variant).toEqual(['false', 'true']);
      chips[0].click();
      await flush(el);
      expect([...(model().size as string[])].sort(), variant).toEqual(variant === 'multipleSelection' ? ['l', 's,m'] : ['s,m']);
      expect(chips.map((c) => c.getAttribute('aria-pressed')), variant).toEqual(['true', String(variant === 'multipleSelection')]);
    }
  });

  it('asks before it opens an address', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const link = (url: string) =>
      show([
        { id: 'root', component: 'Button', child: 't', action: { functionCall: { '@call': 'openUrl', args: { url } } } },
        { id: 't', component: 'Text', text: 'Open' },
      ]);
    const press = async (el: VoidA2uiSurface) => {
      el.querySelector('void-button')!.dispatchEvent(new CustomEvent('void-click', { bubbles: true }));
      await flush(el);
    };
    let { el, errors } = await link('https://example.com/a');
    const asked: unknown[] = [];
    const refuse = (e: Event) => {
      asked.push((e as CustomEvent).detail);
      e.preventDefault();
    };
    el.addEventListener('void-a2ui-open-url', refuse);
    await press(el);
    expect(asked).toEqual([{ url: 'https://example.com/a', surfaceId: 's' }]);
    expect(open).not.toHaveBeenCalled();
    el.removeEventListener('void-a2ui-open-url', refuse);
    await press(el);
    expect(open).toHaveBeenCalledWith('https://example.com/a', '_blank', 'noopener,noreferrer');
    expect(errors).toEqual([]);

    open.mockClear();
    ({ el, errors } = await link('javascript:alert(1)'));
    await press(el);
    expect(open).not.toHaveBeenCalled();
    expect(errors.length).toBe(1);
  });
});

describe('strict surfaces that arrive in parts', () => {
  const create = { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0 } };
  const components = (...list: Json[]) => ({ version: '1.0', updateComponents: { surfaceId: 's', components: list } });

  it('holds the place of a child that is yet to come, and still refuses what the catalog does not know', async () => {
    const { el, errors } = await show([{ id: 'root', component: 'Column', children: ['later'] }]);
    expect(errors).toEqual([]);
    expect(el.querySelector('void-skeleton')?.getAttribute('shape')).toBe('rectangular');
    el.processPayload([components({ id: 'later', component: 'Text', text: 'Here' })]);
    await flush(el);
    expect(el.textContent?.trim()).toBe('Here');
    expect(el.querySelector('void-skeleton')).toBeNull();

    el.processPayload([components({ id: 'x', component: 'Nope' })]);
    await flush(el);
    expect(errors.map((e) => e.code)).toEqual(['VALIDATION_FAILED']);
  });

  it('evaluates nothing before the data in the same payload has arrived', async () => {
    const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
    el.strict = true;
    const errors: unknown[] = [];
    el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
    document.body.append(el);
    el.processPayload([
      create,
      components({
        id: 'root',
        component: 'Text',
        text: { '@call': 'formatDate', args: { value: { '@path': '/at' }, format: 'yyyy' } },
      }),
      { version: '1.0', updateDataModel: { surfaceId: 's', value: { at: '2026-06-20T10:00:00Z' } } },
    ]);
    await flush(el);
    expect(errors).toEqual([]);
    expect(el.textContent?.trim()).toBe('2026');
  });

  it('waits for data that comes in a later payload, then reports what still fails, once', async () => {
    const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
    el.strict = true;
    const errors: { code: string }[] = [];
    el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
    document.body.append(el);
    const year = (path: string) => ({ '@call': 'formatDate', args: { value: { '@path': path }, format: 'yyyy' } });
    const parts = [
      create,
      components(
        { id: 'root', component: 'Column', children: ['a', 'b'] },
        { id: 'a', component: 'Text', text: year('/at') },
        { id: 'b', component: 'Text', text: year('/mistyped') },
      ),
    ];
    for (const part of parts) {
      el.processPayload([part]);
      await flush(el);
    }
    expect(errors).toEqual([]);
    el.processPayload([{ version: '1.0', updateDataModel: { surfaceId: 's', value: { at: '2026-06-20T10:00:00Z' } } }]);
    await flush(el);
    expect(el.textContent?.trim()).toBe('2026');
    expect(errors.map((e) => e.code)).toEqual(['EXPRESSION_ERROR']);
  });
});
