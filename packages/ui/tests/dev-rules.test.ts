// @vitest-environment happy-dom
// The checks behind `@voidable/ui/dev`, against a small hand-written table so each
// rule is tested on its own. (dev-runtime.test.ts uses the generated table.)
import { describe, it, expect, beforeEach } from 'vitest';
import {
  checkAttribute,
  checkAttributes,
  checkDefined,
  checkEvent,
  checkName,
  checkParent,
  checkRequired,
  isForeignAttribute,
  keyOf,
  suggest,
} from '../src/dev/rules.js';
import type { DevTable } from '../src/dev/types.js';

const table: DevTable = {
  'void-button': {
    m: 'button',
    a: { color: ['default', 'error', 'warning', 'success'], variant: ['outline', 'filled', 'ghost'], disabled: 1, loading: 1, size: ['sm', 'md', 'lg'] },
    e: ['void-click'],
  },
  'void-input': {
    m: 'input',
    a: { value: 0, max: 2, closable: 1, type: ['text', 'email'] },
    h: ['dragging'],
    e: ['void-input', 'void-change'],
    x: { label: 'wrap the control in <void-field label="...">' },
  },
  'void-sidebar': { m: 'sidebar', a: { collapsedwidth: 2, side: ['left', 'right'] }, e: [] },
  'void-select': { m: 'select', a: {}, e: ['void-change'] },
  'void-multiselect': { m: 'multiselect', a: {}, e: ['void-change'] },
  'void-option': { m: 'multiselect', a: { value: 0 }, e: [], p: ['void-combobox-content', 'void-multiselect-content'] },
  'void-combobox-content': { m: 'combobox', a: {}, e: [], p: ['void-combobox'], c: 1 },
  'void-multiselect-content': { m: 'multiselect', a: {}, e: [], p: ['void-multiselect'], c: 1 },
  'void-combobox': { m: 'combobox', a: {}, e: [] },
  'void-tabs': { m: 'tabs', a: {}, e: [], r: ['void-tab-panel'] },
  'void-tab-panel': { m: 'tabs', a: {}, e: [], p: ['void-tabs'] },
  'void-field': { m: 'field', a: { label: 0 }, e: [] },
  'void-avatar': { m: 'avatar', a: { alt: 0, initials: 0 }, e: [], n: { a: ['aria-label', 'alt', 'initials'], h: 'set alt' } },
  // Named by its title part (#52), or aria-label.
  'void-dialog': { m: 'dialog', a: {}, e: [], n: { a: ['aria-label', 'aria-labelledby', 'title'], t: ['void-dialog-title'], h: 'write its title as <void-dialog-title>' } },
  'void-drawer': { m: 'drawer', a: {}, e: [], n: { a: ['aria-label', 'aria-labelledby', 'title'], t: ['void-drawer-title'], h: 'write its title as <void-drawer-title>' } },
  // A carousel by aria-label; a table by a native <caption> part, or aria-label or label.
  'void-carousel': { m: 'carousel', a: {}, e: [], n: { a: ['aria-label', 'aria-labelledby', 'title'], h: 'say what it shows' } },
  'void-table': { m: 'table', a: { label: 0 }, e: [], n: { a: ['aria-label', 'aria-labelledby', 'title', 'label'], t: ['caption'], h: 'write a <caption>' } },
  'void-dialog-title': { m: 'dialog', a: {}, e: [], c: 1 },
  'void-drawer-title': { m: 'drawer', a: {}, e: [], c: 1 },
  'void-checkbox': {
    m: 'checkbox', a: {}, e: [],
    n: { a: ['aria-label', 'aria-labelledby', 'title'], c: 1, p: [['void-field', 'label'], ['label']], h: 'put text inside it' },
  },
};
// Named in the tests below: the button and the input need a name too.
(table['void-button'] as { n?: unknown }).n = { a: ['aria-label', 'aria-labelledby', 'title'], c: 1, h: 'an icon-only button needs an aria-label' };
(table['void-input'] as { n?: unknown }).n = {
  a: ['aria-label', 'aria-labelledby', 'title'],
  p: [['void-field', 'label'], ['label']],
  h: 'wrap it in <void-field label="...">',
};

