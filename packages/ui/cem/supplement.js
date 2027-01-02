// Hand-written facts the analyzer cannot derive from component source.
// Merged into dist/custom-elements.json by `manifestSupplementPlugin` in
// ./plugins.js, so the editor data and framework typings generated from the
// manifest pick them up too. The plugin fails the build if an entry names an
// unknown tag, an event the child does not dispatch, or an event that does
// not bubble, so stale entries cannot linger silently.
//
// Prefer fixing the source (a real @property, a typed detail) over adding
// entries here; this file exists because component source is out of scope for
// the manifest tooling.

/**
 * Public attributes with no matching reactive property, so the analyzer cannot
 * see them: attributes a parent reads from a child, and host attributes that
 * only the theme CSS matches.
 * @type {Record<string, { name: string, type: string, description: string }[]>}
 */
export const extraAttributes = {};

/**
 * Bubbling events from a child element that users listen for on the parent
 * of the same family. The parent does not intercept or re-dispatch them.
 * @type {{ tag: string, from: string, events: string[] }[]}
 */
export const ancestorEvents = [
  { tag: 'void-list', from: 'void-list-item', events: ['void-click'] },
  { tag: 'void-menu', from: 'void-menu-item', events: ['void-select'] },
  { tag: 'void-menu-group', from: 'void-menu-item', events: ['void-select'] },
  { tag: 'void-dropdown-menu', from: 'void-dropdown-menu-item', events: ['void-select'] },
  { tag: 'void-attachment-tray', from: 'void-file-chip', events: ['void-remove', 'void-retry'] },
];

/**
 * Event detail types the plugin cannot infer statically, keyed by tag then
 * event. Used only where inference produced `unknown`.
 * @type {Record<string, Record<string, string>>}
 */
export const eventDetails = {
  // Re-dispatches the inner <void-calendar>'s `void-change` detail (`e.detail`).
  'void-date-picker': { 'void-change': '{ value: string; date: Date | null }' },
};

/**
 * Which `void-*` tags a child tag may sit inside (anywhere above it, not only
 * as a direct child: a wrapper `<div>` or `<void-card>` in between is fine).
 * The manifest plugin writes this to the declaration as `voidParents`; the
 * `voidable` tool (check, reference, skill) and the `@voidable/ui/dev` runtime
 * warnings read it from there, so it lives in one place.
 * @type {Record<string, string[]>}
 */
export const allowedParents = {
  // Inside the list part of each picker/composer (#52): a void-option written straight into the host is the old form.
  // It may also sit in a group, which belongs in the list of a combobox or a multiselect; groups do not nest.
  'void-option': ['void-combobox-content', 'void-multiselect-content', 'void-compose-input-suggestions', 'void-option-group'],
  'void-option-group': ['void-combobox-content', 'void-multiselect-content'],
  'void-segmented-control-item': ['void-segmented-control'],
  // An item also sits inside a group (its parent part is the content, anywhere above it).
  'void-menu-item': ['void-menu-group'],
  'void-list-item': ['void-list'],
  // Nested items sit in the <void-tree-group> of their parent item, still inside the tree.
  'void-tree-item': ['void-tree', 'void-tree-group'],
  // Only a direct child counts: a deck shows its own items, not those of a deck nested in one.
  'void-deck-item': ['void-deck'],
};

/**
 * Child tags a parent cannot work without. Checked once the page has settled
 * (children may render after the parent). Written to the declaration as
 * `voidRequires`.
 * @type {Record<string, string[]>}
 */
export const requiredChildren = {
  'void-segmented-control': ['void-segmented-control-item'],
  'void-tree': ['void-tree-item'],
  'void-deck': ['void-deck-item'],
};

/**
 * Tags people guess for a component that has another name, where the closest spelling is a different component
 * (`void-time-input` reads like `void-tags-input`). Offered as the "did you mean" of an unknown element. Written to
 * the declaration as `voidGuesses`.
 * @type {Record<string, string[]>}
 */
export const guessedTags = {
  'void-time-picker': ['void-time-input', 'void-time-field'],
};

/**
 * Advice for attributes agents commonly guess that do not exist, keyed by tag
 * then attribute. Shown next to the "unknown attribute" message (runtime and
 * `voidable check`). Written to the declaration as `voidHints`.
 * @type {Record<string, Record<string, string>>}
 */
