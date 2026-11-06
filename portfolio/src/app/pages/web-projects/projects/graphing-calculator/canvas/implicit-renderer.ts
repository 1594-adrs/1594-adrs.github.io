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

function pushCrossing(
  out: number[],
  edge: number,
  tl: number,
  tr: number,
  br: number,
  bl: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  switch (edge) {
    case T:
      out.push(x0 + (tl / (tl - tr)) * (x1 - x0), y0);
      break;
    case R:
      out.push(x1, y0 + (tr / (tr - br)) * (y1 - y0));
      break;
    case B:
      out.push(x0 + (bl / (bl - br)) * (x1 - x0), y1);
      break;
    default:
      out.push(x0, y0 + (tl / (tl - bl)) * (y1 - y0));
  }
}

function emitCell(
  out: number[],
  tl: number,
  tr: number,
  br: number,
  bl: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  let c = (tl >= 0 ? 8 : 0) | (tr >= 0 ? 4 : 0) | (br >= 0 ? 2 : 0) | (bl >= 0 ? 1 : 0);
  // Saddle: the sign of the bilinear interpolant at its saddle point picks the connected diagonal.
  if ((c === 5 || c === 10) && (tl * br - tr * bl) / (tl + br - tr - bl) < 0) c = 15 - c;
  for (const e of CASE_EDGES[c]) pushCrossing(out, e, tl, tr, br, bl, x0, y0, x1, y1);
}

/** A sign change whose magnitudes grow towards it from both sides is a pole, not a zero. */
function isPole(outerA: number, a: number, b: number, outerB: number): boolean {
  return a >= 0 !== b >= 0 && Math.abs(a) > Math.abs(outerA) && Math.abs(b) > Math.abs(outerB);
}

interface ContourCacheEntry {
  key: string;
  /** Screen-space segments, 4 numbers per segment: x0, y0, x1, y1. */
  segments: Float64Array;
  segmentCount: number;
  /** Lazily built stroke path for `segments` (absent where Path2D is unavailable). */
  path?: Path2D;
}

// Keyed on the eval function's identity (stable across frames when callers pass a
// memoized/compiled closure for the same expression), so an unchanged viewport at
// an unchanged size — e.g. redraws triggered only by a mouse-move crosshair, with
// no pan/zoom — reuses the previous contour instead of re-running marching squares.
const contourCache = new WeakMap<object, ContourCacheEntry>();

function computeContourSegments(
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
  const subVal = new Float64Array((sub + 1) * (sub + 1));
  // World-space segment endpoints, converted to screen space once the sweep is done.
  const world: number[] = [];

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

      const wx0 = viewport.xMin + col * dx;
      const wy0 = viewport.yMax - row * dy;
      if (sub === 1) {
        emitCell(world, tl, tr, br, bl, wx0, wy0, wx0 + dx, wy0 - dy);
        continue;
      }
      // Sub-grid points are written as (col + i/sub) so cells sharing an edge sample it identically.
      for (let j = 0; j <= sub; j++) {
        const wy = viewport.yMax - (row + j / sub) * dy;
        for (let i = 0; i <= sub; i++) {
          subVal[j * (sub + 1) + i] = evalImplicit(fn, viewport.xMin + (col + i / sub) * dx, wy);
        }
      }
      for (let j = 0; j < sub; j++) {
        const sy0 = viewport.yMax - (row + j / sub) * dy;
        const sy1 = viewport.yMax - (row + (j + 1) / sub) * dy;
        for (let i = 0; i < sub; i++) {
          const k = j * (sub + 1) + i;
          const stl = subVal[k];
          const str = subVal[k + 1];
          const sbr = subVal[k + sub + 2];
          const sbl = subVal[k + sub + 1];
          if (Number.isNaN(stl + str + sbr + sbl)) continue;
          const sx0 = viewport.xMin + (col + i / sub) * dx;
          const sx1 = viewport.xMin + (col + (i + 1) / sub) * dx;
          emitCell(world, stl, str, sbr, sbl, sx0, sy0, sx1, sy1);
        }
      }
    }
  }

  const screen = new Float64Array(world.length);
  for (let i = 0; i < world.length; i += 4) {
    const [sa, sb] = viewport.worldToScreen(world[i], world[i + 1], width, height);
    const [sc, sd] = viewport.worldToScreen(world[i + 2], world[i + 3], width, height);
    screen[i] = sa;
    screen[i + 1] = sb;
    screen[i + 2] = sc;
    screen[i + 3] = sd;
  }
  return screen;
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
    const segments = computeContourSegments(viewport, fn, stepsX, stepsY, width, height, sub);
    entry = { key, segments, segmentCount: segments.length / 4 };
    contourCache.set(fn, entry);
  }

  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // The Path2D is built once per cache entry, so a redraw that only moves the crosshair
  // strokes the existing path instead of re-issuing thousands of moveTo/lineTo calls.
  if (typeof Path2D !== 'undefined') {
    entry.path ??= buildPath(entry.segments);
    ctx.stroke(entry.path);
    return;
  }
  ctx.beginPath();
  const segs = entry.segments;
  for (let i = 0; i < segs.length; i += 4) {
    ctx.moveTo(segs[i], segs[i + 1]);
    ctx.lineTo(segs[i + 2], segs[i + 3]);
  }
  ctx.stroke();
}

function buildPath(segs: Float64Array): Path2D {
  const path = new Path2D();
  for (let i = 0; i < segs.length; i += 4) {
    path.moveTo(segs[i], segs[i + 1]);
    path.lineTo(segs[i + 2], segs[i + 3]);
  }
  return path;
}
