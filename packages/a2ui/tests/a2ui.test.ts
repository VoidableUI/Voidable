import { ResolvedBinding, isWritable } from '@a2ui/web_core';
import '@voidable/ui';
import type { VoidTextarea } from '@voidable/ui';
import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_A2UI_ICONS,
  VOID_A2UI_CATALOG_IDS,
  VoidA2uiSurface,
  createVoidA2uiProcessor,
  defaultRenderers,
  readProps,
  registerA2uiMessages,
  sanitizeMediaUrl,
  sanitizeSvgPath,
  unwrapString,
  unwrapStringArray,
  type A2uiComponentRenderer,
  type VoidA2uiActionDetail,
  type VoidA2uiErrorDetail,
  type VoidA2uiSubmitDetail,
} from '../src/index.js';
import styles from '../src/styles.css?raw';
import themeLayers from '../../theme/src/layers.css?raw';

const mounted: HTMLElement[] = [];

async function flush(el: VoidA2uiSurface): Promise<void> {
  await el.updateComplete;
  await new Promise((r) => setTimeout(r, 15));
  await el.updateComplete;
}

function mountSurface(attrs?: Record<string, string | boolean>): VoidA2uiSurface {
  const surface = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === true) surface.setAttribute(k, '');
      else if (typeof v === 'string') surface.setAttribute(k, v);
    }
  }
  document.body.appendChild(surface);
  mounted.push(surface);
  return surface;
}

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
  document.documentElement.removeAttribute('lang');
});

describe('@voidable/a2ui security helpers', () => {
  it('allows only https/http media URLs and blocks dangerous schemes', () => {
    expect(sanitizeMediaUrl('https://example.com/img.png')).toBe('https://example.com/img.png');
    expect(sanitizeMediaUrl('http://example.com/img.png')).toBe('http://example.com/img.png');
    expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMediaUrl('data:image/svg+xml,<svg/>')).toBeNull();
    expect(sanitizeMediaUrl('/relative/path.png')).toBeNull();
    expect(sanitizeMediaUrl('')).toBeNull();
  });

  it('validates and length-caps SVG paths', () => {
    expect(sanitizeSvgPath('M4 12h16')).toBe('M4 12h16');
    expect(sanitizeSvgPath('M4 12h16" onload="alert(1)')).toBeNull();
    expect(sanitizeSvgPath('M' + '0 '.repeat(1500), 100)).toBeNull();
  });

  it('covers all 59 standard A2UI icon names', () => {
    expect(Object.keys(DEFAULT_A2UI_ICONS).length).toBe(59);
  });
});

