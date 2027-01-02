// @vitest-environment happy-dom
// The real entry with the generated table (needs a prior build, like the
// autoloader test), and the guarantees around it: warns once per type and
// attribute, throws on request, takes its knowledge from the manifest, and the
// root entry never contains any of it.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { VoidDevError, check, configure, reset, settled, warnings, type DevWarning } from '../src/dev/index.js';
import { checkAttributes, checkEvent, checkParts, checkShared } from '../src/dev/rules.js';
import { styled, table } from '../src/dev/table.generated.js';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
let seen: DevWarning[] = [];

beforeAll(() => {
  configure({ settleMs: 0, onWarning: (w) => seen.push(w) });
});

afterEach(() => {
  configure({ throw: false });
  document.body.innerHTML = '';
  seen = [];
  reset();
});

describe('@voidable/ui/dev', () => {
  it('warns about misuse in markup added after it started, once per element type and attribute', async () => {
    document.body.innerHTML = Array.from({ length: 50 }, () => '<void-button color="primary" tone="x"></void-button>').join('');
    await tick();
    expect(seen.map((w) => w.kind).sort()).toEqual(['invalid-value', 'unknown-attribute']);
    expect(seen.find((w) => w.kind === 'invalid-value')!.message).toMatch(/^\[voidable\] <void-button color="primary">: "primary" is not a valid value for color/);
  });

  it('says that an avatar takes no status colour, only auto', async () => {
    document.body.innerHTML = '<void-avatar alt="Ada" color="auto" color-key="7"></void-avatar>';
    await tick();
    expect(seen).toEqual([]);
    document.body.innerHTML = '<void-avatar alt="Ada" color="error"></void-avatar>';
    await tick();
    expect(seen.map((w) => w.message)).toEqual([expect.stringMatching(/"error" is not a valid value for color, so it is ignored\. Valid values: "?auto"?\./)]);
  });

  it('takes a picked colour, grey and a key on a tag, and no other names for them', async () => {
    document.body.innerHTML = '<void-tag color="auto" color-key="7">a</void-tag><void-tag color="neutral">+2</void-tag><void-tag style="--void-tag-color: #1e3a8a">b</void-tag>';
    await tick();
    expect(seen).toEqual([]);
    document.body.innerHTML = '<void-tag color="grey">+2</void-tag>';
    await tick();
    expect(seen.map((w) => w.message)).toEqual([expect.stringMatching(/"grey" is not a valid value for color.*auto.*neutral/)]);
  });

  it('says which states an avatar can show', async () => {
    document.body.innerHTML = '<void-avatar alt="Ada" status="away"></void-avatar>';
    await tick();
    expect(seen).toEqual([]);
    document.body.innerHTML = '<void-avatar alt="Ada" status="busy"></void-avatar>';
    await tick();
    expect(seen.map((w) => w.message)).toEqual([expect.stringMatching(/"busy" is not a valid value for status.*online.*away.*offline/)]);
  });

  it('reports again for a different attribute or element type', async () => {
    document.body.innerHTML = '<void-button color="primary"></void-button><void-badge color="primary"></void-badge><void-button size="huge"></void-button>';
    await tick();
    expect(seen.map((w) => `${w.tag}.${w.subject}`).sort()).toEqual(['void-badge.color', 'void-button.color', 'void-button.size']);
  });

  it('checks an attribute changed after insertion', async () => {
    document.body.innerHTML = '<void-button></void-button>';
    await tick();
    document.querySelector('void-button')!.setAttribute('disabled', 'false');
    await tick();
    expect(seen.map((w) => w.kind)).toEqual(['boolean-false']);
  });

  describe('a save bar that is shown while <html> has no data-void-save-bar', () => {
    const root = document.documentElement;
    // Sticky comes from the theme, which a unit test does not load.
    const bar = (attrs = '') => `<void-save-bar style="position: sticky" ${attrs}><p>1 unsaved change</p></void-save-bar>`;
    const kinds = async () => {
      await settled();
      return seen.map((w) => `${w.kind} ${w.tag} ${w.subject}`);
    };
    const REPORT = ['missing-attribute void-save-bar data-void-save-bar'];
    afterEach(() => {
      root.removeAttribute('data-void-save-bar');
      root.removeAttribute('style');
    });

    it('is reported once, with the fix', async () => {
      document.body.innerHTML = `<main>${bar()}${bar()}</main>`;
      await tick();
      expect(await kinds()).toEqual(REPORT);
      expect(seen[0].message).toContain("document.documentElement.toggleAttribute('data-void-save-bar', shown)");
    });

    it('is reported when the bar, or what holds it, is shown later', async () => {
      for (const html of [bar('hidden'), `<section hidden>${bar()}</section>`]) {
        document.body.innerHTML = html;
        await tick();
        expect(await kinds()).toEqual([]);
        document.querySelector('[hidden]')!.removeAttribute('hidden');
        await tick();
        expect(await kinds()).toEqual(REPORT);
        seen = [];
        reset();
      }
    });

    it('is not reported when the attribute is written after the bar is shown, and is when it goes while a bar is still shown', async () => {
      document.body.innerHTML = bar('hidden') + bar('hidden');
      await tick();
      for (const el of document.querySelectorAll('void-save-bar')) el.removeAttribute('hidden');
      root.setAttribute('data-void-save-bar', '');
      await tick();
      expect(await kinds()).toEqual([]);
      document.querySelector('void-save-bar')!.setAttribute('hidden', '');
      root.removeAttribute('data-void-save-bar');
      await tick();
      expect(await kinds()).toEqual(REPORT);
    });

    it('is not reported where the attribute would do nothing', () => {
      for (const html of [
        `<div style="overflow-y: auto">${bar()}</div>`,
        `<div style="display: none">${bar()}</div>`,
        '<void-save-bar style="position: static"></void-save-bar>',
      ]) {
        document.body.innerHTML = html;
        expect(check().filter((w) => w.kind === 'missing-attribute'), html).toEqual([]);
      }
      document.body.innerHTML = bar();
      root.style.scrollPaddingBottom = '90px';
      expect(check().filter((w) => w.kind === 'missing-attribute'), 'the page sets its own room').toEqual([]);
    });
  });

  it('judges undefined tags and parents once the page has settled', async () => {
    document.body.innerHTML = '<void-buton></void-buton><void-select><void-option></void-option></void-select><void-tabs></void-tabs>';
    await settled();
    const by = Object.fromEntries(seen.map((w) => [w.kind === 'undefined-element' ? `${w.kind}:${w.tag}` : w.kind, w]));
    expect(by['undefined-element:void-buton'].message).toContain('Did you mean <void-button>?');
    expect(by['undefined-element:void-tabs'].message).toContain('@voidable/ui/components/tabs.js');
    expect(by['wrong-parent'].message).toContain('<void-combobox-content> or <void-multiselect-content>');
    expect(by['missing-part'].message).toContain('<void-tabs-list>');
    expect(by['missing-part'].message).toContain('Correct markup:');
  });

  it('reports the implicit forms explicit parts replaced (#52), each with the correct markup', async () => {
    document.body.innerHTML =
      '<void-tabs value="a"><void-tab-panel tab="a" label="A">a</void-tab-panel></void-tabs>' +
      '<void-popover><void-button slot="trigger">Open</void-button><p>body</p></void-popover>' +
      '<void-dialog heading="Old"><p>body</p></void-dialog>';
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}`);
    expect(kinds).toContain('legacy-markup:void-tab-panel');
    expect(kinds).toContain('unknown-child:void-popover');
    expect(kinds).toContain('legacy-markup:void-dialog');
    const legacy = seen.find((w) => w.kind === 'legacy-markup' && w.tag === 'void-tab-panel')!;
    expect(legacy.message).toContain('<void-tabs-trigger value="a">');
    const stray = seen.find((w) => w.kind === 'unknown-child' && w.tag === 'void-popover')!;
    expect(stray.message).toContain('<void-popover-trigger>');
    expect(seen.find((w) => w.subject === 'heading')!.message).toContain('<void-dialog-title>');
  });

  it('reports the disclosure and notice forms parts replaced, each with the correct markup', async () => {
    document.body.innerHTML =
      '<void-collapsible heading="Old"><p>body</p></void-collapsible>' +
      '<void-panel label="Old"><p>body</p></void-panel>' +
      '<void-banner dismissable>text</void-banner>' +
      '<void-toast heading="Old" dismissable>text</void-toast>';
    await settled();
    const attr = (tag: string, name: string) => seen.find((w) => w.tag === tag && w.subject === name)!.message;
    expect(attr('void-collapsible', 'heading')).toContain('<void-collapsible-trigger>');
    expect(attr('void-panel', 'label')).toContain('<void-panel-title>');
    expect(attr('void-banner', 'dismissable')).toContain('<void-banner-close>');
    expect(attr('void-toast', 'heading')).toContain('<void-toast-title>');
    expect(attr('void-toast', 'dismissable')).toContain('<void-toast-close>');
    const missing = seen.filter((w) => w.kind === 'missing-part').map((w) => w.tag).sort();
    expect(missing).toEqual(expect.arrayContaining(['void-banner', 'void-collapsible', 'void-panel', 'void-toast']));
  });

  it('reports close-on-right-click on a toast with no close part, and not on one that has it', async () => {
    const description = '<void-toast-description>Saved</void-toast-description>';
    document.body.innerHTML = `<void-toast duration="0" close-on-right-click>${description}<void-toast-close><button type="button" aria-label="Dismiss">x</button></void-toast-close></void-toast>`;
    await settled();
    expect(seen.filter((w) => w.tag === 'void-toast' && w.kind !== 'undefined-element')).toEqual([]);
    document.body.innerHTML = `<void-toast duration="0" close-on-right-click>${description}</void-toast>`;
    await settled();
    const warning = seen.find((w) => w.tag === 'void-toast' && w.subject === 'close-on-right-click')!;
    expect(warning.kind).toBe('missing-part');
    expect(warning.message).toContain('does nothing without a <void-toast-close>');
  });

  it.each(['alert', 'banner'])('reports close-on-right-click on a void-%s with no close part, and not on one that has it', async (name) => {
    const description = `<void-${name}-description>Saved</void-${name}-description>`;
    document.body.innerHTML = `<void-${name} close-on-right-click>${description}<void-${name}-close><button type="button" aria-label="Dismiss">x</button></void-${name}-close></void-${name}>`;
    await settled();
    expect(seen.filter((w) => w.tag === `void-${name}` && w.kind !== 'undefined-element')).toEqual([]);
    document.body.innerHTML = `<void-${name} close-on-right-click>${description}</void-${name}>`;
    await settled();
    const warning = seen.find((w) => w.tag === `void-${name}` && w.subject === 'close-on-right-click')!;
    expect(warning.kind).toBe('missing-part');
    expect(warning.message).toContain(`does nothing without a <void-${name}-close>`);
  });

  it('reports autoplay on a carousel nobody can pause, with the markup to add', async () => {
    const content = '<void-carousel-content><void-carousel-item>One</void-carousel-item></void-carousel-content>';
    const pause = '<void-carousel-pause><button type="button"></button></void-carousel-pause>';
    document.body.innerHTML = `<void-carousel aria-label="Photos" autoplay>${pause}${content}</void-carousel><void-carousel aria-label="Photos">${content}</void-carousel>`;
    await settled();
    expect(seen.filter((w) => w.tag === 'void-carousel' && w.kind !== 'undefined-element')).toEqual([]);
    document.body.innerHTML = `<void-carousel aria-label="Photos" autoplay>${content}</void-carousel>`;
    await settled();
    const warning = seen.find((w) => w.tag === 'void-carousel' && w.subject === 'autoplay')!;
    expect(warning.kind).toBe('missing-part');
    expect(warning.message).toContain('cannot stop the slides');
    expect(warning.message).toContain(pause);
    expect(warning.message).not.toContain('does nothing');
  });

  it.each(['toast', 'alert', 'banner'])('reports the touch gestures on a void-%s with no close part, and not on one that has it', async (name) => {
    const open = `<void-${name} close-on-swipe close-on-two-finger-tap><void-${name}-description>Saved</void-${name}-description>`;
    document.body.innerHTML = `${open}<void-${name}-close><button type="button" aria-label="Dismiss">x</button></void-${name}-close></void-${name}>`;
    await settled();
    expect(seen.filter((w) => w.tag === `void-${name}` && w.kind !== 'undefined-element')).toEqual([]);
    document.body.innerHTML = `${open}</void-${name}>`;
    await settled();
    for (const subject of ['close-on-swipe', 'close-on-two-finger-tap']) {
      const warning = seen.find((w) => w.tag === `void-${name}` && w.subject === subject)!;
      expect(warning.kind).toBe('missing-part');
      expect(warning.message).toContain(`does nothing without a <void-${name}-close>`);
    }
  });

  it('reports the old dismissible alert with the close part to write', async () => {
    document.body.innerHTML = '<void-alert dismissible><void-alert-description>text</void-alert-description></void-alert>';
    await settled();
    const warning = seen.find((w) => w.tag === 'void-alert' && w.subject === 'dismissible')!;
    expect(warning.message).toContain('<void-alert-close>');
    expect(warning.message).toContain('aria-label="Dismiss"');
  });

  it('accepts a fallback with no parts (its built-in default) and the parts written in order', async () => {
    document.body.innerHTML =
      '<void-error-fallback heading="Oops" retryable></void-error-fallback>' +
      '<void-banner><void-banner-description>d</void-banner-description><void-banner-close><button type="button" aria-label="Dismiss">x</button></void-banner-close></void-banner>';
    await settled();
    expect(seen.filter((w) => w.kind !== 'undefined-element' && (w.tag === 'void-error-fallback' || w.tag === 'void-banner'))).toEqual([]);
  });

  it('is silent about alert actions between the description and the close part, and reports them out of order or outside an alert (#117)', async () => {
    document.body.innerHTML =
      '<void-alert id="ok"><void-alert-title>t</void-alert-title><void-alert-description>d</void-alert-description><void-alert-actions><void-button>Retry</void-button></void-alert-actions><void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close></void-alert>';
    await settled();
    expect(seen.filter((w) => w.kind !== 'undefined-element' && w.tag === 'void-alert')).toEqual([]);
    seen.length = 0;
    document.body.innerHTML =
      '<void-alert><void-alert-description>d</void-alert-description><void-alert-close><button type="button" aria-label="Dismiss">x</button></void-alert-close><void-alert-actions><void-button>Retry</void-button></void-alert-actions></void-alert>' +
      '<void-banner><void-banner-description>d</void-banner-description><void-alert-actions><void-button>Retry</void-button></void-alert-actions></void-banner>';
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}`);
    expect(kinds).toContain('part-misuse:void-alert');
    expect(kinds.some((k) => k.endsWith(':void-alert-actions'))).toBe(true);
  });

  it('is silent about collapsible actions after the trigger, and reports them before it, twice or outside a collapsible', async () => {
    const actions = '<void-collapsible-actions><void-button>Edit</void-button></void-collapsible-actions>';
    const trigger = '<void-collapsible-trigger>t</void-collapsible-trigger>';
    const content = '<void-collapsible-content>c</void-collapsible-content>';
    document.body.innerHTML = `<void-collapsible>${trigger}${actions}${content}</void-collapsible>`;
    await settled();
    expect(seen.filter((w) => w.kind !== 'undefined-element' && w.tag.startsWith('void-collapsible'))).toEqual([]);
    for (const wrong of [`<void-collapsible>${actions}${trigger}${content}</void-collapsible>`, `<void-collapsible>${trigger}${actions}${actions}${content}</void-collapsible>`]) {
      seen.length = 0;
      document.body.innerHTML = wrong;
      await settled();
      expect(seen.map((w) => `${w.kind}:${w.tag}`)).toContain('part-misuse:void-collapsible');
    }
    seen.length = 0;
    document.body.innerHTML = `<void-panel aria-label="p"><void-panel-body>${actions}</void-panel-body></void-panel>`;
    await settled();
    expect(seen.some((w) => w.tag === 'void-collapsible-actions')).toBe(true);
  });

  it('reports the picker forms before parts (#52): options straight in a combobox, options straight in a select', async () => {
    document.body.innerHTML =
      '<void-combobox name="c"><void-option value="a">A</void-option></void-combobox>' +
      '<void-select name="s"><option value="a">A</option></void-select>';
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}:${w.subject}`);
    expect(kinds).toContain('missing-part:void-combobox:void-combobox-content');
    expect(kinds).toContain('wrong-parent:void-option:void-combobox');
    expect(kinds).toContain('legacy-markup:void-select:select');
    expect(kinds).toContain('unknown-attribute:void-select:name');
    const legacy = seen.find((w) => w.kind === 'legacy-markup' && w.tag === 'void-select')!;
    expect(legacy.message).toContain('<void-select><select name="plan">');
    expect(seen.find((w) => w.tag === 'void-select' && w.subject === 'name')!.message).toContain('native <select>');
    expect(seen.find((w) => w.kind === 'missing-part' && w.tag === 'void-combobox')!.message).toContain('<void-combobox-content><void-option');
  });

  it('reports a part outside its parent, parts out of order and a trigger without one control', async () => {
    document.body.innerHTML =
      '<void-card><void-dialog-title>Stray</void-dialog-title><void-card-body>b</void-card-body></void-card>' +
      '<void-alert><void-alert-description>d</void-alert-description><void-alert-title>t</void-alert-title></void-alert>' +
      '<void-tooltip><void-tooltip-trigger>text only</void-tooltip-trigger><void-tooltip-content>hint</void-tooltip-content></void-tooltip>';
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}`);
    expect(kinds.some((k) => k.endsWith(':void-dialog-title'))).toBe(true);
    expect(kinds).toContain('part-misuse:void-alert');
    expect(seen.some((w) => w.tag === 'void-tooltip-trigger' || (w.tag === 'void-tooltip' && /one element/.test(w.message)))).toBe(true);
  });

  it('is silent about correct explicit-parts markup', async () => {
    document.body.innerHTML =
      '<void-dialog><void-dialog-title>T</void-dialog-title><void-dialog-description>D</void-dialog-description><void-dialog-actions><void-button>OK</void-button></void-dialog-actions></void-dialog>' +
      '<void-tabs value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">a</void-tabs-content></void-tabs>' +
      '<void-dropdown-menu><void-dropdown-menu-trigger><void-button>M</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item>a</void-dropdown-menu-item><void-dropdown-menu-separator></void-dropdown-menu-separator></void-dropdown-menu-content></void-dropdown-menu>' +
      '<void-card><void-card-header><void-card-title>T</void-card-title></void-card-header><void-card-body>b</void-card-body></void-card>' +
      '<void-accordion><void-accordion-item><void-accordion-trigger>Q</void-accordion-trigger><void-accordion-content>A</void-accordion-content></void-accordion-item></void-accordion>' +
      '<void-breadcrumbs><void-breadcrumbs-list><void-breadcrumbs-item><a href="/">Home</a></void-breadcrumbs-item><void-breadcrumbs-item aria-current="page">Page</void-breadcrumbs-item></void-breadcrumbs-list></void-breadcrumbs>';
    await settled();
    expect(seen.filter((w) => w.kind !== 'undefined-element')).toEqual([]);
  });

  it('does not take the live region a component adds for a stray child', () => {
    document.body.innerHTML = '<void-log-view><void-log-view-body></void-log-view-body><span data-void-announcer="log-view" role="status"></span></void-log-view>';
    expect(checkParts(table, document.body.firstElementChild!)).toEqual([]);
    document.body.innerHTML = '<void-log-view><void-log-view-body></void-log-view-body><span>stray</span></void-log-view>';
    expect(checkParts(table, document.body.firstElementChild!).map((w) => w.kind)).toEqual(['unknown-child']);
  });

  it('takes an avatar beside the parts of a tree item, and nothing else that is not a part', () => {
    const item = (extra: string) => `<void-tree-item value="a">${extra}<void-tree-item-label>Ada</void-tree-item-label></void-tree-item>`;
    document.body.innerHTML = item('<void-avatar initials="A" aria-hidden="true"></void-avatar>');
    expect(checkParts(table, document.body.firstElementChild!)).toEqual([]);
    document.body.innerHTML = item('<void-badge>1</void-badge>');
    expect(checkParts(table, document.body.firstElementChild!).map((w) => w.kind)).toEqual(['unknown-child']);
  });

  it('does not take what a picker renders beside its content part (between the projection markers) for a stray child', () => {
    document.body.innerHTML =
      '<void-combobox><!--void-projection--><input><span>error</span><!--/void-projection--><void-combobox-content><void-option value="a">A</void-option></void-combobox-content></void-combobox>' +
      '<void-multiselect><void-multiselect-content><void-option value="a">A</void-option></void-multiselect-content><!--void-projection--><div></div><!--/void-projection--></void-multiselect>';
    for (const el of Array.from(document.body.children)) expect(checkParts(table, el)).toEqual([]);
    document.body.innerHTML = '<void-combobox><input><void-combobox-content></void-combobox-content></void-combobox>';
    expect(checkParts(table, document.body.firstElementChild!).map((w) => w.kind)).toEqual(['unknown-child']);
  });

  it('reports breadcrumb items written without the list part, with the correct markup', async () => {
    document.body.innerHTML = '<void-breadcrumbs><void-breadcrumbs-item><a href="/">Home</a></void-breadcrumbs-item></void-breadcrumbs>';
    await settled();
    const missing = seen.find((w) => w.kind === 'missing-part' && w.tag === 'void-breadcrumbs')!;
    expect(missing.message).toContain('<void-breadcrumbs-list>');
    expect(missing.message).toContain('Correct markup:');
  });

  it('does not call a CSS-only pattern element unknown, and still reports a real typo', async () => {
    document.body.innerHTML =
      '<void-shell><void-page><void-page-head></void-page-head><void-figures><void-figure></void-figure></void-figures></void-page></void-shell><void-pag></void-pag>';
    await settled();
    expect(seen.filter((w) => w.kind === 'undefined-element').map((w) => w.tag)).toEqual(['void-pag']);
  });

  it('takes the styled list from the voidable supplement, the one place that declares it', () => {
    const rules = resolve(__dirname, '../../../tools/voidable/internal/infra/embedded/data/supplement/rules.json');
    const parsed = JSON.parse(readFileSync(rules, 'utf8')) as { styled: { tag: string }[]; addons?: { tag: string }[] };
    // Elements of opt-in packages (addons) are not in the manifest either, so they are known the same way.
    const declared = [...parsed.styled, ...(parsed.addons ?? [])].map((s) => s.tag).sort();
    expect(declared.length).toBeGreaterThan(0);
    expect([...styled]).toEqual(declared);
    expect(styled.filter((t) => table[t])).toEqual([]);
  });

  it('is quiet about a listener for an event of an opt-in package, and still reports a typo of one', () => {
    document.body.innerHTML = '<void-a2ui-surface></void-a2ui-surface>';
    const surface = document.querySelector('void-a2ui-surface')!;
    surface.addEventListener('void-a2ui-submit', () => {});
    document.addEventListener('void-a2ui-message', () => {});
    expect(seen.filter((w) => w.kind === 'unknown-event')).toEqual([]);
    surface.addEventListener('void-a2ui-sumbit', () => {});
    expect(seen.filter((w) => w.kind === 'unknown-event')).toHaveLength(1);
  });

  it('warns about a listener for an event nothing dispatches', () => {
    document.body.innerHTML = '<void-input></void-input>';
    document.querySelector('void-input')!.addEventListener('void-chnage', () => {});
    document.addEventListener('void-change', () => {});
    expect(seen).toHaveLength(1);
    expect(seen[0].message).toContain('Did you mean "void-change"?');
  });

  it('throws instead of logging in throw mode, every time', async () => {
    document.body.innerHTML = '<void-button color="primary"></void-button>';
    await tick();
    configure({ throw: true });
    expect(() => check()).toThrow(VoidDevError);
    expect(() => check()).toThrow(/"primary" is not a valid value for color/);
    expect(() => document.addEventListener('void-nope', () => {})).toThrow(VoidDevError);
    configure({ throw: false });
    expect(check().filter((w) => w.kind === 'invalid-value')).toHaveLength(1);
  });

  it('check() lists every problem in a subtree, even ones already reported', () => {
    document.body.innerHTML = '<div id="r"><void-button color="primary"></void-button><void-button color="primary"></void-button></div>';
    const found = check(document.getElementById('r')!);
    expect(found.filter((w) => w.kind === 'invalid-value')).toHaveLength(2);
    expect(warnings().filter((w) => w.kind === 'invalid-value')).toHaveLength(1);
  });

  it('honours ignore options', async () => {
    configure({ ignoreAttributes: ['tone', /^foo-/], ignoreTags: ['void-badge'], ignoreEvents: ['void-mine'] });
    document.body.innerHTML = '<void-button tone="x" foo-bar="1"></void-button><void-badge color="primary"></void-badge>';
    document.addEventListener('void-mine', () => {});
    await tick();
    expect(seen).toEqual([]);
    configure({ ignoreAttributes: [], ignoreTags: [], ignoreEvents: [] });
  });
});

