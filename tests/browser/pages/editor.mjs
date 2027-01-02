// SPDX-License-Identifier: MIT
//
// /app/editor/<sid> is the page of the Markdown editor that the story shows too (packages/storybook/stories/editor).
// ?empty starts it without the sample, ?theme=light in the other theme. Nothing in it is inline, for the tests
// with a strict policy.
import { readFileSync } from 'node:fs';

const markup = new URL('../../../packages/storybook/stories/editor/page.html', import.meta.url);

export function render(_state, { query }) {
  return `<!doctype html>
<html lang="en" data-theme="${query.get('theme') === 'light' ? 'light' : 'dark'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Markdown editor</title>
<script src="/build/harness.js"></script>
<link rel="stylesheet" href="/build/theme.css">
<link rel="stylesheet" href="/build/editor.css">
<link rel="stylesheet" href="/build/editor-page-styles.css">
<script defer src="/build/ui.js"></script>
<script defer src="/build/editor.js"></script>
<script defer src="/build/editor-page.js"></script>
</head>
<body>
<div class="editor-page">
${readFileSync(markup, 'utf8')}
</div>
</body>
</html>`;
}
