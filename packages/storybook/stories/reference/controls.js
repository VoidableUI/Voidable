// Every control in every state it can have, worked out from the Custom Elements Manifest.
//
//   controlsOf(manifest)          [{ tag, form, markup, states }]: the controls and the states of each
//   statesPage(manifest, group)   the reference page that shows them, for one of STATE_PAGES
//
// The screenshot capture and Storybook render the pages, and tests/browser/specs/control-states.spec.ts
// photographs each control at rest and in each state and fails when the two look the same.
//
// A new control needs no entry here. Its states are the attributes the manifest lists (STATE_ATTRIBUTES), and
// its markup is the manifest's skeleton of its parts, or the bare element with a text and a name. Write a
// sample in SAMPLES when that markup does not show the control as an application would.
//
// Plain JavaScript without imports: it runs in the browser (Storybook) and in Node (the capture and the test).

const OPTIONS = '<void-option value="a">Alpha</void-option><void-option value="b">Beta</void-option>';

// The quotes are escaped, so that it fits in either kind of attribute.
const PICTURE = "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27160%27 height=%2790%27%3E%3Crect width=%27160%27 height=%2790%27 fill=%27%23678%27/%3E%3Cpath d=%27M0 90 60 30 100 70 160 20V90%27 fill=%27%23345%27/%3E%3C/svg%3E";
const SUGGESTIONS = `<void-compose-input aria-label="Message" value="@a" open><void-compose-input-actions><void-button variant="filled" size="sm" type="submit">Send</void-button></void-compose-input-actions><void-compose-input-suggestions>${OPTIONS}</void-compose-input-suggestions></void-compose-input>`;

