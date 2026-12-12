import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export type VoidableOs = 'linux' | 'darwin' | 'windows';
export type VoidableArch = 'amd64' | 'arm64';

export interface TargetInfo {
  os: VoidableOs;
  arch: VoidableArch;
  archiveName: string;
  executableName: string;
}

export interface EnsureBinaryOptions {
  version?: string;
  cacheDir?: string;
  baseUrl?: string;
  platform?: NodeJS.Platform;
  arch?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof globalThis.fetch;
}

const DEFAULT_BASE_URL = 'https://github.com/VoidableUI/Voidable/releases/download';
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Map Node `process.platform` and `process.arch` to Voidable release archive metadata. */
export function resolveTarget(
  platform: string = process.platform,
  arch: string = process.arch,
): TargetInfo {
  const osMap: Record<string, VoidableOs> = {
    linux: 'linux',
    darwin: 'darwin',
    win32: 'windows',
  };
  const archMap: Record<string, VoidableArch> = {
    x64: 'amd64',
    arm64: 'arm64',
  };

  const os = osMap[platform];
  const mappedArch = archMap[arch];
  if (!os || !mappedArch) {
    throw new Error(
      `Unsupported platform ${platform}/${arch}. Supported targets: linux/amd64, linux/arm64, darwin/amd64, darwin/arm64, windows/amd64, windows/arm64.`,
    );
  }

  return {
    os,
    arch: mappedArch,
    archiveName: `voidable_${os}_${mappedArch}.${os === 'windows' ? 'zip' : 'tar.gz'}`,
    executableName: os === 'windows' ? 'voidable.exe' : 'voidable',
  };
}

/** Parse a `sha256sum`-format `checksums.txt` into a filename -> sha256 map. */
export function parseChecksums(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    const match = /^([0-9a-fA-F]{64}) [ *](\S+)$/.exec(line);
    if (!match) {
      throw new Error(`Malformed checksums.txt line: ${line}`);
    }
    const name = match[2];
    if (out.has(name)) {
      throw new Error(`Duplicate checksum entry for ${name}`);
    }
    out.set(name, match[1].toLowerCase());
  }
  return out;
}

/** Resolve the directory used to cache downloaded `voidable` binaries. */
export function defaultCacheDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: string = process.platform,
  home: string = homedir(),
): string {
  const explicit = env.VOIDABLE_CACHE_DIR?.trim();
  if (explicit) return explicit;
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA?.trim() || join(home, 'AppData', 'Local');
    return join(base, 'voidable');
  }
  const base = env.XDG_CACHE_HOME?.trim() || join(home, '.cache');
  return join(base, 'voidable');
}

