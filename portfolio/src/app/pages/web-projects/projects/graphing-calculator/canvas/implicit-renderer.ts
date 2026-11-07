import { Viewport } from './viewport';

const CLAMP = 1e8;

/** CSS px per grid cell while panning/zooming/touching — coarser, cheap to redraw every frame. */
const GESTURE_CELL_PX = 4;
/** CSS px per grid cell once the gesture has settled — finer, drawn once and then cached. */
const IDLE_CELL_PX = 2;
const MIN_STEPS = 40;
const MAX_STEPS = 400;
/** Idle cells wider than IDLE_CELL_PX are split this many times at most, only where the contour crosses. */
const MAX_REFINE = 4;
/** Above this many sub-grid evaluations the contour is denser than the pixels, so refining only costs time. */
const MAX_REFINE_EVALS = 250_000;

/** NaN where the curve does not exist (outside a `{cond}` domain, sqrt of a negative, …). */
export function evalImplicit(fn: (x: number, y: number) => number, x: number, y: number): number {
  try {
    const v = fn(x, y);
    if (Number.isNaN(v)) return NaN;
    if (!isFinite(v)) return v > 0 ? CLAMP : -CLAMP;
    if (v > CLAMP) return CLAMP;
    if (v < -CLAMP) return -CLAMP;
    return v;
  } catch {
    return NaN;
  }
}

const T = 0;
const R = 1;
const B = 2;
const L = 3;
/** Crossed edges per marching-squares case, two per segment (corners tl=8, tr=4, br=2, bl=1). */
const CASE_EDGES: readonly (readonly number[])[] = [
  [],
  [L, B],
  [B, R],
  [L, R],
  [T, R],
  [L, T, B, R],
  [T, B],
  [T, L],
  [T, L],
  [T, B],
  [T, R, L, B],
  [T, R],
  [L, R],
  [B, R],
  [L, B],
  [],
];

/** Crossing points in world space plus the id of the fine-grid edge each one lies on (used to chain them). */
interface Crossings {
  pts: number[];
  ids: number[];
  nx: number;
  hEdges: number;
}

function pushCrossing(
  out: Crossings,
  edge: number,
  tl: number,
  tr: number,
  br: number,
  bl: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fr: number,
  fc: number,
): void {
  const { pts, ids, nx, hEdges } = out;
  switch (edge) {
    case T:
      pts.push(x0 + (tl / (tl - tr)) * (x1 - x0), y0);
      ids.push(fr * nx + fc);
      break;
    case R:
      pts.push(x1, y0 + (tr / (tr - br)) * (y1 - y0));
      ids.push(hEdges + fr * (nx + 1) + fc + 1);
      break;
    case B:
      pts.push(x0 + (bl / (bl - br)) * (x1 - x0), y1);
      ids.push((fr + 1) * nx + fc);
      break;
    default:
      pts.push(x0, y0 + (tl / (tl - bl)) * (y1 - y0));
      ids.push(hEdges + fr * (nx + 1) + fc);
  }
}

function emitCell(
  out: Crossings,
  tl: number,
  tr: number,
  br: number,
  bl: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fr: number,
  fc: number,
): void {
  let c = (tl >= 0 ? 8 : 0) | (tr >= 0 ? 4 : 0) | (br >= 0 ? 2 : 0) | (bl >= 0 ? 1 : 0);
  // Saddle: the sign of the bilinear interpolant at its saddle point picks the connected diagonal.
  if ((c === 5 || c === 10) && (tl * br - tr * bl) / (tl + br - tr - bl) < 0) c = 15 - c;
  for (const e of CASE_EDGES[c]) pushCrossing(out, e, tl, tr, br, bl, x0, y0, x1, y1, fr, fc);
}

/**
 * Joins the segments (endpoint pairs) into polylines through their shared edge ids and
 * returns screen points with a NaN pair between polylines: one subpath per contour piece
 * strokes ~20x faster than one per segment and lets a dash pattern run along the curve.
 */
