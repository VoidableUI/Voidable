import { describe, it, expect } from 'vitest';
import { acceptsFile, fileKind, formatBytes, isSvg, sortFiles } from '../src/files.js';

const file = (name: string, type = '', size = 1): File => new File([new Uint8Array(size)], name, { type });

describe('acceptsFile', () => {
  it('reads accept as a native file input does, in any case', () => {
    expect(acceptsFile('', file('a.bin'))).toBe(true);
    expect(acceptsFile('.PDF', file('a.pdf'))).toBe(true);
    expect(acceptsFile('image/*, .log', file('build.LOG'))).toBe(true);
    expect(acceptsFile('Image/PNG', file('a.png', 'image/png'))).toBe(true);
    expect(acceptsFile('*/*', file('a.bin'))).toBe(true);
    expect(acceptsFile('image/*', file('a.png'))).toBe(false);
    expect(acceptsFile('image/*', file('a.txt', 'text/plain'))).toBe(false);
  });
});

describe('sortFiles', () => {
  it('gives each refused file the first reason that applies, and counts only acceptable files', () => {
    const { accepted, rejected } = sortFiles(
      [file('a.txt', 'text/plain'), file('b.png', 'image/png', 20), file('c.png', 'image/png'), file('d.png', 'image/png')],
      { accept: 'image/*', maxSize: 10, room: 1 },
    );
    expect(accepted.map((f) => f.name)).toEqual(['c.png']);
    expect(rejected.map((r) => [r.file.name, r.reason])).toEqual([['a.txt', 'type'], ['b.png', 'size'], ['d.png', 'count']]);
  });
});

describe('formatBytes', () => {
  it('uses the units of the locale and keeps one decimal for small numbers', () => {
    expect(formatBytes(0, 'en-US')).toBe('0 bytes');
    expect(formatBytes(999, 'en-US')).toBe('999 bytes');
    expect(formatBytes(999_600, 'en-US')).toBe('1 MB');
    expect(formatBytes(1_400, 'en-US')).toBe('1.4 kB');
    expect(formatBytes(245_760, 'en-US')).toBe('246 kB');
    expect(formatBytes(1_843_200, 'de')).toBe('1,8 MB');
  });

  it('still says something in a lang that is no locale', () => {
    expect(formatBytes(1_400, 'not a locale')).toBe('1.4 kB');
  });
});

describe('fileKind', () => {
  it('follows the MIME type, and the extension when the type says nothing', () => {
    expect(fileKind('image/svg+xml', 'a')).toBe('image');
    expect(fileKind('application/zip', 'a')).toBe('archive');
    expect(fileKind('application/x-tar', 'a')).toBe('archive');
    expect(fileKind('application/ld+json', 'a')).toBe('text');
    expect(fileKind('text/plain; charset=utf-8', 'a')).toBe('text');
    expect(fileKind('application/pdf', 'a')).toBe('pdf');
    expect(fileKind('', 'Song.MP3')).toBe('audio');
    expect(fileKind('application/octet-stream', 'backup.tgz')).toBe('archive');
    expect(fileKind('application/vnd.ms-excel', 'a.csv')).toBe('file');
    expect(fileKind('', 'README')).toBe('file');
  });
});

describe('isSvg', () => {
  it('knows one by type, name or address', () => {
    expect(isSvg('image/svg+xml')).toBe(true);
    expect(isSvg('', 'logo.SVG')).toBe(true);
    expect(isSvg('', 'logo', '/a/logo.svg?sig=1')).toBe(true);
    expect(isSvg('', 'logo', 'data:image/svg+xml,x')).toBe(true);
    expect(isSvg('image/png', 'svg-export.png')).toBe(false);
  });
});
