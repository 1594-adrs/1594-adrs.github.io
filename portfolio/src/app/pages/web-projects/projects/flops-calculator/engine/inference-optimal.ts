import { ParametricCoefficients, parametricLoss } from './laws';

export interface InferenceOptimalResult {
  targetLoss: number;
  N: number;
  D: number;
  /** 6ND + 2N * inferenceTokens for the reference model and for the optimum. */
  referenceTotal: number;
  optimalTotal: number;
  reduction: number;
}

/** Tokens a model of N parameters needs to reach loss l, or Infinity when it never can. */
export function tokensForLoss(c: ParametricCoefficients, N: number, l: number): number {
  const rest = l - c.E - c.A / Math.pow(N, c.alpha);
  return rest > 0 ? Math.pow(c.B / rest, 1 / c.beta) : Infinity;
}

/** Sardana et al. 2024 (arXiv 2401.00448, Eq. 3): the model of the same loss as (N0, D0) that minimises
 *  training plus lifetime inference compute, 6ND + 2N * Dinf. Solved by a log-grid scan and golden section. */
export function inferenceOptimal(
  c: ParametricCoefficients,
  N0: number,
  D0: number,
  inferenceTokens: number,
): InferenceOptimalResult {
  const targetLoss = parametricLoss(c, N0, D0);
  const total = (N: number) => 6 * N * tokensForLoss(c, N, targetLoss) + 2 * N * inferenceTokens;
  const referenceTotal = 6 * N0 * D0 + 2 * N0 * inferenceTokens;
  const nMin = Math.pow(c.A / (targetLoss - c.E), 1 / c.alpha);
  let lo = Math.log(nMin) + 1e-9;
  let hi = Math.log(N0) + Math.log(1e3);
  const f = (x: number) => total(Math.exp(x));
  const steps = 400;
  let best = lo;
  for (let i = 0; i <= steps; i++) {
    const x = lo + ((hi - lo) * i) / steps;
    if (f(x) < f(best)) best = x;
  }
  const width = (hi - lo) / steps;
  lo = Math.max(lo, best - width);
  hi = best + width;
  const g = (Math.sqrt(5) - 1) / 2;
  let a = hi - g * (hi - lo);
  let b = lo + g * (hi - lo);
  for (let i = 0; i < 100; i++) {
    if (f(a) < f(b)) {
      hi = b;
      b = a;
      a = hi - g * (hi - lo);
    } else {
      lo = a;
      a = b;
      b = lo + g * (hi - lo);
    }
  }
  const N = Math.exp((lo + hi) / 2);
  const D = tokensForLoss(c, N, targetLoss);
  const optimalTotal = 6 * N * D + 2 * N * inferenceTokens;
  return {
    targetLoss,
    N,
    D,
    referenceTotal,
    optimalTotal,
    reduction: 1 - optimalTotal / referenceTotal,
  };
}
