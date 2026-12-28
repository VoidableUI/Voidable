import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { missingFiles, siteFiles } from '../../docs/src/lib/live-files.mjs';

const PUBLIC = fileURLToPath(new URL('../../docs/public', import.meta.url));

test('what an element loads is a site file, with or without an extension', () => {
  const html = `<img src="/files/a.png?x=1" srcset="/b.jpg 1x, /c.jpg 2x"><video poster='/d.jpg' src="clip"></video>
    <void-lightbox download-src="/e.pdf#page=2"></void-lightbox><div style="background: url('/f.jpg')"></div>`;
  assert.deepEqual(siteFiles(html), ['/files/a.png', '/b.jpg', '/c.jpg', '/d.jpg', 'clip', '/e.pdf', '/f.jpg']);
});

test('a link is a site file only when it names one', () => {
  assert.deepEqual(siteFiles('<a href="/settings">a</a><a href="/files/report.pdf">b</a><a href="#x">c</a>'), ['/files/report.pdf']);
});

test('other origins and data URLs are left out', () => {
  assert.deepEqual(siteFiles('<img src="https://example.com/a.png"><img src="//example.com/a.png"><img src="data:image/png;base64,AA">'), []);
});

test('missing files are those docs/public does not have, and relative paths', () => {
  const html = '<img src="/media/city.jpg"><img src="/media/nowhere.jpg"><img src="media/city.jpg"><img src="/media/">';
  assert.deepEqual(missingFiles(html, PUBLIC), ['/media/nowhere.jpg', 'media/city.jpg', '/media/']);
});
