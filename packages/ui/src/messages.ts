/**
 * Built-in strings and the locale a component formats with (#29).
 *
 * Every word the library writes itself (an accessible name, a placeholder, an error, the headers of a chart's
 * data table) is a message in this catalogue, in English. `registerMessages(locale, messages)` adds or overrides
 * a locale; a component looks its strings up through the closest `lang` of the element, so a page, a section or
 * one element can be in another language. An attribute the author writes (`aria-label`, `placeholder`, a label
 * part) always wins over a message.
 *
 * Only components that have strings import this module, and the registry is kept on `globalThis` (not in a
 * module variable) so that two copies of the library, or a module-federated one, share one set of locales.
 */

/** What a message may be given: counts, names, formatted values. `undefined` means the message takes none. */
export interface MessageParameters {
  /** The close button of a dialog or drawer. */
  close: undefined;
  /** The close button `toast()` writes. */
  dismiss: undefined;
  /** The remove button of a tag that has no text. */
  remove: undefined;
  /** The remove button of one chosen item (a tag, a multiselect chip, a tag in a tags input, a file). */
  removeItem: { name: string };
  /** A required control with no value. */
  valueMissing: undefined;
  /** A required checkbox group with nothing checked. */
  'checkboxGroup.required': undefined;
  /** The name of an avatar with a `status`: the person's name, then the state. */
  'avatar.online': { name: string };
  'avatar.away': { name: string };
  'avatar.offline': { name: string };
  /** The same with the author's own word for the state (`status-label`). */
  'avatar.status': { name: string; status: string };
  'breadcrumbs.label': undefined;
  'calendar.label': undefined;
  'calendar.previousMonth': undefined;
  'calendar.nextMonth': undefined;
  'calendar.chooseMonth': undefined;
  'calendar.chooseYear': undefined;
  'calendar.previousYear': undefined;
  'calendar.nextYear': undefined;
  'calendar.previousYears': undefined;
  'calendar.nextYears': undefined;
  'datePicker.placeholder': undefined;
  'datePicker.toggle': undefined;
  'datePicker.dialog': undefined;
  /** A typed date that is not a date: `format` is the field's `format` (with `long`, the numbers of the locale, such as `DD.MM.YYYY`). */
  'datePicker.invalid': { format: string };
  /** A typed date before `min`; `date` is `min` written in the field's format. */
  'datePicker.tooEarly': { date: string };
  /** A typed date after `max`; `date` is `max` written in the field's format. */
  'datePicker.tooLate': { date: string };
  'timePicker.placeholder': undefined;
  'timePicker.toggle': undefined;
  'timePicker.list': undefined;
  /** A typed text that is not a time: `example` is a time as the field writes it. */
  'timePicker.invalid': { example: string };
  /** A typed time before `min`; `time` is `min` as the field writes it. */
  'timePicker.tooEarly': { time: string };
  /** A typed time after `max`; `time` is `max` as the field writes it. */
  'timePicker.tooLate': { time: string };
  /** The name of one slide: its place among the others. */
  'carousel.slide': { index: number; count: number };
  /** The name of one dot of the slide indicators. */
  'carousel.goTo': { index: number; count: number };
  'carousel.indicators': undefined;
  'carousel.slides': undefined;
  /** What a screen reader hears when another slide is shown. */
  'carousel.status': { index: number; count: number };
  'carousel.pause': undefined;
  'carousel.play': undefined;
  'chart.bar': undefined;
  'chart.line': undefined;
  'chart.donut': undefined;
  'chart.gauge': undefined;
  /** Header of the first column of a line or bar chart's data table. */
  'chart.label': undefined;
  'chart.segment': undefined;
  'chart.value': undefined;
  'chart.share': undefined;
  /** The word under the sum in the middle of a donut chart. */
  'chart.total': undefined;
  'chart.minimum': undefined;
  'chart.maximum': undefined;
  'colorPicker.label': undefined;
  'composeInput.placeholder': undefined;
  'combobox.placeholder': undefined;
  'combobox.empty': undefined;
  /** Name of the button that empties a `clearable` combobox. */
  'combobox.clear': undefined;
  /** Hint of an empty `select-only` combobox. */
  'combobox.selectPlaceholder': undefined;
  /** A `manual` combobox waiting for the options of the typed text: drawn in the list and announced. */
  'combobox.loading': undefined;
  /** Announced when the options of a `manual` combobox arrive: how many. */
  'combobox.results': { count: number };
  /** The name of the copy button of a code block that has no text or name of its own. */
  'code.copy': undefined;
  /** The announcement after the code was copied. */
  'code.copied': undefined;
  /** The announcement after the browser refused to copy the code. */
  'code.copyFailed': undefined;
  /** Default accessible name of a log. */
  'logView.log': undefined;
  /** Default name of the log's search field. */
  'logView.search': undefined;
  /** Default name of the button that goes to the previous match. */
  'logView.previous': undefined;
  /** Default name of the button that goes to the next match. */
  'logView.next': undefined;
  /** Default name of the button that copies the whole log. */
  'logView.copy': undefined;
  /** Default name of the button that goes back to the end of the log and follows it. */
  'logView.latest': undefined;
  /** The current match (from 1) and the number of matches. */
  'logView.matches': { index: number; count: number };
  /** Nothing in the log matches the search. */
  'logView.noMatches': undefined;
  /** Text alternative of the marker of a line from standard error. */
  'logView.stderr': undefined;
  /** What a screen reader hears before an added line of a diff (the text alternative of the + marker). */
  'diff.added': undefined;
  /** What a screen reader hears before a removed line of a diff (the text alternative of the − marker). */
  'diff.removed': undefined;
  /** The description of the line of a `commentable` diff that has the focus: how to comment on it. */
  'diff.comment': undefined;
  /** The name of an expand bar of a diff, with no text of its own, that shows the hidden lines above it. */
  'diff.expandUp': undefined;
  /** The same, for the hidden lines below it. */
  'diff.expandDown': undefined;
  /** The same, for every hidden line it stands for. */
  'diff.expandAll': undefined;
  'actionInput.action': undefined;
  'editable.placeholder': undefined;
  'errorFallback.heading': undefined;
  'errorFallback.retry': undefined;
  /** The drop zone's text; `browse` is the word `fileUpload.browse`, which the component draws as the link. */
  'fileUpload.prompt': { browse: string };
  'fileUpload.browse': undefined;
  'fileUpload.rejectType': { name: string };
  /** `limit` is the size limit written as a number of bytes in the element's locale. */
  'fileUpload.rejectSize': { name: string; limit: string };
  /** `limit` is how many files the control takes. */
  'fileUpload.rejectCount': { name: string; limit: number };
  /** The name of the list of files being attached. */
  'attachmentTray.label': undefined;
  /** The name of the link of a chip with an `href`. */
  'fileChip.download': { name: string };
  /** Under the file name while an upload of unknown length runs. */
  'fileChip.uploading': undefined;
  /** The name of a chip's progress bar. */
  'fileChip.uploadingFile': { name: string };
  /** The button of a failed chip, and its name. */
  'fileChip.retry': undefined;
  'fileChip.retryFile': { name: string };
  /** The announcements of a chip in a tray at the end of its upload. */
  'fileChip.uploaded': { name: string };
  'fileChip.failed': { name: string; error: string };
  /** The name of the button over an image that opens, from its `alt` (empty when it has none). */
  'image.open': { alt: string };
  /** The name of the lightbox, and of its buttons. */
  'image.viewer': undefined;
  'image.download': undefined;
  'image.previous': undefined;
  'image.next': undefined;
  'image.zoomIn': undefined;
  'image.zoomOut': undefined;
  'image.fit': undefined;
  /** Announced when the picture in the lightbox is enlarged (100 is the whole picture in the window), and when it is fitted again. */
  'image.zoom': { percent: number };
  'image.fitted': undefined;
  /** Announced when the lightbox moves to another image. */
  'image.position': { index: number; count: number };
  /** A lightbox that shows more than pictures: its name when the element on show has none, and its buttons. */
  /** The button over a video that opens it in the lightbox, from the player's `label` (empty when it has none). */
  'player.open': { label: string };
  /** The name of the lightbox while it shows a video, and of its Download link. */
  'player.viewer': undefined;
  'player.download': undefined;
  'lightbox.viewer': undefined;
  'lightbox.download': undefined;
  'lightbox.previous': undefined;
  'lightbox.next': undefined;
  /** Announced when the lightbox moves to another element of a gallery that is not only pictures. */
  'lightbox.position': { index: number; count: number };
  'hamburger.open': undefined;
  'hamburger.close': undefined;
  /** The name of an indicator with no count. */
  'indicator.label': undefined;
  /** The name of an indicator with a count. */
  'indicator.count': { count: number };
  'menu.label': undefined;
  'menu.empty': undefined;
  'multiselect.placeholder': undefined;
  /** The description of a multiselect with chosen options: how many. */
  'multiselect.selected': { count: number };
  'numberInput.label': undefined;
  /** The stepper buttons of a number input: `name` is the field's accessible name, empty when it has none. */
  'numberInput.decrement': { name: string };
  'numberInput.increment': { name: string };
  'pagination.label': undefined;
  'pagination.previous': undefined;
  'pagination.next': undefined;
  /**
   * The caption of a pagination with `total-items` and `page-size`: the items on the current page out of all of
   * them. The numbers come written in the element's locale; `start` equals `end` on a page of one item, and all
   * three are 0 when there are no items.
   */
  'pagination.range': { start: string; end: string; total: string };
  'pinInput.label': undefined;
  /** The name of one cell of a PIN input. */
  'pinInput.digit': { index: number; count: number };
  'sidebar.label': undefined;
  'spinner.label': undefined;
  'statusDot.online': undefined;
  'statusDot.away': undefined;
  'statusDot.offline': undefined;
  'stepper.label': undefined;
  /** What a screen reader hears after the name of a finished step. */
  'stepper.completed': undefined;
  /** Beside the name of the current step, where a stepper of bars has no room for every name. */
  'stepper.position': { index: number; count: number };
  /** The name of the header checkbox of a selectable table: it selects every row. */
  'table.selectAll': undefined;
  /** The name of the header checkbox while a filter hides rows: `count` is how many rows are shown. */
  'table.selectAllShown': { count: number };
  /** The announcement after a filter: `shown` of `total` rows. */
  'table.rowsShown': { shown: number; total: number };
  /** The announcement of the number of rows (no filter, or a manual table). */
  'table.rows': { count: number };
  /** The announcement after a selection changed: how many rows are selected. */
  'table.selected': { count: number };
  'table.noneSelected': undefined;
  /** The announcement after select-all across pages: every one of `count` rows. */
  'table.allSelected': { count: number };
  /** The announcements after sorting; `column` is the column's name. */
  'table.sortedAscending': { column: string };
  'table.sortedDescending': { column: string };
  'table.sortCleared': { column: string };
  /** Words in front of the sort buttons of a stacked table. */
  'table.sortBy': undefined;
  /** The fallback name of a scrollable table's scroll region while it overflows (no label, caption or author-written name). */
  'table.scrollRegion': undefined;
  'tagsInput.placeholder': undefined;
  'toast.region': undefined;
  /** Accessible name of a reaction without a count: `name` is its label, value or glyph. */
  'reaction.label': { name: string };
  /** Accessible name of a reaction with a count. */
  'reaction.count': { name: string; count: number };
  'emojiPicker.label': undefined;
  'emojiPicker.search': undefined;
  'emojiPicker.empty': undefined;
  'emojiPicker.quick': undefined;
  'emojiPicker.categories': undefined;
  'emojiPicker.cat.all': undefined;
  'emojiPicker.cat.smileys': undefined;
  'emojiPicker.cat.people': undefined;
  'emojiPicker.cat.animals': undefined;
  'emojiPicker.cat.food': undefined;
  'emojiPicker.cat.travel': undefined;
  'emojiPicker.cat.activities': undefined;
  'emojiPicker.cat.objects': undefined;
  'emojiPicker.cat.symbols': undefined;
  'emojiPicker.cat.flags': undefined;
  'emojiPicker.cat.custom': undefined;
  'emojiPicker.skinTone': undefined;
  'emojiPicker.tone.default': undefined;
  'emojiPicker.tone.light': undefined;
  'emojiPicker.tone.medium-light': undefined;
  'emojiPicker.tone.medium': undefined;
  'emojiPicker.tone.medium-dark': undefined;
  'emojiPicker.tone.dark': undefined;
  'stickerPicker.label': undefined;
  'stickerPicker.search': undefined;
  'stickerPicker.empty': undefined;
  'stickerPicker.noResults': undefined;
  'stickerPicker.categories': undefined;
  'stickerPicker.all': undefined;
  /** Default accessible name of a splitter separator handle. */
  'splitter.handle': undefined;
  /** Default accessible name of the separator that resizes a sidebar. */
  'sidebar.resize': undefined;
}

