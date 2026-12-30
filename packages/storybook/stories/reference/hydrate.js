// Gives the elements that take their data as a property their data. The
// reference markup is plain HTML, so a chart carries its data as JSON in
// `data-json-<property>` (for example data-json-data) and this copies it onto
// the element. `data-typed` is text to type into an element, for a state that only typing brings (the list of a
// combobox that the application fills). Storybook and the screenshot capture both call it after the
// markup is in the page.
export function hydrate(root = document) {
  const type = async (el, text) => {
    await el.updateComplete;
    const input = el.querySelector('input, textarea');
    if (!input) return;
    input.value = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
  };
  for (const el of root.querySelectorAll('*')) {
    if (el.dataset.typed) type(el, el.dataset.typed);
    for (const attr of el.getAttributeNames()) {
      if (!attr.startsWith('data-json-')) continue;
      el[attr.slice('data-json-'.length)] = JSON.parse(el.getAttribute(attr));
    }
  }
}
