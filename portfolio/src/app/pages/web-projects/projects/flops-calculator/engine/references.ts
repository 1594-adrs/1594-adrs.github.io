export interface ReferenceRun {
  id: string;
  name: string;
  params: number;
  /** Active parameters per token when different from params (MoE). */
  activeParams?: number;
  tokens: number;
  /** Training compute in FLOP as reported, or an estimate when `computeKind` says so. */
  compute: number;
  computeKind: 'reported' | 'estimate';
  computeNote: string;
  presetId?: string;
  source: string;
  url: string;
}

export const REFERENCE_RUNS: readonly ReferenceRun[] = [
  {
    id: 'gpt3',
    name: 'GPT-3 175B',
    params: 1.75e11,
    tokens: 3e11,
    compute: 3.14e23,
    computeKind: 'reported',
    computeNote: 'Table D.1; itself 6ND with attention ignored',
    presetId: 'gpt3-175b',
    source: 'Brown et al. 2020',
    url: 'https://arxiv.org/abs/2005.14165',
  },
  {
    id: 'chinchilla',
    name: 'Chinchilla 70B',
    params: 7e10,
    tokens: 1.4e12,
    compute: 5.76e23,
    computeKind: 'reported',
    computeNote: 'Gopher’s budget under 6ND; 6.3e23 with the exact count (App. F)',
    presetId: 'chinchilla-70b',
    source: 'Hoffmann et al. 2022',
    url: 'https://arxiv.org/abs/2203.15556',
  },
  {
    id: 'gopher',
    name: 'Gopher 280B',
    params: 2.8e11,
    tokens: 3e11,
    compute: 6.31e23,
    computeKind: 'reported',
    computeNote: 'Table A26, includes rematerialisation',
    source: 'Rae et al. 2021',
    url: 'https://arxiv.org/abs/2112.11446',
  },
  {
    id: 'palm',
    name: 'PaLM 540B',
    params: 5.4035e11,
    tokens: 7.8e11,
    compute: 2.56e24,
    computeKind: 'reported',
    computeNote: 'Table 22, without rematerialisation',
    source: 'Chowdhery et al. 2023',
    url: 'https://jmlr.org/papers/v24/22-1144.html',
  },
  {
    id: 'llama3',
    name: 'Llama 3.1 405B',
    params: 4.05e11,
    tokens: 1.56e13,
    compute: 3.8e25,
    computeKind: 'reported',
    computeNote: 'Sec. 1; equals 6ND',
    presetId: 'llama31-405b',
    source: 'Grattafiori et al. 2024',
    url: 'https://arxiv.org/abs/2407.21783',
  },
  {
    id: 'deepseek-v3',
    name: 'DeepSeek-V3',
    params: 6.71e11,
    activeParams: 3.7e10,
    tokens: 1.48e13,
    compute: 3.3e24,
    computeKind: 'estimate',
    computeNote: 'Not reported (2.788M H800 GPU-hours); 6ND with 37B active parameters',
    presetId: 'deepseek-v3',
    source: 'DeepSeek-AI 2024',
    url: 'https://arxiv.org/abs/2412.19437',
  },
  {
    id: 'olmo2-7b',
    name: 'OLMo 2 7B',
    params: 7.3e9,
    tokens: 4e12,
    compute: 1.8e23,
    computeKind: 'estimate',
    computeNote: '6ND estimate published by the authors (Table 6)',
    presetId: 'olmo2-7b',
    source: 'OLMo et al. 2025',
    url: 'https://arxiv.org/abs/2501.00656',
  },
];

export interface Threshold {
  id: string;
  flops: number;
  label: string;
  detail: string;
  status: 'in force' | 'revoked' | 'guideline';
  url: string;
}

/** Legal texts as of 2026-12-24. Thresholds count cumulative training compute, all precisions alike. */
export const THRESHOLDS: readonly Threshold[] = [
  {
    id: 'eu-gpai',
    flops: 1e23,
    label: 'EU: indicative GPAI criterion',
    detail:
      'Commission guidelines C(2025) 7719, para. 17: models above 1e23 FLOP that generate language, images or video are indicatively general-purpose.',
    status: 'guideline',
    url: 'https://digital-strategy.ec.europa.eu/en/library/guidelines-scope-obligations-providers-general-purpose-ai-models-under-ai-act',
  },
  {
    id: 'eu-systemic',
    flops: 1e25,
    label: 'EU AI Act: systemic-risk presumption',
    detail:
      'Regulation (EU) 2024/1689, Art. 51(2). The provider must notify the Commission within two weeks (Art. 52(1)).',
    status: 'in force',
    url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
  },
  {
    id: 'us-states',
    flops: 1e26,
    label: 'California SB 53, New York RAISE Act: frontier model',
    detail:
      'Both define a frontier model as trained with more than 1e26 operations; most duties also need revenue above $500M. New York’s applies from 2027-01-01.',
    status: 'in force',
    url: 'https://assembly.state.ny.us/leg/?bn=S08828&term=2025',
  },
  {
    id: 'us-eo',
    flops: 1e26,
    label: 'US Executive Order 14110 (revoked)',
    detail:
      'Reporting threshold of 1e26 operations, revoked by Executive Order 14148 on 2025-01-20.',
    status: 'revoked',
    url: 'https://www.govinfo.gov/content/pkg/FR-2025-01-28/pdf/2025-01901.pdf',
  },
];

/** EU guidelines, para. 60: a modification above one third of the original training compute makes the modifier a provider. */
export const EU_MODIFICATION_FRACTION = 1 / 3;

/** Epoch AI, all_ai_models.csv downloaded 2026-12-24 (CC BY). Lower bounds: many models have no estimate. */
export const EPOCH_COUNTS = { above1e25: 28, above1e26: 4, date: '2026-12-24' };