export type MessageKey = keyof MessageParameters;

/** What a message function is told besides its parameters. */
export interface MessageContext {
  /** The locale the message was registered for (`ar`, `pt-br`): use it for number formatting. */
  locale: string;
  /** The word form for a count by this locale's plural rules (`Intl.PluralRules`): `plural(n, { one: 'file', other: 'files' })`. `other` is required. */
  plural: (n: number, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }) => string;
  /** The number written for this locale. */
  number: (n: number) => string;
}

/** A message: a string, or a function of the parameters the key takes. */
export type Message<K extends MessageKey = MessageKey> = MessageParameters[K] extends undefined
  ? string
  : string | ((params: MessageParameters[K], context: MessageContext) => string);

/** A set of messages for one locale, as `registerMessages` takes it: any of the keys. */
export type Messages = { [K in MessageKey]?: Message<K> };

/** The English the library ships with. */
const english: { [K in MessageKey]: Message<K> } = {
  close: 'Close',
  dismiss: 'Dismiss',
  remove: 'Remove',
  removeItem: ({ name }) => `Remove ${name}`,
  valueMissing: 'Please fill out this field.',
  'checkboxGroup.required': 'Please check at least one box.',
  'avatar.online': ({ name }) => `${name}, online`,
  'avatar.away': ({ name }) => `${name}, away`,
  'avatar.offline': ({ name }) => `${name}, offline`,
  'avatar.status': ({ name, status }) => `${name}, ${status}`,
  'breadcrumbs.label': 'Breadcrumb',
  'calendar.label': 'Calendar',
  'calendar.previousMonth': 'Previous month',
  'calendar.nextMonth': 'Next month',
  'calendar.chooseMonth': 'Switch to month picker',
  'calendar.chooseYear': 'Switch to year picker',
  'calendar.previousYear': 'Previous year',
  'calendar.nextYear': 'Next year',
  'calendar.previousYears': 'Previous years',
  'calendar.nextYears': 'Next years',
  'datePicker.placeholder': 'Select date',
  'datePicker.toggle': 'Toggle calendar',
  'datePicker.dialog': 'Choose date',
  'datePicker.invalid': ({ format }) => `Enter a date as ${format} or YYYY-MM-DD.`,
  'datePicker.tooEarly': ({ date }) => `Choose ${date} or a later date.`,
  'datePicker.tooLate': ({ date }) => `Choose ${date} or an earlier date.`,
  'timePicker.placeholder': 'Select time',
  'timePicker.toggle': 'Toggle list of times',
  'timePicker.list': 'Choose time',
  'timePicker.invalid': ({ example }) => `Enter a time such as ${example}.`,
  'timePicker.tooEarly': ({ time }) => `Choose ${time} or a later time.`,
  'timePicker.tooLate': ({ time }) => `Choose ${time} or an earlier time.`,
  'carousel.slide': ({ index, count }) => `${index} of ${count}`,
  'carousel.goTo': ({ index }) => `Go to slide ${index}`,
  'carousel.indicators': 'Slide indicators',
  'carousel.slides': 'Slides',
  'carousel.status': ({ index, count }) => `Slide ${index} of ${count}`,
  'carousel.pause': 'Pause slides',
  'carousel.play': 'Play slides',
  'chart.bar': 'Bar chart',
  'chart.line': 'Line chart',
  'chart.donut': 'Donut chart',
  'chart.gauge': 'Gauge chart',
  'chart.label': 'Label',
  'chart.segment': 'Segment',
  'chart.value': 'Value',
  'chart.share': 'Share',
  'chart.total': 'Total',
  'chart.minimum': 'Minimum',
  'chart.maximum': 'Maximum',
  'colorPicker.label': 'Color picker',
  'composeInput.placeholder': 'Type a message...',
  'combobox.placeholder': 'Search...',
  'combobox.empty': 'No options found',
  'combobox.clear': 'Clear',
  'combobox.selectPlaceholder': 'Select...',
  'combobox.loading': 'Searching...',
  'combobox.results': ({ count }, c) => c.plural(count, { one: '1 option available', other: `${c.number(count)} options available` }),
  'code.copy': 'Copy code',
  'code.copied': 'Copied',
  'code.copyFailed': 'Could not copy',
  'logView.log': 'Log',
  'logView.search': 'Search the log',
  'logView.previous': 'Previous match',
  'logView.next': 'Next match',
  'logView.copy': 'Copy log',
  'logView.latest': 'Jump to latest',
  'logView.matches': ({ index, count }, c) => `${c.number(index)} of ${c.number(count)}`,
  'logView.noMatches': 'No matches',
  'logView.stderr': 'Error output',
  'diff.added': 'added',
  'diff.removed': 'removed',
  'diff.comment': 'Press Enter to comment on this line',
  'diff.expandUp': 'Show lines above',
  'diff.expandDown': 'Show lines below',
  'diff.expandAll': 'Show hidden lines',
  'actionInput.action': 'Action',
  'editable.placeholder': 'Click to edit',
  'errorFallback.heading': 'Something went wrong',
  'errorFallback.retry': 'Try again',
  'fileUpload.prompt': ({ browse }) => `Drop files here or ${browse}`,
  'fileUpload.browse': 'browse',
  'fileUpload.rejectType': ({ name }) => `${name} is not an accepted file type.`,
  'fileUpload.rejectSize': ({ name, limit }) => `${name} is larger than the limit of ${limit}.`,
  'fileUpload.rejectCount': ({ name, limit }, c) =>
    limit > 1 ? `${name} was not added: at most ${c.number(limit)} files can be chosen.` : `${name} was not added: only one file can be chosen.`,
  'attachmentTray.label': 'Attachments',
  'fileChip.download': ({ name }) => `Download ${name}`,
  'fileChip.uploading': 'Uploading',
  'fileChip.uploadingFile': ({ name }) => `Uploading ${name}`,
  'fileChip.retry': 'Retry',
  'fileChip.retryFile': ({ name }) => `Retry ${name}`,
  'fileChip.uploaded': ({ name }) => `${name} uploaded`,
  'fileChip.failed': ({ name, error }) => `${name}: ${error}`,
  'image.open': ({ alt }) => (alt ? `View image: ${alt}` : 'View image'),
  'image.viewer': 'Image viewer',
  'image.download': 'Download image',
  'image.previous': 'Previous image',
  'image.next': 'Next image',
  'image.zoomIn': 'Zoom in',
  'image.zoomOut': 'Zoom out',
  'image.fit': 'Fit to window',
  'image.zoom': ({ percent }) => `Zoom ${percent}%`,
  'image.fitted': 'Fitted to window',
  'image.position': ({ index, count }) => `Image ${index} of ${count}`,
  'player.open': ({ label }) => (label ? `Expand video: ${label}` : 'Expand video'),
  'player.viewer': 'Video viewer',
  'player.download': 'Download video',
  'lightbox.viewer': 'Viewer',
  'lightbox.download': 'Download',
  'lightbox.previous': 'Previous',
  'lightbox.next': 'Next',
  'lightbox.position': ({ index, count }) => `${index} of ${count}`,
  'hamburger.open': 'Menu',
  'hamburger.close': 'Close menu',
  'indicator.label': 'notification',
  'indicator.count': ({ count }, c) => `${c.number(count)} ${c.plural(count, { one: 'notification', other: 'notifications' })}`,
  'menu.label': 'Menu',
  'menu.empty': 'No results found',
  'multiselect.placeholder': 'Select...',
  'multiselect.selected': ({ count }, c) => `${c.number(count)} selected`,
  'numberInput.label': 'Number input',
  'numberInput.decrement': ({ name }) => (name ? `Decrease ${name}` : 'Decrease'),
  'numberInput.increment': ({ name }) => (name ? `Increase ${name}` : 'Increase'),
  'pagination.label': 'Pagination',
  'pagination.previous': 'Previous page',
  'pagination.next': 'Next page',
  'pagination.range': ({ start, end, total }) => (start === end ? `${start} of ${total}` : `${start}–${end} of ${total}`),
  'pinInput.label': 'PIN input',
  'pinInput.digit': ({ index, count }) => `Digit ${index} of ${count}`,
  'sidebar.label': 'Sidebar navigation',
  'spinner.label': 'Loading',
  'statusDot.online': 'Online',
  'statusDot.away': 'Away',
  'statusDot.offline': 'Offline',
  'stepper.label': 'Progress',
  'stepper.completed': 'Completed',
  'stepper.position': ({ index, count }) => `${index} of ${count}`,
  'table.selectAll': 'Select all rows',
  'table.selectAllShown': ({ count }, c) => `Select all ${c.number(count)} shown ${c.plural(count, { one: 'row', other: 'rows' })}`,
  'table.rowsShown': ({ shown, total }, c) => `${c.number(shown)} of ${c.number(total)} ${c.plural(total, { one: 'row', other: 'rows' })}`,
  'table.rows': ({ count }, c) => `${c.number(count)} ${c.plural(count, { one: 'row', other: 'rows' })}`,
  'table.selected': ({ count }, c) => `${c.number(count)} selected`,
  'table.noneSelected': 'No rows selected',
  'table.allSelected': ({ count }, c) => `All ${c.number(count)} ${c.plural(count, { one: 'row', other: 'rows' })} selected`,
  'table.sortedAscending': ({ column }) => `Sorted by ${column}, ascending`,
  'table.sortedDescending': ({ column }) => `Sorted by ${column}, descending`,
  'table.sortCleared': ({ column }) => `Sorting by ${column} removed`,
  'table.sortBy': 'Sort by',
  'table.scrollRegion': 'Table, scrolls sideways',
  'tagsInput.placeholder': 'Add tag...',
  'toast.region': 'Notifications',
  'reaction.label': ({ name }) => `React with ${name}`,
  'reaction.count': ({ name, count }, c) => `${name}, ${c.number(count)} ${c.plural(count, { one: 'reaction', other: 'reactions' })}`,
  'emojiPicker.label': 'Emoji picker',
  'emojiPicker.search': 'Search emoji',
  'emojiPicker.empty': 'No emoji found',
  'emojiPicker.quick': 'Quick reactions',
  'emojiPicker.categories': 'Categories',
  'emojiPicker.cat.all': 'All',
  'emojiPicker.cat.smileys': 'Smileys',
  'emojiPicker.cat.people': 'People',
  'emojiPicker.cat.animals': 'Animals & nature',
  'emojiPicker.cat.food': 'Food & drink',
  'emojiPicker.cat.travel': 'Travel & places',
  'emojiPicker.cat.activities': 'Activities',
  'emojiPicker.cat.objects': 'Objects',
  'emojiPicker.cat.symbols': 'Symbols',
  'emojiPicker.cat.flags': 'Flags',
  'emojiPicker.cat.custom': 'Custom',
  'emojiPicker.skinTone': 'Skin tone',
  'emojiPicker.tone.default': 'Default skin tone',
  'emojiPicker.tone.light': 'Light skin tone',
  'emojiPicker.tone.medium-light': 'Medium-light skin tone',
  'emojiPicker.tone.medium': 'Medium skin tone',
  'emojiPicker.tone.medium-dark': 'Medium-dark skin tone',
  'emojiPicker.tone.dark': 'Dark skin tone',
  'stickerPicker.label': 'Sticker picker',
  'stickerPicker.search': 'Search stickers',
  'stickerPicker.empty': 'No stickers yet',
  'stickerPicker.noResults': 'No stickers found',
  'stickerPicker.categories': 'Categories',
  'stickerPicker.all': 'All',
  'splitter.handle': 'Resize panels',
  'sidebar.resize': 'Resize sidebar',
};

