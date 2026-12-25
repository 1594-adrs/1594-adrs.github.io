import { describe, expect, it } from 'vitest';
import { inferenceOptimal } from './inference-optimal';
import { optimalForParams, ParametricCoefficients, parametricLoss } from './laws';

/** Constants used by Sardana et al. 2024 (App. A, footnote 2). */
const SARDANA: ParametricCoefficients = { E: 1.69, A: 406.4, B: 410.7, alpha: 0.336, beta: 0.283 };
const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1)).toBeLessThan(tol);

describe('inference-optimal (Sardana et al. 2024, Table 2)', () => {
  it('reproduces the Chinchilla-style 1B reference model', () => {
    const D = optimalForParams({ kind: 'parametric', c: SARDANA }, 1e9).D;
    near(D, 2.74e10, 0.02);
    expect(parametricLoss(SARDANA, 1e9, D)).toBeCloseTo(2.53, 2);
  });

  for (const [N0, D0, Dinf, N, D, cut] of [
    [1e9, 2.74e10, 5e10, 6.33e8, 4.68e10, 0.091],
    [7e9, 2.76e11, 2e11, 5.4e9, 3.67e11, 0.026],
    [1.3e10, 5.77e11, 1e12, 8.32e9, 9.67e11, 0.085],
  ]) {
    it(`${N0 / 1e9}B model with ${Dinf / 1e9}B inference tokens`, () => {
      const r = inferenceOptimal(SARDANA, N0, D0, Dinf);
      near(r.N, N, 0.03);
      near(r.D, D, 0.03);
      expect(Math.abs(r.reduction - cut)).toBeLessThan(0.006);
    });
  }

  it('without inference the compute-optimal model is already optimal', () => {
    const D = optimalForParams({ kind: 'parametric', c: SARDANA }, 1e10).D;
    const r = inferenceOptimal(SARDANA, 1e10, D, 0);
    near(r.N, 1e10, 0.01);
    expect(Math.abs(r.reduction)).toBeLessThan(1e-4);
  });
});
