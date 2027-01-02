// SPDX-License-Identifier: MIT
//
// Starts the page of the Markdown editor (pages/editor.mjs): with the sample, or empty with ?empty.
import sample from '../../../packages/storybook/stories/editor/sample.md';
import { setUp } from '../../../packages/storybook/stories/editor/page.js';

const query = new URLSearchParams(location.search);
setUp(document.querySelector('.editor-page'), { text: query.has('empty') ? '' : sample, pictures: { ice: '/files/image.png?w=640&h=360' } });
