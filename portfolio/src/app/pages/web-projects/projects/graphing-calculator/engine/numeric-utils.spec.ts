import { describe, it, expect } from 'vitest';
import * as engineUtils from './numeric-utils';
import * as canvasUtils from '../canvas/utils';
import { compileExpression } from './evaluator';
import { parse } from './parser';

describe('numeric-utils (H22)', () => {
  it('canvas/utils re-exports the engine implementations (no duplicate copies)', () => {
    expect(canvasUtils.tryEval).toBe(engineUtils.tryEval);
    expect(canvasUtils.findAxisCrossings).toBe(engineUtils.findAxisCrossings);
  });

  it('findAxisCrossings: identically-k function has no discrete crossings', () => {
    expect(engineUtils.findAxisCrossings(() => 0, -5, 5, 0)).toEqual([]);
    expect(engineUtils.findAxisCrossings(() => 2, -5, 5, 2)).toEqual([]);
  });

  it('findAxisCrossings: roots of steep curves on wide domains (no absolute 0.05 guard)', () => {
    const r = engineUtils.findAxisCrossings((x) => x * x - 2, -100, 100, 0);
    expect(r.length).toBe(2);
    expect(r[1]).toBeCloseTo(Math.SQRT2, 9);
    const e = engineUtils.findAxisCrossings(Math.exp, -10, 10, 1000);
    expect(e.length).toBe(1);
    expect(e[0]).toBeCloseTo(Math.log(1000), 9);
  });

  it('findAxisCrossings: pole jumps are not roots, tangencies are', () => {
    expect(engineUtils.findAxisCrossings(Math.tan, 1, 2, 0)).toEqual([]);
    const t = engineUtils.findAxisCrossings((x) => x * x, -1, 1, 0);
    expect(t.length).toBe(1);
    expect(Math.abs(t[0])).toBeLessThan(1e-4);
  });

  it('bisectSignChange: converges to the root, null when not a bracket or not finite', () => {
    expect(engineUtils.bisectSignChange((x) => x - 0.3, 0, 1)).toBeCloseTo(0.3, 12);
    expect(engineUtils.bisectSignChange((x) => x * x + 1, 0, 1)).toBeNull();
    expect(engineUtils.bisectSignChange((x) => (x > 0.5 ? NaN : x - 0.2), 0, 1)).toBeNull();
  });

  it('findAxisCrossings: a zero where the domain ends counts (no sign change to bisect)', () => {
    const r = engineUtils.findAxisCrossings((x) => Math.sqrt(8 * x - 1), 0, 5, 0);
    expect(r.length).toBe(1);
    expect(r[0]).toBeCloseTo(1 / 8, 9);
    const semi = engineUtils.findAxisCrossings((x) => Math.sqrt(25 - (x - 4) ** 2), -2, 10, 0);
    expect(semi.length).toBe(2);
    expect(semi[0]).toBeCloseTo(-1, 9);
    expect(semi[1]).toBeCloseTo(9, 9);
    // ln(x) ends at x = 0 with |y| -> Infinity: not a root.
    expect(engineUtils.findAxisCrossings(Math.log, -1, 0.5, 0)).toEqual([]);
  });

  it('findAxisCrossings: two zeros closer than the sample spacing stay apart', () => {
    const r = engineUtils.findAxisCrossings((x) => (x - 1) * (x - 1.001), 0, 2, 0);
    expect(r.length).toBe(2);
    expect(r[0]).toBeCloseTo(1, 9);
    expect(r[1]).toBeCloseTo(1.001, 9);
    const v = engineUtils.findAxisCrossings((x) => Math.abs(x - 3.385) - 0.0019, 3, 4, 0);
    expect(v.length).toBe(2);
    expect(v[0]).toBeCloseTo(3.3831, 9);
    expect(v[1]).toBeCloseTo(3.3869, 9);
  });

  it('findAxisCrossings: a high-multiplicity zero is located precisely', () => {
    const r = engineUtils.findAxisCrossings((x) => 10 * (x - 1) ** 9, 0.01, 1.99, 0);
    expect(r.length).toBe(1);
    expect(r[0]).toBeCloseTo(1, 9);
    const even = engineUtils.findAxisCrossings((x) => (x - 1) ** 10, 0.01, 1.99, 0);
    expect(even.length).toBe(1);
    expect(even[0]).toBeCloseTo(1, 4);
  });

  it.each<[string, number, number, number[]]>([
    ['e^(-x^2)', -10, 10, []],
    ['e^(-x^2)', -30, 30, []],
    ['e^(-3x)', -10, 10, []],
    ['e^(-x)', 0, 800, []],
    ['sech(x)', -50, 50, []],
    ['1/x^10', -20, 20, []],
    ['x*e^(-x)', -10, 60, [0]],
    ['x^10', 0, 10, [0]],
    ['max(0, x-1)', 0, 5, [0]],
  ])(
    'findAxisCrossings: a curve that decays to 0 has no root there: %s on [%d, %d]',
    (s, a, b, want) => {
      const c = compileExpression(parse(s));
      const r = engineUtils.findAxisCrossings((x) => c(x, NaN), a, b, 0);
      expect(r).toEqual(want.map((x) => expect.closeTo(x, 9)));
    },
  );
});

describe('numeric-utils: piecewise jumps', () => {
  const f = compileExpression(parse('if(x < 0, -1, 1)'));
  const g = (x: number) => f(x, NaN);

  it('a sign change across a finite jump is not a root', () => {
    expect(engineUtils.findAxisCrossings(g, -2, 2, 0)).toEqual([]);
    expect(engineUtils.findAxisCrossings(g, -2.37, 3.11, 0)).toEqual([]);
  });

  it('a continuous piecewise crossing still is', () => {
    const h = compileExpression(parse('if(x < 1, x - 1, (x - 1)^2 + x - 1)'));
    const roots = engineUtils.findAxisCrossings((x) => h(x, NaN), -2, 3, 0);
    expect(roots.length).toBe(1);
    expect(roots[0]).toBeCloseTo(1, 9);
  });

  it('a sawtooth that drops onto zero at each jump has a root at every jump: mod(x,1)', () => {
    const m = compileExpression(parse('mod(x,1)'));
    const fm = (x: number) => m(x, NaN);
    const rounded = (a: number, b: number) =>
      engineUtils.findAxisCrossings(fm, a, b, 0).map((x) => Math.round(x) + 0);
    expect(rounded(-3, 3)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
    expect(rounded(-5, 5)).toEqual([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    expect(rounded(-2.37, 3.11)).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it('a near-touch that never reaches zero is still not a root', () => {
    expect(engineUtils.findAxisCrossings((x) => x * x + 1e-3, -1, 1, 0)).toEqual([]);
  });
});
