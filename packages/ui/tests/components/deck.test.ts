// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidDeck, VoidDeckItem } from '../../src/components/deck.js';

const MARKUP = `
<void-deck>
  <void-deck-item name="one"><input id="first" value=""></void-deck-item>
  <void-deck-item name="two"><input id="second" autofocus></void-deck-item>
  <void-deck-item name="three">Three</void-deck-item>
  <void-deck-item name="four">Four</void-deck-item>
</void-deck>`;

const flush = async (deck: VoidDeck): Promise<void> => {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await deck.updateComplete;
    await Promise.all(deck.items().map(i => i.updateComplete));
  }
};

async function mount(markup = MARKUP): Promise<VoidDeck> {
  document.body.innerHTML = markup;
  const deck = document.querySelector('void-deck') as VoidDeck;
  await flush(deck);
  return deck;
}

const item = (deck: VoidDeck, name: string): VoidDeckItem => deck.querySelector(`:scope > void-deck-item[name="${name}"]`) as VoidDeckItem;
const shown = (deck: VoidDeck): string[] => deck.items().filter(i => !i.hidden).map(i => i.name);

/** Records `<name>:<motion>` each time an item of the deck starts entering. */
function enterMotions(deck: VoidDeck): string[] {
  const seen: string[] = [];
  for (const i of deck.items()) {
    new MutationObserver(records => {
      for (const r of records) if (r.attributeName === 'motion' && r.oldValue?.startsWith('enter-')) seen.push(`${i.name}:${r.oldValue}`);
    }).observe(i, { attributes: true, attributeOldValue: true, attributeFilter: ['motion'] });
  }
  return seen;
}

function expectShown(deck: VoidDeck, name: string): void {
  expect(shown(deck)).toEqual([name]);
  for (const i of deck.items()) {
    if (i.name === name) {
      expect(i.hasAttribute('active')).toBe(true);
      expect(i.inert).toBe(false);
      expect(i.hasAttribute('aria-hidden')).toBe(false);
    } else {
      expect(i.hasAttribute('active')).toBe(false);
      expect(i.hidden).toBe(true);
      expect(i.inert).toBe(true);
      expect(i.getAttribute('aria-hidden')).toBe('true');
    }
    expect(i.hasAttribute('motion')).toBe(false);
  }
}

