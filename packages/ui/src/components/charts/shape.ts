/** SVG path for a polyline through points. */
export function linePath(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  return points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(' ');
}

/** SVG path for the filled area between a polyline and a baseline. */
export function areaPath(points: Array<[number, number]>, baseline: number): string {
  if (points.length === 0) return '';
  const top = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(' ');
  const first = points[0]![0].toFixed(2);
  const last = points[points.length - 1]![0].toFixed(2);
  return `${top} L ${last} ${baseline.toFixed(2)} L ${first} ${baseline.toFixed(2)} Z`;
}

/** The slope of the monotone cubic curve (Fritsch–Carlson) at each of `points`, three or more. */
function slopes(points: Array<[number, number]>): number[] {
  const n = points.length;
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1]![0] - points[i]![0];
    const dy = points[i + 1]![1] - points[i]![1];
    m.push(dx === 0 ? 0 : dy / dx);
  }

  const t: number[] = new Array(n);
  t[0] = m[0]!;
  t[n - 1] = m[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1]! * m[i]! <= 0) t[i] = 0;
    else t[i] = (m[i - 1]! + m[i]!) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i]! / m[i]!;
    const b = t[i + 1]! / m[i]!;
    const h = a * a + b * b;
    if (h > 9) {
      const tau = 3 / Math.sqrt(h);
      t[i] = tau * a * m[i]!;
      t[i + 1] = tau * b * m[i]!;
    }
  }
  return t;
}

/** SVG path through points using monotone cubic interpolation (Fritsch–Carlson).
    Preserves monotonicity — the curve won't overshoot above local maxima or
    below local minima between data points. Output is a series of cubic Beziers. */
export function smoothLinePath(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]![0].toFixed(2)} ${points[0]![1].toFixed(2)}`;
  if (points.length === 2) return linePath(points);

  const n = points.length;
  const t = slopes(points);
  const parts: string[] = [`M ${points[0]![0].toFixed(2)} ${points[0]![1].toFixed(2)}`];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const dx = (x1 - x0) / 3;
    const cp1x = x0 + dx;
    const cp1y = y0 + t[i]! * dx;
    const cp2x = x1 - dx;
    const cp2y = y1 - t[i + 1]! * dx;
    parts.push(`C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`);
  }
  return parts.join(' ');
}

/** The curve {@link smoothLinePath} draws through `points`, as straight pieces about `size` pixels wide. */
export function smoothLinePoints(points: Array<[number, number]>, size = 6): Array<[number, number]> {
  if (points.length < 3) return points;
  const t = slopes(points);
  return points.flatMap(([x0, y0], i): Array<[number, number]> => {
    const end = points[i + 1];
    if (!end) return [[x0, y0]];
    const width = end[0] - x0;
    const count = Math.max(2, Math.min(24, Math.ceil(width / size)));
    return Array.from({ length: count }, (_, k) => {
      const s = k / count;
      const r = 1 - s;
      const c0 = y0 + (t[i]! * width) / 3;
      const c1 = end[1] - (t[i + 1]! * width) / 3;
      return [x0 + width * s, r * r * r * y0 + 3 * r * r * s * c0 + 3 * r * s * s * c1 + s * s * s * end[1]];
    });
  });
}

/** SVG path for a smooth-curve area between a monotone cubic line and a baseline. */
export function smoothAreaPath(points: Array<[number, number]>, baseline: number): string {
  if (points.length === 0) return '';
  const top = smoothLinePath(points);
  const first = points[0]![0].toFixed(2);
  const last = points[points.length - 1]![0].toFixed(2);
  return `${top} L ${last} ${baseline.toFixed(2)} L ${first} ${baseline.toFixed(2)} Z`;
}

/** SVG path for a circular arc segment (donut/pie wedge). */
export function arcPath(
  cx: number,
  cy: number,
  outerR: number,
  startAngle: number,
  endAngle: number,
  innerR = 0,
): string {
  const rd = (n: number) => String(Number(n.toFixed(2)));
  // A full turn: an arc whose endpoints coincide draws nothing, and stopping
  // just short leaves a hairline seam (and, in an outlined ring, a radial
  // edge). Draw closed circles instead, two half arcs each; the inner one runs
  // the other way, so the nonzero fill leaves the hole empty.
  if (Math.abs(endAngle - startAngle) >= 2 * Math.PI - 1e-9) {
    const circle = (r: number, sweep: 0 | 1) => {
      const R = rd(r);
      const top = (cy - r).toFixed(2);
      const bottom = (cy + r).toFixed(2);
      return `M ${cx.toFixed(2)} ${top} A ${R} ${R} 0 1 ${sweep} ${cx.toFixed(2)} ${bottom} A ${R} ${R} 0 1 ${sweep} ${cx.toFixed(2)} ${top} Z`;
    };
    return innerR > 0 ? `${circle(outerR, 1)} ${circle(innerR, 0)}` : circle(outerR, 1);
  }
  const oR = rd(outerR);
  const x0 = cx + outerR * Math.cos(startAngle);
  const y0 = cy + outerR * Math.sin(startAngle);
  const x1 = cx + outerR * Math.cos(endAngle);
  const y1 = cy + outerR * Math.sin(endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  if (innerR <= 0) {
    return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${oR} ${oR} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
  }

  const ix0 = cx + innerR * Math.cos(endAngle);
  const iy0 = cy + innerR * Math.sin(endAngle);
  const ix1 = cx + innerR * Math.cos(startAngle);
  const iy1 = cy + innerR * Math.sin(startAngle);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${oR} ${oR} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} L ${ix0.toFixed(2)} ${iy0.toFixed(2)} A ${rd(innerR)} ${rd(innerR)} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)} Z`;
}

