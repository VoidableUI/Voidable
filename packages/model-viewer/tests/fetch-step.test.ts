// @vitest-environment node
/// <reference types="node" />
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error: a build script, without types
import { fetchReader } from '../scripts/fetch-step.mjs';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('the STEP reader the build downloads', () => {
  let server: Server;
  let dir: string;
  let base: string;
  /** What the server answers, first to last; the last one stays. */
  let answers: Array<[status: number, body: string]>;
  let asked: string[];
  const get = (expected = sha256('reader')) => fetchReader({ base, dir, files: { 'step.wasm.gz': expected }, pause: 1 });

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'voidable-reader-'));
    asked = [];
    answers = [[200, 'reader']];
    server = createServer((request, response) => {
      asked.push(request.url!);
      const [status, body] = answers.length > 1 ? answers.shift()! : answers[0]!;
      response.writeHead(status).end(body);
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/step-reader-1`;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true });
    await new Promise((resolve) => { server.close(resolve); });
  });

  it('is kept, and downloaded again only when the hash is another', async () => {
    await get();
    await get();
    expect(asked).toEqual(['/step-reader-1/step.wasm.gz']);
    writeFileSync(join(dir, 'step.wasm.gz'), 'an older one');
    await get();
    expect(asked).toHaveLength(2);
    expect(readFileSync(join(dir, 'step.wasm.gz'), 'utf8')).toBe('reader');
  });

  it('is refused with another hash, at once and without leaving anything', async () => {
    answers = [[200, 'something else']];
    await expect(get()).rejects.toThrow(`its SHA-256 is ${sha256('something else')}, not ${sha256('reader')}`);
    expect(asked).toHaveLength(1);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('is asked for again when the server fails, and not forever', async () => {
    answers = [[503, ''], [502, ''], [200, 'reader']];
    await get();
    expect(asked).toHaveLength(3);
    rmSync(join(dir, 'step.wasm.gz'));
    answers = [[503, '']];
    await expect(get()).rejects.toThrow(/could not be downloaded, after 5 tries: http.*the server answered 503/);
    expect(asked).toHaveLength(8);
  });
});
