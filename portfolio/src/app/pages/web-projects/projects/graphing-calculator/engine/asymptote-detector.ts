import { insideDomain, type CurveDomain } from './domain';
import type { ExpressionNode } from './parser';

export interface Asymptote {
  type: 'vertical' | 'horizontal' | 'oblique';
  equation: string;
  value: number;
  intercept?: number;
}

const CACHE_LIMIT = 32;

interface CacheEntry {
  /** The (padded, wider-than-requested) range asymptotes were actually detected over. */
  padXMin: number;
  padXMax: number;
  /** The width of the request that produced this entry (xMax - xMin at compute time). */
  reqRange: number;
  all: Asymptote[];
}

// One entry per function identity (not per viewport range): detection runs over a
// padded window around the first requested range, and a pan/zoom that stays inside
// that padding reuses it — filtered back down to the currently-visible bounds —
// instead of re-running vertical/horizontal/oblique detection every frame.
const cache = new Map<string, CacheEntry>();
/** Padded window is (1 + 2*PAD_FACTOR) times the requested range, centered on it. */
const PAD_FACTOR = 1.5;
const PAD_MULTIPLIER = 1 + 2 * PAD_FACTOR;
/** A cache entry is only reused while the requested range hasn't shrunk (zoomed in)
 *  past this fraction of the range it was computed for — otherwise the padded sweep's
 *  fixed sample count is too coarse over the now much-narrower visible range and a
 *  close/tight asymptote could fall between samples and be missed entirely. */
const MIN_REUSE_RANGE_RATIO = 1 / 3;
/** Vertical detection's sample count at the (unpadded) baseline range. */
const BASE_VERTICAL_STEPS = 2000;
/** Bisection stops at adjacent doubles; log2(MAX_VALUE / MIN_VALUE) ~ 2098 halvings reach them
 *  anywhere, subnormals included, so a pole at 0 converges to ~0 and is labelled x = 0. */
const MAX_BISECT = 2100;

function filterToRange(all: Asymptote[], xMin: number, xMax: number): Asymptote[] {
  const filtered = all.filter((a) => a.type !== 'vertical' || (a.value > xMin && a.value < xMax));
  // Preserve reference equality when nothing was actually filtered out, so a
  // repeated call with the same (still-in-padding) viewport returns the same
  // array instance — callers that memoize on it (e.g. a redraw effect) don't
  // see a spurious "change".
  return filtered.length === all.length ? all : filtered;
}

// Object/function identity, not content, is the cache key component for the
// AST (or the plain function when no AST is given) — two structurally equal
// ASTs from different parses must not collide, and re-parses must not
// accidentally hit a stale entry.
let nextIdentityId = 0;
const identityIds = new WeakMap<object, number>();
function identityKey(obj: object): number {
  let id = identityIds.get(obj);
  if (id === undefined) {
    id = nextIdentityId++;
    identityIds.set(obj, id);
  }
  return id;
}

export function detectAsymptotes(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  ast?: ExpressionNode,
  // Anything that changes fn for the same ast (e.g. the angle unit): part of the cache key.
  variant = '',
  domain?: CurveDomain | null,
): Asymptote[] {
  const range = xMax - xMin;
  const all = detectCached(fn, xMin, xMax, ast, variant);
  if (!domain || domain.variable !== 'x') return all;
  const tol = range * 1e-6;
  const edgePole = (v: number, edge: number | null, inward: number) =>
    edge !== null && Math.abs(v - edge) <= tol && divergesAt(fn, edge, inward * range);
  return all.filter(
    (a) =>
      a.type !== 'vertical' ||
      insideDomain(a.value, domain, tol) ||
      edgePole(a.value, domain.lo, 1) ||
      edgePole(a.value, domain.hi, -1),
  );
}

/** |f| keeps growing toward `edge` (a pole or a log) instead of settling to a finite steep value. */
function divergesAt(fn: (x: number) => number, edge: number, span: number): boolean {
  const [a, b, c] = [1e-3, 1e-6, 1e-9].map((k) => Math.abs(fn(edge + span * k)));
  if (![a, b, c].every(Number.isFinite)) return false;
  return c > b && b > a && c - b >= 0.9 * (b - a);
}