describe('<void-a2ui-surface> v1.0 catalog & Voidable mapping', () => {
  it('renders layout, media, card, divider, icon, tabs, modal, list, and button actions', async () => {
    const surface = mountSurface();
    const actions: VoidA2uiActionDetail[] = [];
    surface.addEventListener('void-a2ui-action', (e) => {
      actions.push((e as CustomEvent<VoidA2uiActionDetail>).detail);
    });

    surface.payload = [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'main',
          catalogId: VOID_A2UI_CATALOG_IDS.v1_0,
          sendDataModel: true,
        },
      },
      {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'main',
          path: '/',
          value: {
            items: [{ title: 'Alpha' }, { title: 'Beta' }],
            userName: 'Ada',
          },
        },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'main',
          components: [
            {
              id: 'root',
              component: 'Column',
              children: ['hero', 'split', 'tabs', 'list', 'modal'],
            },
            {
              id: 'hero',
              component: 'Card',
              child: 'heroCol',
            },
            {
              id: 'heroCol',
              component: 'Column',
              children: ['titleTxt', 'avatarImg', 'photoImg', 'videoMedia', 'audioMedia'],
            },
            {
              id: 'titleTxt',
              component: 'Text',
              text: '<b>literal-not-html</b>',
              variant: 'caption',
            },
            {
              id: 'avatarImg',
              component: 'Image',
              url: 'https://example.com/avatar.png',
              description: 'User avatar',
              variant: 'avatar',
            },
            {
              id: 'photoImg',
              component: 'Image',
              url: 'https://example.com/photo.jpg',
              description: 'Photo',
              fit: 'cover',
              variant: 'smallFeature',
            },
            {
              id: 'videoMedia',
              component: 'Video',
              url: 'https://example.com/clip.mp4',
              posterUrl: 'https://example.com/poster.jpg',
            },
            {
              id: 'audioMedia',
              component: 'AudioPlayer',
              url: 'https://example.com/clip.mp3',
              description: 'Briefing',
            },
            {
              id: 'split',
              component: 'Row',
              justify: 'spaceBetween',
              children: ['checkIcon', 'sep', 'goBtn'],
            },
            {
              id: 'checkIcon',
              component: 'Icon',
              name: 'check',
              weight: 1,
            },
            {
              id: 'sep',
              component: 'Divider',
              axis: 'vertical',
            },
            {
              id: 'goBtn',
              component: 'Button',
              variant: 'primary',
              child: 'btnTxt',
              weight: 2,
              action: {
                event: {
                  name: 'submit_form',
                  context: { who: { '@path': '/userName' } },
                },
              },
            },
            { id: 'btnTxt', component: 'Text', text: 'Send' },
            {
              id: 'tabs',
              component: 'Tabs',
              tabs: [
                { title: 'Tab One', child: 'tab1Txt' },
                { title: 'Tab Two', child: 'tab2Txt' },
              ],
            },
            { id: 'tab1Txt', component: 'Text', text: 'First panel' },
            { id: 'tab2Txt', component: 'Text', text: 'Second panel' },
            {
              id: 'list',
              component: 'List',
              children: { path: '/items', componentId: 'itemTxt' },
            },
            { id: 'itemTxt', component: 'Text', text: { '@path': 'title' } },
            {
              id: 'modal',
              component: 'Modal',
              trigger: 'modalTriggerBtn',
              content: 'modalBodyTxt',
            },
            {
              id: 'modalTriggerBtn',
              component: 'Button',
              variant: 'borderless',
              child: 'modalBtnTxt',
              action: { event: { name: 'noop' } },
            },
            { id: 'modalBtnTxt', component: 'Text', text: 'Open Modal' },
            { id: 'modalBodyTxt', component: 'Text', text: 'Modal Body' },
          ],
        },
      },
    ];

    await flush(surface);

    // Card uses <void-card><void-card-body>
    expect(surface.querySelector('void-card > void-card-body')).not.toBeNull();
    // Plain text escaping
    const caption = surface.querySelector('.void-a2ui-caption');
    expect(caption?.textContent).toBe('<b>literal-not-html</b>');
    expect(caption?.querySelector('b')).toBeNull();
    // Avatar & sanitized images
    const avatar = surface.querySelector('void-avatar');
    expect(avatar?.getAttribute('src')).toBe('https://example.com/avatar.png');
    expect(avatar?.hasAttribute('variant')).toBe(false);
    const img = surface.querySelector('img.void-a2ui-image') as HTMLImageElement;
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(img.dataset.a2uiFit).toBe('cover');
    // Video & Audio without autoplay
    const video = surface.querySelector('video.void-a2ui-video') as HTMLVideoElement;
    expect(video.hasAttribute('autoplay')).toBe(false);
    expect(video.getAttribute('referrerpolicy')).toBe('no-referrer');
    const audio = surface.querySelector('figure.void-a2ui-audio audio') as HTMLAudioElement;
    expect(audio.hasAttribute('autoplay')).toBe(false);
    expect(audio.getAttribute('referrerpolicy')).toBe('no-referrer');
    // Divider & Icon & CSSOM flexGrow weight
    expect(surface.querySelector('void-divider[orientation="vertical"]')).not.toBeNull();
    expect(surface.querySelector('.void-a2ui-icon svg path')?.getAttribute('d')).toBe(DEFAULT_A2UI_ICONS.check);
    const rowItems = surface.querySelectorAll('.void-a2ui-row > .void-a2ui-item');
    expect((rowItems[2] as HTMLElement).style.flexGrow).toBe('2');
    // Tabs structure
    expect(surface.querySelectorAll('void-tabs void-tabs-list void-tabs-trigger').length).toBe(2);
    expect(surface.querySelectorAll('void-tabs void-tabs-content').length).toBe(2);
    // Template List
    const listTexts = [...surface.querySelectorAll('[role="listitem"]')].map((el) => el.textContent?.trim());
    expect(listTexts).toEqual(['Alpha', 'Beta']);
    // Button maps primary -> filled and fires void-a2ui-action on void-click
    const btn = surface.querySelector('#root void-button, void-button[variant="filled"]') as HTMLElement;
    expect(btn.getAttribute('variant')).toBe('filled');
    btn.dispatchEvent(new CustomEvent('void-click', { bubbles: true, composed: true }));
    expect(actions.length).toBe(1);
    expect(actions[0]).toMatchObject({
      name: 'submit_form',
      surfaceId: 'main',
      sourceComponentId: 'goBtn',
      context: { who: 'Ada' },
      dataModel: {
        version: '1.0',
        surfaces: {
          main: { items: [{ title: 'Alpha' }, { title: 'Beta' }], userName: 'Ada' },
        },
      },
    });

    // Modal uses void-dialog + void-dialog-title + void-dialog-body & opens via trigger
    const dialog = surface.querySelector('void-dialog')!;
    expect(dialog.querySelector('void-dialog-title')?.textContent).toBe('Dialog');
    expect(dialog.querySelector('void-dialog-body')?.textContent?.trim()).toBe('Modal Body');
    expect(dialog.hasAttribute('open')).toBe(false);
    const triggerWrap = surface.querySelector('.void-a2ui-modal-trigger void-button')!;
    triggerWrap.dispatchEvent(new CustomEvent('void-click', { bubbles: true, composed: true }));
    await flush(surface);
    expect(dialog.hasAttribute('open')).toBe(true);
  });

  it('binds TextField, CheckBox, ChoicePicker variants, Slider, and DateTimeInput cleanly', async () => {
    const surface = mountSurface();
    surface.payload = [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'form',
          catalogId: VOID_A2UI_CATALOG_IDS.v1_0,
          sendDataModel: true,
        },
      },
      {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'form',
          path: '/',
          value: {
            name: 'Initial',
            agree: true,
            single: ['optB'],
            multi: ['m1'],
            volume: 40,
            date: '2026-12-12',
          },
        },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'form',
          components: [
            {
              id: 'root',
              component: 'Column',
              children: ['tf', 'cb', 'cpSelect', 'cpChecks', 'cpMulti', 'slider', 'dt'],
            },
            { id: 'tf', component: 'TextField', label: 'Name', value: { '@path': '/name' } },
            { id: 'cb', component: 'CheckBox', label: 'Agree', value: { '@path': '/agree' } },
            {
              id: 'cpSelect',
              component: 'ChoicePicker',
              label: 'Single',
              variant: 'mutuallyExclusive',
              value: { '@path': '/single' },
              options: [
                { label: 'Option A', value: 'optA' },
                { label: 'Option B', value: 'optB' },
              ],
            },
            {
              id: 'cpChecks',
              component: 'ChoicePicker',
              label: 'Multi Group',
              variant: 'multipleSelection',
              value: { '@path': '/multi' },
              options: [
                { label: 'M1', value: 'm1' },
                { label: 'M2', value: 'm2' },
              ],
            },
            {
              id: 'cpMulti',
              component: 'ChoicePicker',
              label: 'Multi Chips',
              variant: 'multipleSelection',
              displayStyle: 'chips',
              value: { '@path': '/multi' },
              options: [
                { label: 'M1', value: 'm1' },
                { label: 'M2', value: 'm2' },
              ],
            },
            { id: 'slider', component: 'Slider', label: 'Volume', min: 0, max: 100, steps: 10, value: { '@path': '/volume' } },
            { id: 'dt', component: 'DateTimeInput', label: 'Date', enableDate: true, enableTime: false, value: { '@path': '/date' } },
          ],
        },
      },
    ];

    await flush(surface);

    const voidInput = surface.querySelector('void-input') as HTMLElement & { value: string };
    expect(voidInput.value).toBe('Initial');

    // Simulate focus-echo guard: while user holds focus, model echo must not overwrite DOM value.
    const nativeInput = voidInput.querySelector('input')!;
    nativeInput.focus();
    voidInput.value = 'UserDraft';
    surface.processPayload([
      {
        version: '1.0',
        updateDataModel: { surfaceId: 'form', path: '/name', value: 'ServerEcho' },
      },
    ]);
    await flush(surface);
    expect(voidInput.value).toBe('UserDraft');
    nativeInput.blur();

    // void-input writes back into DataModel
    voidInput.dispatchEvent(
      new CustomEvent('void-input', { bubbles: true, composed: true, detail: { value: 'UpdatedName' } }),
    );
    expect(surface.getDataModel()).toMatchObject({ surfaces: { form: { name: 'UpdatedName' } } });

    // CheckBox writes back
    const checkbox = surface.querySelector('void-checkbox')!;
    checkbox.dispatchEvent(
      new CustomEvent('void-change', { bubbles: true, composed: true, detail: { checked: false } }),
    );
    expect(surface.getDataModel()).toMatchObject({ surfaces: { form: { agree: false } } });

    // CheckboxGroup has its own label and is NOT wrapped in void-field
    const group = surface.querySelector('void-checkbox-group')!;
    expect(group.closest('void-field')).toBeNull();
    expect(group.getAttribute('label')).toBe('Multi Group');

    // Chips are toggles, a single choice radio buttons
    expect(surface.querySelectorAll('void-toggle-group[multiple] void-toggle').length).toBe(2);
    expect(surface.querySelectorAll('void-radio-group void-radio').length).toBe(2);

    // Slider inside void-field & writes back
    const slider = surface.querySelector('void-field void-slider')!;
    expect(slider).not.toBeNull();
    slider.dispatchEvent(
      new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: 75 } }),
    );
    expect(surface.getDataModel()).toMatchObject({ surfaces: { form: { volume: 75 } } });

    // DatePicker inside void-field & writes back
    const datePicker = surface.querySelector('void-field void-date-picker')!;
    expect(datePicker).not.toBeNull();
    datePicker.dispatchEvent(
      new CustomEvent('void-change', { bubbles: true, composed: true, detail: { value: '2027-01-15' } }),
    );
    expect(surface.getDataModel()).toMatchObject({ surfaces: { form: { date: '2027-01-15' } } });
  });

  it('supports v0.9 basic catalog and custom localized messages', async () => {
    registerA2uiMessages('fr', { 'modal.defaultTitle': 'Dialogue' });
    document.documentElement.setAttribute('lang', 'fr');
    const processor = createVoidA2uiProcessor({ version: 'v0.9' });
    const surface = mountSurface();
    surface.processor = processor;

    processor.processMessages([
      {
        version: 'v0.9',
        createSurface: {
          surfaceId: 's09',
          catalogId: VOID_A2UI_CATALOG_IDS.v0_9,
        },
      },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 's09',
          components: [
            { id: 'root', component: 'Modal', trigger: 'btn', content: 'body' },
            { id: 'btn', component: 'Button', child: 't', action: { event: { name: 'open' } } },
            { id: 't', component: 'Text', text: 'Ouvrir' },
            { id: 'body', component: 'Text', text: 'Contenu' },
          ],
        },
      },
    ]);

    await flush(surface);
    expect(surface.querySelector('void-dialog-title')?.textContent).toBe('Dialogue');
  });
});

