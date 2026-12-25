export interface Scale {
  (v: number): number;
  invert(px: number): number;
  ticks: number[];
}

/** Linear or log10 mapping of [min, max] to [r0, r1], with ticks at powers of ten or at 1-2-5 steps. */
export function makeScale(min: number, max: number, r0: number, r1: number, log: boolean): Scale {
  const t = (v: number) => (log ? Math.log10(v) : v);
  const a = t(min);
  const b = t(max);
  const span = b - a || 1;
  const f = ((v: number) => r0 + ((t(v) - a) / span) * (r1 - r0)) as Scale;
  f.invert = (px) => {
    const u = a + ((px - r0) / (r1 - r0)) * span;
    return log ? Math.pow(10, u) : u;
  };
  f.ticks = log ? logTicks(min, max) : linearTicks(min, max);
  return f;
}

export function logTicks(min: number, max: number, maxTicks = 8): number[] {
  const lo = Math.ceil(Math.log10(min) - 1e-9);
  const hi = Math.floor(Math.log10(max) + 1e-9);
  if (!Number.isFinite(hi - lo)) return [];
  const step = Math.max(1, Math.ceil((hi - lo + 1) / maxTicks));
  const out: number[] = [];
  for (let e = lo; e <= hi; e += step) out.push(Math.pow(10, e));
  return out;
}

export function linearTicks(min: number, max: number, target = 5): number[] {
  const raw = (max - min) / target;
  if (!Number.isFinite(raw)) return [];
  if (!(raw > 0)) return [min];
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  // Counted, not `v += step`: at 1e16 a small step rounds away and the loop never ends.
  const first = Math.ceil(min / step);
  const count = Math.min(2 * target, Math.floor(max / step + 1e-9) - first) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}

/** Domain covering all finite values, padded; log domains are padded in decades. */
export function extent(values: number[], log: boolean, pad = 0.05): [number, number] {
  const v = values.filter((x) => Number.isFinite(x) && (!log || x > 0));
  if (v.length === 0) return log ? [1, 10] : [0, 1];
  let min = Math.min(...v);
  let max = Math.max(...v);
  if (log) {
    if (min === max) return [min / 10, max * 10];
    const r = Math.log10(max / min) * pad;
    return [min / Math.pow(10, r), max * Math.pow(10, r)];
  }
  if (min === max) return [min - 1, max + 1];
  const r = (max - min) * pad;
  return [min - r, max + r];
}

/** SVG path through the points, broken wherever a value is not finite or not drawable. */
export function linePath(points: readonly [number, number][]): string {
  let d = '';
  let pen = false;
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** Closed area between two curves sharing x. */
export function bandPath(points: readonly [number, number, number][]): string {
  const ok = points.filter(([x, a, b]) => [x, a, b].every(Number.isFinite));
  if (ok.length < 2) return '';
  const top = ok.map(([x, , hi]) => `${x.toFixed(1)},${hi.toFixed(1)}`);
  const bottom = ok.map(([x, lo]) => `${x.toFixed(1)},${lo.toFixed(1)}`).reverse();
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

/** n points spaced evenly in log10 between min and max. */
export function logSpace(min: number, max: number, n: number): number[] {
  const a = Math.log10(min);
  const b = Math.log10(max);
  return Array.from({ length: n }, (_, i) => Math.pow(10, a + ((b - a) * i) / (n - 1)));
}