function detectCached(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  ast: ExpressionNode | undefined,
  variant: string,
): Asymptote[] {
  const id = `${identityKey(ast ?? fn)}|${variant}`;
  const range = xMax - xMin;
  const cached = cache.get(id);
  if (
    cached &&
    xMin >= cached.padXMin &&
    xMax <= cached.padXMax &&
    range >= cached.reqRange * MIN_REUSE_RANGE_RATIO
  ) {
    // Refresh recency for the simple LRU eviction below.
    cache.delete(id);
    cache.set(id, cached);
    return filterToRange(cached.all, xMin, xMax);
  }

  const pad = range * PAD_FACTOR;
  const padXMin = xMin - pad;
  const padXMax = xMax + pad;

  const asymptotes: Asymptote[] = [];

  // The padded sweep covers PAD_MULTIPLIER times the requested range, so its sample
  // count is scaled up by the same factor — otherwise per-sample density over the
  // actually-visible range would be PAD_MULTIPLIER times coarser than before padding
  // was introduced, and a close/tight vertical asymptote could be missed.
  detectVertical(
    fn,
    padXMin,
    padXMax,
    asymptotes,
    Math.round(BASE_VERTICAL_STEPS * PAD_MULTIPLIER),
  );

  detectHorizontal(fn, padXMin, padXMax, asymptotes);
  detectOblique(fn, padXMin, padXMax, asymptotes);

  cache.set(id, { padXMin, padXMax, reqRange: range, all: asymptotes });
  if (cache.size > CACHE_LIMIT) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }

  return filterToRange(asymptotes, xMin, xMax);
}

function detectVertical(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  result: Asymptote[],
  steps: number = BASE_VERTICAL_STEPS,
): void {
  const dx = (xMax - xMin) / steps;
  const ys = Array.from({ length: steps + 1 }, (_, i) => safeEval(fn, xMin + i * dx));
  const mags = ys.filter((y): y is number => y !== null && y !== 0).map(Math.abs);
  mags.sort((a, b) => a - b);
  // A pole stands far above the curve's typical size; 100 alone misses tan(x)/1000.
  const jump = Math.min(100, 100 * (mags[mags.length >> 1] ?? 1));

  for (let i = 1; i <= steps; i++) {
    const prevY = ys[i - 1];
    const y = ys[i];
    const crosses =
      (prevY === null) !== (y === null) ||
      (prevY !== null &&
        y !== null &&
        Math.sign(prevY) !== Math.sign(y) &&
        Math.sign(prevY) !== 0 &&
        Math.sign(y) !== 0 &&
        (Math.abs(prevY) > jump || Math.abs(y) > jump));
    if (crosses) {
      // The bracket must be the sampled nodes: x - dx can round off a node sitting on the pole.
      const vx = binarySearchAsymptote(fn, xMin + (i - 1) * dx, xMin + i * dx, dx);
      // One sample step is the resolution: a pole found again from its other side is the same pole.
      if (
        vx !== null &&
        vx > xMin &&
        vx < xMax &&
        !result.some((a) => Math.abs(a.value - vx) < dx)
      ) {
        result.push({ type: 'vertical', equation: `x = ${fmtVal(vx)}`, value: vx });
      }
    }
  }
}

/**
 * Bisects [left, right] down to adjacent doubles: onto the edge of the domain when exactly one
 * end is undefined (either end), otherwise onto the sign change.
 */
function binarySearchAsymptote(
  fn: (x: number) => number,
  left: number,
  right: number,
  dx: number,
): number | null {
  const yLeft = safeEval(fn, left);
  const edge = (yLeft === null) !== (safeEval(fn, right) === null);
  for (let i = 0; i < MAX_BISECT; i++) {
    const mid = (left + right) / 2;
    if (mid === left || mid === right) break;
    const yMid = safeEval(fn, mid);
    if (!edge && yMid === null) {
      left = right = mid; // landed on the pole itself
      break;
    }
    const likeLeft = edge
      ? (yMid === null) === (yLeft === null)
      : Math.sign(yMid as number) === Math.sign(yLeft as number);
    if (likeLeft) left = mid;
    else right = mid;
  }
  if (edge && isOverflowEdge(fn, left, right, dx)) return null;
  const vx = (left + right) / 2;
  return isGenuineVerticalAsymptote(fn, vx, dx) ? vx : null;
}