export const attributeHints = {
  ...Object.fromEntries(
    ['void-alert', 'void-banner', 'void-toast'].map(tag => [
      tag,
      {
        swipeable: 'write close-on-swipe',
        'swipe-to-close': 'write close-on-swipe',
        'swipe-to-dismiss': 'write close-on-swipe',
        'close-on-two-finger-touch': 'write close-on-two-finger-tap',
        'two-finger-tap': 'write close-on-two-finger-tap',
      },
    ]),
  ),
  'void-tag': {
    tone: 'write color="auto" for a colour picked from the text, color="neutral" for grey, or a status colour such as color="info"',
    variant: 'write color="auto" or color="neutral" for a soft fill without an outline',
    soft: 'write color="auto" or color="neutral" for a soft fill without an outline',
    count: 'write the count as text in a grey tag: <void-tag color="neutral">+2</void-tag>',
  },
  'void-avatar': {
    name: 'write alt="<the person\'s name>"',
    tone: 'write color="auto" for a fixed colour picked from the name',
    variant: 'write color="auto" for a fixed colour picked from the name',
    presence: 'write status="online", "away" or "offline"',
    state: 'write status="online", "away" or "offline"',
    online: 'write status="online"',
    away: 'write status="away"',
    offline: 'write status="offline"',
  },
  'void-deck': {
    current: 'write value="<name of the item to show>"',
    index: 'write value="<name of the item to show>"; each <void-deck-item> has a name',
    step: 'write value="<name of the item to show>"; each <void-deck-item> has a name',
    active: 'write value="<name of the item to show>"',
  },
  'void-deck-item': {
    value: 'write name="..." (the deck\'s value names the item shown)',
  },
  'void-list-detail': {
    active: 'write open while an item is open; the choice itself is marked in your list (aria-current, or the value of the component in it)',
    selected: 'write open while an item is open; the choice itself is marked in your list (aria-current, or the value of the component in it)',
    value: 'write open while an item is open; the choice itself is marked in your list (aria-current, or the value of the component in it)',
    back: 'put the Back control in <void-list-detail-back> inside <void-list-detail-content>',
    'back-label': 'put the Back control in <void-list-detail-back> inside <void-list-detail-content>',
  },
  'void-pagination': {
    'per-page': 'write page-size="..." (with total-items it shows the range "26–50 of 340")',
    'items-per-page': 'write page-size="..." (with total-items it shows the range "26–50 of 340")',
    limit: 'write page-size="..." (with total-items it shows the range "26–50 of 340")',
    count: 'write total-items="..." for the number of items, or total="..." for the number of pages',
    'total-count': 'write total-items="..." (with page-size it shows the range "26–50 of 340")',
    items: 'write total-items="..." for the number of items, or total="..." for the number of pages',
    pages: 'write total="..." (the number of pages)',
    page: 'write value="..." (the current page, 1-based)',
    current: 'write value="..." (the current page, 1-based)',
  },
  'void-input': {
    label: 'wrap the control in <void-field label="...">',
    list: 'for suggestions the user may also type past, use <void-combobox allow-custom> with <void-option>s',
  },
  'void-time-picker': {
    ...Object.fromEntries(['hour12', 'hour-format', 'time-format', 'format', 'use-12-hours', 'ampm'].map(name => [name, 'write hour-cycle="h12" (8:45 PM) or hour-cycle="h23" (20:45); without it the locale decides'])),
    interval: 'write step="..." (the minutes between the times in the list)',
    'minute-step': 'write step="..." (the minutes between the times in the list)',
  },
  'void-combobox': {
    custom: 'write allow-custom (typed text that matches no option becomes the value)',
    creatable: 'write allow-custom (typed text that matches no option becomes the value)',
    freetext: 'write allow-custom (typed text that matches no option becomes the value)',
    'free-text': 'write allow-custom (typed text that matches no option becomes the value)',
    'allow-create': 'write allow-custom (typed text that matches no option becomes the value)',
    remote: 'write manual, answer void-input (detail.value is the typed text) with new <void-option>s, and set loading until they are there',
    async: 'write manual, answer void-input (detail.value is the typed text) with new <void-option>s, and set loading until they are there',
    'search-only': 'write manual, answer void-input (detail.value is the typed text) with new <void-option>s, and set loading until they are there',
    'server-side': 'write manual, answer void-input (detail.value is the typed text) with new <void-option>s, and set loading until they are there',
    filter: 'write manual, answer void-input (detail.value is the typed text) with new <void-option>s, and set loading until they are there',
    clear: 'write clearable (a button that empties the value)',
    'allow-clear': 'write clearable (a button that empties the value)',
    'show-clear': 'write clearable (a button that empties the value)',
    readonly: 'to choose without typing write select-only; to show a value that cannot be changed write disabled',
    searchable: 'typing filters the list by default; write select-only for a list without typing',
    'no-search': 'write select-only (choosing without typing)',
    arrow: 'write show-arrow (clearable, select-only and a <void-combobox-start> draw it by themselves)',
    icon: 'put it in the field\'s start part: <void-combobox-start><void-button variant="ghost" aria-label="...">...</void-button></void-combobox-start>',
    busy: 'write loading (with manual), while the options for the typed text are on their way',
  },
  'void-emoji-picker': {
    src: 'put the image address in the entries: custom=\'[{"value":"id-1","label":":party:","src":"/party.png"}]\'',
    images: 'put the image address in the entries: custom=\'[{"value":"id-1","label":":party:","src":"/party.png"}]\'',
    'custom-emojis': 'put the image address in the entries: custom=\'[{"value":"id-1","label":":party:","src":"/party.png"}]\'',
    'custom-emoji': 'put the image address in the entries: custom=\'[{"value":"id-1","label":":party:","src":"/party.png"}]\'',
    remote: 'write manual, answer void-input (detail.value is the typed text) by setting custom, and append to custom on void-load-more',
    async: 'write manual, answer void-input (detail.value is the typed text) by setting custom, and append to custom on void-load-more',
    'server-side': 'write manual, answer void-input (detail.value is the typed text) by setting custom, and append to custom on void-load-more',
  },
  'void-sticker-picker': {
    src: 'put the pictures in stickers: stickers=\'[{"value":"id-1","label":"Party","src":"/party.gif"}]\'',
    images: 'put the pictures in stickers: stickers=\'[{"value":"id-1","label":"Party","src":"/party.gif"}]\'',
    items: 'put the pictures in stickers: stickers=\'[{"value":"id-1","label":"Party","src":"/party.gif"}]\'',
    custom: 'put the pictures in stickers: stickers=\'[{"value":"id-1","label":"Party","src":"/party.gif"}]\'',
    gifs: 'put the pictures in stickers: stickers=\'[{"value":"id-1","label":"Party","src":"/party.gif"}]\'',
    remote: 'write manual, answer void-input (detail.value is the typed text) by setting stickers, and append to stickers on void-load-more',
    async: 'write manual, answer void-input (detail.value is the typed text) by setting stickers, and append to stickers on void-load-more',
    'server-side': 'write manual, answer void-input (detail.value is the typed text) by setting stickers, and append to stickers on void-load-more',
  },
  'void-textarea': { label: 'wrap the control in <void-field label="...">' },
  'void-compose-input': { label: 'wrap the control in <void-field label="...">' },
  'void-select': {
    label: 'wrap the control in <void-field label="...">',
    name: 'put name on the native <select> inside: <void-select><select name="...">...</select></void-select>',
    required: 'put required on the native <select> inside: <void-select><select name="..." required>...</select></void-select>',
    disabled: 'put disabled on the native <select> inside: <void-select><select name="..." disabled>...</select></void-select>',
    multiple: 'put multiple on the native <select> inside, or use <void-multiselect>',
    autocomplete: 'put autocomplete on the native <select> inside',
    placeholder: 'write the prompt as the first option of the native <select>: <option value="" disabled selected hidden>Choose...</option>',
  },
  'void-option-group': {
    label: 'write the heading as <void-option-group-label>...</void-option-group-label> first in the group',
    heading: 'write the heading as <void-option-group-label>...</void-option-group-label> first in the group',
    disabled: 'put disabled on each <void-option> of the group',
  },
  'void-stat': {
    unit: 'use <void-figure> with data-void-type="value" and "unit" spans',
    caption: 'use <void-figure> with a data-void-type="caption" span',
  },
  'void-tooltip': { visible: 'the shown state is the open attribute' },
  'void-dropzone': {
    label: 'the zone draws no text: write what it holds inside it, and wrap a button in <void-dropzone-trigger>',
    name: 'the zone is not a form control (it hands the files to void-files); for a file field in a form use <void-file-upload name="...">',
  },
  'void-image': {
    src: 'put src on the native <img> inside: <void-image><img src="..." width="1440" height="900" alt="..."></void-image>',
    alt: 'put alt on the native <img> inside',
    width: 'put width and height (the size of the file) on the native <img> inside',
    height: 'put width and height (the size of the file) on the native <img> inside',
    loading: 'put loading on the native <img> inside; while it loads the element has aria-busy="true"',
    srcset: 'put srcset on the native <img> inside',
    group: 'write lightbox-group="name", the same on each image of the gallery',
    caption: 'write <void-image-caption>...</void-image-caption> after the <img>: the lightbox shows it below the picture',
    header: 'write <void-image-header>...</void-image-header> after the <img>: the lightbox shows it above the picture',
    title: 'write <void-image-header>...</void-image-header> after the <img>; without one the lightbox shows the alt of the image',
    download: 'the lightbox has a Download link already; write download-src="..." when the file is saved from another address than src',
    href: 'write lightbox to open the image large; download-src="..." is the address of the Download link in it',
    zoom: 'write lightbox: every picture can be enlarged in the lightbox',
    zoomable: 'write lightbox: every picture can be enlarged in the lightbox',
  },
  'void-lightbox': {
    src: 'put what is shown in <void-lightbox-content> (an <iframe src="...">, or the application\'s own viewer); download-src="..." is the address of the Download link',
    href: 'put what is shown in <void-lightbox-content>; download-src="..." is the address of the Download link of the lightbox',
    download: 'write download-src="..."; without it the lightbox has no Download link',
    group: 'write lightbox-group="name", the same on each element of the gallery (images too)',
    gallery: 'write lightbox-group="name", the same on each element of the gallery (images too)',
    lightbox: 'remove it: a <void-lightbox> always opens its lightbox',
    title: 'write <void-lightbox-header>...</void-lightbox-header>, or label="..." for a name without a header',
    name: 'write label="..." (or a <void-lightbox-header>): it names the lightbox',
    header: 'write <void-lightbox-header>...</void-lightbox-header>: the lightbox shows it above the content',
    caption: 'write <void-lightbox-caption>...</void-lightbox-caption>: the lightbox shows it below the content',
    active: 'set open to open the lightbox; the active attribute on <void-lightbox-content> is written by the component while it is shown',
  },
  'void-player': {
    src: 'put src on the native <audio> or <video> inside: <void-player><audio controls src="..."></audio></void-player>',
    controls: 'put controls on the native <audio> or <video> inside',
    poster: 'put poster on the native <video> inside',
    type: 'write a native <audio controls> or <video controls> inside',
    width: 'put width and height on the native <video> inside',
    height: 'put width and height on the native <video> inside',
    autoplay: 'put autoplay on the native <audio> or <video> inside',
    preload: 'put preload on the native <audio> or <video> inside',
    group: 'write lightbox-group="name", the same on each player, image or <void-lightbox> of the gallery',
    gallery: 'write lightbox-group="name", the same on each player, image or <void-lightbox> of the gallery',
    expand: 'write lightbox: a button at the top end of the <video> shows it large',
    theater: 'write lightbox: a button at the top end of the <video> shows it large',
    caption: 'write <void-player-caption>...</void-player-caption> after the <video>: the lightbox shows it below the video',
    header: 'write <void-player-header>...</void-player-header> after the <video>: the lightbox shows it above the video',
    title: 'write label="..." to name the video, or <void-player-header>...</void-player-header> for what the lightbox shows above it',
    download: 'the lightbox has a Download link already; write download-src="..." when the file is saved from another address than src',
  },
  'void-file-chip': {
    size: 'write the size of the file in bytes: bytes="245760"',
    src: 'write href for the download address, or thumbnail for a small picture',
    filename: 'write name="shot.png"',
    state: 'set progress while uploading and error when it failed; neither means ready',
    status: 'set progress while uploading and error when it failed; neither means ready',
    download: 'write href with the address; the chip is then a download link',
    'progress-label': 'write progress-text="Finishing…" for the text shown while progress is set',
    'status-text': 'write progress-text for the text shown while uploading, error for why it failed',
    actions: 'write the buttons inside the chip: <void-file-chip-actions>...</void-file-chip-actions>',
    menu: 'write a button that opens a dropdown menu, inside the chip: <void-file-chip-actions>...</void-file-chip-actions>',
  },
};

/**
 * Explicit parts (#52): the regions of a component, written by the author as
 * elements and never moved by the component. The manifest plugin writes each
 * entry to the parent's declaration as `voidParts`, and from it derives
 * `voidParents` / `voidRequires` for the parts that are registered elements;
 * the typings, the React wrappers, `@voidable/ui/dev`, the `voidable` tool and
 * the docs read `voidParts`. A part with no registered class is CSS-only (the
 * plugin marks it `cssOnly`): styled by @voidable/theme, no JavaScript, and its
 * attributes are declared here.
 *
 * Per component (and per part that has parts of its own):
 *   children     'parts': every child element must be one of its parts (or an
 *                element named in `transparent`, whose children are checked
 *                the same way), and loose text is not allowed; 'any': parts
 *                mixed with other content.
 *   ordered      the parts must appear in the order they are listed.
 *   transparent  non-part elements allowed between the component and its parts.
 *   also         elements that are not parts but are allowed beside them where
 *                only parts are (`children: 'parts'`): the avatar of a tree item.
 *   skeleton     the correct markup in one line, quoted in every warning.
 *   legacy       the implicit forms this component replaced: removed
 *                attributes (`attributes`, also written as `voidHints`),
 *                removed tags (`tags`) and loose children (`children`), each
 *                with the fix. `natives`, on a CSS-only part: native elements
 *                people write in it by habit (`<optgroup>`), with what to
 *                write instead.
 *   parts        { tag, description, required, max, attributes, control,
 *                  neededBy, neededWhy, children, ordered, legacy, parts } in canonical order.
 *                `control`: the part wraps exactly one element (the focusable
 *                control that gets the ARIA). `opens`, on such a part: the control
 *                opens the component (aria-expanded, aria-controls). `sole`, on a part
 *                that is itself such a control (a heading that opens a panel, a tab): it
 *                cannot also be the control of a part that `opens`, and the text says
 *                what to write instead. `neededBy`: attributes of the
 *                component that do nothing without this part (reported when
 *                one is set and the part is missing). `neededWhy`: for an attribute
 *                that does work without the part but should not be used so, what is
 *                wrong then and the markup to add, said instead. `anywhere`: the part may sit
 *                inside other components in its owner (an attach button in the
 *                composer of a dropzone). `parts`: the part's own parts (a
 *                second level; there is never a third).
 * @type {Record<string, object>}
 */
const modalParts = (tag, noun) => ({
  children: 'parts',
  ordered: true,
  transparent: ['form'],
  skeleton: `<${tag} open><${tag}-title>Title</${tag}-title><${tag}-description>One line.</${tag}-description><${tag}-body>...</${tag}-body><${tag}-actions><void-button>Cancel</void-button><void-button variant="filled">OK</void-button></${tag}-actions></${tag}>`,
  legacy: {
    attributes: {
      heading: `write the title as the first child: <${tag}-title>...</${tag}-title>`,
    },
    children: `put the content in <${tag}-body> and the buttons in <${tag}-actions>`,
  },
  parts: [
    { tag: `${tag}-title`, required: true, max: 1, description: `Title of the ${noun}; names it and is its heading.` },
    { tag: `${tag}-description`, max: 1, description: `One or two sentences under the title; describes the ${noun} to assistive technology.` },
    { tag: `${tag}-body`, max: 1, description: `Main content of the ${noun}.` },
    {
      tag: `${tag}-actions`,
      max: 1,
      description:
        'The buttons at the end: a row at the trailing edge. In a window up to 30rem wide, as on a phone, they are full width and below each other, in the order written. Write the main button last.',
      attributes: [
        { name: 'orientation', type: 'string', description: '`vertical` puts the buttons below each other at full width in a window of any width, as for a wizard step with one main action. `horizontal` (default) is the row.' },
      ],
    },
  ],
});

const anchoredParts = (tag, verb, control, content, legacy, opens = false) => ({
  children: 'parts',
  ordered: true,
  skeleton: `<${tag}><${tag}-trigger>${control}</${tag}-trigger><${tag}-content>${content}</${tag}-content></${tag}>`,
  legacy,
  parts: [
    {
      tag: `${tag}-trigger`,
      required: true,
      max: 1,
      control: true,
      ...(opens ? { opens } : {}),
      description: `Wraps the one element that ${verb} (a <void-button>, a <button>, a link); that element gets the ARIA.`,
    },
    { tag: `${tag}-content`, required: true, max: 1, description: 'Shown in the top layer next to the trigger.' },
  ],
});