function chainSegments(
  c: Crossings,
  toScreen: (x: number, y: number) => [number, number],
): Float64Array {
  const { pts, ids } = c;
  const n = ids.length;
  const partner = new Int32Array(n).fill(-1);
  const firstAt = new Map<number, number>();
  for (let e = 0; e < n; e++) {
    const o = firstAt.get(ids[e]);
    if (o === undefined) firstAt.set(ids[e], e);
    else {
      partner[e] = o;
      partner[o] = e;
    }
  }
  const out: number[] = [];
  const push = (e: number) => {
    const [sx, sy] = toScreen(pts[2 * e], pts[2 * e + 1]);
    out.push(sx, sy);
  };
  const done = new Uint8Array(n >> 1);
  for (let s = 0; s < n >> 1; s++) {
    if (done[s]) continue;
    let start = 2 * s;
    for (;;) {
      const p = partner[start];
      if (p < 0) break;
      if (p >> 1 === s) {
        start = 2 * s;
        break;
      }
      start = p ^ 1;
    }
    if (out.length) out.push(NaN, NaN);
    push(start);
    let e = start;
    while (!done[e >> 1]) {
      done[e >> 1] = 1;
      push(e ^ 1);
      e = partner[e ^ 1];
      if (e < 0) break;
    }
  }
  return Float64Array.from(out);
}

/** A sign change whose magnitudes grow towards it from both sides is a pole, not a zero. */
function isPole(outerA: number, a: number, b: number, outerB: number): boolean {
  return a >= 0 !== b >= 0 && Math.abs(a) > Math.abs(outerA) && Math.abs(b) > Math.abs(outerB);
}

interface ContourCacheEntry {
  key: string;
  /** Screen-space polylines as x, y pairs, separated by a NaN pair. */
  points: Float64Array;
  /** Lazily built stroke path for `points` (absent where Path2D is unavailable). */
  path?: Path2D;
}

// Keyed on the eval function's identity (stable across frames when callers pass a
// memoized/compiled closure for the same expression), so an unchanged viewport at
// an unchanged size — e.g. redraws triggered only by a mouse-move crosshair, with
// no pan/zoom — reuses the previous contour instead of re-running marching squares.
const contourCache = new WeakMap<object, ContourCacheEntry>();

function computeContour(
  viewport: Viewport,
  fn: (x: number, y: number) => number,
  stepsX: number,
  stepsY: number,
  width: number,
  height: number,
  sub: number,
): Float64Array {
  const cols = stepsX + 1;
  const rows = stepsY + 1;
  const dx = (viewport.xMax - viewport.xMin) / stepsX;
  const dy = (viewport.yMax - viewport.yMin) / stepsY;
  const val = new Float64Array(cols * rows);

  for (let row = 0; row < rows; row++) {
    const wy = viewport.yMax - row * dy;
    const base = row * cols;
    for (let col = 0; col < cols; col++) {
      val[base + col] = evalImplicit(fn, viewport.xMin + col * dx, wy);
    }
  }

  const at = (row: number, col: number): number =>
    row < 0 || row >= rows || col < 0 || col >= cols ? NaN : val[row * cols + col];

  const crossing: number[] = [];
  for (let row = 0; row < stepsY; row++) {
    const base = row * cols;
    const baseNext = base + cols;
    for (let col = 0; col < stepsX; col++) {
      const tl = val[base + col];
      const tr = val[base + col + 1];
      const br = val[baseNext + col + 1];
      const bl = val[baseNext + col];
      if (Number.isNaN(tl + tr + br + bl)) continue;
      const pos = (tl >= 0 ? 1 : 0) + (tr >= 0 ? 1 : 0) + (br >= 0 ? 1 : 0) + (bl >= 0 ? 1 : 0);
      if (pos === 0 || pos === 4) continue;
      if (
        isPole(at(row, col - 1), tl, tr, at(row, col + 2)) ||
        isPole(at(row + 1, col - 1), bl, br, at(row + 1, col + 2)) ||
        isPole(at(row - 1, col), tl, bl, at(row + 2, col)) ||
        isPole(at(row - 1, col + 1), tr, br, at(row + 2, col + 1))
      ) {
        continue;
      }
      crossing.push(row * stepsX + col);
    }
  }
  if (crossing.length * (sub + 1) * (sub + 1) > MAX_REFINE_EVALS) sub = 1;

  const nx = stepsX * sub;
  const out: Crossings = { pts: [], ids: [], nx, hEdges: (stepsY * sub + 1) * nx };
  const subVal = new Float64Array((sub + 1) * (sub + 1));
  const xAt = (c: number) => viewport.xMin + c * dx;
  const yAt = (r: number) => viewport.yMax - r * dy;

  for (const cell of crossing) {
    const row = Math.floor(cell / stepsX);
    const col = cell - row * stepsX;
    if (sub === 1) {
      const base = row * cols + col;
      emitCell(
        out,
        val[base],
        val[base + 1],
        val[base + cols + 1],
        val[base + cols],
        xAt(col),
        yAt(row),
        xAt(col + 1),
        yAt(row + 1),
        row,
        col,
      );
      continue;
    }
    // Sub-grid points are written as (col + i/sub) so cells sharing an edge sample it identically.
    for (let j = 0; j <= sub; j++) {
      const wy = yAt(row + j / sub);
      for (let i = 0; i <= sub; i++) {
        subVal[j * (sub + 1) + i] = evalImplicit(fn, xAt(col + i / sub), wy);
      }
    }
    for (let j = 0; j < sub; j++) {
      for (let i = 0; i < sub; i++) {
        const k = j * (sub + 1) + i;
        const stl = subVal[k];
        const str = subVal[k + 1];
        const sbr = subVal[k + sub + 2];
        const sbl = subVal[k + sub + 1];
        if (Number.isNaN(stl + str + sbr + sbl)) continue;
        emitCell(
          out,
          stl,
          str,
          sbr,
          sbl,
          xAt(col + i / sub),
          yAt(row + j / sub),
          xAt(col + (i + 1) / sub),
          yAt(row + (j + 1) / sub),
          row * sub + j,
          col * sub + i,
        );
      }
    }
  }

  return chainSegments(out, (x, y) => viewport.worldToScreen(x, y, width, height));
}