const make = (html: string): Element => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};

describe('attributes', () => {
  it('does not report a declared attribute with a valid value', () => {
    const el = make('<void-button color="error" variant="ghost" disabled></void-button>');
    expect(checkAttributes(table, el)).toEqual([]);
  });

  it('reports an unknown attribute with the declared names', () => {
    const el = make('<void-button tone="x"></void-button>');
    const [w] = checkAttributes(table, el);
    expect(w.kind).toBe('unknown-attribute');
    expect(w.message).toContain('"tone" is not an attribute of void-button');
    expect(w.message).toContain('Valid attributes: color, disabled, loading, size, variant');
  });

  it('suggests the real name for a hyphenated or misspelled one', () => {
    expect(checkAttribute(table, make('<void-sidebar collapsed-width="64"></void-sidebar>'), 'collapsed-width')?.message).toContain('Did you mean "collapsedwidth"?');
    expect(checkAttribute(table, make('<void-button colour="error"></void-button>'), 'colour')?.message).toContain('Did you mean "color"?');
  });

  it('shows the manifest hint for a commonly guessed attribute', () => {
    const w = checkAttribute(table, make('<void-input label="Email"></void-input>'), 'label')!;
    expect(w.message).toContain('"label" is not an attribute of void-input');
    expect(w.message).toContain('wrap the control in <void-field label="...">');
  });

  it('reports a value outside the set, lists the valid ones and suggests', () => {
    const w = checkAttribute(table, make('<void-button color="primary"></void-button>'), 'color')!;
    expect(w.kind).toBe('invalid-value');
    expect(w.message).toContain('"primary" is not a valid value for color');
    expect(w.message).toContain('Valid values: default, error, warning, success');
    expect(w.message).toContain('Did you mean "default"?');
    expect(checkAttribute(table, make('<void-button size="lrg"></void-button>'), 'size')?.message).toContain('Did you mean "lg"?');
    expect(checkAttribute(table, make('<void-button color="danger"></void-button>'), 'color')?.message).toContain('Did you mean "error"?');
  });

  it('reports a non-number for a number attribute', () => {
    expect(checkAttribute(table, make('<void-input max="ten"></void-input>'), 'max')?.message).toContain('"ten" is not a number');
    expect(checkAttribute(table, make('<void-input max="10"></void-input>'), 'max')).toBeUndefined();
    expect(checkAttribute(table, make('<void-input max="-1.5"></void-input>'), 'max')).toBeUndefined();
  });

  it('reports stepper names in brackets that are not JSON', () => {
    const steppers: DevTable = { 'void-stepper': { m: 'stepper', a: { steps: 0 }, e: [] } };
    const check = (steps: string) => checkAttribute(steppers, make(`<void-stepper steps='${steps}'></void-stepper>`), 'steps');
    expect(check('Packed, Sent')).toBeUndefined();
    expect(check('["Packed, labelled","Sent"]')).toBeUndefined();
    expect(check('[Draft], Sent')).toBeUndefined();
    expect(check('[Packed, Sent]')?.message).toContain('not valid JSON');
  });

  it('reports a date picker format that is neither long nor a whole pattern', () => {
    const dates: DevTable = { 'void-date-picker': { m: 'calendar', a: { format: 0 }, e: [] } };
    const check = (format: string) => checkAttribute(dates, make(`<void-date-picker format="${format}"></void-date-picker>`), 'format');
    for (const ok of ['long', '', 'MM/DD/YYYY', 'DD.MM.YYYY', 'YYYY-MM-DD']) expect(check(ok), ok).toBeUndefined();
    expect(check('Long')?.message).toContain('Did you mean "long"?');
    expect(check('dd/mm/yyyy')?.message).toContain('Did you mean "DD/MM/YYYY"?');
    for (const bad of ['short', 'MM/YYYY', 'MMM D, YYYY']) expect(check(bad)?.kind, bad).toBe('invalid-value');
  });

  it('reports a boolean set to "false"', () => {
    const w = checkAttribute(table, make('<void-button disabled="false"></void-button>'), 'disabled')!;
    expect(w.kind).toBe('boolean-false');
    expect(w.message).toContain('disabled="false" does not turn it off');
    expect(checkAttribute(table, make('<void-button disabled="true"></void-button>'), 'disabled')).toBeUndefined();
    expect(checkAttribute(table, make('<void-button disabled=""></void-button>'), 'disabled')).toBeUndefined();
  });

  it('ignores global, aria, data and framework attributes', () => {
    const names = [
      'id', 'class', 'style', 'slot', 'role', 'tabindex', 'hidden', 'aria-label', 'data-turbo-permanent', 'data-controller',
      'x-data', 'x-on:click', '@click', ':disabled', 'wire:model', 'phx-click', 'v-model', 'ng-reflect-name', '_ngcontent-abc-c1',
      'client:load', 'hx-get', 'onclick', 'title', 'part', 'is',
    ];
    for (const n of names) expect(isForeignAttribute(n), n).toBe(true);
    const el = make('<void-button></void-button>');
    for (const n of ['id', 'aria-label', 'x-data', 'wire:model', 'phx-click', '_ngcontent-a-c1', 'data-x']) {
      el.setAttribute(n, 'v');
      expect(checkAttribute(table, el, n), n).toBeUndefined();
    }
    expect(isForeignAttribute('label')).toBe(false);
    expect(isForeignAttribute('colour')).toBe(false);
  });

  it('ignores attributes the component sets on itself', () => {
    expect(checkAttribute(table, make('<void-input dragging=""></void-input>'), 'dragging')).toBeUndefined();
    expect(checkAttribute(table, make('<void-button dragging=""></void-button>'), 'dragging')).toBeDefined();
  });

  it('leaves non-void elements alone', () => {
    expect(checkAttributes(table, make('<div label="x"></div>'))).toEqual([]);
  });

  it('keys one warning per element type and attribute, not per value or instance', () => {
    const a = checkAttribute(table, make('<void-button color="primary"></void-button>'), 'color')!;
    const b = checkAttribute(table, make('<void-button color="other"></void-button>'), 'color')!;
    const c = checkAttribute(table, make('<void-button size="huge"></void-button>'), 'size')!;
    expect(keyOf(a)).toBe(keyOf(b));
    expect(keyOf(a)).not.toBe(keyOf(c));
  });
});

