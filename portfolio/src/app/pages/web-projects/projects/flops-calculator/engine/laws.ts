export interface ParametricCoefficients {
  E: number;
  A: number;
  B: number;
  alpha: number;
  beta: number;
}

export interface KaplanCoefficients {
  Nc: number;
  Dc: number;
  alphaN: number;
  alphaD: number;
  /** N_opt = nOptCoef * (C / PF-day)^nOptExp (Kaplan Table 6). */
  nOptCoef: number;
  nOptExp: number;
}

/** D_opt = coef * C^exp (Llama 3, DeepSeek LLM); N follows from C = 6ND. */
export interface TokenPowerCoefficients {
  coef: number;
  exp: number;
}

export interface RatioCoefficients {
  tokensPerParam: number;
}

export type LawSpec =
  | { kind: 'parametric'; c: ParametricCoefficients }
  | { kind: 'kaplan'; c: KaplanCoefficients }
  | { kind: 'token-power'; c: TokenPowerCoefficients }
  | { kind: 'ratio'; c: RatioCoefficients };

export type LawStatus = 'fit' | 'heuristic';

export interface Range {
  min: number;
  max: number;
}

export interface LawRanges {
  N?: Range;
  D?: Range;
  C?: Range;
}

export interface Law {
  id: LawId;
  name: string;
  source: string;
  url: string;
  status: LawStatus;
  spec: LawSpec;
  /** Range of the runs the law was fitted on; outside it every output is an extrapolation. */
  range: LawRanges;
  /** Data, tokenizer and what N counts: absolute losses of different laws are not comparable. */
  basis: string;
}

export type LawId =
  | 'epoch2024'
  | 'chinchilla-rounded'
  | 'chinchilla-precise'
  | 'rule20'
  | 'kaplan2020'
  | 'llama3'
  | 'deepseek2024'
  | 'muennighoff2023';

export const PF_DAY = 8.64e19;

export const LAWS: readonly Law[] = [
  {
    id: 'epoch2024',
    name: 'Epoch replication (2024)',
    source: 'Besiroglu et al. 2024, Table 1',
    url: 'https://arxiv.org/abs/2404.10102',
    status: 'fit',
    spec: {
      kind: 'parametric',
      c: { E: 1.8172, A: 482.01, B: 2085.43, alpha: 0.3478, beta: 0.3658 },
    },
    range: {
      N: { min: 5.7e7, max: 1.6e10 },
      D: { min: 8.2e8, max: 3.2e11 },
      C: { min: 1.4e18, max: 1.3e22 },
    },
    basis:
      'Refit of 240 Chinchilla runs read off Fig. 4 (MassiveText, 32k SentencePiece); N includes embeddings.',
  },
  {
    id: 'chinchilla-rounded',
    name: 'Chinchilla, as printed (2022)',
    source: 'Hoffmann et al. 2022, Eq. 10',
    url: 'https://arxiv.org/abs/2203.15556',
    status: 'fit',
    spec: { kind: 'parametric', c: { E: 1.69, A: 406.4, B: 410.7, alpha: 0.34, beta: 0.28 } },
    range: {
      N: { min: 7e7, max: 1.6e10 },
      D: { min: 5e9, max: 5e11 },
      C: { min: 6e18, max: 3e21 },
    },
    basis:
      'MassiveText, 32k SentencePiece; N includes embeddings. Rounded constants: they do not reproduce the paper’s own Table A3.',
  },
  {
    id: 'chinchilla-precise',
    name: 'Chinchilla, unrounded (2022)',
    source: 'Hoffmann et al. 2022, TeX source values via Besiroglu et al. 2024',
    url: 'https://github.com/epoch-research/analyzing-chinchilla',
    status: 'fit',
    spec: {
      kind: 'parametric',
      c: { E: 1.6934, A: 406.4, B: 410.7, alpha: 0.33917084, beta: 0.2849083 },
    },
    range: {
      N: { min: 7e7, max: 1.6e10 },
      D: { min: 5e9, max: 5e11 },
      C: { min: 6e18, max: 3e21 },
    },
    basis: 'Same fit as Eq. 10 with the digits the paper rounded away.',
  },
  {
    id: 'rule20',
    name: '20 tokens per parameter',
    source: 'Chinchilla 70B trained on 1.4T tokens (Hoffmann et al. 2022)',
    url: 'https://arxiv.org/abs/2203.15556',
    status: 'heuristic',
    spec: { kind: 'ratio', c: { tokensPerParam: 20 } },
    range: {},
    basis:
      'Rule of thumb from Approaches 1–2 and the Chinchilla model, not from the parametric fit.',
  },
  {
    id: 'kaplan2020',
    name: 'Kaplan et al. (2020)',
    source: 'Kaplan et al. 2020, Eq. 1.5, Tables 2 and 6',
    url: 'https://arxiv.org/abs/2001.08361',
    status: 'fit',
    spec: {
      kind: 'kaplan',
      c: { Nc: 6.4e13, Dc: 1.8e13, alphaN: 0.076, alphaD: 0.103, nOptCoef: 1.3e9, nOptExp: 0.73 },
    },
    range: { N: { min: 768, max: 1.5e9 }, D: { min: 2.2e7, max: 2.3e10 } },
    basis:
      'WebText2, 50,257-token BPE; N excludes embeddings. N_opt from Table 6 (C_min in PF-days); D from C = 6ND (≈1.1e10·C^0.27), not Table 6’s D_opt row (2e10).',
  },
  {
    id: 'llama3',
    name: 'Llama 3 (2024)',
    source: 'Grattafiori et al. 2024, Sec. 3.2.1, Fig. 3',
    url: 'https://arxiv.org/abs/2407.21783',
    status: 'fit',
    spec: { kind: 'token-power', c: { coef: 0.299, exp: 0.537 } },
    range: { N: { min: 4e7, max: 1.6e10 }, C: { min: 6e18, max: 1e22 } },
    basis:
      'Meta’s data mix, 128k tokenizer. Fig. 3 coefficients; the rounded (0.53, 0.29) in the text give 10.5T, not 16.55T.',
  },
  {
    id: 'deepseek2024',
    name: 'DeepSeek LLM (2024)',
    source: 'DeepSeek-AI 2024, Eq. 4',
    url: 'https://arxiv.org/abs/2401.02954',
    status: 'fit',
    spec: { kind: 'token-power', c: { coef: 5.8316, exp: 0.4757 } },
    range: { C: { min: 1e17, max: 3e20 } },
    basis:
      'DeepSeek’s data; model scale measured as non-embedding FLOPs per token (shown here as N = C / 6D).',
  },
  {
    id: 'muennighoff2023',
    name: 'Muennighoff et al. (2023), C4 base',
    source: 'Muennighoff et al. 2023, Appendix B',
    url: 'https://arxiv.org/abs/2305.16264',
    status: 'fit',
    spec: {
      kind: 'parametric',
      c: {
        E: Math.exp(0.6254804),
        A: Math.exp(6.255414),
        B: Math.exp(7.3049974),
        alpha: 0.3526596,
        beta: 0.3526596,
      },
    },
    range: { N: { min: 7e6, max: 9e9 }, D: { min: 1e8, max: 9e11 } },
    basis: 'C4, GPT-2 tokenizer, alpha = beta. Base of the data-constrained law.',
  },
];

