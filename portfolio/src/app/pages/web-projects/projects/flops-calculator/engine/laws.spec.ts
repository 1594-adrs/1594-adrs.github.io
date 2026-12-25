import { describe, expect, it } from 'vitest';
import {
  allocate,
  getLaw,
  LAWS,
  loss,
  optimalForParams,
  optimalForTokens,
  rangeIssues,
  withCoefficients,
} from './laws';

const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1)).toBeLessThan(tol);

describe('laws', () => {
  it('every allocation spends exactly C = 6ND', () => {
    for (const law of LAWS) {
      for (const C of [1e19, 5.76e23, 3.8e25]) {
        const a = allocate(law.spec, C);
        near(6 * a.N * a.D, C, 1e-9);
      }
    }
  });

  it('unrounded Chinchilla reproduces Approach 3 of Hoffmann et al. (Table A3, 40B at Gopher budget)', () => {
    const spec = getLaw('chinchilla-precise').spec;
    near(allocate(spec, 2.21e19).N, 4e8, 0.05);
    near(allocate(spec, 1.71e24).N, 6.7e10, 0.05);
    near(allocate(spec, 5.76e23).N, 4.0e10, 0.03);
  });

  it('the rounded Eq. 10 constants give a clearly smaller model at the same budget', () => {
    const rounded = allocate(getLaw('chinchilla-rounded').spec, 5.76e23).N;
    const precise = allocate(getLaw('chinchilla-precise').spec, 5.76e23).N;
    expect(rounded / precise).toBeLessThan(0.85);
  });

  it('Llama 3 law gives the 16.55T tokens quoted for 3.8e25 FLOP', () => {
    near(allocate(getLaw('llama3').spec, 3.8e25).D, 1.655e13, 0.03);
  });

  it('Epoch replication sits near 20 tokens per parameter at the Chinchilla budget', () => {
    const a = allocate(getLaw('epoch2024').spec, 5.76e23);
    expect(a.D / a.N).toBeGreaterThan(15);
    expect(a.D / a.N).toBeLessThan(26);
  });

  it('20:1 rule and its inverses', () => {
    const spec = getLaw('rule20').spec;
    near(optimalForParams(spec, 7e10).D, 1.4e12, 1e-6);
    near(optimalForTokens(spec, 1.4e12).N, 7e10, 1e-6);
  });

  it('optimalForParams inverts allocate for a parametric law', () => {
    const spec = getLaw('epoch2024').spec;
    const a = allocate(spec, 1e24);
    near(optimalForParams(spec, a.N).C, 1e24, 1e-6);
    near(optimalForTokens(spec, a.D).C, 1e24, 1e-6);
  });

  it('every law inverts to the requested N and D, also at extreme sizes', () => {
    for (const { spec } of LAWS) {
      for (const size of [1e3, 1e9, 1e16]) {
        near(optimalForParams(spec, size).N, size, 1e-9);
        near(optimalForTokens(spec, size).D, size, 1e-9);
      }
    }
  });

  it('Kaplan joint law tends to L(N) when data is unlimited', () => {
    const spec = getLaw('kaplan2020').spec;
    near(loss(spec, 1e9, 1e30), Math.pow(6.4e13 / 1e9, 0.076), 1e-6);
  });

  it('allocation-only laws have no loss', () => {
    expect(loss(getLaw('llama3').spec, 1e9, 1e10)).toBeNaN();
  });

  it('flags points outside the fitted range with the factor', () => {
    const issues = rangeIssues(getLaw('epoch2024').range, { N: 4.05e11, D: 1e11, C: 3.8e25 });
    expect(issues.map((i) => i.variable)).toEqual(['N', 'C']);
    near(issues[0].factor, 4.05e11 / 1.6e10, 1e-9);
  });

  it('coefficient overrides ignore unknown and invalid keys', () => {
    const spec = withCoefficients(getLaw('epoch2024').spec, { E: 2, foo: 3, alpha: -1 });
    expect(spec.kind === 'parametric' && spec.c.E).toBe(2);
    expect(spec.kind === 'parametric' && spec.c.alpha).toBe(0.3478);
  });
});