/**
 * SVG path for a bar from the zero line at `zero` to `end`, `thick` wide from `side` on. It stands flat on the zero
 * line and only its far end is rounded; a bar too short for the radius gets a smaller one, so it never looks like a dot.
 */
export function barPath(zero: number, end: number, side: number, thick: number, radius: number, horizontal: boolean): string {
  const length = Math.abs(end - zero);
  const r = Math.min(radius, thick / 2, length / 2);
  const turn = end - Math.sign(end - zero) * r;
  const far = side + thick;
  // Zero has a place but no bar: a border would draw one.
  if (length === 0) return horizontal ? `M ${zero} ${side}` : `M ${side} ${zero}`;
  if (horizontal) {
    return r > 0
      ? `M ${zero} ${side} H ${turn} Q ${end} ${side} ${end} ${side + r} V ${far - r} Q ${end} ${far} ${turn} ${far} H ${zero} Z`
      : `M ${zero} ${side} H ${end} V ${far} H ${zero} Z`;
  }
  return r > 0
    ? `M ${side} ${zero} V ${turn} Q ${side} ${end} ${side + r} ${end} H ${far - r} Q ${far} ${end} ${far} ${turn} V ${zero} Z`
    : `M ${side} ${zero} V ${end} H ${far} V ${zero} Z`;
}

/**
 * How many of a ring's strokes each value gets: its share, at least one for every value above zero, and together
 * exactly `count` (more only where there are more values than strokes). All zero without a value above zero.
 */
export function shareStrokes(values: readonly number[], count: number): number[] {
  const parts = values.map((v) => (v > 0 ? v : 0));
  const total = parts.reduce((sum, v) => sum + v, 0);
  if (!(total > 0)) return parts.map(() => 0);
  const all = Math.max(count, parts.filter((v) => v > 0).length);
  const exact = parts.map((v) => (v / total) * all);
  const strokes = exact.map((v) => (v > 0 ? Math.max(1, Math.floor(v)) : 0));
  for (let left = all - strokes.reduce((sum, n) => sum + n, 0); left !== 0; left -= Math.sign(left)) {
    // To the one furthest below its share, or from the one furthest above it.
    let pick = -1;
    strokes.forEach((n, i) => {
      if (n === 0 || (left < 0 && n === 1)) return;
      if (pick < 0 || (exact[i]! - n - (exact[pick]! - strokes[pick]!)) * left > 0) pick = i;
    });
    strokes[pick]! += Math.sign(left);
  }
  return strokes;
}

/** SVG path for the strokes `from` to `to` of a ring of `count` strokes, the first one just past the top. */
export function strokesPath(c: number, outerR: number, innerR: number, from: number, to: number, count: number): string {
  let d = '';
  for (let i = from; i < to; i++) {
    const angle = ((i + 0.5) / count) * 2 * Math.PI;
    const at = (r: number) => `${(c + r * Math.sin(angle)).toFixed(2)} ${(c - r * Math.cos(angle)).toFixed(2)}`;
    d += `M${at(innerR)}L${at(outerR)}`;
  }
  return d;
}