describe('void-deck', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('registers both elements idempotently', () => {
    expect(customElements.get('void-deck')).toBe(VoidDeck);
    expect(customElements.get('void-deck-item')).toBe(VoidDeckItem);
  });

  it('shows the first item without a value and writes its name', async () => {
    const deck = await mount();
    expect(deck.value).toBe('one');
    expect(deck.getAttribute('value')).toBe('one');
    expectShown(deck, 'one');
  });

  it('shows the item its value names', async () => {
    const deck = await mount(MARKUP.replace('<void-deck>', '<void-deck value="three">'));
    expectShown(deck, 'three');
  });

  it('takes the item written active when there is no value', async () => {
    const deck = await mount(MARKUP.replace('name="four"', 'name="four" active'));
    expect(deck.value).toBe('four');
    expectShown(deck, 'four');
  });

  it('fires no void-change on first render', async () => {
    document.body.innerHTML = '';
    const events: Event[] = [];
    document.addEventListener('void-change', e => events.push(e), { once: true });
    await mount();
    expect(events).toHaveLength(0);
  });

  it('moves forward and backward, inferring the direction from the document order', async () => {
    const deck = await mount();
    const seen = enterMotions(deck);
    deck.value = 'three';
    await flush(deck);
    expectShown(deck, 'three');
    deck.value = 'two';
    await flush(deck);
    expectShown(deck, 'two');
    expect(seen).toEqual(['three:enter-forward', 'two:enter-backward']);
  });

  it('fires no void-change for a property set or an attribute write (the application owns value)', async () => {
    const deck = await mount();
    const events: Event[] = [];
    const record = (e: Event): void => void events.push(e);
    document.addEventListener('void-change', record);
    try {
      deck.value = 'three';
      await flush(deck);
      expectShown(deck, 'three');
      deck.setAttribute('value', 'two');
      await flush(deck);
      expectShown(deck, 'two');
      expect(events).toHaveLength(0);
    } finally {
      document.removeEventListener('void-change', record);
    }
  });

  it('jumps without touching the items between', async () => {
    const deck = await mount();
    const touched: string[] = [];
    for (const i of deck.items()) new MutationObserver(() => touched.push(i.name)).observe(i, { attributes: true });
    deck.value = 'four';
    await flush(deck);
    deck.value = 'two';
    await flush(deck);
    expectShown(deck, 'two');
    expect(new Set(touched)).toEqual(new Set(['one', 'four', 'two']));
  });

  it('lets direction override the inferred one', async () => {
    const deck = await mount();
    const seen = enterMotions(deck);
    deck.direction = 'backward';
    deck.value = 'three';
    await flush(deck);
    deck.direction = 'forward';
    deck.value = 'one';
    await flush(deck);
    expect(seen).toEqual(['three:enter-backward', 'one:enter-forward']);
  });

  it('keeps what was typed in an item that left', async () => {
    const deck = await mount();
    (document.getElementById('first') as HTMLInputElement).value = 'Ada';
    deck.value = 'two';
    await flush(deck);
    deck.value = 'one';
    await flush(deck);
    expect((document.getElementById('first') as HTMLInputElement).value).toBe('Ada');
  });

  it('focuses [autofocus] in the item that comes in', async () => {
    const deck = await mount();
    deck.value = 'two';
    await flush(deck);
    expect(document.activeElement?.id).toBe('second');
  });

  it('keeps focus in the deck when the item that held it leaves and the next has no autofocus', async () => {
    const deck = await mount();
    (document.getElementById('first') as HTMLInputElement).focus();
    deck.value = 'three';
    await flush(deck);
    expect(document.activeElement).toBe(item(deck, 'three'));
    expect(item(deck, 'three').getAttribute('tabindex')).toBe('-1');
  });

  it('keeps the current item for a value no item has', async () => {
    const deck = await mount();
    deck.value = 'nowhere';
    await flush(deck);
    expectShown(deck, 'one');
  });

  it('ignores the items of a nested deck', async () => {
    const deck = await mount(`
      <void-deck value="b">
        <void-deck-item name="a">A</void-deck-item>
        <void-deck-item name="b"><void-deck value="y"><void-deck-item name="x">X</void-deck-item><void-deck-item name="y">Y</void-deck-item></void-deck></void-deck-item>
      </void-deck>`);
    const inner = deck.querySelector('void-deck') as VoidDeck;
    await flush(inner);
    expect(deck.items().map(i => i.name)).toEqual(['a', 'b']);
    expectShown(deck, 'b');
    expectShown(inner, 'y');
    deck.value = 'a';
    await flush(deck);
    expectShown(inner, 'y');
  });

  it('hides an item added later and shows the right one when the shown item is removed', async () => {
    const deck = await mount();
    const extra = document.createElement('void-deck-item') as VoidDeckItem;
    extra.setAttribute('name', 'five');
    deck.append(extra);
    await flush(deck);
    expectShown(deck, 'one');
    deck.value = 'five';
    await flush(deck);
    expectShown(deck, 'five');
    extra.remove();
    await flush(deck);
    expect(shown(deck)).toEqual(['one']);
  });

  it('shows an item renamed to the value', async () => {
    const deck = await mount();
    deck.value = 'later';
    await flush(deck);
    item(deck, 'four').name = 'later';
    await flush(deck);
    expectShown(deck, 'later');
  });

  it('carries its state through a morph to server markup without it', async () => {
    const deck = await mount();
    deck.value = 'three';
    await flush(deck);
    const incoming = deck.cloneNode(true) as Element;
    // The server's markup: no value, no state on the items.
    incoming.removeAttribute('value');
    for (const el of Array.from(incoming.children)) for (const a of ['active', 'hidden', 'inert', 'aria-hidden']) el.removeAttribute(a);
    deck.voidBeforeMorph(incoming);
    deck.items().forEach((i, n) => i.voidBeforeMorph(incoming.children[n]));
    expect(incoming.children[2].hasAttribute('hidden')).toBe(false);
    expect(incoming.children[0].hasAttribute('hidden')).toBe(true);
    expect(incoming.children[0].getAttribute('aria-hidden')).toBe('true');
  });
});