describe('<void-a2ui-surface> security & resilience defaults', () => {
  it('blocks javascript:/data: media URLs, password fields by default, raw string markdown, invalid SVG paths, and malformed JSON payload attributes', async () => {
    const surface = mountSurface();
    const errors: VoidA2uiErrorDetail[] = [];
    surface.addEventListener('void-a2ui-error', (e) => {
      errors.push((e as CustomEvent<VoidA2uiErrorDetail>).detail);
    });

    // Malformed payload attribute must not throw
    surface.setAttribute('payload', '{not valid json');
    expect(errors.some((e) => e.code === 'INVALID_PAYLOAD')).toBe(true);

    // Raw-string markdownRenderer must be refused
    const warnSpy = vi.fn((text: string) => `<img src=x onerror=alert(1)>${text}` as unknown as Node);
    surface.markdownRenderer = warnSpy;

    surface.payload = [
      {
        version: '1.0',
        createSurface: { surfaceId: 'sec', catalogId: VOID_A2UI_CATALOG_IDS.v1_0 },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'sec',
          components: [
            {
              id: 'root',
              component: 'Column',
              children: ['txt', 'badImg', 'badSvg', 'pw'],
            },
            { id: 'txt', component: 'Text', text: 'safe text' },
            { id: 'badImg', component: 'Image', url: 'javascript:alert(1)' },
            { id: 'badSvg', component: 'Icon', name: { svgPath: 'M0 0"><script>' } },
            { id: 'pw', component: 'TextField', label: 'Secret', value: '', variant: 'obscured' },
          ],
        },
      },
    ];

    await flush(surface);

    expect(surface.querySelector('img')).toBeNull();
    expect(surface.querySelector('input[type="password"]')).toBeNull();
    expect(surface.querySelector('script')).toBeNull();
    expect(surface.textContent).toContain('safe text');
    expect(errors.map((e) => e.code)).toEqual(
      expect.arrayContaining([
        'UNSAFE_MARKDOWN_RESULT',
        'BLOCKED_URL',
        'INVALID_SVG_PATH',
        'PASSWORD_FIELD_DISABLED',
      ]),
    );

    // Safe markdown Node + allow-password-fields opt-in both work when explicitly enabled
    surface.markdownRenderer = (txt) => html`<strong class="md">${txt}</strong>`;
    surface.allowPasswordFields = true;
    await flush(surface);

    expect(surface.querySelector('strong.md')?.textContent).toBe('safe text');
    expect(surface.querySelector('void-input[type="password"]')).not.toBeNull();
  });

  it('caps rendered depth and total node count cleanly', async () => {
    const surface = mountSurface({ 'max-depth': '2', 'max-nodes': '3' });
    const errors: VoidA2uiErrorDetail[] = [];
    surface.addEventListener('void-a2ui-error', (e) => {
      errors.push((e as CustomEvent<VoidA2uiErrorDetail>).detail);
    });

    surface.payload = [
      {
        version: '1.0',
        createSurface: { surfaceId: 'cap', catalogId: VOID_A2UI_CATALOG_IDS.v1_0 },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'cap',
          components: [
            { id: 'root', component: 'Card', child: 'c1' },
            { id: 'c1', component: 'Card', child: 'c2' },
            { id: 'c2', component: 'Card', child: 'c3' },
            { id: 'c3', component: 'Text', text: 'Too deep' },
          ],
        },
      },
    ];

    await flush(surface);
    expect(surface.textContent).not.toContain('Too deep');
    expect(errors.some((e) => e.code === 'MAX_DEPTH_EXCEEDED' || e.code === 'MAX_NODES_EXCEEDED')).toBe(
      true,
    );
  });

  it('enforces strict schema validation when strict=true without throwing', async () => {
    const surface = mountSurface({ strict: true });
    const errors: VoidA2uiErrorDetail[] = [];
    surface.addEventListener('void-a2ui-error', (e) => {
      errors.push((e as CustomEvent<VoidA2uiErrorDetail>).detail);
    });

    surface.payload = [
      {
        version: '1.0',
        createSurface: { surfaceId: 'badStrict', catalogId: VOID_A2UI_CATALOG_IDS.v1_0 },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'badStrict',
          components: [{ id: 'bad-id', component: 'UnknownThing' }],
        },
      },
    ];
    await flush(surface);
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('<void-a2ui-surface> void-a2ui-submit on Enter in TextField', () => {
  function textFieldPayload(version: '1.0' | 'v0.9', strict = false) {
    const v10 = version === '1.0';
    const bind = (path: string) => (v10 ? { '@path': path } : { path });
    return {
      v10,
      strict,
      messages: [
        {
          version,
          createSurface: {
            surfaceId: 'sub',
            catalogId: v10 ? VOID_A2UI_CATALOG_IDS.v1_0 : VOID_A2UI_CATALOG_IDS.v0_9,
            sendDataModel: true,
          },
        },
        {
          version,
          updateDataModel: { surfaceId: 'sub', path: '/', value: { q: '', n: '', pw: '', note: '' } },
        },
        {
          version,
          updateComponents: {
            surfaceId: 'sub',
            components: [
              { id: 'root', component: 'Column', children: ['q', 'n', 'pw', 'note'] },
              { id: 'q', component: 'TextField', label: 'Query', value: bind('/q') },
              { id: 'n', component: 'TextField', label: 'Amount', variant: 'number', value: bind('/n') },
              { id: 'pw', component: 'TextField', label: 'Secret', variant: 'obscured', value: bind('/pw') },
              { id: 'note', component: 'TextField', label: 'Note', variant: 'longText', value: bind('/note') },
            ],
          },
        },
      ],
    };
  }

  async function setup(version: '1.0' | 'v0.9' = '1.0', strict = false) {
    const surface = mountSurface({ 'allow-password-fields': true, ...(strict ? { strict: true } : {}) });
    const errors: VoidA2uiErrorDetail[] = [];
    const submits: VoidA2uiSubmitDetail[] = [];
    surface.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent<VoidA2uiErrorDetail>).detail));
    surface.addEventListener('void-a2ui-submit', (e) => submits.push((e as CustomEvent<VoidA2uiSubmitDetail>).detail));
    const { messages } = textFieldPayload(version, strict);
    if (version === 'v0.9') {
      const processor = createVoidA2uiProcessor({ version: 'v0.9', strict });
      surface.processor = processor;
      processor.processMessages(messages as never);
    } else {
      surface.payload = messages;
    }
    await flush(surface);
    const native = (tag: string, i: number) =>
      surface.querySelectorAll(tag)[i]?.querySelector('input, textarea') as HTMLInputElement | HTMLTextAreaElement;
    return { surface, errors, submits, native };
  }

  function press(target: Element, init: KeyboardEventInit & { keyCode?: number } = {}): KeyboardEvent {
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, composed: true, ...init });
    if (init.keyCode !== undefined) Object.defineProperty(e, 'keyCode', { value: init.keyCode });
    target.dispatchEvent(e);
    return e;
  }

  it('fires for shortText, number and obscured with the live value and synced dataModel', async () => {
    const { errors, submits, native } = await setup();
    expect(errors).toEqual([]);
    const cases: Array<[number, string, string]> = [
      [0, 'q', 'hello'],
      [1, 'n', '42'],
      [2, 'pw', 's3cret'],
    ];
    for (const [i, id, text] of cases) {
      const input = native('void-input', i);
      expect(input).toBeInstanceOf(HTMLInputElement);
      input.value = text; // typed, not yet committed by blur/change
      const e = press(input);
      expect(e.defaultPrevented).toBe(false);
      const detail = submits.at(-1)!;
      expect(detail.surfaceId).toBe('sub');
      expect(detail.sourceComponentId).toBe(id);
      expect(detail.value).toBe(text);
      expect(Number.isNaN(Date.parse(detail.timestamp))).toBe(false);
      expect(JSON.stringify(detail.dataModel)).toContain(`"${id}":"${text}"`);
    }
    expect(submits).toHaveLength(3);
  });

  it('does not fire for longText', async () => {
    const { submits, native } = await setup();
    const textarea = native('void-textarea', 0);
    expect(textarea).toBeInstanceOf(HTMLTextAreaElement);
    textarea.value = 'line';
    press(textarea);
    expect(submits).toHaveLength(0);
  });

  it('longText grows with its text, from 3 lines up to 12', async () => {
    const { surface, errors } = await setup('1.0', true);
    const field = surface.querySelector('void-textarea') as VoidTextarea;
    expect(errors).toEqual([]);
    expect(field.autosize).toBe(true);
    expect(field.rows).toBe(3);
    expect(field.maxRows).toBe(12);
    expect(field.querySelector('textarea')!.getAttribute('rows')).toBe('3');
  });

  describe('long-text-rows and long-text-max-rows', () => {
    const rowsOf = (surface: VoidA2uiSurface) => {
      const field = surface.querySelector('void-textarea') as VoidTextarea;
      return [field.rows, field.maxRows, field.querySelector('textarea')!.getAttribute('rows')];
    };
    const settle = async (surface: VoidA2uiSurface) => {
      await flush(surface);
      await (surface.querySelector('void-textarea') as VoidTextarea).updateComplete;
    };

    it('are unset by default', async () => {
      const { surface } = await setup();
      expect(surface.longTextRows).toBeUndefined();
      expect(surface.longTextMaxRows).toBeUndefined();
      expect(rowsOf(surface)).toEqual([3, 12, '3']);
    });

    it('reach a textarea that is there already, which stays the same element, and go back when removed', async () => {
      const { surface, errors } = await setup();
      const field = surface.querySelector('void-textarea');
      surface.setAttribute('long-text-rows', '2');
      surface.setAttribute('long-text-max-rows', '6');
      await settle(surface);
      expect(rowsOf(surface)).toEqual([2, 6, '2']);
      surface.longTextRows = 4;
      await settle(surface);
      expect(rowsOf(surface)).toEqual([4, 6, '4']);
      surface.removeAttribute('long-text-rows');
      surface.removeAttribute('long-text-max-rows');
      await settle(surface);
      expect(rowsOf(surface)).toEqual([3, 12, '3']);
      expect(surface.querySelector('void-textarea')).toBe(field);
      expect(errors).toEqual([]);
    });

    it('apply when set before the payload', async () => {
      const surface = mountSurface({ 'long-text-rows': '2', 'long-text-max-rows': '6' });
      surface.payload = textFieldPayload('1.0', false).messages;
      await settle(surface);
      expect(rowsOf(surface)).toEqual([2, 6, '2']);
    });

    it.each(['', 'many', '0', '-2', 'Infinity'])('count as unset for %j', async (value) => {
      const { surface } = await setup();
      surface.setAttribute('long-text-rows', value);
      surface.setAttribute('long-text-max-rows', value);
      await settle(surface);
      expect(rowsOf(surface)).toEqual([3, 12, '3']);
    });

    it('a maximum below the rows is raised to them by the textarea', async () => {
      const { surface } = await setup();
      surface.longTextRows = 5;
      surface.longTextMaxRows = 2;
      await settle(surface);
      const field = surface.querySelector('void-textarea') as VoidTextarea;
      expect(field.style.getPropertyValue('--_void-textarea-rows')).toBe('5');
      expect(field.style.getPropertyValue('--_void-textarea-max-rows')).toBe('5');
    });
  });

  // The two recipes in README.md, "Changing the long text field".
  describe('longText through the renderer hook', () => {
    async function hooked(TextField: A2uiComponentRenderer) {
      const surface = mountSurface({ 'allow-password-fields': true });
      const submits: VoidA2uiSubmitDetail[] = [];
      surface.addEventListener('void-a2ui-submit', (e) => submits.push((e as CustomEvent<VoidA2uiSubmitDetail>).detail));
      surface.renderers = { TextField };
      surface.payload = textFieldPayload('1.0', false).messages;
      await flush(surface);
      return { surface, submits, textarea: surface.querySelector('void-textarea textarea') as HTMLTextAreaElement };
    }
    const type = (el: HTMLTextAreaElement, text: string) => {
      el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    it('submits on Enter when the app wraps the built-in renderer', async () => {
      const { submits, textarea, surface } = await hooked((node, ctx, depth) => {
        const field = defaultRenderers.TextField(node, ctx, depth);
        if (unwrapString(readProps(node).variant) !== 'longText') return field;
        const onKeydown = (e: KeyboardEvent) => {
          if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
          if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
          e.preventDefault();
          ctx.emitSubmit(node.componentId, (e.target as HTMLTextAreaElement).value);
        };
        return html`<div style="display: contents" @keydown=${onKeydown}>${field}</div>`;
      });
      type(textarea, 'send me');
      expect(press(textarea, { shiftKey: true }).defaultPrevented).toBe(false);
      expect(press(textarea, { isComposing: true }).defaultPrevented).toBe(false);
      expect(submits).toHaveLength(0);
      expect(press(textarea).defaultPrevented).toBe(true);
      expect(submits).toHaveLength(1);
      expect(submits[0]).toMatchObject({ sourceComponentId: 'note', value: 'send me' });
      expect(JSON.stringify(submits[0].dataModel)).toContain('"note":"send me"');
      // The single-line fields still submit once.
      press(surface.querySelector('void-input input')!);
      expect(submits).toHaveLength(2);
    });

    it('takes other row bounds when the app draws its own void-textarea', async () => {
      const { surface, textarea } = await hooked((node, ctx, depth) => {
        const props = readProps(node);
        if (unwrapString(props.variant) !== 'longText') return defaultRenderers.TextField(node, ctx, depth);
        const onInput = (e: CustomEvent<{ value: string }>) => {
          if (props.value instanceof ResolvedBinding && isWritable(props.value)) props.value.set(e.detail.value);
        };
        return html`<void-field label=${unwrapString(props.label)} error=${unwrapStringArray(props.validationErrors)[0] ?? ''} ${ctx.componentAttrs(node)}>
          <void-textarea autosize rows="1" max-rows="5" .value=${unwrapString(props.value)} @void-input=${onInput}></void-textarea>
        </void-field>`;
      });
      const field = surface.querySelector('void-textarea') as VoidTextarea;
      expect([field.autosize, field.rows, field.maxRows]).toEqual([true, 1, 5]);
      type(textarea, 'bound');
      expect(surface.getSurfaceData()).toMatchObject({ note: 'bound' });
    });
  });

  it('ignores IME composition, modifier keys, other keys and prevented keydowns', async () => {
    const { submits, native } = await setup();
    const input = native('void-input', 0);
    press(input, { isComposing: true });
    press(input, { keyCode: 229 });
    press(input, { shiftKey: true });
    press(input, { ctrlKey: true });
    press(input, { metaKey: true });
    press(input, { altKey: true });
    press(input, { key: 'a' });
    const stop = (e: Event) => e.preventDefault();
    input.addEventListener('keydown', stop);
    press(input);
    input.removeEventListener('keydown', stop);
    expect(submits).toHaveLength(0);
    press(input);
    expect(submits).toHaveLength(1);
  });

  it('cancelling void-a2ui-submit prevents the keydown default', async () => {
    const { surface, submits, native } = await setup();
    surface.addEventListener('void-a2ui-submit', (e) => e.preventDefault());
    const e = press(native('void-input', 0));
    expect(submits).toHaveLength(1);
    expect(e.defaultPrevented).toBe(true);
  });

  for (const version of ['1.0', 'v0.9'] as const) {
    it(`works under strict=true with a ${version} basic catalog payload`, async () => {
      const { errors, submits, native } = await setup(version, true);
      expect(errors).toEqual([]);
      const input = native('void-input', 0);
      input.value = 'strict';
      press(input);
      expect(submits).toHaveLength(1);
      expect(submits[0].value).toBe('strict');
      expect(submits[0].sourceComponentId).toBe('q');
      expect(JSON.stringify(submits[0].dataModel)).toContain('"q":"strict"');
    });
  }
});