const pickerParts = (tag, what, options) => ({
  children: 'parts',
  ...(options.before ? { ordered: true } : {}),
  skeleton: `<${tag} name="${options.name}" placeholder="${options.placeholder}"><${tag}-content>${options.items}</${tag}-content></${tag}>`,
  legacy: { children: `put the <void-option>s in <${tag}-content>: <${tag}><${tag}-content><void-option value="a">A</void-option></${tag}-content></${tag}>` },
  parts: [
    ...(options.before ?? []),
    {
      tag: `${tag}-content`,
      required: true,
      max: 1,
      children: 'any',
      ...(options.within ? { parts: options.within } : {}),
      description: `The option list (role="listbox"${what}) shown in the top layer under the ${tag === 'void-combobox' ? 'field' : 'trigger'}; holds the \`<void-option>\`s, grouped under headings with \`<void-option-group>\` where that helps; they stay where they are.`,
      legacy: {
        natives: {
          optgroup: 'write <void-option-group><void-option-group-label>Curated</void-option-group-label><void-option value="a">A</void-option></void-option-group>',
          option: 'write <void-option value="a">A</void-option>',
        },
      },
      attributes: tag === 'void-combobox'
        ? [{ name: 'empty', type: 'boolean', description: 'Set by the combobox while no option matches the typed text; the theme then shows "No options found". Not set while a `manual` combobox is `loading`.' }]
        : [],
    },
  ],
});