/** Markup at rest, where the manifest's skeleton or the bare element is not enough. */
export const SAMPLES = {
  'void-accordion-item': '<void-accordion><void-accordion-item><void-accordion-trigger>Delivery</void-accordion-trigger><void-accordion-content>Two days</void-accordion-content></void-accordion-item></void-accordion>',
  'void-action-input': '<void-action-input aria-label="Token" value="abc" action-label="Copy"></void-action-input>',
  'void-button': '<void-button>Button</void-button>',
  'void-calendar': '<void-calendar aria-label="Day" value="2026-03-10"></void-calendar>',
  'void-carousel-next': '<void-carousel aria-label="Slides"><void-carousel-content><void-carousel-item>One</void-carousel-item><void-carousel-item>Two</void-carousel-item></void-carousel-content><void-carousel-next aria-label="Next slide"></void-carousel-next></void-carousel>',
  'void-carousel-previous': '<void-carousel aria-label="Slides" index="1"><void-carousel-content><void-carousel-item>One</void-carousel-item><void-carousel-item>Two</void-carousel-item></void-carousel-content><void-carousel-previous aria-label="Previous slide"></void-carousel-previous></void-carousel>',
  'void-checkbox-group': '<void-checkbox-group label="Channels"><void-checkbox value="a">Email</void-checkbox><void-checkbox value="b">Chat</void-checkbox></void-checkbox-group>',
  'void-checkbox': '<void-checkbox>Checkbox</void-checkbox>',
  'void-collapsible': '<void-collapsible><void-collapsible-trigger>Advanced options</void-collapsible-trigger><void-collapsible-content>Two more settings</void-collapsible-content></void-collapsible>',
  'void-color-picker': '<void-color-picker aria-label="Colour" value="#336699" swatches=\'["#ff0000","#00ff00"]\'></void-color-picker>',
  'void-combobox': `<void-combobox aria-label="City" placeholder="Search"><void-combobox-content>${OPTIONS}</void-combobox-content></void-combobox>`,
  'void-compose-input': '<void-compose-input aria-label="Message" placeholder="Message"><void-compose-input-actions><void-button variant="filled" size="sm" type="submit">Send</void-button></void-compose-input-actions></void-compose-input>',
  'void-compose-input-suggestions': SUGGESTIONS,
  'void-date-picker': '<void-date-picker aria-label="Start" value="2026-03-10"></void-date-picker>',
  'void-diff': '<void-diff collapsible><void-diff-title>src/app.js</void-diff-title><void-diff-hunk><void-diff-line kind="del" old="1">const b = 2;</void-diff-line><void-diff-line kind="add" new="1">const b = 3;</void-diff-line></void-diff-hunk></void-diff>',
  'void-dropzone': '<void-dropzone><void-dropzone-trigger><void-button>Attach files</void-button></void-dropzone-trigger></void-dropzone>',
  'void-dropdown-menu-item': '<void-dropdown-menu open><void-dropdown-menu-trigger><void-button>Actions</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item value="a">Edit</void-dropdown-menu-item><void-dropdown-menu-item value="b">Copy</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>',
  'void-editable': '<void-editable aria-label="Name" value="Kiruna"></void-editable>',
  'void-file-chip': '<void-file-chip name="notes.txt" bytes="1200" href="#file" removable></void-file-chip>',
  'void-file-upload': '<void-file-upload aria-label="Files"></void-file-upload>',
  'void-hamburger': '<void-hamburger aria-label="Menu"></void-hamburger>',
  'void-image': `<void-image lightbox><img src="${PICTURE}" width="160" height="90" alt="A slope"></void-image>`,
  'void-input': '<void-input aria-label="Name" value="Kiruna"></void-input>',
  'void-lightbox': '<void-lightbox label="report.txt"><void-lightbox-trigger><void-button>report.txt</void-button></void-lightbox-trigger><void-lightbox-content><p>Four passes</p></void-lightbox-content></void-lightbox>',
  'void-bar-chart': '<void-bar-chart aria-label="Passes per day, bars" height="140" data=\'{"series":[{"name":"Passes","values":[3,5,4]}],"labels":["Mon","Tue","Wed"]}\'></void-bar-chart>',
  'void-donut-chart': '<void-donut-chart aria-label="Passes by station" data=\'{"segments":[{"name":"Kiruna","value":3},{"name":"Troll","value":5}]}\'></void-donut-chart>',
  'void-line-chart': '<void-line-chart aria-label="Passes per day" height="140" data=\'{"series":[{"name":"Passes","values":[3,5,4]}],"labels":["Mon","Tue","Wed"]}\'></void-line-chart>',
  'void-list': '<void-list aria-label="Stations"><void-list-item interactive><void-checkbox value="a" aria-label="Select Kiruna"><void-avatar initials="KI"></void-avatar></void-checkbox><a href="#a">Kiruna</a></void-list-item><void-list-item interactive><void-checkbox value="b" aria-label="Select Troll"><void-avatar initials="TR"></void-avatar></void-checkbox><a href="#b">Troll</a></void-list-item></void-list>',
  'void-list-item': '<void-list aria-label="Stations"><void-list-item interactive>Kiruna</void-list-item><void-list-item interactive>Troll</void-list-item></void-list>',
  'void-menu-item': '<void-menu open><void-menu-content><void-menu-item value="a">New</void-menu-item><void-menu-item value="b">Open</void-menu-item></void-menu-content></void-menu>',
  'void-multiselect': `<void-multiselect aria-label="Cities" placeholder="Choose"><void-multiselect-content>${OPTIONS}</void-multiselect-content></void-multiselect>`,
  'void-nav-menu-item': '<void-nav-menu><void-nav-menu-item><void-nav-menu-trigger><button type="button">Products</button></void-nav-menu-trigger><void-nav-menu-content><a href="#a">Product A</a></void-nav-menu-content></void-nav-menu-item><void-nav-menu-item><void-nav-menu-trigger><a href="#docs">Docs</a></void-nav-menu-trigger></void-nav-menu-item></void-nav-menu>',
  'void-number-input': '<void-number-input aria-label="Count" value="3"></void-number-input>',
  'void-option': `<void-multiselect aria-label="Cities" open><void-multiselect-content>${OPTIONS}</void-multiselect-content></void-multiselect>`,
  'void-pin-input': '<void-pin-input aria-label="Code" length="4" value="12"></void-pin-input>',
  'void-player': '<void-player lightbox label="Release walkthrough"><video controls preload="none" width="1920" height="1080"></video></void-player>',
  'void-progress': '<void-progress aria-label="Upload" value="40"></void-progress>',
  'void-radio': '<void-radio name="r" value="a">Radio</void-radio>',
  'void-radio-group': '<void-radio-group label="Plan" name="g"><void-radio value="a">Free</void-radio><void-radio value="b">Team</void-radio></void-radio-group>',
  'void-reaction': '<void-reaction value="👍" count="3">👍</void-reaction>',
  'void-segmented-control': '<void-segmented-control aria-label="View"><void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b">Grid</void-segmented-control-item></void-segmented-control>',
  'void-segmented-control-item': '<void-segmented-control aria-label="View"><void-segmented-control-item value="a">List</void-segmented-control-item><void-segmented-control-item value="b">Grid</void-segmented-control-item></void-segmented-control>',
  'void-select': '<void-select aria-label="Region"><select><option>Arctic</option><option>Pacific</option></select></void-select>',
  'void-slider': '<void-slider aria-label="Volume" value="40"></void-slider>',
  'void-switch': '<void-switch>Switch</void-switch>',
  'void-table': '<void-table selectable aria-label="Stations"><table><thead><tr><th scope="col"><input type="checkbox" aria-label="Select all"></th><th scope="col">Station</th></tr></thead><tbody><tr data-value="a"><td><input type="checkbox" aria-label="Select Kiruna"></td><td>Kiruna</td></tr><tr data-value="b"><td><input type="checkbox" aria-label="Select Troll"></td><td>Troll</td></tr></tbody></table></void-table>',
  'void-tabs': '<void-tabs><void-tabs-list aria-label="Station"><void-tabs-trigger value="a">Passes</void-tabs-trigger><void-tabs-trigger value="b">Log</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">Four passes</void-tabs-content><void-tabs-content value="b">Empty</void-tabs-content></void-tabs>',
  'void-tabs-trigger': '<void-tabs><void-tabs-list aria-label="Station"><void-tabs-trigger value="a">Passes</void-tabs-trigger><void-tabs-trigger value="b">Log</void-tabs-trigger></void-tabs-list><void-tabs-content value="b">Empty</void-tabs-content></void-tabs>',
  'void-tag': '<void-tag color="auto" removable style="--void-tag-width: 8rem"><a href="#tag">ground-station-maintenance</a></void-tag>',
  'void-tags-input': '<void-tags-input aria-label="Tags" value=\'["one","two"]\'></void-tags-input>',
  'void-textarea': '<void-textarea aria-label="Notes" rows="2" value="Priority"></void-textarea>',
  'void-time-picker': '<void-time-picker aria-label="Start" value="20:45" hour-cycle="h23"></void-time-picker>',
  'void-toggle': '<void-toggle>Bold</void-toggle>',
  'void-toggle-group': '<void-toggle-group aria-label="Align"><void-toggle value="a">Left</void-toggle><void-toggle value="b">Right</void-toggle></void-toggle-group>',
  'void-toolbar': '<void-toolbar aria-label="Format"><void-button>Bold</void-button><void-button>Italic</void-button></void-toolbar>',
  'void-tree': '<void-tree aria-label="Files"><void-tree-item value="a"><void-tree-item-label>src</void-tree-item-label></void-tree-item><void-tree-item value="b"><void-tree-item-label>docs</void-tree-item-label></void-tree-item></void-tree>',
  'void-tree-item': '<void-tree aria-label="Files"><void-tree-item value="a"><void-tree-item-label>src</void-tree-item-label><void-tree-group><void-tree-item value="c"><void-tree-item-label>app.ts</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item><void-tree-item value="b"><void-tree-item-label>docs</void-tree-item-label></void-tree-item></void-tree>',
};

