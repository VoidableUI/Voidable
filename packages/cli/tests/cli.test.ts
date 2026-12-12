import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultCacheDir,
  ensureBinary,
  parseChecksums,
  resolvePackageVersion,
  resolveTarget,
  runCli,
} from '../src/index.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-cli-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('resolveTarget', () => {
  it('maps all six supported release targets', () => {
    expect(resolveTarget('linux', 'x64')).toEqual({
      os: 'linux',
      arch: 'amd64',
      archiveName: 'voidable_linux_amd64.tar.gz',
      executableName: 'voidable',
    });
    expect(resolveTarget('linux', 'arm64')).toEqual({
      os: 'linux',
      arch: 'arm64',
      archiveName: 'voidable_linux_arm64.tar.gz',
      executableName: 'voidable',
    });
    expect(resolveTarget('darwin', 'x64')).toEqual({
      os: 'darwin',
      arch: 'amd64',
      archiveName: 'voidable_darwin_amd64.tar.gz',
      executableName: 'voidable',
    });
    expect(resolveTarget('darwin', 'arm64')).toEqual({
      os: 'darwin',
      arch: 'arm64',
      archiveName: 'voidable_darwin_arm64.tar.gz',
      executableName: 'voidable',
    });
    expect(resolveTarget('win32', 'x64')).toEqual({
      os: 'windows',
      arch: 'amd64',
      archiveName: 'voidable_windows_amd64.zip',
      executableName: 'voidable.exe',
    });
    expect(resolveTarget('win32', 'arm64')).toEqual({
      os: 'windows',
      arch: 'arm64',
      archiveName: 'voidable_windows_arm64.zip',
      executableName: 'voidable.exe',
    });
  });

  it('throws on unsupported platform or architecture', () => {
    expect(() => resolveTarget('freebsd', 'x64')).toThrow(/Unsupported platform freebsd\/x64/);
    expect(() => resolveTarget('linux', 'ia32')).toThrow(/Unsupported platform linux\/ia32/);
  });
});

describe('parseChecksums', () => {
  it('parses valid checksums lines', () => {
    const a = 'a'.repeat(64);
    const b = 'B'.repeat(64);
    const map = parseChecksums(`${a}  voidable_linux_amd64.tar.gz\n${b} *voidable_windows_amd64.zip\n`);
    expect(map.get('voidable_linux_amd64.tar.gz')).toBe(a);
    expect(map.get('voidable_windows_amd64.zip')).toBe('b'.repeat(64));
  });

  it('rejects malformed or duplicate entries', () => {
    expect(() => parseChecksums('not-a-checksum  foo.tar.gz\n')).toThrow(/Malformed/);
    const a = '0'.repeat(64);
    expect(() => parseChecksums(`${a}  a.tar.gz\n${a}  a.tar.gz\n`)).toThrow(/Duplicate/);
  });
});

describe('defaultCacheDir', () => {
  it('honors VOIDABLE_CACHE_DIR, XDG_CACHE_HOME, LOCALAPPDATA, and home fallbacks', () => {
    expect(defaultCacheDir({ VOIDABLE_CACHE_DIR: '/custom/cache' }, 'linux', '/home/u')).toBe('/custom/cache');
    expect(defaultCacheDir({ XDG_CACHE_HOME: '/xdg' }, 'linux', '/home/u')).toBe(join('/xdg', 'voidable'));
    expect(defaultCacheDir({}, 'linux', '/home/u')).toBe(join('/home/u', '.cache', 'voidable'));
    expect(defaultCacheDir({ LOCALAPPDATA: 'C:\\Local' }, 'win32', 'C:\\Users\\u')).toBe(join('C:\\Local', 'voidable'));
    expect(defaultCacheDir({}, 'win32', '/home/u')).toBe(join('/home/u', 'AppData', 'Local', 'voidable'));
  });
});