describe('parents and children', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('reports a child in the wrong parent and says what is allowed', () => {
    const el = make('<void-select><void-option value="a">A</void-option></void-select>').firstElementChild!;
    const w = checkParent(table, el)!;
    expect(w.kind).toBe('wrong-parent');
    expect(w.message).toContain('only works inside <void-combobox-content> or <void-multiselect-content>');
    expect(w.message).toContain('it is inside <void-select>');
    expect(w.message).toContain('takes a native <select>');
  });

  it('reports a void-option written straight into its picker (the form before #52)', () => {
    const el = make('<void-combobox><void-option value="a">A</void-option></void-combobox>').querySelector('void-option')!;
    const w = checkParent(table, el)!;
    expect(w.kind).toBe('wrong-parent');
    expect(w.message).toContain('<void-combobox-content>');
  });

  it('accepts the allowed parent at any depth', () => {
    expect(checkParent(table, make('<void-multiselect><void-multiselect-content><void-option></void-option></void-multiselect-content></void-multiselect>').firstElementChild!)).toBeUndefined();
    expect(checkParent(table, make('<void-combobox><void-combobox-content><div><void-option></void-option></div></void-combobox-content></void-combobox>').querySelector('void-option')!)).toBeUndefined();
  });

  it('says there is no parent at all', () => {
    expect(checkParent(table, make('<void-option></void-option>'))!.message).toContain('it has no void-* parent');
  });

  it('does not judge a child parked by a morph', () => {
    document.body.innerHTML = '<void-projection-park><void-option></void-option></void-projection-park>';
    expect(checkParent(table, document.querySelector('void-option')!)).toBeUndefined();
  });

  it('reports a missing required child, and not a present one', () => {
    const empty = make('<void-tabs></void-tabs>');
    const [w] = checkRequired(table, empty);
    expect(w.kind).toBe('missing-child');
    expect(w.message).toContain('<void-tabs> has no <void-tab-panel> child');
    expect(checkRequired(table, make('<void-tabs><div><void-tab-panel></void-tab-panel></div></void-tabs>'))).toEqual([]);
  });
});

