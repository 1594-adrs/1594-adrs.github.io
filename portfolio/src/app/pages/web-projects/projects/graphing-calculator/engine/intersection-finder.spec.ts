import { describe, it, expect } from 'vitest';
import { compileExpression } from './evaluator';
import { parse } from './parser';
import { findIntersections } from './intersection-finder';

const PI = Math.PI;

describe('findIntersections', () => {
  it('should find intersection of sin(x) and cos(x) on [0, 2π]', () => {
    const fns = [Math.sin, Math.cos];
    const result = findIntersections(fns, 0, 2 * PI);
    expect(result.length).toBeGreaterThanOrEqual(1);
    const at45 = result.find((p) => Math.abs(p.x - PI / 4) < 0.02);
    expect(at45).toBeDefined();
    expect(at45!.y).toBeCloseTo(Math.sin(PI / 4), 2);
    expect(at45!.functionIndices).toEqual([0, 1]);
  });

  it('should return empty for parallel lines (no intersection)', () => {
    const fns = [(x: number) => x + 1, (x: number) => x + 2];
    const result = findIntersections(fns, 0, 10);
    expect(result).toEqual([]);
  });

  it('should deduplicate nearby points', () => {
    const fns = [Math.sin, Math.cos];
    const result = findIntersections(fns, 0, 2 * PI, 2000);
    const at45 = result.filter((p) => Math.abs(p.x - PI / 4) < 0.02);
    expect(at45.length).toBe(1);
  });

  it('should handle NaN gracefully when a function throws', () => {
    const throwing = (x: number) => {
      if (x > 5) throw new Error('boom');
      return x;
    };
    const fns = [throwing, (x: number) => 2 * x - 10];
    expect(() => findIntersections(fns, 0, 10)).not.toThrow();
  });

  it('should handle functions returning non-finite values', () => {
    const fns = [(x: number) => (x === 3 ? Infinity : x), (x: number) => x + 1];
    expect(() => findIntersections(fns, 0, 10)).not.toThrow();
  });

  it('should find all pairwise intersections for 3 functions', () => {
    const f1 = (x: number) => x;
    const f2 = (x: number) => 2 * x;
    const f3 = (x: number) => 3 * x - 2;
    const result = findIntersections([f1, f2, f3], 0, 5);
    expect(result.length).toBeGreaterThanOrEqual(2);
    const f1f2 = result.find((p) => p.functionIndices.includes(0) && p.functionIndices.includes(1));
    expect(f1f2).toBeDefined();
    expect(f1f2!.x).toBeCloseTo(0, 4);
    const f1f3 = result.find((p) => p.functionIndices.includes(0) && p.functionIndices.includes(2));
    expect(f1f3).toBeDefined();
    expect(f1f3!.x).toBeCloseTo(1, 2);
  });

  it('should find intersection of x^2 and 4 on [0, 5]', () => {
    const fns = [(x: number) => x * x, (_x: number) => 4];
    const result = findIntersections(fns, 0, 5);
    expect(result.length).toBe(1);
    expect(result[0].x).toBeCloseTo(2, 1);
    expect(result[0].y).toBeCloseTo(4, 1);
  });

  it('should find domain-boundary intersection: x^2 vs sqrt(x) on non-aligned viewport', () => {
    const fns = [(x: number) => x * x, (x: number) => Math.sqrt(x)];
    const result = findIntersections(fns, -0.5, 2.5);
    const at0 = result.find((p) => Math.abs(p.x) < 0.02);
    const at1 = result.find((p) => Math.abs(p.x - 1) < 0.02);
    expect(at0).toBeDefined();
    expect(at0!.y).toBeCloseTo(0, 2);
    expect(at1).toBeDefined();
    expect(at1!.y).toBeCloseTo(1, 2);
  });

  it('should find domain-boundary intersection: sqrt(x) vs 0.5', () => {
    const fns = [(x: number) => Math.sqrt(x), (_x: number) => 0.5];
    const result = findIntersections(fns, -1, 3);
    const match = result.find((p) => Math.abs(p.x - 0.25) < 0.02);
    expect(match).toBeDefined();
    expect(match!.y).toBeCloseTo(0.5, 2);
  });

  it('should find domain-boundary intersection: ln(x) vs x-1', () => {
    const fns = [(x: number) => Math.log(x), (x: number) => x - 1];
    const result = findIntersections(fns, -2, 3);
    const at1 = result.find((p) => Math.abs(p.x - 1) < 0.02);
    expect(at1).toBeDefined();
    expect(at1!.y).toBeCloseTo(0, 2);
  });

  it('should return sorted by x', () => {
    const fns = [Math.sin, Math.cos];
    const result = findIntersections(fns, 0, 4 * PI);
    for (let i = 1; i < result.length; i++) {
      expect(result[i].x).toBeGreaterThanOrEqual(result[i - 1].x);
    }
  });

  it('should find only pi/4 for tan(x) vs 1 on [0, 2] (rejecting the pole jump at pi/2)', () => {
    const fns = [Math.tan, (_x: number) => 1];
    const result = findIntersections(fns, 0, 2);
    expect(result.length).toBe(1);
    expect(result[0].x).toBeCloseTo(PI / 4, 2);
  });

  it('should find the tangent point x=0 for x^2 vs 0 on [-1.3, 1.1] (touch, no sign change)', () => {
    const fns = [(x: number) => x * x, (_x: number) => 0];
    const result = findIntersections(fns, -1.3, 1.1);
    expect(result.length).toBe(1);
    expect(result[0].x).toBeCloseTo(0, 4);
  });

  it('should find the tangent point x=pi/2 for sin(x) vs 1 (touch, no sign change)', () => {
    const fns = [Math.sin, (_x: number) => 1];
    const result = findIntersections(fns, 0, 2 * PI);
    expect(result.some((p) => Math.abs(p.x - PI / 2) < 0.01)).toBe(true);
  });
});