describe('the generated table', () => {
  it('flags none of the attributes the manifest declares', () => {
    for (const [tag, entry] of Object.entries(table)) {
      const el = document.createElement(tag);
      for (const [name, rule] of Object.entries(entry.a)) {
        el.setAttribute(name, Array.isArray(rule) ? String(rule[rule.length - 1]) : rule === 2 ? '3' : '');
      }
      for (const name of entry.h ?? []) el.setAttribute(name, '');
      for (const w of checkAttributes(table, el)) throw new Error(`${tag}: ${w.message}`);
    }
  });

  it('knows every event the manifest declares, so no real listener is reported', () => {
    for (const entry of Object.values(table)) {
      for (const name of entry.e) expect(checkEvent(table, document, name), name).toBeUndefined();
    }
  });

  it('carries the parents, required children and hints from the manifest, not from a list in the dev entry', () => {
    expect(table['void-option'].p).toEqual(['void-combobox-content', 'void-multiselect-content', 'void-compose-input-suggestions', 'void-option-group']);
    expect(table['void-option-group'].p).toEqual(['void-combobox-content', 'void-multiselect-content']);
    expect(Object.keys(table['void-combobox-content'].w ?? {})).toEqual(['optgroup', 'option']);
    expect(table['void-select'].v?.tag).toBe('select');
    expect(table['void-select'].x?.name).toContain('<select name=');
    expect(table['void-tabs'].q?.n.map((p) => p.t)).toEqual(['void-tabs-list', 'void-tabs-content']);
    expect(table['void-tabs-trigger'].c).toBe(1);
    expect(table['void-input'].x?.label).toContain('void-field');
    expect(table['void-file-upload'].h).toContain('dragging');
    expect(table['void-carousel-item'].a.active).toBeDefined();
    expect(table['void-button'].a.color).toContain('error');
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../dist/custom-elements.json'), 'utf8'));
    const decl = manifest.modules.flatMap((m: { declarations?: { tagName?: string }[] }) => m.declarations ?? []).find((d: { tagName?: string }) => d.tagName === 'void-option');
    expect(decl.voidParents).toEqual(table['void-option'].p);
  });

  it('is silent about option groups written correctly, and says what to write instead of <optgroup>, label and a nested group', async () => {
    const option = '<void-option value="a">A</void-option>';
    const label = '<void-option-group-label>Curated</void-option-group-label>';
    const list = (inner: string, tag = 'combobox') => `<void-${tag} aria-label="Model"><void-${tag}-content>${inner}</void-${tag}-content></void-${tag}>`;
    // This file loads no component: what it would say about undefined tags is not the subject.
    const problems = () => check(document).filter((w) => w.kind !== 'undefined-element');
    document.body.innerHTML = list(`${option}<void-option-group>${label}${option}</void-option-group>`) + list(`<void-option-group>${label}${option}</void-option-group>`, 'multiselect');
    expect(problems().map((w) => w.message)).toEqual([]);

    document.body.innerHTML = list(`<optgroup label="Curated">${option}</optgroup>`);
    const [native] = problems();
    expect(native!.kind).toBe('unknown-child');
    expect(native!.message).toContain('Instead write <void-option-group><void-option-group-label>');

    document.body.innerHTML = list(`<void-option-group label="Curated">${option}</void-option-group>`);
    const found = problems();
    expect(found.map((w) => `${w.kind}:${w.subject}`)).toEqual(['unknown-attribute:label', 'missing-name:']);
    expect(found[0]!.message).toContain('<void-option-group-label>');

    document.body.innerHTML = list(`<void-option-group>${label}<void-option-group>${label}${option}</void-option-group></void-option-group>`);
    expect(problems().map((w) => `${w.kind}:${w.tag}:${w.subject}`)).toEqual(['wrong-parent:void-option-group:void-option-group']);
  });

  it('knows the actions of a file chip, before and after they are in their place, and reports what is beside them', async () => {
    const actions = '<void-file-chip-actions><button type="button">Options</button></void-file-chip-actions>';
    document.body.innerHTML = `<void-file-chip name="a.pdf">${actions}</void-file-chip>`;
    await settled();
    expect(seen.filter((w) => w.kind !== 'undefined-element')).toEqual([]);

    document.body.innerHTML = `<void-file-chip name="a.pdf" menu>${actions}${actions}<button type="button">Loose</button></void-file-chip>`;
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}:${w.subject}`);
    expect(kinds).toEqual(expect.arrayContaining(['unknown-attribute:void-file-chip:menu', 'part-misuse:void-file-chip:void-file-chip-actions', 'unknown-child:void-file-chip:button']));
    expect(seen.find((w) => w.kind === 'unknown-child')!.message).toContain('put your own buttons in <void-file-chip-actions>');
  });

  it('is silent about a correct code block and a correct diff (#109)', async () => {
    document.body.innerHTML =
      '<void-code line-numbers wrap><void-code-title>app.js</void-code-title><void-code-copy><button type="button"></button></void-code-copy><pre><code><void-code-line number="40">a</void-code-line><void-code-line>b</void-code-line></code></pre></void-code>' +
      '<void-code><pre><code>npm install</code></pre></void-code>' +
      '<void-diff line-numbers wrap><void-diff-title>a.js</void-diff-title><void-diff-hunk><void-diff-header>@@ -1 +1 @@</void-diff-header><void-diff-line old="1" new="1">a</void-diff-line><void-diff-line kind="del" old="2">b <del>c</del></void-diff-line><void-diff-line kind="add" new="2">b <ins>d</ins></void-diff-line><void-diff-line kind="context" old="3" new="3">e</void-diff-line></void-diff-hunk></void-diff>';
    await settled();
    expect(seen.filter((w) => w.kind !== 'undefined-element')).toEqual([]);
  });

  it('reports code written without a <pre>, diff lines outside a hunk and a kind that does not exist, each with the markup to write (#109)', async () => {
    document.body.innerHTML =
      '<void-code>npm install</void-code>' +
      '<void-diff><void-diff-line kind="add">a</void-diff-line></void-diff>' +
      '<void-diff><void-diff-hunk><void-diff-line kind="added">a</void-diff-line></void-diff-hunk></void-diff>';
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}:${w.subject}`);
    expect(kinds).toContain('missing-part:void-code:pre');
    expect(seen.find((w) => w.kind === 'missing-part' && w.tag === 'void-code')!.message).toContain('<void-code><pre><code>');
    expect(kinds).toContain('wrong-parent:void-diff-line:void-diff');
    expect(kinds).toContain('invalid-value:void-diff-line:kind');
  });

  it('a diff body and a split row are wrappers the parts may sit in; a cell outside a hunk and a side that does not exist are reported', async () => {
    document.body.innerHTML =
      '<void-diff layout="split"><void-diff-title>a.js</void-diff-title><void-diff-actions>+1</void-diff-actions><void-diff-body>' +
      '<void-diff-expand direction="up"></void-diff-expand><void-diff-hunk><void-diff-row><void-diff-cell side="left" line="1">a</void-diff-cell><void-diff-cell side="right" line="1">a</void-diff-cell></void-diff-row>' +
      '<void-diff-thread side="right">t</void-diff-thread></void-diff-hunk><void-diff-empty>none</void-diff-empty></void-diff-body></void-diff>';
    await settled();
    expect(seen.filter((w) => w.tag.startsWith('void-diff') && w.kind !== 'undefined-element')).toEqual([]);
    seen.length = 0;
    document.body.innerHTML = '<void-diff layout="split"><void-diff-cell side="middle">a</void-diff-cell></void-diff>';
    await settled();
    const kinds = seen.map((w) => `${w.kind}:${w.tag}:${w.subject}`);
    expect(kinds).toContain('wrong-parent:void-diff-cell:void-diff');
    expect(kinds).toContain('invalid-value:void-diff-cell:side');
  });
});