export const parts = {
  'void-dialog': modalParts('void-dialog', 'dialog'),
  'void-drawer': modalParts('void-drawer', 'drawer'),
  'void-popover': anchoredParts('void-popover', 'toggles the popover', '<void-button>Details</void-button>', '...', {
    children: 'wrap the button in <void-popover-trigger> and the panel content in <void-popover-content>',
  }, true),
  'void-hover-card': anchoredParts('void-hover-card', 'shows the card on hover and focus', '<a href="/users/ada">@ada</a>', '...', {
    children: 'wrap the link in <void-hover-card-trigger> and the card content in <void-hover-card-content>',
  }),
  'void-tooltip': anchoredParts('void-tooltip', 'the tooltip describes', '<void-button>Copy</void-button>', 'Copy to clipboard', {
    attributes: { text: 'write the hint as <void-tooltip-content>...</void-tooltip-content> after the <void-tooltip-trigger>' },
    children: 'wrap the described element in <void-tooltip-trigger> and the hint text in <void-tooltip-content>',
  }),
  'void-dropdown-menu': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-dropdown-menu><void-dropdown-menu-trigger><void-button>Actions</void-button></void-dropdown-menu-trigger><void-dropdown-menu-content><void-dropdown-menu-item value="edit">Edit</void-dropdown-menu-item></void-dropdown-menu-content></void-dropdown-menu>',
    legacy: { children: 'wrap the button in <void-dropdown-menu-trigger> and the items in <void-dropdown-menu-content>' },
    parts: [
      {
        tag: 'void-dropdown-menu-trigger',
        required: true,
        max: 1,
        control: true,
        opens: true,
        description: 'Wraps the one element that opens the menu (a <void-button>, a <button>); that element gets the menu-button ARIA.',
      },
      {
        tag: 'void-dropdown-menu-content',
        required: true,
        max: 1,
        children: 'parts',
        description: 'The menu (role="menu") shown in the top layer next to the trigger.',
        legacy: { children: 'separate groups of items with <void-dropdown-menu-separator></void-dropdown-menu-separator>' },
        parts: [
          { tag: 'void-dropdown-menu-item', required: true, description: 'One action of the menu.' },
          { tag: 'void-dropdown-menu-separator', description: 'Hairline between groups of items.' },
        ],
      },
    ],
  },
  'void-tabs': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-tabs value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger><void-tabs-trigger value="b">B</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">...</void-tabs-content><void-tabs-content value="b">...</void-tabs-content></void-tabs>',
    legacy: {
      tags: {
        'void-tab-panel':
          'write the tabs as <void-tabs-list><void-tabs-trigger value="a">Label</void-tabs-trigger></void-tabs-list> and each panel as <void-tabs-content value="a">...</void-tabs-content> (tab="a" becomes value="a"; label="..." becomes the trigger text)',
      },
      children: 'write the tabs in <void-tabs-list> and each panel as <void-tabs-content value="...">',
    },
    parts: [
      {
        tag: 'void-tabs-list',
        required: true,
        max: 1,
        children: 'parts',
        description: 'The row of tabs (role="tablist").',
        parts: [
          {
            tag: 'void-tabs-trigger',
            required: true,
            sole: 'write the <void-tabs-trigger> straight in <void-tabs-list>, and the other component, with a button of its own, beside the tabs or in a <void-tabs-content>',
            description: 'One tab; its text is the label. Selects the content with the same value.',
            attributes: [
              { name: 'value', type: 'string', description: 'Key of the tab: the `value` of the <void-tabs-content> it shows, and of <void-tabs> while it is selected.' },
              { name: 'disabled', type: 'boolean', description: 'Shown, but cannot be selected and is skipped by the arrow keys.' },
              {
                name: 'active',
                type: 'boolean',
                description: 'Set by the tabs on the selected tab. Render it on the selected tab in server markup so the page looks right before the script loads.',
              },
            ],
          },
        ],
      },
      {
        tag: 'void-tabs-content',
        required: true,
        description: 'One panel (role="tabpanel"), shown while the tab with the same value is selected.',
        attributes: [
          { name: 'value', type: 'string', description: 'Key of the panel: the `value` of its <void-tabs-trigger>.' },
          {
            name: 'active',
            type: 'boolean',
            description: 'Set by <void-tabs> on the visible panel. Render it on the selected panel in server markup so the page looks right before the script loads.',
          },
        ],
      },
    ],
  },
  'void-card': {
    children: 'parts',
    ordered: true,
    transparent: ['form'],
    skeleton:
      '<void-card><void-card-header><void-card-title>Title</void-card-title><void-card-description>One line.</void-card-description></void-card-header><void-card-body>...</void-card-body><void-card-footer>...</void-card-footer></void-card>',
    legacy: {
      attributes: { heading: 'write <void-card-header><void-card-title>...</void-card-title></void-card-header> as the first child' },
      children: 'put the content in <void-card-body>',
    },
    parts: [
      {
        tag: 'void-card-header',
        max: 1,
        children: 'any',
        description:
          'Top row of the card: the title, an optional description, and anything that sits at the far end (a badge, a menu, void-actions). A void-avatar before the title is its icon.',
        parts: [
          {
            tag: 'void-card-title',
            max: 1,
            description:
              'Title of the card. Holds plain text, or the one `<a href>` or `<button>` that makes the whole card a link or a button (other controls go beside the title in the header, or in the footer).',
          },
          { tag: 'void-card-description', max: 1, description: 'One line under the title.' },
        ],
      },
      { tag: 'void-card-body', required: true, max: 1, description: "Content of the card, padded by the card's `padding`. It scrolls between the header and the footer when the card is `scrollable`." },
      { tag: 'void-card-footer', max: 1, description: 'Bottom row of the card: actions or a summary line. In a card that is a link, its controls lie above the link.' },
    ],
  },
  'void-alert': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-alert color="warning"><void-alert-title>Title</void-alert-title><void-alert-description>What happened and what to do.</void-alert-description><void-alert-actions><void-button>Retry</void-button></void-alert-actions><void-alert-close><button type="button" aria-label="Dismiss"></button></void-alert-close></void-alert>',
    legacy: {
      attributes: { dismissible: 'add <void-alert-close><button type="button" aria-label="Dismiss"></button></void-alert-close> as the last child; without it the alert is not dismissible' },
      children: 'put the message in <void-alert-description> (and a short title in <void-alert-title> before it)',
    },
    parts: [
      { tag: 'void-alert-title', max: 1, description: 'Short title of the message.' },
      { tag: 'void-alert-description', required: true, max: 1, description: 'The message.' },
      { tag: 'void-alert-actions', max: 1, description: 'Buttons or links for the message (Retry, Sign in again, Undo), in a row at the trailing edge below the text; buttons in it are small.' },
      {
        tag: 'void-alert-close',
        max: 1,
        control: true,
        neededBy: ['close-on-right-click', 'close-on-swipe', 'close-on-two-finger-tap'],
        description: 'Wraps the one control that dismisses the alert (an empty <button type="button" aria-label="Dismiss">: the theme draws the x); pressing it fires void-close and removes the alert. Without it the alert cannot be dismissed.',
      },
    ],
  },
  'void-file-chip': {
    children: 'parts',
    skeleton:
      '<void-file-chip name="report.pdf" href="/files/report.pdf"><void-file-chip-actions><void-button variant="ghost" size="sm" aria-label="Options for report.pdf">...</void-button></void-file-chip-actions></void-file-chip>',
    legacy: {
      children: 'put your own buttons in <void-file-chip-actions>; the name, size and icon come from attributes',
    },
    parts: [
      {
        tag: 'void-file-chip-actions',
        max: 1,
        description:
          'Your own controls, at the end of the chip before the remove button: one or two icon buttons, or one that opens a dropdown menu. Pressing them does not download the file. Buttons in it are small.',
      },
    ],
  },
  'void-code': {
    children: 'any',
    ordered: true,
    skeleton:
      '<void-code line-numbers><void-code-title>app.js</void-code-title><void-code-copy><button type="button"></button></void-code-copy><pre><code><void-code-line>const a = 1;</void-code-line><void-code-line>const b = 2;</void-code-line></code></pre></void-code>',
    parts: [
      { tag: 'void-code-title', max: 1, description: 'A file name or the language, shown above the code; names the block for assistive technology.' },
      {
        tag: 'void-code-copy',
        max: 1,
        control: true,
        description:
          'Wraps the one control that copies the code (a <button type="button">; leave it empty for the theme\'s icon and the name "Copy code", or write its text). Pressing it copies the text of the code, fires void-copy and announces "Copied"; when the browser refuses, it announces "Could not copy" and fires nothing.',
        attributes: [
          { name: 'copied', type: 'boolean', description: 'Set by the code block for two seconds after a copy; the theme shows a tick.' },
          { name: 'failed', type: 'boolean', description: 'Set by the code block for two seconds after the browser refused a copy; the theme shows a cross in the error colour.' },
        ],
      },
      {
        tag: 'void-code-line',
        children: 'any',
        description:
          'One line of code, inside the <code>. Optional: write the text straight into the <code> when you need no line numbers. Holds text and any inline markup (the spans of a syntax highlighter).',
        attributes: [
          { name: 'number', type: 'string', description: 'The number shown for this line with `line-numbers`, in place of its position (an excerpt that starts at line 40).' },
        ],
      },
    ],
  },
  'void-log-view': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-log-view follow><void-log-view-header><void-log-view-title>build</void-log-view-title><void-log-view-search><input type="search"></void-log-view-search><void-log-view-count></void-log-view-count><void-log-view-previous><button type="button"></button></void-log-view-previous><void-log-view-next><button type="button"></button></void-log-view-next><void-log-view-copy><button type="button"></button></void-log-view-copy></void-log-view-header><void-log-view-body></void-log-view-body><void-log-view-latest><button type="button"></button></void-log-view-latest></void-log-view>',
    parts: [
      {
        tag: 'void-log-view-header',
        max: 1,
        children: 'any',
        description: 'Row above the log for its title, search, buttons and anything of your own (a badge, a menu). Wraps on a narrow screen.',
        parts: [
          { tag: 'void-log-view-title', max: 1, description: 'What the log is of; names it for assistive technology.' },
          {
            tag: 'void-log-view-search',
            max: 1,
            children: 'any',
            description: 'Wraps the native <input type="search"> that searches the log as the user types. Named "Search the log" unless the input has a name of its own.',
          },
          { tag: 'void-log-view-count', max: 1, description: 'Leave it empty: the component writes the position and number of the matches in it ("3 of 12").' },
          { tag: 'void-log-view-previous', max: 1, control: true, description: 'Wraps the button that goes to the previous match. Leave the button empty for the theme\'s icon and the default name.' },
          { tag: 'void-log-view-next', max: 1, control: true, description: 'Wraps the button that goes to the next match. Leave the button empty for the theme\'s icon and the default name.' },
          {
            tag: 'void-log-view-copy',
            max: 1,
            control: true,
            description: 'Wraps the button that copies the whole log, not only the lines in view. Leave the button empty for the theme\'s icon and the name "Copy log".',
            attributes: [
              { name: 'copied', type: 'boolean', description: 'Set by the log for two seconds after a copy; the theme shows a tick.' },
              { name: 'failed', type: 'boolean', description: 'Set by the log for two seconds after the browser refused a copy; the theme shows a cross in the error colour.' },
            ],
          },
        ],
      },
      {
        tag: 'void-log-view-body',
        required: true,
        max: 1,
        children: 'any',
        description:
          'The box that scrolls. Leave it empty and add lines with append(); plain text the server wrote in it becomes the first lines. The component owns what is inside.',
      },
      {
        tag: 'void-log-view-latest',
        max: 1,
        control: true,
        description: 'Wraps the button that goes back to the end of the log and follows it, over the end of the log; hidden while the log follows. Leave the button empty for the theme\'s icon and the name "Jump to latest".',
      },
    ],
  },
  'void-diff': {
    children: 'parts',
    // Not ordered: expand bars sit between hunks, and the empty notice before or after them.
    // The body is optional: the hunks, expand bars and the empty notice sit in it or straight in the diff.
    transparent: ['void-diff-body'],
    skeleton:
      '<void-diff line-numbers><void-diff-title>src/app.js</void-diff-title><void-diff-hunk><void-diff-header>@@ -1,2 +1,2 @@</void-diff-header><void-diff-line old="1" new="1">const a = 1;</void-diff-line><void-diff-line kind="del" old="2">const b = <del>2</del>;</void-diff-line><void-diff-line kind="add" new="2">const b = <ins>3</ins>;</void-diff-line></void-diff-hunk></void-diff>',
    parts: [
      { tag: 'void-diff-title', max: 1, sole: 'write the <void-diff-title> straight in <void-diff>, and the other component, with a button of its own, in <void-diff-actions> after it', description: 'The file name (or any heading of the diff), shown above the hunks; names the diff for assistive technology. With `collapsible` it is the button that shows and hides the lines.' },
      {
        tag: 'void-diff-actions',
        max: 1,
        description: 'Beside the title, at the end of the header row: a status badge, the +N −M counts, a copy-path or "viewed" button. Its controls keep their own clicks and keys.',
      },
      {
        tag: 'void-diff-body',
        max: 1,
        description:
          'Optional wrapper of the hunks, expand bars and empty notice. With it the body scrolls sideways instead of the diff, so the title and actions stick to the top of the page or of a scrolling pane (a splitter pane) while the lines scroll by.',
      },
      {
        tag: 'void-diff-empty',
        max: 1,
        children: 'any',
        description: 'Why the file has no lines to show (binary, too large, only renamed), with a button that loads it if the application can. Instead of hunks, or after them.',
      },
      {
        tag: 'void-diff-expand',
        children: 'any',
        description:
          'A full-width bar between or around hunks that stands for hidden context lines. Pressing it (or a button inside it, whose `value` may be up, down or all) fires `void-diff-expand`; the application loads the lines and renders them. Not copied with the code.',
        attributes: [
          { name: 'direction', type: "'up' | 'down' | 'all'", description: 'Which hidden lines it shows: those above it (`up`), below it (`down`) or all of them (`all`, the default).' },
          { name: 'start', type: 'string', description: 'First hidden line number, passed in the event.' },
          { name: 'end', type: 'string', description: 'Last hidden line number, passed in the event.' },
          { name: 'hunk', type: 'string', description: 'Any key of the application for the gap (the next hunk\'s id), passed in the event.' },
        ],
      },
      {
        tag: 'void-diff-hunk',
        children: 'parts',
        // The cells of a split diff sit in rows.
        transparent: ['void-diff-row'],
        description: 'One hunk: a run of lines that belong together. A rule separates it from the next.',
        parts: [
          { tag: 'void-diff-header', max: 1, description: 'The header line of the hunk, such as @@ -1,4 +1,5 @@ and the enclosing function.' },
          {
            tag: 'void-diff-line',
            children: 'any',
            description:
              'One line of a unified diff. Its text, with the words that changed wrapped in native <ins> (in an added line) or <del> (in a removed line); any other inline markup (the spans of a syntax highlighter) is kept.',
            attributes: [
              { name: 'kind', type: "'add' | 'del' | 'context'", description: 'What happened to the line: `add` (drawn with +), `del` (drawn with −) or `context` (unchanged, the default).' },
              { name: 'old', type: 'string', description: 'Line number in the old file, shown with `line-numbers`. Leave it out on an added line.' },
              { name: 'new', type: 'string', description: 'Line number in the new file, shown with `line-numbers`. Leave it out on a removed line.' },
            ],
          },
          {
            tag: 'void-diff-row',
            children: 'any',
            description: 'One row of a split diff (`layout="split"`): a left and a right void-diff-cell, the old line and the new one, kept level when either wraps.',
          },
          {
            tag: 'void-diff-cell',
            children: 'any',
            description:
              'One side of a split row, inside a void-diff-row. Its text, with changed words in <ins> or <del> and any spans of a syntax highlighter; the spacer opposite a line only the other side has is a cell with kind="empty".',
            attributes: [
              { name: 'side', type: "'left' | 'right'", description: 'Which side the cell is: `left` (the old file) or `right` (the new one). Comments on it carry this side.' },
              { name: 'kind', type: "'add' | 'del' | 'context' | 'empty'", description: 'What happened to the line: `del` (on the left), `add` (on the right), `context` (unchanged, the default) or `empty` (the spacer).' },
              { name: 'line', type: 'string', description: 'The line number on its side, shown with `line-numbers`. Leave it out on a spacer.' },
            ],
          },
          {
            tag: 'void-diff-thread',
            children: 'any',
            description:
              'A review thread or comment form, right after the line or row it belongs to. The application renders into it (a framework may mount here); the diff never moves it and leaves its keys and clicks alone.',
            attributes: [
              { name: 'side', type: "'left' | 'right'", description: 'In a split diff, the column it sits under: `left` or `right`. Without it the thread spans both.' },
            ],
          },
        ],
      },
    ],
  },
  'void-accordion': {
    children: 'parts',
    skeleton:
      '<void-accordion><void-accordion-item open><void-accordion-trigger>Question</void-accordion-trigger><void-accordion-content>Answer</void-accordion-content></void-accordion-item></void-accordion>',
    parts: [
      {
        tag: 'void-accordion-item',
        required: true,
        children: 'parts',
        ordered: true,
        description: 'One collapsible item.',
        legacy: {
          attributes: {
            heading: 'write the heading as <void-accordion-trigger>...</void-accordion-trigger> and the content in <void-accordion-content> after it',
          },
          children: 'put the heading text in <void-accordion-trigger> and the content in <void-accordion-content>',
        },
        parts: [
          {
            tag: 'void-accordion-trigger',
            required: true,
            max: 1,
            sole: 'write the <void-accordion-trigger> straight in <void-accordion-item>, and the other component, with a button of its own, in <void-accordion-content>',
            description: 'Heading text of the item; becomes the button that opens and closes it.',
          },
          { tag: 'void-accordion-content', required: true, max: 1, description: 'Content shown while the item is open.' },
        ],
      },
    ],
  },
  'void-collapsible': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-collapsible open><void-collapsible-trigger>Advanced options</void-collapsible-trigger><void-collapsible-content>...</void-collapsible-content></void-collapsible>',
    legacy: {
      attributes: {
        heading: 'write the heading as <void-collapsible-trigger>...</void-collapsible-trigger> and the content in <void-collapsible-content> after it',
      },
      children: 'put the heading text in <void-collapsible-trigger> and the content in <void-collapsible-content>',
    },
    parts: [
      {
        tag: 'void-collapsible-trigger',
        required: true,
        max: 1,
        sole: 'write the <void-collapsible-trigger> straight in <void-collapsible>, and the other component, with a button of its own, in <void-collapsible-actions> after it',
        description: 'Heading text of the panel; becomes the button that opens and closes it.',
      },
      {
        tag: 'void-collapsible-actions',
        max: 1,
        description:
          'Buttons, a menu or a switch at the end of the trigger\'s row. Write it after the trigger, never inside it (the trigger is a button); pressing anything in it does not open or close the panel. Buttons in it are small.',
      },
      { tag: 'void-collapsible-content', required: true, max: 1, description: 'Content shown while the panel is open.' },
    ],
  },
  'void-panel': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-panel variant="bordered"><void-panel-header><void-panel-title>Billing</void-panel-title><void-panel-description>One line.</void-panel-description></void-panel-header><void-panel-body>...</void-panel-body></void-panel>',
    legacy: {
      attributes: { label: 'write <void-panel-header><void-panel-title>...</void-panel-title></void-panel-header> as the first child; the title names the panel' },
      children: 'put the content in <void-panel-body>',
    },
    parts: [
      {
        tag: 'void-panel-header',
        max: 1,
        children: 'any',
        description: 'Top of the panel: the title, an optional description, and anything at the far end.',
        parts: [
          { tag: 'void-panel-title', max: 1, description: 'Title of the panel; it names the region.' },
          { tag: 'void-panel-description', max: 1, description: 'One line under the title.' },
        ],
      },
      { tag: 'void-panel-body', required: true, max: 1, description: 'Content of the panel.' },
    ],
  },
  'void-banner': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-banner color="info"><void-banner-title>Maintenance</void-banner-title><void-banner-description>Saturday 02:00 to 04:00 UTC.</void-banner-description><void-banner-actions><void-button size="sm">Details</void-button></void-banner-actions><void-banner-close><button type="button" aria-label="Dismiss"></button></void-banner-close></void-banner>',
    legacy: {
      attributes: { dismissable: 'add <void-banner-close><button type="button" aria-label="Dismiss"></button></void-banner-close> as the last child; without it the banner is not dismissible' },
      children: 'put the message in <void-banner-description> (and a short title in <void-banner-title> before it)',
    },
    parts: [
      { tag: 'void-banner-title', max: 1, description: 'Short title of the announcement.' },
      { tag: 'void-banner-description', required: true, max: 1, description: 'The announcement.' },
      { tag: 'void-banner-actions', max: 1, description: 'Buttons or links for the announcement, at the trailing edge.' },
      {
        tag: 'void-banner-close',
        max: 1,
        control: true,
        neededBy: ['close-on-right-click', 'close-on-swipe', 'close-on-two-finger-tap'],
        description: 'Wraps the one control that dismisses the banner (an empty <button type="button" aria-label="Dismiss">: the theme draws the x); pressing it fires void-close and removes the banner. Without it the banner cannot be dismissed.',
      },
    ],
  },
  'void-list-item': {
    children: 'any',
    skeleton:
      '<void-list-item><span>Weekend schedule</span><void-list-item-meta>8:31 AM</void-list-item-meta><void-list-item-action side="start" color="success"><button type="button">Archive</button></void-list-item-action><void-list-item-action side="end" color="error"><button type="button">Delete</button></void-list-item-action></void-list-item>',
    parts: [
      {
        tag: 'void-list-item-meta',
        max: 1,
        children: 'any',
        anywhere: true,
        description: 'Trailing information of the row (a time, a star). The buttons of the actions take its place while they show.',
      },
      {
        tag: 'void-list-item-action',
        max: 2,
        control: true,
        description:
          'Wraps the one button of an action, with an icon and a word. A finger slides the row away from `side` to press it; with a mouse or the keyboard the same button shows at the end of the row. Write it as a direct child, last in the row, at most one for each side, `start` first.',
        attributes: [
          { name: 'side', type: "'start' | 'end'", description: 'The side of the row the action is behind, `end` unless you write it: `start` is uncovered by sliding toward the end (to the right in left-to-right text), `end` the other way.' },
          { name: 'color', type: "'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight'", description: 'Colour behind the row while it slides.' },
        ],
      },
    ],
  },
  'void-toast': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-toast color="success"><void-toast-title>Saved</void-toast-title><void-toast-description>Your changes were saved.</void-toast-description><void-toast-actions><void-button size="sm">Undo</void-button></void-toast-actions><void-toast-close><button type="button" aria-label="Dismiss"></button></void-toast-close></void-toast>',
    legacy: {
      attributes: {
        heading: 'write the title as <void-toast-title>...</void-toast-title> before the description',
        dismissable: 'add <void-toast-close><button type="button" aria-label="Dismiss"></button></void-toast-close> as the last child; without it the toast has no close button',
      },
      children: 'put the message in <void-toast-description> (and a short title in <void-toast-title> before it)',
    },
    parts: [
      { tag: 'void-toast-title', max: 1, description: 'Short title of the notification.' },
      { tag: 'void-toast-description', required: true, max: 1, description: 'The message.' },
      { tag: 'void-toast-actions', max: 1, description: 'Buttons for the notification, such as Undo.' },
      {
        tag: 'void-toast-close',
        max: 1,
        control: true,
        neededBy: ['close-on-right-click', 'close-on-swipe', 'close-on-two-finger-tap'],
        description: 'Wraps the one control that dismisses the toast (an empty <button type="button" aria-label="Dismiss">: the theme draws the x); pressing it fires void-close and removes the toast. Without it only the timer closes the toast.',
      },
    ],
  },
  'void-error-fallback': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-error-fallback><void-error-fallback-title>Could not load invoices</void-error-fallback-title><void-error-fallback-description>The server did not respond.</void-error-fallback-description><void-error-fallback-actions><button type="button">Try again</button></void-error-fallback-actions></void-error-fallback>',
    legacy: {
      children: 'write the headline as <void-error-fallback-title>, the detail as <void-error-fallback-description> and buttons in <void-error-fallback-actions>',
    },
    parts: [
      { tag: 'void-error-fallback-title', max: 1, description: 'Headline. Without any part the component writes its own default headline (the heading attribute).' },
      { tag: 'void-error-fallback-description', max: 1, description: 'What failed or what to try.' },
      { tag: 'void-error-fallback-actions', max: 1, description: 'Buttons, such as a retry. Wire your own listener: void-retry comes only from the built-in default.' },
    ],
  },
  'void-nav-menu': {
    children: 'parts',
    skeleton:
      '<void-nav-menu><void-nav-menu-item><void-nav-menu-trigger><button type="button">Products</button></void-nav-menu-trigger><void-nav-menu-content><a href="/products/a">Product A</a></void-nav-menu-content></void-nav-menu-item><void-nav-menu-item current><void-nav-menu-trigger><a href="/docs">Docs</a></void-nav-menu-trigger></void-nav-menu-item></void-nav-menu>',
    legacy: { children: 'write each entry as <void-nav-menu-item> with a <void-nav-menu-trigger> around one <button> or <a href>' },
    parts: [
      {
        tag: 'void-nav-menu-item',
        required: true,
        children: 'parts',
        ordered: true,
        description: 'One entry of the navigation: a trigger, and for a dropdown a content panel after it.',
        legacy: {
          attributes: { href: 'write the link as <void-nav-menu-trigger><a href="...">Label</a></void-nav-menu-trigger>' },
          children: 'put the label in <void-nav-menu-trigger> around a <button> (or an <a href>), and the dropdown in <void-nav-menu-content>',
        },
        parts: [
          {
            tag: 'void-nav-menu-trigger',
            required: true,
            max: 1,
            control: true,
            opens: true,
            description:
              'Wraps the one element that is the entry: a <button> that opens a dropdown, or an <a href> that navigates; a button gets aria-expanded and aria-controls.',
          },
          { tag: 'void-nav-menu-content', max: 1, description: 'The dropdown panel with the links, shown in the top layer on hover, click or Enter on the trigger.' },
        ],
      },
    ],
  },
  'void-breadcrumbs': {
    children: 'parts',
    skeleton:
      '<void-breadcrumbs><void-breadcrumbs-list><void-breadcrumbs-item><a href="/">Home</a></void-breadcrumbs-item><void-breadcrumbs-item><a href="/docs">Docs</a></void-breadcrumbs-item><void-breadcrumbs-item aria-current="page">Page</void-breadcrumbs-item></void-breadcrumbs-list></void-breadcrumbs>',
    legacy: {
      children:
        'write one <void-breadcrumbs-list> and, in it, one <void-breadcrumbs-item> per crumb (a link, or text for the current page), with aria-current="page" on the current one',
    },
    parts: [
      {
        tag: 'void-breadcrumbs-list',
        required: true,
        max: 1,
        children: 'parts',
        description: 'The list of crumbs (role="list"): the navigation landmark holds a list, as the ARIA breadcrumb pattern has it.',
        legacy: { children: 'put each crumb in a <void-breadcrumbs-item>' },
        parts: [
          {
            tag: 'void-breadcrumbs-item',
            required: true,
            description:
              'One crumb (role="listitem"): a link, or the current page as text. Mark the current page with aria-current="page"; the theme draws the separators between items.',
          },
        ],
      },
    ],
  },
  'void-menu': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-menu open><void-menu-search><input type="search" placeholder="Search..." aria-label="Search"></void-menu-search><void-menu-content><void-menu-item value="new">New</void-menu-item></void-menu-content></void-menu>',
    legacy: {
      attributes: {
        searchable: 'write a <void-menu-search> around an <input type="search"> before the content',
        placeholder: 'write placeholder and aria-label on the input inside <void-menu-search>',
      },
      children: 'put the items and groups in <void-menu-content>',
    },
    parts: [
      {
        tag: 'void-menu-search',
        max: 1,
        control: true,
        description: 'Wraps the one text field (an <input type="search">) that filters the items as the user types; present means the menu is searchable.',
      },
      {
        tag: 'void-menu-content',
        required: true,
        max: 1,
        children: 'parts',
        description: 'The list (role="menu"): the items, and groups of items.',
        parts: [
          { tag: 'void-menu-item', description: 'One action of the menu.' },
          { tag: 'void-menu-group', description: 'A labelled group of items.' },
        ],
      },
      {
        tag: 'void-menu-empty',
        max: 1,
        description: 'Shown instead of the default "No results found" while a search matches no item.',
      },
    ],
  },
  'void-menu-item': {
    children: 'any',
    ordered: true,
    skeleton:
      '<void-menu-item value="save"><void-menu-item-icon>+</void-menu-item-icon>Save<void-menu-item-shortcut>Ctrl+S</void-menu-item-shortcut></void-menu-item>',
    legacy: {
      attributes: {
        icon: 'write <void-menu-item-icon>...</void-menu-item-icon> first in the item',
        shortcut: 'write <void-menu-item-shortcut>Ctrl+S</void-menu-item-shortcut> last in the item',
      },
    },
    parts: [
      { tag: 'void-menu-item-icon', max: 1, description: 'A glyph or icon before the label; decorative (add aria-hidden="true").' },
      { tag: 'void-menu-item-shortcut', max: 1, description: 'Text at the end of the row that advertises a keyboard shortcut. Display only: it does not bind the key.' },
    ],
  },
  'void-menu-group': {
    children: 'any',
    skeleton:
      '<void-menu-group><void-menu-group-label>File</void-menu-group-label><void-menu-item value="new">New</void-menu-item></void-menu-group>',
    legacy: { attributes: { label: 'write the heading as <void-menu-group-label>...</void-menu-group-label> first in the group' } },
    parts: [{ tag: 'void-menu-group-label', max: 1, description: 'Heading of the group; names it for assistive technology.' }],
  },
  'void-tree-item': {
    children: 'parts',
    ordered: true,
    also: ['void-avatar'],
    skeleton:
      '<void-tree-item value="src" open><void-tree-item-label>src</void-tree-item-label><void-tree-item-meta>3</void-tree-item-meta><void-tree-group><void-tree-item value="src/app.ts"><void-tree-item-label>app.ts</void-tree-item-label></void-tree-item></void-tree-group></void-tree-item>',
    parts: [
      { tag: 'void-tree-item-label', required: true, max: 1, children: 'any', description: 'The text of the item (a file or folder name), with an optional leading icon. Names the item; truncated with an ellipsis when it does not fit.' },
      { tag: 'void-tree-item-description', max: 1, children: 'any', description: 'A second line under the label (a role, a path, a status): the row grows to hold both, and each is cut off with an ellipsis. Describes the item for assistive technology; type-ahead and the name use the label alone.' },
      { tag: 'void-tree-item-meta', max: 1, children: 'any', description: 'Trailing information at the inline end of the row (a badge, a count, +12/-3); stays visible when the label is truncated.' },
      { tag: 'void-tree-group', max: 1, children: 'any', description: 'The nested `<void-tree-item>`s of a branch (role="group"); shown while the item is `open`.' },
    ],
  },
  'void-option': {
    skeleton: '<void-option value="1d"><void-option-start>☀️</void-option-start>24 hours<void-option-description>Until tomorrow</void-option-description></void-option>',
    parts: [
      { tag: 'void-option-start', max: 1, description: 'An icon or an emoji before the label. Decoration: hidden from assistive technology, and not part of the label.' },
      { tag: 'void-option-description', max: 1, description: 'A quiet second text at the end of the option. Read with the label, but not part of it: not shown in the field and not filtered.' },
    ],
  },
  'void-option-group': {
    children: 'any',
    skeleton:
      '<void-option-group><void-option-group-label>Curated</void-option-group-label><void-option value="a">A</void-option></void-option-group>',
    parts: [{ tag: 'void-option-group-label', max: 1, description: 'Heading of the group, first in it; names the group for assistive technology. Not an option: it cannot be highlighted or chosen.' }],
  },
  'void-table': {
    children: 'any',
    skeleton:
      '<void-table selectable filter-columns="name" aria-label="Team"><void-table-filter><input type="search" aria-label="Filter team"></void-table-filter><table><thead><tr><th data-stack="select"><void-checkbox></void-checkbox></th><th data-key="name" data-sort>Name</th><th data-key="seats" data-sort="number" data-align="end">Seats</th></tr></thead><tbody><tr data-value="ada"><td><void-checkbox aria-label="Select Ada"></void-checkbox></td><td>Ada</td><td>4</td></tr></tbody></table><void-table-empty hidden>No one matches.</void-table-empty><void-table-selection hidden><span data-count></span> selected<void-button size="sm">Remove</void-button></void-table-selection></void-table>',
    parts: [
      { tag: 'void-table-filter', max: 1, children: 'any', description: 'Holds the native search input (or a void-input) that filters the rows; typing is debounced. Place it anywhere inside the void-table.' },
      { tag: 'void-table-empty', max: 1, children: 'any', description: 'Shown (the component removes `hidden`) while the filter matches no row. Write it with `hidden`.' },
      {
        tag: 'void-table-selection',
        max: 1,
        children: 'any',
        description:
          'Shown while any row is selected; holds the bulk actions. An element with `data-count` inside it receives the number of selected rows. Write it with `hidden`.',
      },
      {
        tag: 'void-table-select-all',
        max: 1,
        children: 'any',
        description:
          'With `total-rows` greater than the rows present, shown when select-all is checked; a button inside it ("Select all 1,250 rows") sets `all-selected` and fires void-change with `all: true`. Write it with `hidden`.',
      },
    ],
  },
  'void-carousel': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-carousel aria-label="Slides"><void-carousel-content><void-carousel-item>One</void-carousel-item><void-carousel-item>Two</void-carousel-item></void-carousel-content><void-carousel-previous aria-label="Previous slide"></void-carousel-previous><void-carousel-next aria-label="Next slide"></void-carousel-next><void-carousel-indicators></void-carousel-indicators></void-carousel>',
    legacy: {
      attributes: {
        controls: 'write <void-carousel-previous aria-label="Previous slide"></void-carousel-previous> and <void-carousel-next aria-label="Next slide"></void-carousel-next> after the content; leave them out for no arrows',
        indicators: 'write an empty <void-carousel-indicators></void-carousel-indicators> after the content; leave it out for no dots',
      },
      tags: {
        'void-carousel-slide': 'write each slide as <void-carousel-item> inside <void-carousel-content>',
      },
      children: 'put the slides in <void-carousel-content> as <void-carousel-item>',
    },
    parts: [
      {
        tag: 'void-carousel-pause',
        max: 1,
        control: true,
        neededBy: ['autoplay'],
        neededWhy: 'people who use a keyboard, a touch screen or a screen reader cannot stop the slides; add <void-carousel-pause><button type="button"></button></void-carousel-pause> before the content',
        description:
          'Wraps the button that pauses and plays the slides of a carousel with autoplay; hidden without autoplay. Leave the button empty for the theme\'s icon and the names "Pause slides" and "Play slides".',
        attributes: [
          { name: 'paused', type: 'boolean', description: 'Set by the carousel while the slides are paused; the theme shows the play icon.' },
        ],
      },
      {
        tag: 'void-carousel-content',
        required: true,
        max: 1,
        children: 'parts',
        description: 'The window the slides scroll in; it snaps to a slide.',
        parts: [
          {
            tag: 'void-carousel-item',
            required: true,
            description: 'One slide (role="group"); the carousel marks the slide being shown with active.',
            attributes: [
              { name: 'active', type: 'boolean', description: 'Set by the carousel on the slide being shown.' },
            ],
          },
        ],
      },
      { tag: 'void-carousel-previous', max: 1, description: 'Arrow button to the previous slide. Empty, it shows the theme arrow; give it an aria-label.' },
      { tag: 'void-carousel-next', max: 1, description: 'Arrow button to the next slide. Empty, it shows the theme arrow; give it an aria-label.' },
      {
        tag: 'void-carousel-indicators',
        max: 1,
        children: 'any',
        description: 'Leave it empty: the carousel fills it with one dot button per slide.',
      },
    ],
  },
  'void-combobox': pickerParts('void-combobox', '', {
    name: 'country',
    placeholder: 'Search countries',
    items: '<void-option value="de">Germany</void-option><void-option value="fr">France</void-option>',
    before: [
      {
        tag: 'void-combobox-start',
        max: 1,
        description: 'One control of yours at the start of the field, before its text: a button that opens an emoji picker, say. As high as the field and set off by a hairline; it never opens the list. Write it before the content part.',
      },
    ],
    within: [{ tag: 'void-combobox-separator', description: 'Hairline between two options, before a last one that is different ("Pick a date..."). Empty; hidden while the typed text leaves no option on one side of it.' }],
  }),
  'void-multiselect': pickerParts('void-multiselect', ', aria-multiselectable', {
    name: 'skills',
    placeholder: 'Choose skills',
    items: '<void-option value="js" selected>JavaScript</void-option><void-option value="go">Go</void-option>',
  }),
  'void-sticker-picker': {
    children: 'parts',
    skeleton:
      '<void-sticker-picker stickers=\'[{"value":"id-1","label":"Party","src":"/party.gif"}]\'><void-sticker-picker-empty>No stickers yet.<void-button size="sm">Upload</void-button></void-sticker-picker-empty></void-sticker-picker>',
    parts: [
      {
        tag: 'void-sticker-picker-empty',
        max: 1,
        children: 'any',
        description:
          'Shown (the component writes and removes `hidden`) while there are no stickers at all: a line of text and the button that adds the first one. A search without a match has its own message.',
      },
    ],
  },
  'void-field': {
    children: 'any',
    skeleton:
      '<void-field label="Host name"><void-input name="host"></void-input><void-field-helper>Lower case, such as <code>web-1</code>.</void-field-helper></void-field>',
    parts: [
      {
        tag: 'void-field-helper',
        max: 1,
        children: 'any',
        description:
          'Optional helper text after the control: text, inline code, a link, a live preview. Describes the control via aria-describedby; hidden while the field has an `error`.',
      },
    ],
  },
  'void-compose-input': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-compose-input aria-label="Message" placeholder="Type a message..."><void-compose-input-description>Enter to send.</void-compose-input-description><void-compose-input-actions><void-button variant="filled" size="sm" type="submit">Send</void-button></void-compose-input-actions></void-compose-input>',
    legacy: {
      children:
        'put helper text in <void-compose-input-description> and action buttons (including <void-button type="submit">) in <void-compose-input-actions>',
    },
    parts: [
      {
        tag: 'void-compose-input-toolbar',
        max: 1,
        children: 'any',
        description:
          'Optional header band inside the box\'s border, above the text, divided from it by a hairline: formatting buttons or a <void-toolbar>. Drawn first whatever its place; [hidden] removes it without a trace. Its buttons edit the draft with replaceRange(), which keeps undo.',
      },
      {
        tag: 'void-compose-input-description',
        max: 1,
        description: 'Optional helper text, keyboard hint, or unavailable reason shown below the box; describes the inner textarea via aria-describedby.',
      },
      {
        tag: 'void-compose-input-actions',
        required: true,
        max: 1,
        children: 'any',
        description: 'Trailing action row holding author controls, including a <void-button type="submit"> or <button type="submit">.',
      },
      {
        tag: 'void-compose-input-suggestions',
        max: 1,
        children: 'any',
        description:
          'Inline autocomplete option list (role="listbox") shown in the top layer anchored to the textarea caret while `open`; holds the `<void-option>`s or loading placeholder content.',
        attributes: [
          {
            name: 'loading',
            type: 'boolean',
            description: 'Set by the author while suggestions are fetching; keeps Enter from sending the draft even before options arrive.',
          },
        ],
      },
    ],
  },
  'void-dropzone': {
    children: 'any',
    skeleton:
      '<void-dropzone accept="image/*" multiple paste><void-attachment-tray></void-attachment-tray><void-dropzone-trigger><void-button>Attach files</void-button></void-dropzone-trigger></void-dropzone>',
    parts: [
      {
        tag: 'void-dropzone-trigger',
        control: true,
        anywhere: true,
        description: 'Wraps the one button that opens the file picker, anywhere inside the zone; its files arrive in the same `void-files`.',
      },
    ],
  },
  'void-image': {
    children: 'any',
    skeleton:
      '<void-image lightbox><img src="/files/shot.png" width="1440" height="900" alt="The settings page"><void-image-header>Ada Lovelace, 10:42</void-image-header><void-image-caption>Here is the new settings page.</void-image-caption></void-image>',
    parts: [
      {
        tag: 'void-image-header',
        max: 1,
        children: 'any',
        description: 'What the lightbox shows above the picture, at the start of its bar, in place of the `alt`: who sent it and when. Never shown on the page.',
      },
      {
        tag: 'void-image-caption',
        max: 1,
        children: 'any',
        description: 'What the lightbox shows below the picture. A long one scrolls. Never shown on the page.',
      },
    ],
  },
  'void-player': {
    children: 'any',
    skeleton:
      '<void-player lightbox label="Release walkthrough"><video controls src="/files/walkthrough.mp4" width="1920" height="1080"></video><void-player-header>Ada Lovelace, 10:42</void-player-header><void-player-caption>The release walkthrough.</void-player-caption></void-player>',
    parts: [
      {
        tag: 'void-player-header',
        max: 1,
        children: 'any',
        description: 'What the lightbox shows above the video, at the start of its bar: who sent it and when. Never shown on the page. Only for a `<video>` with `lightbox` or `lightbox-group`.',
      },
      {
        tag: 'void-player-caption',
        max: 1,
        children: 'any',
        description: 'What the lightbox shows below the video. A long one scrolls. Never shown on the page. Only for a `<video>` with `lightbox` or `lightbox-group`.',
      },
    ],
  },
  'void-lightbox': {
    children: 'parts',
    ordered: false,
    skeleton:
      '<void-lightbox lightbox-group="post-42" download-src="/files/report.pdf"><void-lightbox-trigger><button type="button">report.pdf</button></void-lightbox-trigger><void-lightbox-header>Ada Lovelace, 10:42</void-lightbox-header><void-lightbox-content><iframe src="/files/report.pdf" title="report.pdf"></iframe></void-lightbox-content><void-lightbox-caption>The report for March.</void-lightbox-caption></void-lightbox>',
    parts: [
      {
        tag: 'void-lightbox-trigger',
        required: true,
        max: 1,
        control: true,
        description: 'Wraps the one control that opens the lightbox (a <button>, a <void-button>); that element gets aria-haspopup="dialog", and focus returns to it when the lightbox closes.',
      },
      {
        tag: 'void-lightbox-header',
        max: 1,
        children: 'any',
        description: 'What the lightbox shows above the content, at the start of its bar: who sent it and when. Its text names the lightbox unless `label` does. Never shown on the page.',
      },
      {
        tag: 'void-lightbox-content',
        required: true,
        max: 1,
        children: 'any',
        description: 'The large view: never shown on the page, shown in the lightbox while this element is on show. Keeps its elements alive (an iframe is not loaded again where the browser has Element.moveBefore). The arrow keys inside it are its own.',
        attributes: [
          { name: 'active', type: 'boolean', description: 'Set by the component while the lightbox shows the content; load it then (or on void-show).' },
        ],
      },
      {
        tag: 'void-lightbox-caption',
        max: 1,
        children: 'any',
        description: 'What the lightbox shows below the content. A long one scrolls. Never shown on the page.',
      },
    ],
  },
  'void-list-detail': {
    children: 'parts',
    ordered: true,
    skeleton:
      '<void-list-detail><void-list-detail-list><void-nav-links orientation="vertical"><a href="/orders/1">Order 1</a></void-nav-links></void-list-detail-list><void-list-detail-content><void-list-detail-back><void-button size="sm">Back to orders</void-button></void-list-detail-back><h2>Order 1</h2></void-list-detail-content></void-list-detail>',
    parts: [
      {
        tag: 'void-list-detail-list',
        required: true,
        max: 1,
        children: 'any',
        description: 'The list the user picks from, a direct child: links, a tree, a table, with its search field above it. Hidden in one column while `open`.',
      },
      {
        tag: 'void-list-detail-content',
        required: true,
        max: 1,
        children: 'any',
        description: 'The detail of the item chosen, a direct child. Before one is chosen it holds a <void-empty>, which only the two-column layout shows.',
        parts: [
          {
            tag: 'void-list-detail-back',
            required: true,
            max: 1,
            control: true,
            anywhere: true,
            description: 'Wraps the one control that goes back to the list (a <void-button>, or an <a href> to the page of the list), first in the content. Drawn only in one column; pressing it fires void-close and removes `open`.',
          },
        ],
      },
    ],
  },
  'void-splitter': {
    children: 'parts',
    ordered: false,
    skeleton:
      '<void-splitter><void-splitter-item size="35">Navigation</void-splitter-item><void-splitter-separator></void-splitter-separator><void-splitter-item>Content</void-splitter-item></void-splitter>',
    parts: [
      {
        tag: 'void-splitter-item',
        required: true,
        children: 'any',
        description: 'One resizable pane inside the splitter.',
        attributes: [
          { name: 'size', type: 'number', description: 'Initial pane percentage (`0` to `100`). Unspecified panes divide the remainder.' },
          { name: 'min', type: 'number', description: 'Minimum pane percentage (`0` to `100`, default `0`).' },
          { name: 'max', type: 'number', description: 'Maximum pane percentage (`min` to `100`, default `100`).' },
          { name: 'collapsible', type: 'boolean', description: 'Allow collapsing this pane to `collapsed-size` on Enter or drag past half its `min`.' },
          { name: 'collapsed', type: 'boolean', description: 'Set on the pane while collapsed (can also start collapsed in initial markup).' },
          { name: 'collapsed-size', type: 'number', description: 'Percentage size when collapsed (default `0`).' },
        ],
      },
      {
        tag: 'void-splitter-separator',
        required: true,
        children: 'any',
        description: 'Draggable and keyboard-focusable divider handle (`role="separator"`) placed between adjacent `<void-splitter-item>` panes.',
      },
    ],
  },
  'void-sidebar': {
    children: 'any',
    skeleton:
      '<void-sidebar resizable min-width="180px" max-width="480px"><void-nav-links><a href="/">Home</a></void-nav-links><void-sidebar-separator></void-sidebar-separator></void-sidebar>',
    parts: [
      {
        tag: 'void-sidebar-separator',
        max: 1,
        description:
          'The handle that resizes a `resizable` sidebar, a direct child (anywhere among the navigation; it is drawn along the inner edge). Empty: the component makes it a `role="separator"` tab stop with the width in pixels as its value, and names it unless it has an `aria-label`. Hidden and inert without `resizable` and while `collapsed`.',
      },
    ],
  },
};

