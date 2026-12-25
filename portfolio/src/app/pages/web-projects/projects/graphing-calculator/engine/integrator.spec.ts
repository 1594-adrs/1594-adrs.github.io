import { describe, it, expect } from 'vitest';
import { integrate } from './integrator';

describe('integrator', () => {
  it('should compute integral of x^2 from 0 to 1 ≈ 1/3', () => {
    const result = integrate((x) => x * x, 0, 1);
    expect(result).toBeCloseTo(1 / 3, 3);
  });

  it('should compute integral of sin(x) from 0 to π ≈ 2', () => {
    const result = integrate(Math.sin, 0, Math.PI);
    expect(result).toBeCloseTo(2, 3);
  });

  it('should compute integral of x^3 from -1 to 1 ≈ 0 (symmetric odd)', () => {
    const result = integrate((x) => x * x * x, -1, 1);
    expect(result).toBeCloseTo(0, 3);
  });

  it('should return 0 for equal bounds', () => {
    const result = integrate((x) => x * x, 3, 3);
    expect(result).toBe(0);
  });

  it('should handle negative interval (reversed bounds)', () => {
    const result = integrate((x) => x * x, 1, 0);
    expect(result).toBeCloseTo(-1 / 3, 3);
  });

  it('should compute integral of constant function', () => {
    const result = integrate(() => 5, 0, 10);
    expect(result).toBeCloseTo(50, 3);
  });

  it('should compute integral of e^x from 0 to 1 ≈ e - 1', () => {
    const result = integrate(Math.exp, 0, 1);
    expect(result).toBeCloseTo(Math.E - 1, 3);
  });

  it('should handle integrable singularity at boundary (1/sqrt(x) from 0 to 1 ≈ 2)', () => {
    const result = integrate((x) => (x === 0 ? Infinity : 1 / Math.sqrt(x)), 0, 1);
    expect(result).toBeGreaterThan(1.5);
    expect(result).toBeLessThan(2.5);
  });

  it('should return NaN when a function throws across a whole sub-interval (undefined there, not just at a point)', () => {
    // Updated for the adaptive Gauss-Kronrod integrator (quadrature.ts): the
    // old Simpson-based integrator silently skipped throwing samples and
    // approximated ~2 by ignoring the excluded band. The new integrator
    // treats a non-finite result that persists over a genuine sub-interval
    // (here [-0.01, 0.01], not just an isolated point) as outside the
    // function's domain there, matching e.g. sqrt(x) on a negative range.
    const f = (x: number) => {
      if (Math.abs(x) < 0.01) throw new Error('singularity');
      return 1;
    };
    const result = integrate(f, -1, 1);
    expect(result).toBeNaN();
  });

  it('should detect divergent integral (1/x^2 from -1 to 1)', () => {
    const f = (x: number) => (x === 0 ? Infinity : 1 / (x * x));
    const result = integrate(f, -1, 1);
    expect(result).toBe(Number.POSITIVE_INFINITY);
  });

  it('should handle function returning NaN at isolated point', () => {
    const f = (x: number) => (x === 0 ? NaN : x);
    const result = integrate(f, -1, 1);
    expect(result).toBeCloseTo(0, 3);
  });

  it('should compute integral of 1/x from 0.01 to 1 ≈ -ln(0.01)', () => {
    const result = integrate((x) => 1 / x, 0.01, 1);
    expect(result).toBeCloseTo(-Math.log(0.01), 2);
  });

  it('should compute integral of x from 0 to 10 = 50', () => {
    const result = integrate((x) => x, 0, 10);
    expect(result).toBeCloseTo(50, 2);
  });

  it('should compute integral of 1/(1+x^2) from 0 to 10 closer to atan(10) with Richardson', () => {
    const expected = Math.atan(10);
    const result = integrate((x) => 1 / (1 + x * x), 0, 10);
    expect(result).toBeCloseTo(expected, 3);
  });

  it('integrates x^-0.95 over [0, 1] to 20 (integrable, p close to 1)', () => {
    expect(integrate((x) => Math.pow(x, -0.95), 0, 1)).toBeCloseTo(20, 6);
  });

  it('returns +Infinity across the even pole of x·sec(x)^2 on [1, 2]', () => {
    expect(integrate((x) => x / Math.cos(x) ** 2, 1, 2)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('integrator bounds', () => {
  it('returns NaN for a NaN bound', () => {
    expect(integrate((x) => x, NaN, 1)).toBeNaN();
    expect(integrate((x) => x, 0, NaN)).toBeNaN();
  });
});
