import { ParametricCoefficients } from './laws';

/** Muennighoff et al. 2023 (arXiv 2305.16264), Appendix A. */
export const R_STAR_D = 15.387756;
export const R_STAR_N = 5.309743;

/** Eq. 5/13: value of U unique units seen 1 + repeats times, with decay constant rStar. */
export function effectiveUnits(unique: number, repeats: number, rStar: number): number {
  if (repeats <= 0) return unique;
  return unique + unique * rStar * (1 - Math.exp(-repeats / rStar));
}

export interface DataConstrainedResult {
  epochs: number;
  effectiveTokens: number;
  effectiveParams: number;
  loss: number;
  /** Loss of the same N, D if every token were new. */
  freshLoss: number;
}

/** Eq. 14-15 with the given base law. */
export function dataConstrained(
  c: ParametricCoefficients,
  N: number,
  D: number,
  uniqueTokens: number,
): DataConstrainedResult {
  const UD = Math.min(uniqueTokens, D);
  const RD = D / UD - 1;
  const effectiveTokens = effectiveUnits(UD, RD, R_STAR_D);
  const G = Math.pow((c.alpha * c.A) / (c.beta * c.B), 1 / (c.alpha + c.beta));
  const UN = Math.min(Math.pow(UD * G, c.beta / c.alpha) * G, N);
  const RN = Math.max(N / UN - 1, 0);
  const effectiveParams = effectiveUnits(UN, RN, R_STAR_N);
  const l = (n: number, d: number) => c.E + c.A / Math.pow(n, c.alpha) + c.B / Math.pow(d, c.beta);
  return {
    epochs: D / UD,
    effectiveTokens,
    effectiveParams,
    loss: l(effectiveParams, effectiveTokens),
    freshLoss: l(N, D),
  };
}