/**
 * Components that enhance a native control the author writes inside them
 * (#52): the control is the final DOM and carries the form attributes.
 * Written to the declaration as `voidNative`: `tag` is the native element that
 * must be inside, `fix` the correct markup, quoted by `voidable check` and the
 * development warnings when it is missing (the old form, options written
 * straight into the component).
 * `or` is a second element that will do (an `<audio>` for a `<video>`).
 * @type {Record<string, { tag: string, or?: string, fix: string }>}
 */
export const nativeControls = {
  'void-code': {
    tag: 'pre',
    fix: 'write the code in a native <pre><code> inside: <void-code><pre><code>npm install</code></pre></void-code>',
  },
  'void-image': {
    tag: 'img',
    fix: 'write a native <img> inside: <void-image lightbox><img src="/files/shot.png" width="1440" height="900" alt="The settings page"></void-image>',
  },
  'void-player': {
    tag: 'video',
    or: 'audio',
    fix: 'write a native <audio controls> or <video controls> inside: <void-player><video controls src="/files/clip.webm" width="1280" height="720"></video></void-player>',
  },
  'void-select': {
    tag: 'select',
    fix: 'write a native <select> (with the name and the options) inside: <void-select><select name="plan"><option value="free">Free</option><option value="pro">Pro</option></select></void-select>',
  },
};