describe('findIntersections wave-1 (H2, H26)', () => {
  it('x^2 vs 2 on [-100, 100] finds +-sqrt(2) (old absolute 0.05 guard dropped them)', () => {
    const r = findIntersections([(x) => x * x, () => 2], -100, 100);
    expect(r.length).toBe(2);
    expect(r[0].x).toBeCloseTo(-Math.SQRT2, 9);
    expect(r[1].x).toBeCloseTo(Math.SQRT2, 9);
  });

  it('100x^2 vs 200 on [-100, 100]', () => {
    const r = findIntersections([(x) => 100 * x * x, () => 200], -100, 100);
    expect(r.map((p) => p.x)).toEqual([
      expect.closeTo(-Math.SQRT2, 9),
      expect.closeTo(Math.SQRT2, 9),
    ]);
  });

  it('exp(x) vs 1000 on [-10, 10] finds ln(1000)', () => {
    const r = findIntersections([Math.exp, () => 1000], -10, 10);
    expect(r.length).toBe(1);
    expect(r[0].x).toBeCloseTo(Math.log(1000), 9);
    expect(r[0].y).toBeCloseTo(1000, 6);
  });

  it('still rejects the pole of tan(x) vs 0.5-style jumps (no root at the asymptote)', () => {
    const r = findIntersections([Math.tan, () => 0], 1, 2);
    expect(r).toEqual([]);
  });

  it('coincident curves yield no intersections (was 95)', () => {
    const r = findIntersections([(x) => x * x, (x) => x * x], -5, 5);
    expect(r).toEqual([]);
  });

  it('a curve partly coincident with another reports the crossing once', () => {
    const r = findIntersections([(x) => x, (x) => Math.max(0, x)], -2, 2);
    expect(r.length).toBeLessThanOrEqual(1);
  });

  it('a high-multiplicity crossing is located precisely: 10(x-1)^9 vs 0', () => {
    const r = findIntersections([(x) => 10 * (x - 1) ** 9, () => 0], 0.01, 1.99);
    expect(r.length).toBe(1);
    expect(r[0].x).toBeCloseTo(1, 9);
  });

  it('two crossings closer than the sample spacing stay apart', () => {
    const r = findIntersections([(x) => (x - 1) * (x - 1.001), () => 0], 0, 2);
    expect(r.map((p) => p.x)).toEqual([expect.closeTo(1, 9), expect.closeTo(1.001, 9)]);
  });

  it('crossings of different pairs stay apart when close in x, or at the same x with another y', () => {
    const r = findIntersections([() => 0, (x) => x, (x) => x - 0.15], -10, 10);
    expect(r.map((p) => p.x)).toEqual([expect.closeTo(0, 9), expect.closeTo(0.15, 9)]);
    const s = findIntersections([(x) => x, (x) => -x, (x) => 5 + x, (x) => 5 - 2 * x], -1, 1.3);
    expect(s.map((p) => p.y).sort()).toEqual([expect.closeTo(0, 9), expect.closeTo(5, 9)]);
  });

  it('three curves through one point share a single intersection', () => {
    const r = findIntersections([(x) => x, (x) => 2 * x, (x) => -x], -1, 1.3);
    expect(r.length).toBe(1);
    expect(r[0].functionIndices.sort()).toEqual([0, 1, 2]);
  });

  it('curves that decay together do not meet at the edge of the view', () => {
    const r = findIntersections([(x) => x * Math.exp(-x), (x) => Math.exp(-x)], -10, 40);
    expect(r.map((p) => p.x)).toEqual([expect.closeTo(1, 9)]);
  });

  it.each([
    [40, 255],
    [60, 382],
  ])('finds every crossing of sin(%dx) and cos(x) on [-10, 10]: %d', (k, count) => {
    expect(findIntersections([(x) => Math.sin(k * x), Math.cos], -10, 10)).toHaveLength(count);
  });
});

describe('findIntersections: piecewise jumps', () => {
  const fn = (src: string) => {
    const c = compileExpression(parse(src));
    return (x: number) => c(x, NaN);
  };

  it('crossing a jump of one curve over another is no intersection', () => {
    expect(findIntersections([fn('if(x < 0, -1, 1)'), () => 0], -3, 3)).toEqual([]);
    expect(findIntersections([fn('if(x < 1, x, x + 3)'), fn('2')], -2, 4)).toEqual([]);
  });

  it('a real crossing on one branch is kept', () => {
    const r = findIntersections([fn('if(x < 1, x, x + 3)'), fn('4.5')], -2, 4);
    expect(r.map((p) => p.x)).toHaveLength(1);
    expect(r[0].x).toBeCloseTo(1.5, 8);
  });
});