/**
 * The boolean attributes that are a state a user must be able to see, with the caption on the page. `active` (a tab,
 * a slide) is not one: the parent writes it, and it shows as the parent's chosen value.
 */
export const STATE_ATTRIBUTES = {
  disabled: 'Disabled',
  checked: 'Checked',
  indeterminate: 'Indeterminate',
  pressed: 'Pressed',
  selected: 'Selected',
  current: 'Current',
  loading: 'Loading',
  open: 'Open',
};

/** States that need other markup than the sample, or that the manifest does not list as an attribute of the element. */
const MORE_STATES = {
  'void-checkbox': [{ id: 'invalid', attributes: 'aria-invalid="true"' }],
  'void-radio': [{ id: 'invalid', attributes: 'aria-invalid="true"' }],
  // Only the compact form opens.
  'void-color-picker': [{ id: 'open', sample: '<void-color-picker compact aria-label="Colour" value="#336699"></void-color-picker>', attributes: 'open' }],
  // Only a list that the application fills can be loading.
  'void-combobox': [{ id: 'loading', sample: '<void-combobox manual data-typed="ki" aria-label="City"><void-combobox-content></void-combobox-content></void-combobox>', attributes: 'loading' }],
  'void-compose-input': [{ id: 'open', sample: SUGGESTIONS.replace(' open', ''), attributes: 'open' }],
  'void-menu': [{ id: 'empty', sample: '<void-menu open><void-menu-search><input type="search" aria-label="Search"></void-menu-search><void-menu-content><void-menu-item value="a">New</void-menu-item></void-menu-content><void-menu-empty>No action has that name.</void-menu-empty></void-menu>', attributes: 'data-typed="zz"' }, { id: 'focus', sample: '<void-menu open><void-menu-content><void-menu-item value="a">New</void-menu-item><void-menu-item value="b">Open</void-menu-item></void-menu-content></void-menu>' }],
  // The native <select> inside carries `disabled`.
  'void-select': [{ id: 'disabled', on: 'select', attributes: 'disabled' }, { id: 'fieldset' }, { id: 'focus' }],
  'void-file-chip': [{ id: 'loading', attributes: 'progress="40" progress-text="Uploading"' }],
  'void-table': [{ id: 'chosen', attributes: 'value=\'["a"]\'' }],
};

