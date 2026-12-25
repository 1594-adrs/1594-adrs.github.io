import { EPOCH_BOOTSTRAP } from './epoch-bootstrap.data';
import { allocate, loss, ParametricCoefficients, LawSpec } from './laws';

export interface Band {
  low: number;
  mid: number;
  high: number;
}

export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const i = Math.floor(pos);
  const frac = pos - i;
  return i + 1 < sorted.length ? sorted[i] + frac * (sorted[i + 1] - sorted[i]) : sorted[i];
}

/** 2.5 / 50 / 97.5 percentiles. */
export function band(values: readonly number[]): Band {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  return { low: quantile(s, 0.025), mid: quantile(s, 0.5), high: quantile(s, 0.975) };
}

export const EPOCH_DRAWS: readonly LawSpec[] = EPOCH_BOOTSTRAP.map(
  ([lnA, lnB, lnE, alpha, beta]) => ({
    kind: 'parametric',
    c: {
      A: Math.exp(lnA),
      B: Math.exp(lnB),
      E: Math.exp(lnE),
      alpha,
      beta,
    } satisfies ParametricCoefficients,
  }),
);

export function lossBand(N: number, D: number, draws: readonly LawSpec[] = EPOCH_DRAWS): Band {
  return band(draws.map((d) => loss(d, N, D)));
}

export function allocationBand(C: number, draws: readonly LawSpec[] = EPOCH_DRAWS) {
  const allocs = draws.map((d) => allocate(d, C));
  return {
    N: band(allocs.map((a) => a.N)),
    D: band(allocs.map((a) => a.D)),
    ratio: band(allocs.map((a) => a.D / a.N)),
    loss: band(allocs.map((a, i) => loss(draws[i], a.N, a.D))),
  };
}