/**
 * Adjacent doubles `left`/`right` straddle a finite value climbing past Number.MAX_VALUE into a
 * stretch of ±Infinity (e^x at 709.78): double overflow, not a pole. A pole's own overflow is
 * only ULPs wide (1/x^2 at 0), and a jump onto ±Infinity (e^(1/x) at 0) starts from a small value.
 */
function isOverflowEdge(
  fn: (x: number) => number,
  left: number,
  right: number,
  dx: number,
): boolean {
  const yl = rawEval(fn, left);
  const finiteLeft = Number.isFinite(yl);
  const inside = finiteLeft ? yl : rawEval(fn, right);
  const outside = finiteLeft ? right : left;
  const beyond = outside + (finiteLeft ? 1 : -1) * 1e-3 * dx;
  return (
    Math.abs(inside) > 1e300 &&
    Math.abs(rawEval(fn, outside)) === Infinity &&
    Math.abs(rawEval(fn, beyond)) === Infinity
  );
}

/**
 * Distinguishes a real vertical asymptote from a removable hole (e.g.
 * (x^2-1)/(x-1) at x=1, where `binarySearchAsymptote`'s bisection converges
 * exactly onto the 0/0 point and a single-point NaN/spike would otherwise be
 * mistaken for divergence). Samples both sides at several shrinking scales
 * and requires |f| to actually grow — not just be undefined or noisy at the
 * exact candidate point — as x approaches it.
 * The scales start at the sample step `dx` (no other pole is that close, e.g. tan at x = 1e9)
 * and the smallest stays ~100 ULPs away from vx, so x + offset never rounds back to vx.
 */
function isGenuineVerticalAsymptote(fn: (x: number) => number, vx: number, dx: number): boolean {
  const base = Math.max(dx, Math.abs(vx) * Number.EPSILON * 1e5);
  const offsets = [base, base / 10, base / 100, base / 1000];

  for (const dir of [-1, 1] as const) {
    const vals: number[] = [];
    for (const off of offsets) {
      const y = rawEval(fn, vx + dir * off);
      if (!Number.isNaN(y)) vals.push(Math.abs(y));
    }
    if (vals.length < 3) continue;
    if (vals[vals.length - 1] === Infinity) return true;

    let monotonic = true;
    for (let i = 1; i < vals.length; i++) {
      if (vals[i] < vals[i - 1] * 0.9) {
        monotonic = false;
        break;
      }
    }
    const growthRatio = vals[vals.length - 1] / Math.max(vals[0], 1e-300);
    if (monotonic && growthRatio > 1.5) return true;
  }
  return false;
}

interface ScaleSample {
  avg: number;
  values: number[];
}

/**
 * Analyzes one tail (x -> +Infinity when `dir` is 1, x -> -Infinity when -1)
 * across several widening scales and returns the limit `f` converges to,
 * or null when it doesn't converge to a horizontal asymptote. The tails are
 * analyzed separately (rather than pooling +x/-x samples into one average)
 * because pooling can average an unbounded odd-ish function like x+1/x down
 * to ~0 and look like a false "y = 0" horizontal.
 */