describe('@voidable/a2ui styles.css', () => {
  const code = styles.replace(/\/\*[\s\S]*?\*\//g, '');
  const statement = (css: string) => /@layer\s+([^{};]+);/.exec(css)?.[1].replace(/\s+/g, ' ').trim();

  it("declares the theme's layer order first, so its load order cannot reorder the layers", () => {
    expect(code.trimStart().startsWith('@layer ')).toBe(true);
    expect(statement(code)).toBe(statement(themeLayers));
  });

  it("puts every rule in the theme's components layer", () => {
    const blocks = [...code.matchAll(/@layer\s+([^{};]+)\{/g)].map((m) => m[1].trim());
    expect(blocks).toEqual(['components.void.components']);
    expect(code).not.toMatch(/@layer\s+void\.components/);
  });

  it('lets buttons inside a surface wrap, leaving void-button itself alone', () => {
    const rule = /void-a2ui-surface void-button\s*\{([^}]*)\}/.exec(code)?.[1] ?? '';
    expect(rule).toMatch(/white-space:\s*normal/);
    expect(rule).toMatch(/max-inline-size:\s*100%/);
    expect(rule).toMatch(/overflow-wrap:\s*anywhere/);
    expect(code).not.toMatch(/(^|[},]\s*)void-button\s*\{/);
  });
});