describe('undefined tags', () => {
  it('names the import for a known tag that is not defined', () => {
    const w = checkDefined(table, make('<void-sidebar></void-sidebar>'), false)!;
    expect(w.message).toContain('is a Void UI element but it is not defined');
    expect(w.message).toContain('@voidable/ui/components/sidebar.js');
    expect(checkDefined(table, make('<void-sidebar></void-sidebar>'), true)!.message).toContain('The autoloader did not load it');
  });

  it('suggests the real tag for a typo', () => {
    const w = checkDefined(table, make('<void-buton></void-buton>'), false)!;
    expect(w.message).toContain('is not a Void UI element');
    expect(w.message).toContain('Did you mean <void-button>?');
  });

  it('suggests the element that declares the tag as a guess before a closer spelling', () => {
    const own: DevTable = {
      'void-tags-input': { m: 'tags-input', a: {}, e: [] },
      'void-time-picker': { m: 'time-picker', a: {}, e: [], u: ['void-time-input'] },
    };
    expect(checkDefined(own, make('<void-time-input></void-time-input>'), false)!.message).toContain('Did you mean <void-time-picker>?');
  });

  it('is quiet for a CSS-only styled element, and still suggests it for a typo', () => {
    const styled = ['void-page-head', 'void-shell'];
    const el = make('<void-page-head></void-page-head>');
    expect(checkDefined(table, el, false, styled)).toBeUndefined();
    expect(checkDefined(table, el, false)).toBeDefined();
    const typo = checkDefined(table, make('<void-pag-head></void-pag-head>'), false, styled)!;
    expect(typo.message).toContain('Did you mean <void-page-head>?');
  });

  it('is quiet for a defined element and for non-void tags', () => {
    customElements.define('void-input', class extends HTMLElement {});
    expect(checkDefined(table, make('<void-input></void-input>'), false)).toBeUndefined();
    expect(checkDefined(table, make('<my-thing></my-thing>'), false)).toBeUndefined();
  });
});

describe('events', () => {
  it('reports an event nothing dispatches, with the element events and a suggestion', () => {
    const el = make('<void-input></void-input>');
    const w = checkEvent(table, el, 'void-chnage')!;
    expect(w.kind).toBe('unknown-event');
    expect(w.message).toContain('no Void UI element dispatches an event with that name');
    expect(w.message).toContain('Did you mean "void-change"?');
    expect(w.message).toContain('void-input dispatches: void-input, void-change');
  });

  it('accepts real events on any target and ignores other event names', () => {
    expect(checkEvent(table, make('<void-input></void-input>'), 'void-change')).toBeUndefined();
    expect(checkEvent(table, document, 'void-change')).toBeUndefined();
    expect(checkEvent(table, document.body, 'click')).toBeUndefined();
  });
});

describe('suggest', () => {
  it('matches by normalised spelling, then by distance, and gives up on unrelated words', () => {
    expect(suggest('collapsed-width', ['collapsedwidth', 'side'])).toBe('collapsedwidth');
    expect(suggest('colour', ['color', 'size'])).toBe('color');
    expect(suggest('banana', ['color', 'size'])).toBeUndefined();
    expect(suggest('primary', ['default', 'error'])).toBeUndefined();
    expect(suggest('primary', ['default', 'error'], true)).toBe('default');
  });

  it('suggests inverse for the words people use for it, on a button only', () => {
    for (const word of ['inverted', 'contrast', 'neutral', 'white']) {
      expect(suggest(word, ['outline', 'filled', 'inverse', 'ghost'], true)).toBe('inverse');
      expect(suggest(word, ['outline', 'filled'], true)).toBeUndefined();
    }
    expect(suggest('neutral', ['default', 'error'], true)).toBe('default');
  });
});