/**
 * Components that can be one link or one button as a whole (#116): the author writes the real
 * `<a href>` or `<button>` inside `part`, and the theme stretches it over the component. The
 * component is never wrapped in a link or a button, and a linked one holds no second control, except
 * in the parts named by `beside` (not in a part inside them, such as the title): the theme lays those above the link.
 * Written to the declaration as `voidLinked`; `voidable check` and the development warnings
 * report both mistakes with `fix`.
 * `controls` are the `void-*` tags that count as a control besides the native `a[href]`,
 * `button`, `input` (not hidden), `select`, `textarea` and `summary`.
 * @type {Record<string, { part: string, beside?: string[], controls: string[], fix: string }>}
 */
export const linkedControls = {
  'void-card': {
    part: 'void-card-title',
    beside: ['void-card-header', 'void-card-footer'],
    controls: [
      'void-button', 'void-checkbox', 'void-radio', 'void-switch', 'void-toggle', 'void-toggle-group', 'void-segmented-control',
      'void-select', 'void-multiselect', 'void-combobox', 'void-input', 'void-textarea', 'void-number-input', 'void-slider',
      'void-dropdown-menu', 'void-popover', 'void-hamburger', 'void-editable', 'void-date-picker', 'void-time-picker', 'void-color-picker',
      'void-file-upload', 'void-pin-input', 'void-tags-input', 'void-action-input', 'void-compose-input', 'void-tabs',
    ],
    fix: 'put the one link or button in the title, any other control in the header beside the title or in the footer, and leave the card unwrapped: <void-card><void-card-header><void-card-title><a href="/projects/ada">Ada</a></void-card-title><void-button variant="ghost" aria-label="Pin Ada">...</void-button><void-card-description>One line.</void-card-description></void-card-header><void-card-body>...</void-card-body></void-card>',
  },
};