/**
 * Draws the zero-contour of an implicit curve via marching squares. `coarse`
 * (true while a pan/zoom/touch gesture is in progress) trades grid resolution
 * for speed; the resulting contour is cached per (eval-fn identity, viewport,
 * size, coarseness) so an unrelated redraw — e.g. only the crosshair moving —
 * reuses it instead of re-running the sweep.
 */
export function drawImplicitCurve(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  fn: (x: number, y: number) => number,
  color: string,
  width: number,
  height: number,
  coarse = false,
): void {
  ctx.strokeStyle = color;

  const cellPx = coarse ? GESTURE_CELL_PX : IDLE_CELL_PX;
  const stepsX = Math.max(MIN_STEPS, Math.min(MAX_STEPS, Math.round(width / cellPx)));
  const stepsY = Math.max(MIN_STEPS, Math.min(MAX_STEPS, Math.round(height / cellPx)));

  const sub = coarse
    ? 1
    : Math.min(MAX_REFINE, Math.ceil(Math.max(width / stepsX, height / stepsY) / IDLE_CELL_PX));

  // Exact bounds: a rounded key would reuse stale segments after a sub-rounding pan at deep zoom.
  const key = `${viewport.xMin}:${viewport.xMax}:${viewport.yMin}:${viewport.yMax}:${width}:${height}:${stepsX}:${stepsY}:${sub}`;

  let entry = contourCache.get(fn);
  if (!entry || entry.key !== key) {
    entry = { key, points: computeContour(viewport, fn, stepsX, stepsY, width, height, sub) };
    contourCache.set(fn, entry);
  }

  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // The Path2D is built once per cache entry, so a redraw that only moves the crosshair
  // strokes the existing path instead of re-issuing thousands of moveTo/lineTo calls.
  if (typeof Path2D !== 'undefined') {
    if (!entry.path) {
      entry.path = new Path2D();
      tracePolylines(entry.path, entry.points);
    }
    ctx.stroke(entry.path);
    return;
  }
  ctx.beginPath();
  tracePolylines(ctx, entry.points);
  ctx.stroke();
}

function tracePolylines(target: CanvasPath, pts: Float64Array): void {
  let pen = false;
  for (let i = 0; i < pts.length; i += 2) {
    if (Number.isNaN(pts[i])) pen = false;
    else if (pen) target.lineTo(pts[i], pts[i + 1]);
    else {
      target.moveTo(pts[i], pts[i + 1]);
      pen = true;
    }
  }
}
