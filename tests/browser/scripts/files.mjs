// SPDX-License-Identifier: MIT
//
// Files for the attachment and media pages, made on request so that nothing binary but one clip is committed:
//
//   image.png?w=&h=   a PNG of that size, two flat colours in diagonal halves (so a stretched one shows)
//   tone.wav          20 seconds of a quiet tone
//   clip.webm         pages/media/clip.webm
//   diagram.svg       a small SVG
//   moving.gif        an animation: a red frame, then a blue one, 200 ms each
//
// Any other query (a signature, an expiry) is ignored, as a server that accepts it would. `status=403` answers with
// that status, `delay=<ms>` waits first. Byte ranges are answered as a file server does: media elements need them to seek.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const media = join(dirname(fileURLToPath(import.meta.url)), '../pages/media');

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(w, h) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const start = y * (1 + w * 3) + 1;
    const split = Math.round((w * y) / h);
    for (let x = 0; x < w; x++) rows.set(x < split ? [70, 110, 160] : [200, 170, 110], start + x * 3);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function wav(seconds, rate = 8000) {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(400 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  return b;
}

function gif(size = 8) {
  // Uncompressed LZW: 3-bit codes, with a clear code after every two pixels so that they stay 3 bits wide.
  const frame = (colour) => {
    const codes = [];
    for (let i = 0; i < (size * size) / 2; i++) codes.push(4, colour, colour);
    codes.push(5);
    const bytes = [];
    let bits = 0;
    let held = 0;
    for (const code of codes) {
      held |= code << bits;
      bits += 3;
      while (bits >= 8) {
        bytes.push(held & 255);
        held >>= 8;
        bits -= 8;
      }
    }
    if (bits) bytes.push(held);
    return [0x21, 0xf9, 4, 4, 20, 0, 0, 0, 0x2c, 0, 0, 0, 0, size, 0, size, 0, 0, 2, bytes.length, ...bytes, 0];
  };
  const palette = [255, 0, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255];
  const loop = [0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0];
  return Buffer.from([...Buffer.from('GIF89a'), size, 0, size, 0, 0x91, 0, 0, ...palette, ...loop, ...frame(0), ...frame(1), 0x3b]);
}

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="teal"/></svg>';
const cache = new Map();

function body(name, query) {
  if (name === 'image.png') {
    const w = Math.min(4000, Number(query.get('w')) || 320);
    const h = Math.min(4000, Number(query.get('h')) || 200);
    return [png(w, h), 'image/png'];
  }
  if (name === 'tone.wav') return [wav(20), 'audio/wav'];
  if (name === 'clip.webm') return [readFileSync(join(media, 'clip.webm')), 'video/webm'];
  if (name === 'moving.gif') return [gif(), 'image/gif'];
  if (name === 'diagram.svg') return [Buffer.from(SVG), 'image/svg+xml'];
  return null;
}

export async function sendFile(req, res, name, query) {
  const delay = Number(query.get('delay'));
  if (delay) await new Promise((done) => setTimeout(done, delay));
  const status = Number(query.get('status'));
  const key = `${name}?${query.get('w')}x${query.get('h')}`;
  if (!cache.has(key)) cache.set(key, body(name, query));
  const found = cache.get(key);
  if (status || !found) {
    res.writeHead(status || 404, { 'content-type': 'text/plain' });
    return res.end('no');
  }
  const [data, type] = found;
  const headers = { 'content-type': type, 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!range || (!range[1] && !range[2])) {
    res.writeHead(200, { ...headers, 'content-length': data.length });
    return res.end(data);
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
  if (start > end) {
    res.writeHead(416, { 'content-range': `bytes */${data.length}` });
    return res.end();
  }
  res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${data.length}`, 'content-length': end - start + 1 });
  res.end(data.subarray(start, end + 1));
}