describe('accessible names', () => {
  const ICON = '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>';
  const named = (html: string) => {
    make(html);
    // The element under test is the first one the table says needs a name.
    const el = Array.from(document.body.querySelectorAll('*')).find((e) => table[e.localName]?.n);
    return el ? checkName(table, el) : undefined;
  };

  it.each([
    ['text content', '<void-button>Save</void-button>'],
    ['aria-label', `<void-button aria-label="Close">${ICON}</void-button>`],
    ['aria-labelledby', '<div id="t">Title</div><void-button aria-labelledby="t"></void-button>'],
    ['title', `<void-button title="Close">${ICON}</void-button>`],
    ['an icon with its own name', '<void-button><svg aria-label="Close"></svg></void-button>'],
    ['an image alt', '<void-button><img src="x.png" alt="Close"></void-button>'],
    ['a field label', '<void-field label="Email"><void-input></void-input></void-field>'],
    ['a native label around it', '<label>Email <void-input></void-input></label>'],
    ['a label for its id', '<label for="e">Email</label><void-input id="e"></void-input>'],
    ['a name on the control inside it', '<void-input><input aria-label="Email"></void-input>'],
    ['avatar alt', '<void-avatar alt="Ada Lovelace"></void-avatar>'],
    ['avatar initials', '<void-avatar initials="AL"></void-avatar>'],
    ['a dialog title part', '<void-dialog><void-dialog-title>Edit profile</void-dialog-title><void-dialog-body>x</void-dialog-body></void-dialog>'],
    ['a drawer title part', '<void-drawer><void-drawer-title>Filters</void-drawer-title></void-drawer>'],
    ['a title part with an aria-label', '<void-dialog><void-dialog-title aria-label="Edit"></void-dialog-title></void-dialog>'],
    ['a named button inside a trigger part', `<void-popover-trigger><void-button aria-label="More">${ICON}</void-button></void-popover-trigger>`],
    ['a button with text inside a dropdown trigger part', '<void-dropdown-menu-trigger><void-button>Actions</void-button></void-dropdown-menu-trigger>'],
    ['dialog aria-label', '<void-dialog aria-label="Edit profile"></void-dialog>'],
    ['checkbox text', '<void-checkbox>Accept the terms</void-checkbox>'],
    ['a carousel aria-label', '<void-carousel aria-label="Photos"></void-carousel>'],
    ['a table caption', '<void-table><table><caption>Team</caption></table></void-table>'],
    ['a table aria-label', '<void-table aria-label="Team"><table></table></void-table>'],
    ['a table label', '<void-table label="Team"><table></table></void-table>'],
  ])('%s names it', (_what, html) => {
    expect(named(html)).toBeUndefined();
  });

  it.each([
    ['an icon-only button', `<void-button>${ICON}</void-button>`],
    ['an empty aria-label', `<void-button aria-label=" ">${ICON}</void-button>`],
    ['an input on its own', '<void-input></void-input>'],
    ['an input in a field with no label', '<void-field><void-input></void-input></void-field>'],
    ['an input with only a placeholder', '<void-input placeholder="Email"></void-input>'],
    ['a dialog with no title part', '<void-dialog><void-dialog-body>x</void-dialog-body></void-dialog>'],
    ['a dialog with an empty title part', '<void-dialog><void-dialog-title></void-dialog-title></void-dialog>'],
    ['a dialog with the heading attribute of the old form', '<void-dialog heading="Edit"></void-dialog>'],
    ['a drawer with another component\'s title', '<void-drawer><void-dialog-title>Edit</void-dialog-title></void-drawer>'],
    ['an icon-only button inside a popover trigger part', `<void-popover-trigger><void-button>${ICON}</void-button></void-popover-trigger>`],
    ['an icon-only button inside a tooltip trigger part', `<void-tooltip-trigger><void-button>${ICON}</void-button></void-tooltip-trigger>`],
    ['an avatar with nothing', '<void-avatar></void-avatar>'],
    ['an empty checkbox', '<void-checkbox></void-checkbox>'],
    ['a carousel with no name', '<void-carousel></void-carousel>'],
    ['a table with no caption or label', '<void-table><table></table></void-table>'],
    ['a table with an empty caption', '<void-table><table><caption></caption></table></void-table>'],
  ])('%s is reported', (_what, html) => {
    const w = named(html);
    expect(w?.kind).toBe('missing-name');
    expect(w?.message).toContain('has no accessible name');
  });

  it('names the element and the way to name it', () => {
    const w = named(`<void-button id="close">${ICON}</void-button>`)!;
    expect(w.message).toContain('<void-button id="close">');
    expect(w.message).toContain('aria-label');
    expect(w.message).toContain('an icon-only button needs an aria-label');
  });

  it('says which part names a dialog or a drawer', () => {
    expect(named('<void-dialog></void-dialog>')!.message).toContain('a <void-dialog-title> part');
    expect(named('<void-drawer></void-drawer>')!.message).toContain('a <void-drawer-title> part');
  });

  it('ignores a tag that needs no name', () => {
    expect(named('<void-select><select></select></void-select>')).toBeUndefined();
  });

  it('is deduplicated once per element type', () => {
    expect(keyOf(named('<void-input></void-input>')!)).toBe('missing-name|void-input|');
  });
});