const CAPTIONS = { ...STATE_ATTRIBUTES, rest: 'Rest', fieldset: 'In a disabled fieldset', invalid: 'Invalid', error: 'Error in the field', chosen: 'Chosen', empty: 'Nothing found', focus: 'Keyboard focus' };

/** A fieldset that draws nothing of its own. */
const PLAIN = 'style="border:0;margin:0;padding:0;min-inline-size:0"';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The markup with `attributes` written on its first `<tag>`, in place of the ones of the same name. */
export function withAttributes(markup, tag, attributes) {
  const name = /^[\w-]+/.exec(attributes)[0];
  return markup.replace(new RegExp(`<${escape(tag)}(?=[\\s>])((?:\\s+[\\w-]+(?:="[^"]*"|='[^']*')?)*)`), (_, own) => {
    const kept = own.replace(new RegExp(`\\s+${name}(?:="[^"]*"|='[^']*')?(?=\\s|$)`), '');
    return `<${tag}${kept} ${attributes}`;
  });
}

/** The markup without the boolean states the skeleton shows (`open` on an accordion item). */
function atRest(markup, tag) {
  const own = new RegExp(`(<${escape(tag)}(?:\\s[^>]*?)?)\\s(?:${Object.keys(STATE_ATTRIBUTES).join('|')})(?=[\\s>])`);
  let out = markup;
  while (own.test(out)) out = out.replace(own, '$1');
  return out;
}

const names = (element) => (element.attributes ?? []).map((a) => a.name);

