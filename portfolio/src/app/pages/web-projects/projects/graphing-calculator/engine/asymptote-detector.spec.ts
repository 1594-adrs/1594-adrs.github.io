import { describe, it, expect } from 'vitest';
import { detectAsymptotes } from './asymptote-detector';
import { parse } from './parser';
import { compileExpression, evaluate } from './evaluator';
import { domainBounds } from './domain';

describe('asymptote-detector', () => {
  it('should detect vertical asymptote for 1/(x-2)', () => {
    const fn = (x: number) => 1 / (x - 2);
    const ast = parse('1/(x-2)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const vertical = result.filter((a) => a.type === 'vertical');
    expect(vertical.length).toBeGreaterThan(0);
    expect(vertical.some((a) => Math.abs(a.value - 2) < 0.1)).toBe(true);
  });

  it('should detect horizontal asymptote for 1/x', () => {
    const fn = (x: number) => 1 / x;
    const ast = parse('1/x');
    const result = detectAsymptotes(fn, -1000, 1000, ast);
    const horizontal = result.filter((a) => a.type === 'horizontal');
    expect(horizontal.length).toBeGreaterThan(0);
    expect(horizontal.some((a) => Math.abs(a.value) < 0.01)).toBe(true);
  });

  it('should return empty for polynomial', () => {
    const fn = (x: number) => x * x + 1;
    const ast = parse('x^2 + 1');
    const result = detectAsymptotes(fn, -10, 10, ast);
    expect(result.length).toBe(0);
  });

  it('should detect vertical asymptote for tan(x)', () => {
    const fn = (x: number) => Math.tan(x);
    const ast = parse('tan(x)');
    const result = detectAsymptotes(fn, -2, 2, ast);
    const vertical = result.filter((a) => a.type === 'vertical');
    expect(vertical.length).toBeGreaterThan(0);
  });

  it('should NOT detect horizontal asymptote for sin(x) (trigonometric)', () => {
    const fn = (x: number) => Math.sin(x);
    const ast = parse('sin(x)');
    // Test with various viewport bounds to ensure no false positives
    const viewports = [
      [-10, 10],
      [-100, 100],
      [-1000, 1000],
      [0, 2 * Math.PI],
      [-2 * Math.PI, 2 * Math.PI],
    ];
    for (const [xMin, xMax] of viewports) {
      const result = detectAsymptotes(fn, xMin, xMax, ast);
      const horizontal = result.filter((a) => a.type === 'horizontal');
      expect(horizontal.length).toBe(0);
    }
  });

  it('should NOT detect horizontal asymptote for cos(x) (trigonometric)', () => {
    const fn = (x: number) => Math.cos(x);
    const ast = parse('cos(x)');
    const viewports = [
      [-10, 10],
      [-100, 100],
      [-1000, 1000],
      [0, 2 * Math.PI],
      [-2 * Math.PI, 2 * Math.PI],
    ];
    for (const [xMin, xMax] of viewports) {
      const result = detectAsymptotes(fn, xMin, xMax, ast);
      const horizontal = result.filter((a) => a.type === 'horizontal');
      expect(horizontal.length).toBe(0);
    }
  });

  it('should NOT detect horizontal asymptote for sin(x) + 0.1x (trigonometric)', () => {
    const fn = (x: number) => Math.sin(x) + 0.1 * x;
    const ast = parse('sin(x) + 0.1*x');
    const result = detectAsymptotes(fn, -100, 100, ast);
    const horizontal = result.filter((a) => a.type === 'horizontal');
    expect(horizontal.length).toBe(0);
  });

  it('should NOT detect horizontal asymptote for tan(x) (trigonometric)', () => {
    const fn = (x: number) => Math.tan(x);
    const ast = parse('tan(x)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const horizontal = result.filter((a) => a.type === 'horizontal');
    expect(horizontal.length).toBe(0);
  });

  it('should NOT detect oblique asymptote for sin(x)', () => {
    const fn = (x: number) => Math.sin(x);
    const ast = parse('sin(x)');
    const result = detectAsymptotes(fn, -100, 100, ast);
    const oblique = result.filter((a) => a.type === 'oblique');
    expect(oblique.length).toBe(0);
  });

  it('should detect oblique asymptote for (x^2+1)/x = x + 1/x', () => {
    const fn = (x: number) => (x * x + 1) / x;
    const ast = parse('(x^2+1)/x');
    const result = detectAsymptotes(fn, -100, 100, ast);
    const oblique = result.filter((a) => a.type === 'oblique');
    expect(oblique.length).toBeGreaterThan(0);
  });

  it('should NOT flag a removable hole as a vertical asymptote: (x^2-1)/(x-1) at x=1', () => {
    const fn = (x: number) => (x * x - 1) / (x - 1);
    const ast = parse('(x^2-1)/(x-1)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const vertical = result.filter((a) => a.type === 'vertical');
    expect(vertical.some((a) => Math.abs(a.value - 1) < 0.1)).toBe(false);
  });

  it('should NOT produce a bogus oblique y=x+1 for the removable-hole identity (x^2-1)/(x-1)', () => {
    const fn = (x: number) => (x * x - 1) / (x - 1);
    const ast = parse('(x^2-1)/(x-1)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const oblique = result.filter((a) => a.type === 'oblique');
    expect(oblique.length).toBe(0);
  });

  it('should detect horizontal asymptote y=2 for (2x^2+1)/(x^2-1)', () => {
    const fn = (x: number) => (2 * x * x + 1) / (x * x - 1);
    const ast = parse('(2x^2+1)/(x^2-1)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const horizontal = result.filter((a) => a.type === 'horizontal');
    expect(horizontal.length).toBeGreaterThan(0);
    expect(horizontal.some((a) => Math.abs(a.value - 2) < 0.01)).toBe(true);
  });

  it('should NOT produce a bogus near-zero-slope oblique for (2x^2+1)/(x^2-1) once its horizontal is found', () => {
    const fn = (x: number) => (2 * x * x + 1) / (x * x - 1);
    const ast = parse('(2x^2+1)/(x^2-1)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const oblique = result.filter((a) => a.type === 'oblique');
    expect(oblique.length).toBe(0);
  });

  it('should still detect the real vertical poles for (2x^2+1)/(x^2-1) at x=+-1', () => {
    const fn = (x: number) => (2 * x * x + 1) / (x * x - 1);
    const ast = parse('(2x^2+1)/(x^2-1)');
    const result = detectAsymptotes(fn, -10, 10, ast);
    const vertical = result.filter((a) => a.type === 'vertical');
    expect(vertical.some((a) => Math.abs(a.value - 1) < 0.1)).toBe(true);
    expect(vertical.some((a) => Math.abs(a.value + 1) < 0.1)).toBe(true);
  });
});

describe('detectAsymptotes memoization', () => {
  it('returns the same array reference on a repeated call with the same ast/fn and viewport', () => {
    const fn = (x: number) => 1 / x;
    const ast = parse('1/x');
    const first = detectAsymptotes(fn, -1000, 1000, ast);
    const second = detectAsymptotes(fn, -1000, 1000, ast);
    expect(second).toBe(first);
  });

  it('computes a fresh result for a different ast even if structurally identical', () => {
    const fn = (x: number) => 1 / x;
    const astA = parse('1/x');
    const astB = parse('1 / x '); // different source text -> different cache entry, different AST object
    const first = detectAsymptotes(fn, -1000, 1000, astA);
    const second = detectAsymptotes(fn, -1000, 1000, astB);
    expect(second).not.toBe(first);
    expect(second).toEqual(first);
  });

  it('re-detects at full resolution after zooming far in, instead of reusing a stale coarse result', () => {
    // 1 + 1/(x - 500.5): at the wide [-1000, 1000] request, the padded sweep samples on
    // whole-integer x (padXMin = -1000 - 3000 = -4000, step = 1), so the two samples
    // straddling the pole (500 and 501) give -1 and 3: a sign change but no jump 100 times
    // the curve's typical size (~1), which detectVertical doesn't treat as a pole. The wide
    // call is expected to miss it.
    const c = 500.5;
    const fn = (x: number) => 1 + 1 / (x - c);
    const ast = parse('1+1/(x-500.5)');

    const wide = detectAsymptotes(fn, -1000, 1000, ast);
    expect(wide.some((a) => a.type === 'vertical' && Math.abs(a.value - c) < 0.5)).toBe(false);

    // Zooming into a tight window around the pole shrinks the requested range to well
    // under 1/3 of the range the cached (coarse) result was computed for, so it must
    // be recomputed at full density rather than just filtering the stale wide result.
    const tight = detectAsymptotes(fn, 500, 501, ast);
    expect(tight.some((a) => a.type === 'vertical' && Math.abs(a.value - c) < 0.01)).toBe(true);
  });

  it('keys the cache by variant: the same tan(x) ast in rad vs deg gives different poles', () => {
    const ast = parse('tan(x)');
    const vertical = (unit: 'rad' | 'deg') =>
      detectAsymptotes((x) => evaluate(ast, { x }, unit), -10, 10, ast, unit)
        .filter((a) => a.type === 'vertical')
        .map((a) => a.value);
    expect(vertical('rad')).toHaveLength(6);
    expect(vertical('deg')).toEqual([]);
  });
});

describe('asymptote-detector: piecewise if()', () => {
  const run = (src: string, a = -10, b = 10) => {
    const ast = parse(src);
    return detectAsymptotes((x) => evaluate(ast, { x }), a, b, ast).filter(
      (s) => s.type === 'vertical',
    );
  };

  it('a finite jump is not a vertical asymptote', () => {
    expect(run('if(x < 0, -1, 1)')).toEqual([]);
    expect(run('if(x < 1, x^2, x + 5)', -7.3, 9.1)).toEqual([]);
  });

  it('a pole kept by the active branch still is', () => {
    const v = run('if(x != 2, 3/(x-2), 4)');
    expect(v.length).toBe(1);
    expect(v[0].value).toBeCloseTo(2, 6);
    const w = run('if(x < 1, 1/x, x + 5)');
    expect(w.map((s) => Math.abs(Math.round(s.value * 1e6) / 1e6))).toEqual([0]);
  });

  describe('with a {cond} domain', () => {
    const gated = (body: string, cond: string) => {
      const ast = parse(`if(${cond},${body})`);
      const compiled = compileExpression(ast);
      return {
        fn: (x: number) => compiled(x, 0),
        ast,
        domain: domainBounds(parse(cond), 'x'),
      };
    };
    const verticals = (body: string, cond: string, withDomain = true) => {
      const g = gated(body, cond);
      return detectAsymptotes(g.fn, -10, 10, g.ast, '', withDomain ? g.domain : null)
        .filter((a) => a.type === 'vertical')
        .map((a) => a.value);
    };

    it.each([
      ['1/x', 'x >= 0.0001'],
      ['1/x', '0.0001 < x < 5'],
    ])('drops the finite steep edge of %s {%s}', (body, cond) => {
      expect(verticals(body, cond, false).length).toBeGreaterThan(0);
      expect(verticals(body, cond)).toEqual([]);
    });

    it.each([
      ['tan(x)', '-pi/2 < x < pi/2', [-Math.PI / 2, Math.PI / 2]],
      ['ln(x)', 'x > 0', [0]],
      ['1/x', 'x > 0', [0]],
      ['1/(x-1)', 'x > 1', [1]],
    ])('keeps the pole the curve approaches at the open edge of %s {%s}', (body, cond, want) => {
      expect(verticals(body, cond, false)).toHaveLength(want.length);
      const got = verticals(body, cond);
      expect(got).toHaveLength(want.length);
      got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 4));
    });

    it('keeps a pole strictly inside the domain and drops one outside it', () => {
      const inside = verticals('1/(x-2)', '0 <= x <= 5');
      expect(inside).toHaveLength(1);
      expect(inside[0]).toBeCloseTo(2, 6);
      expect(verticals('1/(x-2)', '-5 <= x <= 1')).toEqual([]);
    });
  });
});

describe('asymptote-detector: shapes and accuracy', () => {
  const eqs = (src: string, a: number, b: number) => {
    const ast = parse(src);
    const f = compileExpression(ast);
    return detectAsymptotes((x) => f(x, 0), a, b, ast).map((s) => s.equation);
  };

  it.each([
    ['1/x', -1, 1, ['x = 0']],
    ['1/(x-1)', 0, 3, ['x = 1']],
    ['1/sin(x)', -7, 7, ['x = -6.2832', 'x = -3.1416', 'x = 0', 'x = 3.1416', 'x = 6.2832']],
  ] as const)('a pole on a sample node is reported once: %s on [%d, %d]', (src, a, b, want) => {
    expect(eqs(src, a, b).filter((e) => e.startsWith('x'))).toEqual(want);
  });

  it.each([
    ['tan(x)/1000', -5, 5, ['x = -4.7124', 'x = -1.5708', 'x = 1.5708', 'x = 4.7124']],
    ['0.001/(x-1.2345)', -10, 10, ['x = 1.2345']],
  ] as const)('a small-amplitude pole is found: %s', (src, a, b, want) => {
    expect(eqs(src, a, b).filter((e) => e.startsWith('x'))).toEqual(want);
  });

  it.each([
    ['e^x', ['y = 0']],
    ['exp(x)', ['y = 0']],
    ['e^(-x^2)', ['y = 0']],
    ['2^x', ['y = 0']],
    ['atan(x)', ['y = 1.5708', 'y = -1.5708']],
    ['tanh(x)', ['y = 1', 'y = -1']],
    ['sin(1/x)', ['y = 0']],
    ['sqrt(x^2+1)', ['y = x', 'y = -x']],
    ['x+sqrt(x^2+1)', ['y = 0', 'y = 2x']],
    ['atan(x)+x', ['y = x + 1.5708', 'y = x - 1.5708']],
  ])('non-rational %s has %j', (src, want) => {
    expect(eqs(src, -10, 10)).toEqual(want);
  });

  it.each(['5', 'x/abs(x)', 'ln(x)+1000', 'x^0.01', 'x+sin(x)', 'x^0.9', 'abs(x)'])(
    '%s has no horizontal or oblique asymptote',
    (src) => {
      expect(eqs(src, -10, 10).filter((e) => e.startsWith('y'))).toEqual([]);
    },
  );

  it('sin(x) + 0.1x on [0, 2pi] (fit nodes on multiples of pi) has no oblique', () => {
    expect(eqs('sin(x)+0.1x', 0, 2 * Math.PI)).toEqual([]);
  });

  it.each([
    ['(x^2+1)/x', -1, 1, 1, 0],
    ['(x^2+5)/x', -1, 1, 1, 0],
    ['(x^2+1)/(x-1)', -5, 5, 1, 1],
    ['x^3/(x^2+1)', -10, 10, 1, 0],
    ['(2x^2-3x+1)/(x+2)', -10, 10, 2, -7],
  ] as const)('oblique of %s on [%d, %d] is y = %dx + %d to 1e-6', (src, a, b, m, c) => {
    const ast = parse(src);
    const f = compileExpression(ast);
    const ob = detectAsymptotes((x) => f(x, 0), a, b, ast).filter((s) => s.type === 'oblique');
    expect(ob).toHaveLength(1);
    expect(Math.abs(ob[0].value - m)).toBeLessThan(1e-6);
    expect(Math.abs(ob[0].intercept! - c)).toBeLessThan(1e-6);
  });

  it('labels the oblique without "1x" or "+ -"', () => {
    expect(eqs('(x^2+1)/(x-1)', -5, 5)).toContain('y = x + 1');
    expect(eqs('(2x^2-3x+1)/(x+2)', -10, 10)).toContain('y = 2x - 7');
  });
});

describe('vertical asymptotes vs double overflow', () => {
  const verticals = (src: string, lo: number, hi: number) => {
    const ast = parse(src);
    const c = compileExpression(ast);
    return detectAsymptotes((x) => c(x, 0), lo, hi, ast)
      .filter((a) => a.type === 'vertical')
      .map((a) => a.value);
  };

  it('draws none where a finite function only overflows: e^(x^2), e^x', () => {
    expect(verticals('e^(x^2)', -30, 30)).toEqual([]);
    expect(verticals('e^x', 0, 1000)).toEqual([]);
  });

  it('puts the asymptote of e^(1/x) at 0, not where it overflows (x = 1/709.78)', () => {
    const v = verticals('e^(1/x)', -3, 3);
    expect(v.length).toBe(1);
    expect(Math.abs(v[0])).toBeLessThan(1e-9);
  });

  it('keeps poles whose own overflow is only ULPs wide: 1/x^2, 1/(x-1)^2', () => {
    expect(verticals('1/x^2', -10, 10).map((v) => Math.abs(v) < 1e-9)).toEqual([true]);
    expect(verticals('1/(x-1)^2', -7, 13)).toEqual([1]);
  });

  it.each([
    ['sqrt(x)-0.1', -10, 10],
    ['sqrt(x)-0.2', -10, 10],
    ['sqrt(x-2)-0.1', -10, 10],
    ['sqrt(x)-0.1', -1, 1],
    ['sqrt(x)-0.1', -100, 100],
    ['x^(1/3)-0.1', -10, 10],
    ['x^(1/4)-0.1', -10, 10],
  ])('draws none where the curve ends at a finite value: %s on [%d, %d]', (s, lo, hi) => {
    expect(verticals(s, lo, hi)).toEqual([]);
  });

  it.each(['ln(x)', 'ln(x)+5', 'sqrt(-ln(x))', '1/sqrt(x)-3', 'x^(-0.2)', '1/ln(x+1)'])(
    'keeps the slow-growing asymptote of %s at 0',
    (s) => {
      expect(verticals(s, -10, 10)).toContainEqual(expect.closeTo(0, 6));
    },
  );
});
