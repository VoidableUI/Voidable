// SPDX-License-Identifier: MIT
//
// What an application writes around the Markdown editor: a toolbar, the list of headings, the switch to the
// Markdown, and what is done with pictures. Used by the story and by the browser tests.

/** Once per frame, however many keys were pressed. */
const later = (work) => {
  let queued = 0;
  return () => (queued ||= requestAnimationFrame(() => ((queued = 0), work())));
};

/**
 * `root` holds page.html. `pictures` has the addresses of the page's own pictures by their name: `own:name` in the
 * Markdown. Returns a function that takes the listeners off the window again.
 */
export function setUp(root, { text = '', pictures = {} } = {}) {
  // A page that is not in the document yet has elements the browser has not set up.
  customElements.upgrade(root);
  const $ = (selector) => root.querySelector(selector);
  const editor = $('#editor');
  const outline = $('#outline');
  const style = $('#style');
  const button = $('#switch button');
  const toggles = [...root.querySelectorAll('#tools void-toggle')];

  editor.resolvePicture = (address) => {
    const own = /^own:(.+)$/.exec(address)?.[1];
    if (own) return pictures[own] ? { load: pictures[own] } : 'blocked';
    return 'ask';
  };
  editor.value = text;

  let current = -1;
  const follow = () => {
    const at = Math.max(0, editor.headingAt(160));
    const before = outline.children[current]?.firstChild;
    const now = outline.children[at]?.firstChild;
    if (now === before && now?.hasAttribute('aria-current')) return;
    before?.removeAttribute('aria-current');
    now?.setAttribute('aria-current', 'true');
    // Only the list itself: scrolling to it would move the page on a phone.
    const list = outline.parentElement;
    if (now && (now.offsetTop < list.scrollTop || now.offsetTop + now.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = now.offsetTop - list.clientHeight / 2;
    current = at;
  };
  editor.addEventListener('void-headings-change', ({ detail }) => {
    outline.replaceChildren(
      ...detail.headings.map((heading, i) => {
        const item = document.createElement('li');
        const go = document.createElement('button');
        go.type = 'button';
        go.textContent = heading.text;
        go.style.paddingInlineStart = `${heading.level * 0.75}rem`;
        go.addEventListener('click', () => editor.goTo(i));
        item.append(go);
        return item;
      }),
    );
    follow();
  });

  const drawTools = () => {
    const { active } = editor;
    for (const toggle of toggles) {
      toggle.pressed = active.list === toggle.value || active[toggle.value] === true || (toggle.value === 'link' && active.link !== null);
      toggle.disabled = !editor.can(toggle.value, toggle.value === 'link' ? 'https://example.com' : undefined);
    }
    for (const name of ['undo', 'redo']) $(`[data-run=${name}]`).parentElement.disabled = !editor.can(name);
    // A smaller heading and raw text have no entry here yet.
    style.value = [...style.options].some((option) => option.value === active.style) ? active.style : 'text';
    style.disabled = !editor.can('heading', 1) && !editor.can('text');
  };
  editor.addEventListener('void-selection-change', later(drawTools));

  for (const toggle of toggles) {
    // The words keep the focus and the selection.
    toggle.addEventListener('mousedown', (event) => event.preventDefault());
    toggle.addEventListener('void-change', (event) => {
      event.preventDefault();
      if (toggle.value === 'link') editor.run('link', editor.active.link ? null : 'https://example.com');
      else editor.run(toggle.value);
    });
  }
  $('#tools').addEventListener('click', (event) => {
    const name = event.target.closest('[data-run]')?.dataset.run;
    if (name) editor.run(name);
  });
  style.addEventListener('change', () => {
    const level = /^heading-(\d)$/.exec(style.value)?.[1];
    if (level) editor.run('heading', Number(level));
    else editor.run(style.value === 'code-block' ? 'codeBlock' : 'text');
  });
  $('#insert').addEventListener('void-select', ({ detail }) => {
    // Once the menu has given the focus back.
    setTimeout(() => editor.run(detail.value, detail.value === 'picture' ? { src: 'own:ice', alt: 'Ice from above' } : undefined));
  });
  button.addEventListener('click', async () => {
    editor.view = editor.view === 'text' ? 'markdown' : 'text';
    button.textContent = editor.view === 'text' ? 'Markdown' : 'Back to text';
    await editor.updateComplete;
    follow();
  });

  // Safari on iOS lays the keyboard over the page and only tells through the visual viewport.
  const place = later(() => {
    const { height, offsetTop } = visualViewport;
    root.style.setProperty('--keyboard', `${Math.max(0, innerHeight - height - offsetTop)}px`);
  });
  const scrolled = later(follow);
  addEventListener('scroll', scrolled, { passive: true });
  visualViewport.addEventListener('resize', place);
  visualViewport.addEventListener('scroll', place);

  drawTools();
  return () => {
    removeEventListener('scroll', scrolled);
    visualViewport.removeEventListener('resize', place);
    visualViewport.removeEventListener('scroll', place);
  };
}