/** Read the installed `@voidable/cli` package version from `package.json`. */
export function resolvePackageVersion(): string {
  const pkgPath = fileURLToPath(new URL('../package.json', import.meta.url));
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

function isExecutable(filePath: string, os: VoidableOs): boolean {
  if (!existsSync(filePath)) return false;
  try {
    accessSync(filePath, os === 'windows' ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findExecutable(rootDir: string, version: string, target: TargetInfo): string | undefined {
  const expected = join(rootDir, `voidable_${version}_${target.os}_${target.arch}`, target.executableName);
  if (existsSync(expected)) return expected;

  const direct = join(rootDir, target.executableName);
  if (existsSync(direct)) return direct;

  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = join(rootDir, entry.name, target.executableName);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function fetchText(fetchFn: typeof globalThis.fetch, url: string): Promise<string> {
  const res = await fetchFn(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  return res.text();
}

async function fetchBytes(fetchFn: typeof globalThis.fetch, url: string): Promise<Buffer> {
  const res = await fetchFn(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Ensure the matching `voidable` binary is available locally, downloading and
 * SHA-256 verifying it from GitHub Releases if not already cached.
 */
export async function ensureBinary(options: EnsureBinaryOptions = {}): Promise<string> {
  const env = options.env ?? process.env;
  const overrideBin = env.VOIDABLE_BIN?.trim();
  if (overrideBin) return overrideBin;

  const target = resolveTarget(options.platform, options.arch);
  const version = (options.version ?? env.VOIDABLE_VERSION?.trim() ?? resolvePackageVersion()).replace(/^v/, '');
  if (!SEMVER_RE.test(version)) {
    throw new Error(`Invalid Voidable version "${version}". Set VOIDABLE_VERSION or VOIDABLE_BIN.`);
  }
  if (version === '0.0.0') {
    throw new Error(
      'Cannot resolve release binary for placeholder version 0.0.0. Install a published release or set VOIDABLE_BIN / VOIDABLE_VERSION.',
    );
  }

  const cacheRoot = options.cacheDir ?? defaultCacheDir(env, options.platform);
  const targetDir = join(cacheRoot, `v${version}`, `${target.os}_${target.arch}`);
  const destExe = join(targetDir, target.executableName);
  if (isExecutable(destExe, target.os)) {
    return destExe;
  }

  const baseUrl = (options.baseUrl ?? env.VOIDABLE_RELEASE_BASE_URL?.trim() ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const fetchFn = options.fetch ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new Error('Global fetch is unavailable. Node 20+ is required.');
  }

  const releaseBase = `${baseUrl}/v${version}`;
  const checksumsText = await fetchText(fetchFn, `${releaseBase}/checksums.txt`);
  const checksums = parseChecksums(checksumsText);
  const expectedSha = checksums.get(target.archiveName);
  if (!expectedSha) {
    throw new Error(`checksums.txt for v${version} has no entry for ${target.archiveName}`);
  }

  const archiveBytes = await fetchBytes(fetchFn, `${releaseBase}/${target.archiveName}`);
  const actualSha = createHash('sha256').update(archiveBytes).digest('hex');
  if (actualSha !== expectedSha) {
    throw new Error(
      `SHA-256 mismatch for ${target.archiveName} (expected ${expectedSha}, got ${actualSha})`,
    );
  }

  mkdirSync(targetDir, { recursive: true });
  const stageDir = mkdtempSync(join(targetDir, '.unpack-'));
  try {
    const archivePath = join(stageDir, target.archiveName);
    const unpackDir = join(stageDir, 'out');
    mkdirSync(unpackDir, { recursive: true });
    writeFileSync(archivePath, archiveBytes);

    const tarArgs =
      target.os === 'windows' ? ['-xf', archivePath, '-C', unpackDir] : ['-xzf', archivePath, '-C', unpackDir];
    execFileSync('tar', tarArgs, { stdio: ['ignore', 'ignore', 'pipe'] });

    const extractedExe = findExecutable(unpackDir, version, target);
    if (!extractedExe) {
      throw new Error(`Archive ${target.archiveName} did not contain ${target.executableName}`);
    }
    if (target.os !== 'windows') {
      chmodSync(extractedExe, 0o755);
    }

    const stagedExe = join(targetDir, `.${target.executableName}.${process.pid}.${Date.now()}.tmp`);
    renameSync(extractedExe, stagedExe);
    try {
      renameSync(stagedExe, destExe);
    } catch (err) {
      if (!isExecutable(destExe, target.os)) {
        rmSync(stagedExe, { force: true });
        throw err;
      }
      rmSync(stagedExe, { force: true });
    }
    return destExe;
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

/** Resolve the `voidable` binary and run it with forwarded arguments and stdio. */
export async function runCli(
  argv: string[] = process.argv.slice(2),
  options: EnsureBinaryOptions = {},
): Promise<number> {
  const binPath = await ensureBinary(options);
  return new Promise<number>((resolve, reject) => {
    const child = spawn(binPath, argv, {
      stdio: 'inherit',
      env: options.env ?? process.env,
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (typeof code === 'number') resolve(code);
      else if (signal) resolve(128);
      else resolve(1);
    });
  });
}