/**
 * Attributes a parent writes onto its children. They are state, not API, so they
 * are not declared attributes, but a validator must not report them. Merged into
 * the declaration's `voidHostAttributes` with the ones components set on
 * themselves. (A parent writing onto a CSS-only part declares the attribute on
 * the part instead, as `active` on a tabs trigger.)
 * @type {Record<string, string[]>}
 */
export const parentSetAttributes = {
  // combobox.ts and multiselect.ts mark the highlighted option (aria-activedescendant).
  'void-option': ['active'],
};

// Shorthands for the entries below.
const ARIA = ['aria-label', 'aria-labelledby', 'title'];
const FIELD = [{ tag: 'void-field', attributes: ['label'] }, { tag: 'label' }];
const control = (extra = []) => ({
  attributes: [...ARIA, ...extra],
  ancestors: FIELD,
  hint: 'wrap it in <void-field label="..."> or give it aria-label',
});
const choice = () => ({
  attributes: ARIA,
  content: true,
  ancestors: FIELD,
  hint: 'put its label text inside it, or give it aria-label',
});
const group = (extra = []) => ({
  attributes: [...ARIA, ...extra],
  ancestors: FIELD,
  hint: 'give the group a label or aria-label',
});
/**
 * Components that must have an accessible name, and what supplies one. Read by
 * the `voidable check` tool (rule `missing-name`) and by the `@voidable/ui/dev`
 * runtime warnings, which both report an element none of these gives a name.
 * Written to the declaration as `voidName`.
 *
 * Per tag:
 *   attributes  attributes of the element itself that name it (a non-empty
 *               value, or a dynamic one, counts). `aria-label`,
 *               `aria-labelledby` and `title` are always welcome; list the
 *               component's own (`label`, `heading`, `alt`) too.
 *   content     true when the element's own text (or an icon with a name)
 *               names it, as a button's label does.
 *   parts       descendant part elements whose presence names it (a dialog's
 *               title); the live-DOM dev warning also wants the part to hold text.
 *   ancestors   enclosing elements that name it: `{ tag, attributes }` is
 *               satisfied by an ancestor with that tag carrying one of the
 *               attributes (none listed: the ancestor alone is enough). `label`
 *               is the native element.
 *   hint        what to do, in one sentence, appended to the message.
 * @type {Record<string, { attributes: string[], content?: boolean, parts?: string[], ancestors?: { tag: string, attributes?: string[] }[], hint: string }>}
 */