function analyzeHorizontalTail(
  fn: (x: number) => number,
  baseScale: number,
  scaleMultipliers: number[],
  samplesPerScale: number,
  dir: 1 | -1,
): number | null {
  const scaleSamples: ScaleSample[] = [];
  let directionChanges = 0;
  let signChanges = 0;
  let total = 0;

  for (const mult of scaleMultipliers) {
    const scale = baseScale * mult;
    const values: number[] = [];
    let prevY: number | null = null;
    let prevDirection = 0;

    for (let i = 0; i < samplesPerScale; i++) {
      const x = dir * scale * (0.05 + 0.9 * (i / (samplesPerScale - 1)));
      const y = safeEval(fn, x);
      if (y === null) continue;

      values.push(y);
      total++;

      if (prevY !== null) {
        if ((prevY > 0 && y < 0) || (prevY < 0 && y > 0)) signChanges++;
        const direction = y > prevY ? 1 : y < prevY ? -1 : 0;
        if (direction !== 0 && prevDirection !== 0 && direction !== prevDirection) {
          directionChanges++;
        }
        prevDirection = direction;
      }
      prevY = y;
    }

    if (values.length > 0) {
      scaleSamples.push({ avg: values.reduce((a, b) => a + b, 0) / values.length, values });
    }
  }

  if (total < 10 || scaleSamples.length < 3) return null;

  const directionChangeRatio = directionChanges / total;
  const signChangeRatio = signChanges / total;
  if (directionChangeRatio > 0.1 || signChangeRatio > 0.1) return null;

  const allValues = scaleSamples.flatMap((s) => s.values);
  const maxVal = Math.max(...allValues);
  const minVal = Math.min(...allValues);
  const valueRange = maxVal - minVal;

  if (valueRange > 0.5 && valueRange < 2.5) {
    const allBounded = allValues.every((v) => Math.abs(v) <= 1.5);
    if (allBounded && signChanges > 2) return null;
  }

  const first = scaleSamples[0];
  const prev = scaleSamples[scaleSamples.length - 2];
  const last = scaleSamples[scaleSamples.length - 1];
  const limit = last.avg;

  // Convergence trend, checked relative to the candidate limit's own
  // magnitude instead of a fixed absolute tolerance (a fixed 0.01 rejects a
  // real limit like y=2 whose approach error is naturally a few permille of
  // 2, and would separately accept a limit like y=1e8 from noise alone).
  const tolBase = Math.max(Math.abs(limit), 0.1);
  const lastSpread = Math.max(...last.values) - Math.min(...last.values);
  const drift = Math.abs(last.avg - prev.avg);
  const totalDrift = Math.abs(first.avg - last.avg);

  const converges =
    lastSpread < tolBase * 0.05 &&
    drift < tolBase * 0.02 &&
    (totalDrift < 1e-9 || drift <= totalDrift);

  if (!converges) return null;
  // The limit is only known to ~2x the last drift: report the shortest decimal within that error,
  // so the two tails of 1/x give y = 0 instead of y = 0.0002 and y = -0.0002.
  return snap(limit, 2 * drift);
}

/** The shortest decimal within `err` of `v` (v itself when err is 0). */
function snap(v: number, err: number): number {
  for (let q = 1; err > 0 && q >= err; q /= 10) {
    const snapped = Math.round(v / q) * q;
    if (Math.abs(snapped - v) <= err) return snapped;
  }
  return v;
}

function detectHorizontal(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  result: Asymptote[],
): void {
  const baseScale = Math.max(Math.abs(xMin), Math.abs(xMax)) * 100;
  if (baseScale < 100) return;

  const scaleMultipliers = [0.25, 0.5, 0.75, 1, 2, 4];
  const samplesPerScale = 20;

  for (const dir of [1, -1] as const) {
    const avg = analyzeHorizontalTail(fn, baseScale, scaleMultipliers, samplesPerScale, dir);
    if (avg === null || isFlatTail(fn, dir, baseScale)) continue;
    const s = dir * baseScale;
    const noise = 1e-12 * Math.max(1, Math.abs(avg));
    const [y1, y2, y4] = [1, 2, 4].map((k) => safeEval(fn, k * s));
    // A limit is approached faster each time x doubles; ln(x) + 1000 or x^0.01 never settle.
    if (y1 !== null && y2 !== null && y4 !== null) {
      const d1 = Math.abs(y2 - y1);
      const d2 = Math.abs(y4 - y2);
      if (!(d2 <= noise || d2 < 0.9 * d1)) continue;
    }
    // The c/x-free fit pins the value (atan(x): 1.5708, where the tail average gives 1.5710).
    const near = fitTail(fn, s);
    const far = fitTail(fn, 2 * s);
    const err = near && far ? 2 * Math.abs(far.b - near.b) + noise : Infinity;
    const limit = far && err <= 1e-3 * Math.max(1, Math.abs(avg)) ? snap(far.b, err) : avg;
    if (!result.some((a) => a.type === 'horizontal' && Math.abs(a.value - limit) < 1e-6)) {
      result.push({ type: 'horizontal', equation: `y = ${fmtVal(limit)}`, value: limit });
    }
  }
}

/** f is the same constant on the whole tail from |x| = 1 out (5, x/abs(x)): the curve is the line. */
function isFlatTail(fn: (x: number) => number, dir: 1 | -1, scale: number): boolean {
  const y0 = safeEval(fn, dir);
  for (let x = 2; x <= Math.min(scale, 1e300); x *= 2)
    if (safeEval(fn, dir * x) !== y0) return false;
  return true;
}