describe('renamed in 0.8 (#23)', () => {
  const legacy: DevTable = {
    'void-popover': {
      m: 'popover',
      a: { side: ['top', 'right', 'bottom', 'left'], align: ['start', 'center', 'end'], variant: ['quiet', 'filled'], stagger: 2 },
      e: ['void-open', 'void-close'],
      l: {
        a: { position: { to: 'side', values: { 'bottom-end': 'side="bottom" align="end"' } }, closable: { values: { false: 'hide-close' }, fix: 'remove it' }, hint: { fix: 'write the part' } },
        s: { hint: '0.79' },
        v: { variant: { subtle: 'quiet' }, stagger: { false: '0' } },
        e: { 'void-toggle': 'listen for void-open and void-close' },
      },
    },
    'void-accordion-item': { m: 'accordion', a: {}, e: ['void-toggle'] },
  };
  const at = (html: string, name: string) => checkAttribute(legacy, make(html), name);

  it.each([
    ['<void-popover position="top"></void-popover>', 'position', 'Write side="top" instead.'],
    ['<void-popover position="bottom-end"></void-popover>', 'position', 'Write side="bottom" align="end" instead.'],
    ['<void-popover closable="false"></void-popover>', 'closable', 'Write hide-close instead.'],
    ['<void-popover closable></void-popover>', 'closable', 'was removed in Void UI 0.8, so it does nothing. Instead remove it.'],
    ['<void-popover hint="Text"></void-popover>', 'hint', 'hint="Text" was removed in Void UI 0.79, so it does nothing. Instead write the part.'],
    ['<void-popover variant="subtle"></void-popover>', 'variant', 'Write variant="quiet" instead.'],
    ['<void-popover stagger="false"></void-popover>', 'stagger', 'Write stagger="0" instead.'],
  ])('%s reports the replacement', (html, name, text) => {
    const w = at(html, name)!;
    expect(w.kind).toBe('legacy-markup');
    expect(w.message).toContain(text);
  });

  it('reports a listener for a removed event on the element, even if another element still dispatches it', () => {
    const w = checkEvent(legacy, make('<void-popover></void-popover>'), 'void-toggle')!;
    expect(w.kind).toBe('legacy-markup');
    expect(w.message).toContain('listen for void-open and void-close');
    expect(checkEvent(legacy, make('<void-accordion-item></void-accordion-item>'), 'void-toggle')).toBeUndefined();
  });

  it('reports a delegated listener for an event nothing dispatches any more', () => {
    const w = checkEvent(legacy, document, 'void-dismiss', { 'void-dismiss': 'listen for void-close' })!;
    expect(w.kind).toBe('legacy-markup');
    expect(w.message).toContain('Instead listen for void-close.');
  });
});