export const DEFAULT_LAW_ID: LawId = 'epoch2024';

export function getLaw(id: LawId): Law {
  return LAWS.find((l) => l.id === id) ?? LAWS[0];
}

export function hasLoss(spec: LawSpec): boolean {
  return spec.kind === 'parametric' || spec.kind === 'kaplan';
}

export function parametricLoss(c: ParametricCoefficients, N: number, D: number): number {
  return c.E + c.A / Math.pow(N, c.alpha) + c.B / Math.pow(D, c.beta);
}

/** Pre-training loss in nats per token, in the units of the law's own data and tokenizer; NaN when the law has none. */
export function loss(spec: LawSpec, N: number, D: number): number {
  if (spec.kind === 'parametric') return parametricLoss(spec.c, N, D);
  if (spec.kind === 'kaplan') {
    const { Nc, Dc, alphaN, alphaD } = spec.c;
    return Math.pow(Math.pow(Nc / N, alphaN / alphaD) + Dc / D, alphaD);
  }
  return NaN;
}

export interface Allocation {
  N: number;
  D: number;
  C: number;
}

/** Compute-optimal split of a budget C (FLOP) under C = 6ND (Hoffmann et al. 2022, Eq. 4 for parametric laws). */
export function allocate(spec: LawSpec, C: number): Allocation {
  let N: number;
  switch (spec.kind) {
    case 'parametric': {
      const { A, B, alpha, beta } = spec.c;
      const G = Math.pow((alpha * A) / (beta * B), 1 / (alpha + beta));
      N = G * Math.pow(C / 6, beta / (alpha + beta));
      break;
    }
    case 'kaplan':
      N = spec.c.nOptCoef * Math.pow(C / PF_DAY, spec.c.nOptExp);
      break;
    case 'token-power':
      N = C / (6 * spec.c.coef * Math.pow(C, spec.c.exp));
      break;
    case 'ratio':
      N = Math.sqrt(C / (6 * spec.c.tokensPerParam));
      break;
  }
  return { N, D: C / (6 * N), C };
}

/** Budget whose optimal model has size N (or dataset size D): both are a power of C in every law, so two points give it. */
function solveBudget(spec: LawSpec, target: number, key: 'N' | 'D'): Allocation {
  const from = allocate(spec, 1e20);
  const to = allocate(spec, 1e25);
  const exponent = Math.log(to[key] / from[key]) / Math.log(to.C / from.C);
  return allocate(spec, from.C * Math.pow(target / from[key], 1 / exponent));
}

/** Tokens that make a model of N parameters compute-optimal. */
export function optimalForParams(spec: LawSpec, N: number): Allocation {
  return solveBudget(spec, N, 'N');
}

/** Parameters that make a dataset of D tokens compute-optimal. */
export function optimalForTokens(spec: LawSpec, D: number): Allocation {
  return solveBudget(spec, D, 'D');
}

export interface RangeIssue {
  variable: 'N' | 'D' | 'C';
  value: number;
  range: Range;
  /** How far outside, as a multiplicative factor (>1). */
  factor: number;
}

export function rangeIssues(
  range: LawRanges,
  point: Partial<Record<'N' | 'D' | 'C', number>>,
): RangeIssue[] {
  const issues: RangeIssue[] = [];
  for (const variable of ['N', 'D', 'C'] as const) {
    const r = range[variable];
    const value = point[variable];
    if (!r || value === undefined || !Number.isFinite(value)) continue;
    if (value < r.min) issues.push({ variable, value, range: r, factor: r.min / value });
    else if (value > r.max) issues.push({ variable, value, range: r, factor: value / r.max });
  }
  return issues;
}

export function coefficientsOf(spec: LawSpec): Record<string, number> {
  return { ...spec.c } as Record<string, number>;
}

/** Same law kind with some coefficients replaced; unknown or non-finite keys are ignored. */
export function withCoefficients(spec: LawSpec, overrides: Record<string, number>): LawSpec {
  const c = { ...spec.c } as Record<string, number>;
  for (const [k, v] of Object.entries(overrides)) {
    if (k in c && Number.isFinite(v) && v > 0) c[k] = v;
  }
  return { kind: spec.kind, c } as unknown as LawSpec;
}
