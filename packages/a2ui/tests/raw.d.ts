declare module '*.css?raw' {
  const text: string;
  export default text;
}

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function realpathSync(path: string): string;
}
declare const process: { cwd(): string };