describe('ensureBinary and runCli', () => {
  it('honors VOIDABLE_BIN immediately without network', async () => {
    const fetchSpy = vi.fn();
    const bin = await ensureBinary({
      env: { VOIDABLE_BIN: '/opt/bin/voidable' },
      fetch: fetchSpy as unknown as typeof fetch,
    });
    expect(bin).toBe('/opt/bin/voidable');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects placeholder 0.0.0 and invalid versions', async () => {
    expect(resolvePackageVersion()).toBe('0.0.0');
    await expect(
      ensureBinary({ version: '0.0.0', env: {}, platform: 'linux', arch: 'x64' }),
    ).rejects.toThrow(/placeholder version 0\.0\.0/);
    await expect(
      ensureBinary({ version: 'not-semver', env: {}, platform: 'linux', arch: 'x64' }),
    ).rejects.toThrow(/Invalid Voidable version/);
  });

  it('downloads, verifies SHA-256, extracts, caches, and executes the binary', async () => {
    const work = makeTempDir();
    const cacheDir = join(work, 'cache');
    const outFile = join(work, 'argv.txt');
    const stageDir = join(work, 'stage');
    const archiveInner = 'voidable_0.19.0_linux_amd64';
    mkdirSync(join(stageDir, archiveInner), { recursive: true });

    const scriptPath = join(stageDir, archiveInner, 'voidable');
    writeFileSync(
      scriptPath,
      `#!/bin/sh\necho "$*" > "${outFile}"\n[ "$1" = "fail" ] && exit 3\nexit 0\n`,
      { mode: 0o755 },
    );

    const tgzPath = join(work, 'voidable_linux_amd64.tar.gz');
    execFileSync('tar', ['-czf', tgzPath, '-C', stageDir, archiveInner]);
    const tgzBytes = readFileSync(tgzPath);
    const sha = createHash('sha256').update(tgzBytes).digest('hex');
    const checksums = `${sha}  voidable_linux_amd64.tar.gz\n`;

    const fetchedUrls: string[] = [];
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.endsWith('/checksums.txt')) {
        return new Response(checksums, { status: 200 });
      }
      if (url.endsWith('/voidable_linux_amd64.tar.gz')) {
        return new Response(tgzBytes, { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });

    const opts = {
      version: '0.19.0',
      cacheDir,
      baseUrl: 'https://example.test/releases/download',
      platform: 'linux' as const,
      arch: 'x64',
      env: {},
      fetch: mockFetch as unknown as typeof fetch,
    };

    const resolved = await ensureBinary(opts);
    expect(resolved).toBe(join(cacheDir, 'v0.19.0', 'linux_amd64', 'voidable'));
    expect(existsSync(resolved)).toBe(true);
    expect(statSync(resolved).mode & 0o111).not.toBe(0);
    expect(fetchedUrls).toEqual([
      'https://example.test/releases/download/v0.19.0/checksums.txt',
      'https://example.test/releases/download/v0.19.0/voidable_linux_amd64.tar.gz',
    ]);

    // Second call uses cached binary without fetching.
    const secondFetch = vi.fn();
    const cached = await ensureBinary({ ...opts, fetch: secondFetch as unknown as typeof fetch });
    expect(cached).toBe(resolved);
    expect(secondFetch).not.toHaveBeenCalled();

    // Execute via runCli and verify forwarded arguments and exit codes.
    const okCode = await runCli(['ref', 'void-button'], { ...opts, fetch: secondFetch as unknown as typeof fetch });
    expect(okCode).toBe(0);
    expect(readFileSync(outFile, 'utf8').trim()).toBe('ref void-button');

    const failCode = await runCli(['fail'], { ...opts, fetch: secondFetch as unknown as typeof fetch });
    expect(failCode).toBe(3);
  });

  it('rejects SHA-256 mismatches before extracting or caching anything', async () => {
    const work = makeTempDir();
    const cacheDir = join(work, 'cache');
    const badSha = 'f'.repeat(64);
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/checksums.txt')) {
        return new Response(`${badSha}  voidable_linux_amd64.tar.gz\n`, { status: 200 });
      }
      return new Response(Buffer.from('corrupted'), { status: 200 });
    });

    await expect(
      ensureBinary({
        version: '0.19.0',
        cacheDir,
        platform: 'linux',
        arch: 'x64',
        env: {},
        fetch: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/SHA-256 mismatch/);

    expect(existsSync(join(cacheDir, 'v0.19.0', 'linux_amd64', 'voidable'))).toBe(false);
  });
});