/** The language `lang` gives up for an element with none: the locale of the English messages and of formatting. */
const FALLBACK = 'en';

/** The English messages, for tooling (the catalogue docs, the manifest). */
export const englishMessages: Readonly<{ [K in MessageKey]: Message<K> }> = english;

interface Registry {
  locales: Map<string, Record<string, unknown>>;
  plurals: Map<string, Intl.PluralRules>;
  /** Elements that looked something up: refreshed when a `lang` above them changes or a locale is registered. */
  watched: Set<WeakRef<Element>>;
  seen: WeakMap<Element, WeakRef<Element>>;
  observer: MutationObserver | null;
}

const REGISTRY = Symbol.for('@voidable/ui/messages');

function registry(): Registry {
  const g = globalThis as unknown as Record<symbol, Registry | undefined>;
  return (g[REGISTRY] ??= {
    locales: new Map([[FALLBACK, english as Record<string, unknown>]]),
    plurals: new Map(),
    watched: new Set(),
    seen: new WeakMap(),
    observer: null,
  });
}

const normalise = (tag: string): string => tag.trim().replace(/_/g, '-').toLowerCase();

/**
 * Adds messages for a locale, or overrides some of the ones it has (also English: `registerMessages('en', {
 * 'pagination.next': 'Next' })`). `locale` is a BCP 47 tag; an element in `pt-BR` uses `pt-BR`, then `pt`, then
 * English, key by key, so a locale only needs the messages that differ from its parent. Elements already on the
 * page are redrawn.
 */
