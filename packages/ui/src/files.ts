/**
 * What `<void-file-upload>`, `<void-dropzone>` and `<void-file-chip>` share about files: which of them a control
 * takes (one set of rules, so `accept`, `max-size` and `max-files` mean the same on both), and how a size is written.
 */

/** Why a file was not taken: `type` (not matched by `accept`), `size` (over `max-size`) or `count` (more files than the control takes). */
export type FileRejectReason = 'type' | 'size' | 'count';

export interface FileRules {
  /** As on a native file input: extensions, MIME types and wildcards, comma-separated. Empty takes everything. */
  accept: string;
  /** Largest file in bytes; 0 for no limit. */
  maxSize: number;
  /** How many files may still be taken; `Infinity` for no limit. */
  room: number;
}

/** Whether `accept` (the native attribute's syntax) lets `file` in. Types and extensions match in any case. */
export function acceptsFile(accept: string, file: File): boolean {
  const types = accept.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  if (!types.length) return true;
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return types.some(type => {
    if (type === '*' || type === '*/*') return true;
    if (type.startsWith('.')) return name.endsWith(type);
    if (type.endsWith('/*')) return mime.startsWith(type.slice(0, -1));
    return mime === type;
  });
}

/** Sorts `incoming` into the files the rules let in, in order, and the ones they refuse, each with the first reason that applies. */
export function sortFiles(incoming: File[], rules: FileRules): { accepted: File[]; rejected: { file: File; reason: FileRejectReason }[] } {
  const accepted: File[] = [];
  const rejected: { file: File; reason: FileRejectReason }[] = [];
  for (const file of incoming) {
    if (!acceptsFile(rules.accept, file)) rejected.push({ file, reason: 'type' });
    else if (rules.maxSize > 0 && file.size > rules.maxSize) rejected.push({ file, reason: 'size' });
    else if (accepted.length >= rules.room) rejected.push({ file, reason: 'count' });
    else accepted.push(file);
  }
  return { accepted, rejected };
}

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;

/** A size in the locale's words: `246 kB`, `1.4 MB` (steps of 1000, as the units say). */
export function formatBytes(bytes: number, locale: string): string {
  let value = Math.max(0, bytes);
  let step = 0;
  while (value >= 999.5 && step < UNITS.length - 1) {
    value /= 1000;
    step++;
  }
  const digits = step > 0 && value < 9.95 ? 1 : 0;
  try {
    return new Intl.NumberFormat(locale, { style: 'unit', unit: UNITS[step], unitDisplay: step ? 'short' : 'long', maximumFractionDigits: digits }).format(value);
  } catch {
    // An engine without unit formatting, or a `lang` that is no locale.
    return `${value.toFixed(digits)} ${['B', 'kB', 'MB', 'GB', 'TB'][step]}`;
  }
}

/** What a chip draws for a file: the family of its MIME type, else of its extension. */
export type FileKind = 'image' | 'audio' | 'video' | 'text' | 'pdf' | 'archive' | 'file';

const EXTENSIONS: [FileKind, RegExp][] = [
  ['image', /\.(png|jpe?g|gif|webp|avif|bmp|heic|heif|tiff?|svg)$/],
  ['audio', /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac)$/],
  ['video', /\.(mp4|m4v|mov|webm|mkv|avi)$/],
  ['pdf', /\.pdf$/],
  ['archive', /\.(zip|tar|t?gz|bz2|xz|7z|rar|zst)$/],
  ['text', /\.(txt|log|md|csv|json|ya?ml|xml|html?|css|[cm]?[jt]sx?|py|rb|go|rs|sh|sql|diff|patch)$/],
];

export function fileKind(type: string, name: string): FileKind {
  const mime = type.toLowerCase().split(';')[0]!.trim();
  const family = mime.split('/')[0];
  if (family === 'image' || family === 'audio' || family === 'video') return family;
  if (mime === 'application/pdf') return 'pdf';
  if (/(^|[/.+-])(zip|gzip|tar|bzip2?|xz|7z-compressed|rar|zstd|compressed)($|[-+.])/.test(mime)) return 'archive';
  if (family === 'text' || /[/+](json|xml|yaml|javascript)$/.test(mime)) return 'text';
  if (mime && mime !== 'application/octet-stream') return 'file';
  const lower = name.toLowerCase();
  return EXTENSIONS.find(([, re]) => re.test(lower))?.[0] ?? 'file';
}

/** An SVG document is never drawn as a thumbnail: it is shown as a file. */
export function isSvg(type: string, ...names: string[]): boolean {
  if (/^image\/svg/i.test(type.trim())) return true;
  return names.some(n => /^data:image\/svg/i.test(n) || /\.svgz?($|[?#])/i.test(n));
}
