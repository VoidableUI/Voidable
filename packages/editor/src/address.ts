// SPDX-License-Identifier: MIT
//
// Which addresses may be used for what. Everything that ends up in `href` or `src` passes through here.

/** The scheme a browser would read, in lower case, or `''`. */
export function schemeOf(url: string): string {
  const plain = url
    // Nobody decodes entities in an attribute that a script sets, but a text that hides its scheme so means no good.
    .replace(/&(?:#x0*([\da-f]{1,6})|#0*(\d{1,7})|(colon|tab|newline));?/gi, (all, hex: string, decimal: string, name: string) => {
      if (name) return name.toLowerCase() === 'colon' ? ':' : '';
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    // Browsers drop control characters and white space before they read the scheme; here go all that cannot be seen.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0020\u007f-\u00a0\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u2064\ufeff]/g, '');
  return /^([a-z][a-z0-9+.-]*):/i.exec(plain)?.[1]?.toLowerCase() ?? '';
}

/** Pictures made of dots, which cannot hold a script. SVG can. */
const isRaster = (url: string): boolean => /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp)[;,]/i.test(url);

/** Whether an address could run something. Such a one is shown to nobody, the application's function included. */
export function isDangerous(url: string): boolean {
  const scheme = schemeOf(url);
  return scheme === 'javascript' || scheme === 'vbscript' || (scheme === 'data' && !isRaster(url));
}

/** An address a click may open, or null: then the words are drawn as a link without a target. */
export function linkTarget(url: string): string | null {
  return ['', 'http', 'https', 'mailto', 'tel'].includes(schemeOf(url)) ? url : null;
}

/** An address a picture may be loaded from, or null. */
export function pictureTarget(url: string): string | null {
  return ['', 'http', 'https', 'blob'].includes(schemeOf(url)) || (schemeOf(url) === 'data' && isRaster(url)) ? url : null;
}

/** The address as the browser reads it, when it is one of the web. */
export function webAddress(url: string): URL | null {
  if (!['', 'http', 'https'].includes(schemeOf(url))) return null;
  try {
    const read = new URL(url, document.baseURI);
    return read.protocol === 'https:' || read.protocol === 'http:' ? read : null;
  } catch {
    return null;
  }
}