export function registerMessages(locale: string, messages: Messages): void {
  const r = registry();
  const tag = normalise(locale);
  r.locales.set(tag, { ...r.locales.get(tag), ...messages });
  refresh(r, null);
}

/** The `lang` an element is in: its closest non-empty `lang` (the page's included), else English. */
export function langOf(el: Element | null): string {
  if (el === null) return FALLBACK;
  watch(el);
  return el.closest('[lang]:not([lang=""])')?.getAttribute('lang')?.trim() || FALLBACK;
}

/**
 * The locale to format dates and numbers in: the element's own `locale` when it has one, else the closest
 * `lang`, else the page's, else `en-US`.
 */
export function localeOf(el: Element, own?: string | null): string {
  const lang = own || langOf(el);
  return lang === FALLBACK ? 'en-US' : lang;
}

/** `pt-br` gives `pt-br`, `pt`; `zh-hant-tw` gives `zh-hant-tw`, `zh-hant`, `zh`. */
function chain(tag: string): string[] {
  const parts = normalise(tag).split('-');
  const out: string[] = [];
  for (let n = parts.length; n > 0; n--) out.push(parts.slice(0, n).join('-'));
  return out;
}

function context(r: Registry, locale: string): MessageContext {
  let rules = r.plurals.get(locale);
  if (!rules) {
    try {
      rules = new Intl.PluralRules(locale);
    } catch {
      rules = new Intl.PluralRules(FALLBACK);
    }
    r.plurals.set(locale, rules);
  }
  const plural = rules;
  return {
    locale,
    plural: (n, forms) => forms[plural.select(n)] ?? forms.other,
    number: (n) => {
      try {
        return new Intl.NumberFormat(locale).format(n);
      } catch {
        return String(n);
      }
    },
  };
}

