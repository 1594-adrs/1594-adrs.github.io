import { describe, it, expect } from 'vitest';
import { Viewport } from './viewport';
import { findNearestCurvePoint } from './curve-locator';

describe('findNearestCurvePoint', () => {
  const viewport = new Viewport(-10, 10, -7, 7);
  const width = 800;
  const height = 560;

  it('snaps to a nearby explicit curve (y = x)', () => {
    const curves = [
      { index: 0, color: '#00ff88', mode: 'explicit' as const, fn: (x: number) => x },
    ];
    const [sx, sy] = viewport.worldToScreen(2, 2, width, height);
    const result = findNearestCurvePoint(curves, sx + 2, sy - 1, viewport, width, height, 12);
    expect(result).not.toBeNull();
    expect(result!.curveIndex).toBe(0);
    expect(result!.worldX).toBeCloseTo(2, 0);
    expect(result!.worldY).toBeCloseTo(2, 0);
  });

  it('returns null when nothing is within the threshold', () => {
    const curves = [
      { index: 0, color: '#00ff88', mode: 'explicit' as const, fn: (x: number) => x },
    ];
    const result = findNearestCurvePoint(curves, 10, 10, viewport, width, height, 12);
    expect(result).toBeNull();
  });

  it('snaps to an explicit-y curve (x = y)', () => {
    const curves = [
      { index: 1, color: '#ff6b35', mode: 'explicit-y' as const, fn: (y: number) => y },
    ];
    const [sx, sy] = viewport.worldToScreen(-3, -3, width, height);
    const result = findNearestCurvePoint(curves, sx - 1, sy + 2, viewport, width, height, 12);
    expect(result).not.toBeNull();
    expect(result!.curveIndex).toBe(1);
    expect(result!.worldX).toBeCloseTo(-3, 0);
  });

  it('picks the closer of two overlapping curves', () => {
    const curves = [
      { index: 0, color: '#00ff88', mode: 'explicit' as const, fn: (x: number) => x },
      { index: 1, color: '#ff6b35', mode: 'explicit' as const, fn: (x: number) => x + 0.05 },
    ];
    const [sx, sy] = viewport.worldToScreen(1, 1.05, width, height);
    const result = findNearestCurvePoint(curves, sx, sy, viewport, width, height, 12);
    expect(result).not.toBeNull();
    expect(result!.curveIndex).toBe(1);
  });

  it('snaps to a parametric (polar) curve and reports its parameter', () => {
    // r = 2 as a circle: (2cos t, 2sin t), t in [0, 2π].
    const curves = [
      {
        index: 2,
        color: '#00ccff',
        mode: 'parametric' as const,
        xy: (t: number): [number, number] => [2 * Math.cos(t), 2 * Math.sin(t)],
        tMin: 0,
        tMax: 2 * Math.PI,
      },
    ];
    const t = Math.PI / 3;
    const [sx, sy] = viewport.worldToScreen(2 * Math.cos(t), 2 * Math.sin(t), width, height);
    const result = findNearestCurvePoint(curves, sx + 3, sy - 2, viewport, width, height, 12);
    expect(result).not.toBeNull();
    expect(result!.curveIndex).toBe(2);
    expect(result!.param).toBeCloseTo(t, 1);
    expect(Math.hypot(result!.worldX, result!.worldY)).toBeCloseTo(2, 6);
  });

  it('skips a parametric curve with an empty range or undefined points', () => {
    const curves = [
      {
        index: 0,
        color: '#00ccff',
        mode: 'parametric' as const,
        xy: (): [number, number] => [NaN, NaN],
        tMin: 0,
        tMax: 1,
      },
    ];
    expect(findNearestCurvePoint(curves, 400, 280, viewport, width, height, 12)).toBeNull();
    const empty = [{ ...curves[0], xy: (t: number): [number, number] => [t, t], tMax: 0 }];
    expect(findNearestCurvePoint(empty, 400, 280, viewport, width, height, 12)).toBeNull();
  });

  it('reports x (explicit) as the trace parameter', () => {
    const curves = [{ index: 0, color: '#fff', mode: 'explicit' as const, fn: (x: number) => x }];
    const [sx, sy] = viewport.worldToScreen(1, 1, width, height);
    const result = findNearestCurvePoint(curves, sx, sy, viewport, width, height, 12);
    expect(result!.param).toBe(result!.worldX);
  });
  it.each([20, 50])('snaps to a steep line y = %sx with the pointer 1 px beside it', (k) => {
    const curves = [
      { index: 0, color: '#fff', mode: 'explicit' as const, fn: (x: number) => k * x },
    ];
    let snapped = 0;
    let total = 0;
    for (let wy = -6; wy <= 6; wy += 0.25) {
      const [sx, sy] = viewport.worldToScreen(wy / k, wy, width, height);
      total++;
      const r = findNearestCurvePoint(curves, sx + 1, sy, viewport, width, height, 12);
      if (r && r.distancePx <= 2) {
        snapped++;
        expect(r.worldY).toBeCloseTo(k * r.worldX, 9);
      }
    }
    expect(snapped).toBe(total);
  });

  it('does not snap to the gap across a tan(x) pole', () => {
    const curves = [{ index: 0, color: '#fff', mode: 'explicit' as const, fn: Math.tan }];
    const [sx, sy] = viewport.worldToScreen(Math.PI / 2, 0, width, height);
    expect(findNearestCurvePoint(curves, sx, sy, viewport, width, height, 12)).toBeNull();
  });

  it('snaps to a steep explicit-y curve (x = 20y) beside it', () => {
    const curves = [
      { index: 0, color: '#fff', mode: 'explicit-y' as const, fn: (y: number) => 20 * y },
    ];
    const [sx, sy] = viewport.worldToScreen(5, 0.25, width, height);
    const r = findNearestCurvePoint(curves, sx, sy + 1, viewport, width, height, 12);
    expect(r).not.toBeNull();
    expect(r!.distancePx).toBeLessThan(2);
    expect(r!.param).toBeCloseTo(r!.worldY, 12);
  });
});