/**
 * Line m*x + b through f at s, s/2 and s/4 with the c/x term of a rational tail removed
 * (f = m*x + b + c/x is solved exactly, in the variable t = x/s so the system stays well scaled).
 */
function fitTail(fn: (x: number) => number, s: number): { m: number; b: number; c: number } | null {
  const y1 = safeEval(fn, s);
  const y2 = safeEval(fn, s / 2);
  const y3 = safeEval(fn, s / 4);
  if (y1 === null || y2 === null || y3 === null) return null;
  const ms = (4 / 3) * (2 * y1 - 3 * y2 + y3);
  const c = ms / 2 - (y1 - y2);
  return { m: ms / s, b: y1 - ms - c, c: c * s };
}

/** One oblique asymptote per tail (x -> +inf, x -> -inf), so sqrt(x^2+1) gets y = x and y = -x. */
function detectOblique(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  result: Asymptote[],
): void {
  const scale = Math.max(Math.abs(xMin), Math.abs(xMax));
  for (const dir of [1, -1]) {
    const s = dir * scale * 100;
    const near = fitTail(fn, s);
    const far = fitTail(fn, 2 * s);
    if (!near || !far) continue;
    // Both fits must agree: x + sin(x), x^0.9 or x*ln(x) give a different line at each scale.
    const noise = 1e-12 * Math.abs(far.m * s);
    const errM = 2 * Math.abs(far.m - near.m);
    const errB = 2 * Math.abs(far.b - near.b) + noise;
    const tolB = 1e-3 * Math.max(1, Math.abs(far.b));
    if (!(errM <= 1e-6 * Math.max(1, Math.abs(far.m)) && errB <= tolB)) continue;
    // Off the fit nodes too: the nodes s, s/2, s/4 can alias a period (sin(x) is 0 at all of them
    // when the view is [0, 2pi]).
    const xc = Math.SQRT1_2 * s;
    const yc = safeEval(fn, xc);
    if (yc === null || !(Math.abs(yc - (far.m * xc + far.b + far.c / xc)) <= tolB)) continue;
    const m = snap(far.m, errM);
    const b = snap(far.b, errB);
    // A near-zero slope is a horizontal asymptote, reported by detectHorizontal.
    if (Math.abs(m) < 1e-2) continue;
    const same = (a: Asymptote) =>
      a.type === 'oblique' &&
      Math.abs(a.value - m) < 1e-6 &&
      Math.abs((a.intercept ?? 0) - b) < 1e-6;
    if (result.some(same)) continue;

    // f equal to the line short of the asymptotic range is the function itself, not a limit:
    // (x^2-1)/(x-1) is x+1 with a hole, abs(x) is x for x > 0.
    const residual = (x: number) => {
      const y = safeEval(fn, x);
      return y !== null ? Math.abs(y - (m * x + b)) : 0;
    };
    const meaningful = [0.2, 0.3, 0.5, 0.7]
      .map((f) => dir * f * scale)
      .filter(
        (nx) => !result.some((a) => a.type === 'vertical' && Math.abs(a.value - nx) < 0.05 * scale),
      )
      .some((nx) => residual(nx) > 1e-4);
    if (!meaningful) continue;

    result.push({ type: 'oblique', equation: fmtLine(m, b), value: m, intercept: b });
  }
}

function fmtLine(m: number, b: number): string {
  const sm = fmtVal(m);
  const slope = sm === '1' ? 'x' : sm === '-1' ? '-x' : `${sm}x`;
  const sb = fmtVal(Math.abs(b));
  return /^0(\.0+)?$/.test(sb) ? `y = ${slope}` : `y = ${slope} ${b < 0 ? '-' : '+'} ${sb}`;
}

function safeEval(fn: (x: number) => number, x: number): number | null {
  try {
    const v = fn(x);
    return isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function rawEval(fn: (x: number) => number, x: number): number {
  try {
    return fn(x);
  } catch {
    return NaN;
  }
}

function fmtVal(v: number): string {
  if (Math.abs(v - Math.round(v)) < 1e-10) return String(Math.round(v));
  return v.toFixed(4);
}