/**
 * The message `key` for the language of `el`, with `params` where the key takes them. The search goes from the
 * element's `lang` through its regions to English, per key. The element is redrawn (`requestUpdate`) when
 * that `lang` changes or a locale is registered, so call it from `render()` or `updated()`.
 */
export function msg<K extends MessageKey>(
  el: Element | null,
  key: K,
  ...params: MessageParameters[K] extends undefined ? [] : [MessageParameters[K]]
): string {
  const r = registry();
  const tag = langOf(el);
  for (const candidate of [...chain(tag), FALLBACK]) {
    const found = r.locales.get(candidate)?.[key] as Message | undefined;
    if (found === undefined) continue;
    if (typeof found === 'string') return found;
    return (found as (p: unknown, c: MessageContext) => string)(params[0], context(r, candidate));
  }
  return key;
}

/**
 * Writes `text` as the host's name (`aria-label` unless `attr` says otherwise) when the author wrote none. A
 * name the author wrote, or an element's own `aria-labelledby`, always wins; one this wrote earlier is replaced.
 */
const written = new WeakMap<Element, Map<string, string>>();
export function nameHost(
  el: Element,
  text: string | null,
  set: (name: string, value: string | null) => void,
  attr = 'aria-label',
): void {
  const mine = written.get(el)?.get(attr);
  const current = el.getAttribute(attr);
  if (current !== null && current !== mine) return;
  if (text === null) written.get(el)?.delete(attr);
  else (written.get(el) ?? written.set(el, new Map()).get(el)!).set(attr, text);
  set(attr, text);
}

/** Starts refreshing `el` when its language changes. One observer serves every element. */
function watch(el: Element): void {
  if (typeof document === 'undefined' || !('requestUpdate' in el)) return;
  const r = registry();
  if (r.seen.has(el)) return;
  const ref = new WeakRef(el);
  r.seen.set(el, ref);
  r.watched.add(ref);
  if (!r.observer) {
    r.observer = new MutationObserver((records) => refresh(r, records.map((rec) => rec.target)));
    r.observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'], subtree: true });
  }
}

/** Redraws the watched elements under one of `targets` (all of them when null); forgets the ones that are gone. */
function refresh(r: Registry, targets: Node[] | null): void {
  for (const ref of r.watched) {
    const el = ref.deref();
    if (!el) {
      r.watched.delete(ref);
      continue;
    }
    if (targets === null || targets.some((t) => t.contains(el))) (el as unknown as { requestUpdate(): void }).requestUpdate();
  }
}
