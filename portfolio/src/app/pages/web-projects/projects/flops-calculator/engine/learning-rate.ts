export type ScheduleKind = 'cosine' | 'wsd' | 'constant' | 'inverse-sqrt';

export interface Schedule {
  kind: ScheduleKind;
  peak: number;
  warmupSteps: number;
  totalSteps: number;
  /** Final learning rate as a fraction of the peak (cosine, WSD). */
  floor: number;
  /** WSD: fraction of the steps spent decaying at the end. */
  decayFraction: number;
}

/** Learning rate at a step; warm-up is linear from 0 in every schedule. */
export function learningRate(s: Schedule, step: number): number {
  const w = Math.max(0, s.warmupSteps);
  if (step < w) return (s.peak * step) / w;
  const min = s.peak * s.floor;
  switch (s.kind) {
    case 'constant':
      return s.peak;
    case 'inverse-sqrt':
      return s.peak * Math.sqrt(Math.max(w, 1) / Math.max(step, 1));
    case 'cosine': {
      const p = Math.min(1, (step - w) / Math.max(1, s.totalSteps - w));
      return min + 0.5 * (s.peak - min) * (1 + Math.cos(Math.PI * p));
    }
    case 'wsd': {
      const decayStart = s.totalSteps * (1 - s.decayFraction);
      if (step < decayStart) return s.peak;
      const p = Math.min(1, (step - decayStart) / Math.max(1, s.totalSteps - decayStart));
      return s.peak - (s.peak - min) * p;
    }
  }
}

/** DeepSeek LLM (arXiv 2401.02954, Eq. 1), C = non-embedding training FLOPs, fitted on 1e17-2e19. FIT. */
export function deepseekPeakLr(compute: number): number {
  return 0.3118 * Math.pow(compute, -0.125);
}

/** Same paper, optimal batch in tokens. FIT. */
export function deepseekBatchTokens(compute: number): number {
  return 0.292 * Math.pow(compute, 0.3271);
}

/** Porian et al. 2024 (arXiv 2406.19146, Sec. 3.5), N = linear-layer parameters, swept 5M-220M. FIT. */
export function porianPeakLr(params: number): number {
  return 3.7 * Math.pow(params, -0.36);
}

/** Malladi et al. 2022 (arXiv 2205.10287, Def. 5.2): with Adam, batch x k -> learning rate x sqrt(k). */
export function sqrtScaledLr(lr: number, fromBatch: number, toBatch: number): number {
  return lr * Math.sqrt(toBatch / fromBatch);
}

/** Goyal et al. 2017 (arXiv 1706.02677): with SGD, batch x k -> learning rate x k. */
export function linearScaledLr(lr: number, fromBatch: number, toBatch: number): number {
  return (lr * toBatch) / fromBatch;
}

export interface PublishedSchedule {
  model: string;
  params: number;
  peak: number;
  shape: string;
  source: string;
}

export const PUBLISHED_SCHEDULES: readonly PublishedSchedule[] = [
  {
    model: 'GPT-3 125M',
    params: 1.25e8,
    peak: 6e-4,
    shape: 'Warm-up 375M tokens, cosine to 10%',
    source: 'Brown et al. 2020, Table 2.1',
  },
  {
    model: 'GPT-3 1.3B',
    params: 1.3e9,
    peak: 2e-4,
    shape: 'Same',
    source: 'Brown et al. 2020, Table 2.1',
  },
  {
    model: 'GPT-3 13B',
    params: 1.3e10,
    peak: 1e-4,
    shape: 'Same',
    source: 'Brown et al. 2020, Table 2.1',
  },
  {
    model: 'GPT-3 175B',
    params: 1.75e11,
    peak: 6e-5,
    shape: 'Same',
    source: 'Brown et al. 2020, Table 2.1',
  },
  {
    model: 'Gopher 280B',
    params: 2.8e11,
    peak: 4e-5,
    shape: '1,500 warm-up steps, cosine to 10%',
    source: 'Rae et al. 2021, Table 1',
  },
  {
    model: 'Chinchilla 70B',
    params: 7e10,
    peak: 1e-4,
    shape: 'As Gopher, AdamW',
    source: 'Hoffmann et al. 2022',
  },
  {
    model: 'Llama 2 7B',
    params: 7e9,
    peak: 3e-4,
    shape: '2,000 warm-up steps, cosine to 10%',
    source: 'Touvron et al. 2023, Sec. 2.2',
  },
  {
    model: 'Llama 2 70B',
    params: 7e10,
    peak: 1.5e-4,
    shape: 'Same',
    source: 'Touvron et al. 2023, Sec. 2.2',
  },
  {
    model: 'Llama 3 405B',
    params: 4.05e11,
    peak: 8e-5,
    shape: '8,000 warm-up steps, cosine to 8e-7, final linear anneal',
    source: 'Grattafiori et al. 2024, Sec. 3.4.1',
  },
  {
    model: 'DeepSeek-V3',
    params: 3.7e10,
    peak: 2.2e-4,
    shape: 'Warm-up, constant to 10T tokens, cosine to 2.2e-5, two flat steps',
    source: 'DeepSeek-AI 2024, Sec. 4.2 (37B active)',
  },
];