/** The elements of the manifest, and the parts that have a state attribute of their own (a tab, a slide). */
function elementsOf(manifest) {
  const all = manifest.modules.flatMap((m) => m.declarations ?? []).filter((d) => d.tagName);
  const known = new Set(all.map((d) => d.tagName));
  const parts = [];
  const walk = (list, owner) => {
    for (const part of list ?? []) {
      if (!known.has(part.tag) && names(part).some((n) => n in STATE_ATTRIBUTES)) {
        known.add(part.tag);
        parts.push({ tagName: part.tag, attributes: part.attributes, skeleton: owner.voidParts.skeleton });
      }
      walk(part.parts, owner);
    }
  };
  for (const d of all) walk(d.voidParts?.parts, d);
  return { all: [...all, ...parts], byTag: new Map(all.map((d) => [d.tagName, d])) };
}

/** The markup of an element nobody wrote a sample for, inside the parents it needs. */
function guess(element, byTag) {
  const tag = element.tagName;
  if (element.skeleton) return element.skeleton;
  // The files a skeleton names do not exist: its pictures get one that does.
  const own = element.voidParts?.skeleton.replace(/(\bsrc"?[=:]")\/[^"]*"/g, `$1${PICTURE}"`) ?? `<${tag} aria-label="${tag.slice(5)}">${tag.slice(5)}</${tag}>`;
  const parent = element.voidParents?.[0];
  if (!parent || own.includes(`<${parent}`)) return own;
  const around = byTag.get(parent);
  return around && around !== element && around.voidParents ? guess(around, byTag).replace(new RegExp(`(<${escape(parent)}[^>]*>)`), `$1${own}`) : `<${parent}>${own}</${parent}>`;
}

/**
 * Every control: an element with at least one state. `form` says that it is a form field. A state is
 * { id, caption, markup, rest? }, where `rest` is the markup to compare with when it is not the control's own.
 */
export function controlsOf(manifest) {
  const { all, byTag } = elementsOf(manifest);
  const controls = [];
  for (const element of all) {
    const tag = element.tagName;
    const has = names(element);
    const formControl = (element.mixins ?? []).some((m) => /FormControl$/.test(m.name));
    const markup = atRest(SAMPLES[tag] ?? guess(element, byTag), tag);
    const states = [];
    const add = (id, state) => states.push({ id, caption: CAPTIONS[id], ...state });
    for (const name of Object.keys(STATE_ATTRIBUTES)) if (has.includes(name)) add(name, { markup: withAttributes(markup, tag, name) });
    const fieldset = { rest: `<fieldset ${PLAIN}>${markup}</fieldset>`, markup: `<fieldset ${PLAIN} disabled>${markup}</fieldset>` };
    if (has.includes('disabled')) add('fieldset', fieldset);
    if (has.includes('error') && !formControl && tag !== 'void-select') {
      add('error', { markup: withAttributes(markup, tag, 'error="Not accepted"') });
    } else if (formControl || has.includes('error')) {
      if (has.includes('error')) add('invalid', { markup: withAttributes(markup, tag, 'error="Not accepted"') });
      const field = (error) => `<void-field label="Label"${error}>${markup}</void-field>`;
      add('error', { rest: field(''), markup: field(' error="Not accepted"') });
    }
    // A group's value: the first of the values its items have.
    const value = !element.voidParents && !element.skeleton && element.attributes?.find((a) => a.name === 'value');
    const first = value && new RegExp(`<${escape(tag)}[\\s>].*?<[^>]*\\svalue="([^"]*)"`).exec(markup.replace(new RegExp(`(<${escape(tag)}(?=[\\s>])[^>]*?)\\svalue="[^"]*"`), '$1'))?.[1];
    if (first) add('chosen', { markup: withAttributes(markup, tag, /\[\]/.test(value.type?.text ?? '') ? `value='["${first}"]'` : `value="${first}"`) });
    if (formControl || element.voidKeys || has.includes('disabled')) add('focus', { markup });
    for (const more of MORE_STATES[tag] ?? []) {
      const at = states.findIndex((s) => s.id === more.id);
      if (at >= 0) states.splice(at, 1);
      const sample = more.sample ?? markup;
      if (more.id === 'fieldset') add('fieldset', fieldset);
      else add(more.id, { ...(more.sample ? { rest: sample } : {}), markup: more.attributes ? withAttributes(sample, more.on ?? tag, more.attributes) : sample });
    }
    if (states.length) controls.push({ tag, form: formControl || tag === 'void-select', markup, states });
  }
  return controls;
}

/** The pages of states. A control that is in none of the lists below is on `more`, so that none is left out. */
export const STATE_PAGES = {
  fields: { title: 'States: fields', text: 'Every field in every state it can have.' },
  choices: { title: 'States: buttons and choices', text: 'Every button and choice in every state it can have.' },
  more: { title: 'States: everything else', text: 'Every other control in every state it can have.' },
  open: { title: 'States: open', text: 'What opens over the page, open, and the states of what is in it.' },
};

const CHOICES = ['void-button', 'void-checkbox', 'void-checkbox-group', 'void-radio', 'void-radio-group', 'void-switch', 'void-toggle', 'void-toggle-group', 'void-segmented-control', 'void-segmented-control-item', 'void-reaction', 'void-slider'];

/** What covers the page when open has a page of its own in the capture (tests/browser/shots/pages.mjs). */
export const COVERING = { 'void-dialog': 'ov-dialog', 'void-drawer': 'ov-drawer', 'void-lightbox': 'ov-lightbox', 'void-image': 'ov-image', 'void-player': 'ov-player' };

/**
 * What opens beside its trigger, over what is next to it: those cells are on the `open` page, with room under them.
 * Nothing there may take focus by itself (the search of a menu does): the others would close.
 */
const FLOATING = /<void-(?:color-picker|combobox|compose-input|date-picker|time-picker|dropdown-menu|hover-card|multiselect|nav-menu-item|popover|tooltip)\b[^>]*\s(?:open(?=[\s>])|data-typed=)/;

/** The markup of one page of states. The capture draws keyboard focus in the cells marked `data-focus`. */
export function statesPage(manifest, group) {
  const pageOf = (tag, form) => (CHOICES.includes(tag) ? 'choices' : form ? 'fields' : 'more');
  let count = 0;
  const rows = [];
  for (const { tag, form, markup, states } of controlsOf(manifest)) {
    const cells = [{ id: 'rest', caption: CAPTIONS.rest, markup }, ...states].filter((state) => {
      if (tag in COVERING && (state.id === 'open' || !/<(?:img|video|void-lightbox-trigger)\b/.test(state.markup))) return false;
      return (FLOATING.test(state.markup) ? 'open' : pageOf(tag, form)) === group;
    });
    if (!cells.length) continue;
    const html = cells.map((state) => {
      count++;
      // Radio buttons with one name are one group, on the whole page.
      const own = state.markup.replace(/\sname="([rg])"/g, ` name="$1${group}${count}"`);
      const tall = /<void-(?:date|color)-picker/.test(own) ? 24 : 13;
      // Suggestions open above the caret.
      const room = group === 'open' ? `box-sizing:border-box;min-block-size:${tall}rem;` : '';
      const above = group === 'open' && own.includes('<void-compose-input') ? 'padding-block-start:5rem;' : '';
      return `<div data-state="${tag} ${state.id}"${state.id === 'focus' ? ` data-focus="${tag}"` : ''} style="min-inline-size:0;${room}"><p data-void-type="caption" style="margin-block-end:0.5rem">${state.caption}</p>${above ? `<div style="${above}">${own}</div>` : own}</div>`;
    });
    rows.push(`<void-section><span data-void-type="label">${tag}</span><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr));gap:1.5rem;align-items:start">${html.join('')}</div></void-section>`);
  }
  const { title, text } = STATE_PAGES[group];
  return `<main><void-page><void-page-head><span data-void-type="label">Reference / States</span><h1>${title}</h1><p>${text}</p></void-page-head><void-section gap="stack">${rows.join('')}</void-section></void-page></main>`;
}
