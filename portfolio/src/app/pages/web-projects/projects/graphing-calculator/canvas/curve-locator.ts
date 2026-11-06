import { Viewport } from './viewport';

/** A curve that can be traced: `explicit` maps x -> y, `explicit-y` maps y -> x,
 *  `parametric` maps the parameter t in [tMin, tMax] -> (x, y) (polar rows included). */
export type TraceCurve =
  | {
      index: number;
      color: string;
      mode: 'explicit' | 'explicit-y';
      fn: (v: number) => number;
    }
  | {
      index: number;
      color: string;
      mode: 'parametric';
      xy: (t: number) => [number, number];
      tMin: number;
      tMax: number;
    };

export interface TracePoint {
  curveIndex: number;
  color: string;
  worldX: number;
  worldY: number;
  screenX: number;
  screenY: number;
  distancePx: number;
  /** Parameter of the point: x (explicit), y (explicit-y) or t (parametric / polar). */
  param: number;
}

/** How far (in screen px, along the sweep axis) to search around the pointer for the
 *  curve's nearest sample before falling back to "no curve nearby". */
const SEARCH_RADIUS_PX = 40;
const SEARCH_STEP_PX = 2;
/** Parameter samples for a parametric curve, then a local refinement around the best one. */
const PARAM_SAMPLES = 720;
const PARAM_REFINE_ITERS = 24;

/**
 * Finds the point on the nearest visible curve within `maxDistancePx` of the pointer,
 * in screen space. Searches a window of the curve around the pointer's screen position
 * (sweeping x for `explicit` curves, y for `explicit-y` curves) rather than assuming the
 * curve is monotonic in screen space near the pointer.
 */
export function findNearestCurvePoint(
  curves: TraceCurve[],
  screenX: number,
  screenY: number,
  viewport: Viewport,
  width: number,
  height: number,
  maxDistancePx: number,
): TracePoint | null {
  let best: TracePoint | null = null;

  for (const curve of curves) {
    if (curve.mode === 'parametric') {
      const p = nearestOnParametric(curve, screenX, screenY, viewport, width, height);
      if (p && p.distancePx <= maxDistancePx && (!best || p.distancePx < best.distancePx)) {
        best = p;
      }
      continue;
    }
    const isY = curve.mode === 'explicit-y';
    const at = (param: number): TracePoint | null => {
      let v: number;
      try {
        v = curve.fn(param);
      } catch {
        return null;
      }
      if (!isFinite(v)) return null;
      const worldX = isY ? v : param;
      const worldY = isY ? param : v;
      const [sx, sy] = viewport.worldToScreen(worldX, worldY, width, height);
      return {
        curveIndex: curve.index,
        color: curve.color,
        worldX,
        worldY,
        screenX: sx,
        screenY: sy,
        distancePx: Math.hypot(sx - screenX, sy - screenY),
        param,
      };
    };
    const consider = (p: TracePoint | null) => {
      if (p && p.distancePx <= maxDistancePx && (!best || p.distancePx < best.distancePx)) best = p;
    };
    let prev: TracePoint | null = null;
    for (let d = -SEARCH_RADIUS_PX; d <= SEARCH_RADIUS_PX; d += SEARCH_STEP_PX) {
      const probe = isY ? screenY + d : screenX + d;
      if (probe < 0 || probe > (isY ? height : width)) {
        prev = null;
        continue;
      }
      const [wx, wy] = isY
        ? viewport.screenToWorld(screenX, probe, width, height)
        : viewport.screenToWorld(probe, screenY, width, height);
      const cur = at(isY ? wy : wx);
      consider(cur);
      // On a steep stretch consecutive samples are far apart on screen: project onto the chord
      // and re-evaluate there, so a jump across a pole is rejected by the real distance.
      if (cur && prev) {
        const ex = cur.screenX - prev.screenX;
        const ey = cur.screenY - prev.screenY;
        const len2 = ex * ex + ey * ey;
        const t =
          len2 > 0 ? ((screenX - prev.screenX) * ex + (screenY - prev.screenY) * ey) / len2 : 0;
        if (
          t > 0 &&
          t < 1 &&
          Math.hypot(prev.screenX + t * ex - screenX, prev.screenY + t * ey - screenY) <
            Math.min(maxDistancePx, best?.distancePx ?? Infinity)
        ) {
          consider(at(prev.param + t * (cur.param - prev.param)));
        }
      }
      prev = cur;
    }
  }

  return best;
}

/** Nearest sample of a parametric curve to the pointer, refined by a ternary search on the
 *  screen distance within one sample step of the best sample. */
function nearestOnParametric(
  curve: Extract<TraceCurve, { mode: 'parametric' }>,
  screenX: number,
  screenY: number,
  viewport: Viewport,
  width: number,
  height: number,
): TracePoint | null {
  const { tMin, tMax } = curve;
  if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMax <= tMin) return null;
  const dist = (t: number): number => {
    let p: [number, number];
    try {
      p = curve.xy(t);
    } catch {
      return Infinity;
    }
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return Infinity;
    const [sx, sy] = viewport.worldToScreen(p[0], p[1], width, height);
    return Math.hypot(sx - screenX, sy - screenY);
  };
  const step = (tMax - tMin) / PARAM_SAMPLES;
  let bestT = NaN;
  let bestD = Infinity;
  for (let i = 0; i <= PARAM_SAMPLES; i++) {
    const t = tMin + i * step;
    const d = dist(t);
    if (d < bestD) {
      bestD = d;
      bestT = t;
    }
  }
  if (!Number.isFinite(bestD)) return null;
  let lo = Math.max(tMin, bestT - step);
  let hi = Math.min(tMax, bestT + step);
  for (let i = 0; i < PARAM_REFINE_ITERS; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (dist(m1) < dist(m2)) hi = m2;
    else lo = m1;
  }
  const mid = (lo + hi) / 2;
  const t = dist(mid) <= bestD ? mid : bestT;
  const [worldX, worldY] = curve.xy(t);
  const [sx, sy] = viewport.worldToScreen(worldX, worldY, width, height);
  return {
    curveIndex: curve.index,
    color: curve.color,
    worldX,
    worldY,
    screenX: sx,
    screenY: sy,
    distancePx: Math.hypot(sx - screenX, sy - screenY),
    param: t,
  };
}