export const accessibleName = {
  'void-button': { attributes: ARIA, content: true, hint: 'an icon-only button needs an aria-label' },
  'void-toggle': { attributes: ARIA, content: true, hint: 'an icon-only toggle needs an aria-label' },
  'void-switch': choice(),
  'void-checkbox': choice(),
  'void-radio': choice(),
  'void-input': control(),
  'void-textarea': control(),
  'void-select': control(),
  'void-slider': control(),
  'void-number-input': control(['label']),
  'void-combobox': control(),
  // Its placeholder is the name of the control it renders (multiselect.ts).
  'void-multiselect': control(['placeholder']),
  'void-pin-input': control(),
  'void-tags-input': control(),
  'void-date-picker': control(),
  'void-time-picker': control(),
  'void-color-picker': control(),
  'void-file-upload': control(),
  'void-file-chip': { attributes: ['name'], hint: 'write the file name: name="shot.png"' },
  // Its placeholder is the name of the input it renders (action-input.ts).
  'void-action-input': control(['placeholder']),
  'void-compose-input': control(),
  // A progress bar says how far, not of what: it is named by aria-label (or a void-field label around it).
  'void-progress': { ...control(), hint: 'say what is progressing: aria-label="Uploading photo"' },
  // The name of a region and of a table says what it holds; a carousel and a hamburger have no text of their own.
  'void-carousel': { attributes: ARIA, hint: 'say what it shows: aria-label="Product photos"' },
  'void-panel': { attributes: ARIA, parts: ['void-panel-title'], hint: 'write its title as <void-panel-header><void-panel-title>, or give it an aria-label' },
  'void-table': { attributes: [...ARIA, 'label'], parts: ['caption'], hint: 'write a <caption> in the table, or give the void-table an aria-label' },
  'void-hamburger': { attributes: ARIA, hint: 'say what it opens: aria-label="Main navigation"' },
  'void-radio-group': group(['label']),
  'void-checkbox-group': group(['label']),
  // Named by its label part; a group in a list is announced by its name as the highlight enters it.
  'void-option-group': { attributes: ARIA, parts: ['void-option-group-label'], hint: 'write its heading as <void-option-group-label> first in the group' },
  // Named by its title part (#52), which is its own child; the native <dialog> in its shadow root is labelled by it.
  'void-dialog': { attributes: ARIA, parts: ['void-dialog-title'], hint: 'write its title as <void-dialog-title>' },
  'void-drawer': { attributes: ARIA, parts: ['void-drawer-title'], hint: 'write its title as <void-drawer-title>' },
  'void-carousel-previous': { attributes: ARIA, content: true, hint: 'give it aria-label="Previous slide"' },
  'void-carousel-next': { attributes: ARIA, content: true, hint: 'give it aria-label="Next slide"' },
  // Its name is the lightbox's: label, or the text of its header part (lightbox.ts).
  'void-lightbox': { attributes: ['label'], parts: ['void-lightbox-header'], hint: 'say what it shows: label="report.pdf", or write a <void-lightbox-header>' },
  // A tree says what it holds.
  'void-tree': { attributes: ARIA, hint: 'say what it holds: aria-label="Files"' },
  'void-avatar': { attributes: [...ARIA, 'alt', 'initials'], hint: 'set alt to the person\'s name (or initials)' },
};

/**
 * API normalisation (#23): attributes, attribute values and events that were
 * renamed or removed in 0.8, with the form to write instead. The rules they
 * follow are in the API conventions guide (docs). The
 * manifest plugin writes each entry to the declaration as `voidRenamed` (and
 * fails when an old attribute or event still exists, or a renamed value is
 * still allowed); `@voidable/ui/dev` and `voidable check` report every old form
 * with its replacement (rule `legacy-markup`). Never remove an entry: an
 * application that upgrades later still gets told what to write.
 *
 *   attributes  old attribute -> { to, values, fix }. `to`: the new attribute,
 *               written with the same value; `values`: the replacement markup
 *               for one old value (key `''` is the attribute written with no
 *               value); `fix`: what to do when neither applies.
 *   values      attribute -> { old value -> new value }.
 *   events      old event name -> what to listen for instead.
 *   since       the release a rename was made in, for what `voidable check` prints ("was renamed in 0.10"):
 *               { attributes?, values?, events? }, each mapping a name (attribute, attribute with renamed
 *               values, event) to a release such as '0.10'. Anything not listed is '0.8', where this table began.
 * @type {Record<string, { attributes?: Record<string, { to?: string, values?: Record<string, string>, fix?: string }>, values?: Record<string, Record<string, string>>, events?: Record<string, string>, since?: { attributes?: Record<string, string>, values?: Record<string, string>, events?: Record<string, string> } }>}
 */
const OPEN_CLOSE = 'listen for void-open and void-close on the element itself (they do not bubble; detail.reason says why)';
const SIDES = ['top', 'right', 'bottom', 'left'];
/** position -> side, and the combined values (`bottom-end`) -> side plus align. */
const SIDE_OF = () => ({
  to: 'side',
  values: Object.fromEntries(
    SIDES.flatMap((side) => ['start', 'center', 'end'].map((align) => [`${side}-${align}`, `side="${side}" align="${align}"`])),
  ),
});
const START_END = { left: 'side="start"', right: 'side="end"' };
const START_END_ICON = { left: 'icon-side="start"', right: 'icon-side="end"' };
/** A default-true boolean replaced by its hide-* inverse. */
const INVERTED = (to) => ({
  values: { false: to, true: 'nothing (remove the attribute: it is the default)' },
  fix: `remove it (it is the default); write ${to} to turn it off`,
});
export const renamed = {
  // Helper text is a part, so that it can hold code, a link or a live preview.
  'void-field': {
    attributes: { helper: { fix: 'write the text after the control as <void-field-helper>text</void-field-helper>' } },
    since: { attributes: { helper: '0.80' } },
  },
  // Events (#23): void-toggle is gone wherever the state is `open`; every dismissal is a non-bubbling void-close.
  'void-hamburger': {
    attributes: { active: { to: 'open' } },
    events: { 'void-toggle': OPEN_CLOSE },
  },
  'void-collapsible': { events: { 'void-toggle': OPEN_CLOSE } },
  'void-accordion-item': { events: { 'void-toggle': OPEN_CLOSE } },
  'void-accordion': { events: { 'void-toggle': 'listen for void-open and void-close on each <void-accordion-item> (they do not bubble; or listen on the accordion in the capture phase)' } },
  'void-alert': { events: { 'void-dismiss': 'listen for void-close on the alert itself (it does not bubble; detail.reason is close-button or context-menu)' } },
  'void-sidebar': {
    attributes: { position: { to: 'side', values: START_END } },
    values: { side: { left: 'start', right: 'end' } },
    since: { values: { side: '0.10' } },
    events: { 'void-toggle': 'listen for void-collapse and void-expand on the sidebar (they do not bubble)' },
  },
  'void-toast-container': {
    attributes: { position: { to: 'placement' } },
    events: { 'void-close': 'listen for void-close on the <void-toast> itself (it does not bubble; detail.reason is close-button, context-menu, timeout or api)' },
  },
  // Placement: `side` is the side of the anchor or the edge of the page, `align` the alignment along it,
  // `placement` a corner or region of the viewport; no attribute is called `position`.
  'void-popover': { attributes: { position: SIDE_OF() } },
  'void-tooltip': { attributes: { position: SIDE_OF() } },
  'void-hover-card': { attributes: { position: SIDE_OF() } },
  'void-dropdown-menu': { attributes: { position: SIDE_OF() } },
  'void-indicator': { attributes: { position: { to: 'placement' } } },
  'void-action-input': {
    attributes: { position: { to: 'icon-side', values: START_END_ICON }, 'tooltip-position': { to: 'tooltip-side' } },
    values: { 'icon-side': { left: 'start', right: 'end' } },
    since: { values: { 'icon-side': '0.10' } },
  },
  'void-scroll-area': { attributes: { direction: { to: 'orientation' } } },
  // State: an index into a sequence without keys; the current item of a navigation.
  'void-carousel': { attributes: { active: { to: 'index' } } },
  'void-nav-menu-item': { attributes: { active: { to: 'current' } } },
  // show-value, singular, everywhere; a number setting is a number.
  'void-bar-chart': { attributes: { 'show-values': { to: 'show-value' } }, values: { stagger: { false: '0' } } },
  'void-donut-chart': { attributes: { 'show-values': { to: 'show-value' } } },
  'void-line-chart': { attributes: { 'show-values': { to: 'show-value' } } },
  // No attribute defaults to true: what is shown by default is turned off with hide-*.
  'void-gauge': {
    attributes: { 'show-value': INVERTED('hide-value'), 'tick-min': INVERTED('hide-tick-min'), 'tick-max': INVERTED('hide-tick-max') },
  },
  'void-color-picker': {
    attributes: {
      'show-input': INVERTED('hide-input'),
      variant: { values: { compact: 'compact', default: 'nothing (remove the attribute: the full picker is the default)' }, fix: 'write compact for the swatch button, nothing for the full picker' },
    },
  },
  'void-error-fallback': { attributes: { icon: INVERTED('hide-icon') } },
  'void-nav-bar': { attributes: { bordered: INVERTED('hide-border') } },
  'void-dialog': { attributes: { closable: INVERTED('hide-close') } },
  'void-drawer': { attributes: { closable: INVERTED('hide-close') } },
  // One meaning per word: variant is a drawing treatment; a skeleton's form is its shape.
  'void-skeleton': { attributes: { variant: { to: 'shape' } } },
};