describe('zero cost in production', () => {
  const dist = resolve(__dirname, '../dist');

  it('nothing under src imports the dev entry except the dev entry itself', () => {
    const src = resolve(__dirname, '../src');
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)]));
    for (const file of walk(src).filter((f) => f.endsWith('.ts') && !f.includes('/dev/'))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/from ['"][^'"]*\/dev\//);
    }
  });

  it.skipIf(!existsSync(resolve(dist, 'index.js')))('the built root entry does not reach the dev code or its table', () => {
    const seenFiles = new Set<string>();
    const walk = (file: string): void => {
      if (seenFiles.has(file)) return;
      seenFiles.add(file);
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toContain('[voidable]');
      for (const m of text.matchAll(/(?:from|import)\s*["'](\.[^"']+)["']/g)) walk(resolve(file, '..', m[1]));
    };
    walk(resolve(dist, 'index.js'));
    expect([...seenFiles].some((f) => /dev/.test(f.replace(dist, '')))).toBe(false);
  });
});

describe('one element as the trigger of two components', () => {
  const shared = (html: string, tag: string) => {
    document.body.innerHTML = html;
    return checkShared(table, document.querySelector(tag)!);
  };

  it('is reported on the wrapping trigger part, with where to put the other component', () => {
    const w = shared(
      '<void-collapsible><void-popover><void-popover-trigger><void-collapsible-trigger>x</void-collapsible-trigger></void-popover-trigger><void-popover-content>p</void-popover-content></void-popover><void-collapsible-content>c</void-collapsible-content></void-collapsible>',
      'void-popover-trigger',
    )!;
    expect(w.kind).toBe('nested-control');
    expect(w.subject).toBe('void-collapsible-trigger');
    expect(w.message).toContain('the trigger of both a <void-collapsible> and a <void-popover>');
    expect(w.message).toContain('in <void-collapsible-actions> after it');
  });

  it('is not reported for a trigger part that opens nothing, or for a control of its own', () => {
    expect(shared('<void-tooltip><void-tooltip-trigger><void-tabs-trigger value="a">A</void-tabs-trigger></void-tooltip-trigger></void-tooltip>', 'void-tooltip-trigger')).toBeUndefined();
    expect(shared('<void-popover><void-popover-trigger><button>A</button></void-popover-trigger></void-popover>', 'void-popover-trigger')).toBeUndefined();
    expect(shared('<void-popover><void-popover-trigger></void-popover-trigger></void-popover>', 'void-popover-trigger')).toBeUndefined();
  });
});
