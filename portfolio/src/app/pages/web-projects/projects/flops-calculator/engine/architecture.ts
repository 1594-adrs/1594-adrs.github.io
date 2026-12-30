export type FfnType = 'gelu' | 'swiglu';

export interface MoeConfig {
  experts: number;
  active: number;
  shared: number;
  expertFfn: number;
  /** Leading layers that keep a dense FFN of size `ffn`. */
  denseLayers: number;
}

/** Multi-head latent attention (DeepSeek-V2/V3). */
export interface MlaConfig {
  qRank: number;
  kvRank: number;
  nopeDim: number;
  ropeDim: number;
  vDim: number;
}

export interface Architecture {
  layers: number;
  dModel: number;
  heads: number;
  kvHeads: number;
  headDim: number;
  ffn: number;
  ffnType: FfnType;
  vocab: number;
  tiedEmbeddings: boolean;
  context: number;
  moe?: MoeConfig;
  mla?: MlaConfig;
  /** Parameters outside the blocks (learned positions) or per layer (Transformer-XL relative projection). */
  extraParams?: number;
  extraParamsPerLayer?: number;
}

export interface ArchitecturePreset {
  id: string;
  name: string;
  arch: Architecture;
  trainingTokens: number;
  source: string;
  note?: string;
}

export const ARCHITECTURE_PRESETS: readonly ArchitecturePreset[] = [
  {
    id: 'gpt3-175b',
    name: 'GPT-3 175B',
    arch: {
      layers: 96,
      dModel: 12288,
      heads: 96,
      kvHeads: 96,
      headDim: 128,
      ffn: 49152,
      ffnType: 'gelu',
      vocab: 50257,
      tiedEmbeddings: true,
      context: 2048,
      extraParams: 2048 * 12288,
    },
    trainingTokens: 3e11,
    source: 'Brown et al. 2020, Table 2.1',
    note: 'Alternates dense and locally banded sparse attention, so the dense attention count is an upper bound.',
  },
  {
    id: 'chinchilla-70b',
    name: 'Chinchilla 70B',
    arch: {
      layers: 80,
      dModel: 8192,
      heads: 64,
      kvHeads: 64,
      headDim: 128,
      ffn: 32768,
      ffnType: 'gelu',
      vocab: 32000,
      tiedEmbeddings: true,
      context: 2048,
      extraParamsPerLayer: 8192 * 64 * 128,
    },
    trainingTokens: 1.4e12,
    source: 'Hoffmann et al. 2022, Table 4',
    note: 'Tied embeddings and the relative-position projection are assumptions that reproduce the 70B total.',
  },
  {
    id: 'llama2-7b',
    name: 'Llama 2 7B',
    arch: {
      layers: 32,
      dModel: 4096,
      heads: 32,
      kvHeads: 32,
      headDim: 128,
      ffn: 11008,
      ffnType: 'swiglu',
      vocab: 32000,
      tiedEmbeddings: false,
      context: 4096,
    },
    trainingTokens: 2e12,
    source: 'Touvron et al. 2023, Table 1; Hugging Face config',
  },
  {
    id: 'llama31-8b',
    name: 'Llama 3.1 8B',
    arch: {
      layers: 32,
      dModel: 4096,
      heads: 32,
      kvHeads: 8,
      headDim: 128,
      ffn: 14336,
      ffnType: 'swiglu',
      vocab: 128256,
      tiedEmbeddings: false,
      context: 8192,
    },
    trainingTokens: 1.5e13,
    source: 'Grattafiori et al. 2024, Table 3; model card (15T+ tokens)',
  },
  {
    id: 'llama31-70b',
    name: 'Llama 3.1 70B',
    arch: {
      layers: 80,
      dModel: 8192,
      heads: 64,
      kvHeads: 8,
      headDim: 128,
      ffn: 28672,
      ffnType: 'swiglu',
      vocab: 128256,
      tiedEmbeddings: false,
      context: 8192,
    },
    trainingTokens: 1.5e13,
    source: 'Grattafiori et al. 2024, Table 3; model card (15T+ tokens)',
  },
  {
    id: 'llama31-405b',
    name: 'Llama 3.1 405B',
    arch: {
      layers: 126,
      dModel: 16384,
      heads: 128,
      kvHeads: 8,
      headDim: 128,
      ffn: 53248,
      ffnType: 'swiglu',
      vocab: 128256,
      tiedEmbeddings: false,
      context: 8192,
    },
    trainingTokens: 1.56e13,
    source: 'Grattafiori et al. 2024, Table 3, Sec. 3.2',
  },
  {
    id: 'olmo2-7b',
    name: 'OLMo 2 7B',
    arch: {
      layers: 32,
      dModel: 4096,
      heads: 32,
      kvHeads: 32,
      headDim: 128,
      ffn: 11008,
      ffnType: 'swiglu',
      vocab: 100352,
      tiedEmbeddings: false,
      context: 4096,
    },
    trainingTokens: 4e12,
    source: 'OLMo et al. 2025, Table 3',
  },
  {
    id: 'mixtral-8x7b',
    name: 'Mixtral 8x7B',
    arch: {
      layers: 32,
      dModel: 4096,
      heads: 32,
      kvHeads: 8,
      headDim: 128,
      ffn: 14336,
      ffnType: 'swiglu',
      vocab: 32000,
      tiedEmbeddings: false,
      context: 32768,
      moe: { experts: 8, active: 2, shared: 0, expertFfn: 14336, denseLayers: 0 },
    },
    trainingTokens: NaN,
    source: 'Jiang et al. 2024; Hugging Face config (training tokens not reported)',
  },
  {
    id: 'deepseek-v3',
    name: 'DeepSeek-V3',
    arch: {
      layers: 61,
      dModel: 7168,
      heads: 128,
      kvHeads: 128,
      headDim: 128,
      ffn: 18432,
      ffnType: 'swiglu',
      vocab: 129280,
      tiedEmbeddings: false,
      context: 4096,
      moe: { experts: 256, active: 8, shared: 1, expertFfn: 2048, denseLayers: 3 },
      mla: { qRank: 1536, kvRank: 512, nopeDim: 128, ropeDim: 64, vDim: 128 },
    },
    trainingTokens: 1.48e13,
    source: 'DeepSeek-AI 2024, Sec. 4.2; Hugging Face config',
    note: 'Multi-token-prediction module not included.',
  },
  {
    id: 'gpt-oss-120b',
    name: 'gpt-oss-120b',
    arch: {
      layers: 36,
      dModel: 2880,
      heads: 64,
      kvHeads: 8,
      headDim: 64,
      ffn: 2880,
      ffnType: 'swiglu',
      vocab: 201088,
      tiedEmbeddings: false,
      context: 4096,
      moe: { experts: 128, active: 4, shared: 0, expertFfn: 2880, denseLayers: 0 },
    },
    trainingTokens: NaN,
    source:
      'OpenAI 2025, model card; Hugging Face config (training tokens and context not reported)',
    note: 'Alternating 128-token banded attention halves the real attention cost; biases and sinks ignored. OpenAI’s 5.1B active excludes the input embedding (0.58B).',
  },
];

/** `a` with `patch` applied and every dependent value kept consistent with it. */
export function editArchitecture(a: Architecture, patch: Partial<Architecture>): Architecture {
  const next: Architecture = { ...a, ...patch };
  next.kvHeads = Math.min(next.kvHeads, next.heads);
  if (next.moe) {
    next.moe = { ...next.moe, denseLayers: Math.min(next.moe.denseLayers, next.layers) };
  }
  if (a.extraParams) {
    next.extraParams = (a.extraParams * next.context * next.dModel) / (a.context * a.dModel);
  }
  if (a.extraParamsPerLayer) {
    const projection = (x: Architecture) => x.dModel * x.heads * x.headDim;
    next.extraParamsPerLayer = (a.extraParamsPerLayer * projection(next)) / projection(a);
  }
  return next;
}

export function getPreset(id: string): ArchitecturePreset | undefined {
  return ARCHITECTURE_PRESETS.find((p) => p.id === id);
}

function ffnMatrices(type: FfnType): number {
  return type === 'swiglu' ? 3 : 2;
}

function attentionParams(a: Architecture): number {
  const d = a.dModel;
  if (a.mla) {
    const m = a.mla;
    const q =
      m.qRank > 0
        ? d * m.qRank + m.qRank * a.heads * (m.nopeDim + m.ropeDim)
        : d * a.heads * (m.nopeDim + m.ropeDim);
    const kv = d * (m.kvRank + m.ropeDim) + m.kvRank * a.heads * (m.nopeDim + m.vDim);
    return q + kv + a.heads * m.vDim * d;
  }
  return d * (a.heads + 2 * a.kvHeads) * a.headDim + a.heads * a.headDim * d;
}

/** Key and value widths per head used by the score and value products. */
function attentionDims(a: Architecture): { qk: number; v: number } {
  return a.mla
    ? { qk: a.mla.nopeDim + a.mla.ropeDim, v: a.mla.vDim }
    : { qk: a.headDim, v: a.headDim };
}

export interface ParamCount {
  total: number;
  /** Parameters touched per token (MoE: routed experts only). */
  active: number;
  embedding: number;
  attention: number;
  ffnTotal: number;
  ffnActive: number;
  norms: number;
}

export function countParams(a: Architecture): ParamCount {
  const d = a.dModel;
  const L = a.layers;
  const attention = L * (attentionParams(a) + (a.extraParamsPerLayer ?? 0));
  const k = ffnMatrices(a.ffnType);
  let ffnTotal: number;
  let ffnActive: number;
  if (a.moe) {
    const m = a.moe;
    const dense = m.denseLayers * k * d * a.ffn;
    const moeLayers = L - m.denseLayers;
    ffnTotal = dense + moeLayers * ((m.experts + m.shared) * k * d * m.expertFfn + d * m.experts);
    ffnActive = dense + moeLayers * ((m.active + m.shared) * k * d * m.expertFfn + d * m.experts);
  } else {
    ffnTotal = ffnActive = L * k * d * a.ffn;
  }
  const embedding = a.vocab * d * (a.tiedEmbeddings ? 1 : 2) + (a.extraParams ?? 0);
  const norms = (2 * L + 1) * d;
  const fixed = attention + embedding + norms;
  return {
    total: fixed + ffnTotal,
    active: fixed + ffnActive,
    embedding,
    attention,
    ffnTotal,
    ffnActive,
    norms,
  };
}

export type AttentionConvention = 'full' | 'causal';

export interface FlopTerm {
  key: 'attention-proj' | 'attention-scores' | 'ffn' | 'lm-head';
  label: string;
  flops: number;
}

/** Forward FLOPs for one token that attends to `context` positions (2 FLOPs per multiply-accumulate). */
export function forwardTerms(a: Architecture, context: number): FlopTerm[] {
  const p = countParams(a);
  const { qk, v } = attentionDims(a);
  return [
    { key: 'attention-proj', label: 'Attention projections', flops: 2 * p.attention },
    {
      key: 'attention-scores',
      label: 'Attention scores and values',
      flops: 2 * a.layers * a.heads * context * (qk + v),
    },
    {
      key: 'ffn',
      label: a.moe ? 'Feed-forward (active experts + router)' : 'Feed-forward',
      flops: 2 * p.ffnActive,
    },
    { key: 'lm-head', label: 'Output head (logits)', flops: 2 * a.dModel * a.vocab },
  ];
}

export function sumTerms(terms: readonly FlopTerm[]): number {
  return terms.reduce((s, t) => s + t.flops, 0);
}

/** Average attended positions per training token: the whole sequence (PaLM, Hoffmann, Megatron)
 *  or half of it for the causal mask (Kaplan). */
export function trainingContext(a: Architecture, convention: AttentionConvention): number {
  return convention === 'causal' ? a.context / 2 : a.context;
}

export interface TrainingFlops {
  terms: FlopTerm[];
  /** Forward + backward (backward = 2x forward). */
  model: number;
  /** Plus one recomputed forward pass (full activation checkpointing). */
  withRecompute: number;
  sixND: number;
  ratio: number;
}

export function trainingFlops(
  a: Architecture,
  tokens: number,
  convention: AttentionConvention,
): TrainingFlops {
  const terms = forwardTerms(a, trainingContext(a, convention)).map((t) => ({
    ...t,
    flops: 3 * t.flops * tokens,
  }));
  const model = sumTerms(terms);
  const sixND = 6 * countParams(a).active * tokens;
  return { terms, model, withRecompute: (model * 4) / 3, sixND, ratio: model / sixND };
}

export interface InferenceFlops {
  prefill: number;
  decode: number;
  decodePerToken: number;
  /** 2N with N = active parameters, the usual approximation per generated token. */
  twoN: number;
}

/** Prompt of `prompt` tokens, then `generated` tokens with a KV cache (causal: token t attends to t positions). */
export function inferenceFlops(a: Architecture, prompt: number, generated: number): InferenceFlops {
  const base = forwardTerms(a, 0);
  const nonAttn = sumTerms(base);
  const head = base.find((t) => t.key === 'lm-head')!.flops;
  const { qk, v } = attentionDims(a);
  const perPosition = 2 * a.layers * a.heads * (qk + v);
  const sumPositions = (from: number, to: number) => ((to - from + 1) * (from + to)) / 2;
  const prefill =
    prompt > 0 ? prompt * (nonAttn - head) + head + perPosition * sumPositions(1, prompt) : 0;
  const decode =
    generated > 0
      ? generated * nonAttn + perPosition * sumPositions(prompt + 1, prompt + generated)
      : 0;
  return {
    prefill,
    decode,
    decodePerToken: generated > 0 ? decode / generated : 0,
    twoN: 2 * countParams(a).active,
  };
}

export const BYTES: Record<Precision, number> = { fp32: 4, bf16: 2, fp8: 1, int4: 0.5 };
export type Precision = 'fp32' | 'bf16' | 'fp8' | 'int4';

/** KV cache bytes per token of context, all layers (MLA caches the latent plus the shared RoPE key). */
export function kvBytesPerToken(a: Architecture, bytes: number): number {
  if (a.mla) return a.layers * (a.mla.kvRank + a.mla.ropeDim) * bytes;
  return 2 * a.layers * a.kvHeads * a.headDim * bytes;
}

export type Recompute = 'none' | 'selective' | 'full';

/** Korthikanti et al. 2022 (arXiv 2205.05198), Eq. 1 and Sec. 5, 16-bit activations, no tensor parallelism,
 *  for a sequence of s tokens and micro-batch b. Derived for GPT-shaped blocks; an approximation elsewhere. */
export function activationBytes(a: Architecture, microBatch: number, recompute: Recompute): number {
  const s = a.context;
  const h = a.dModel;
  const sbh = s * microBatch * h;
  const perLayer =
    recompute === 'full'
      ? 2 * sbh
      : recompute === 'selective'
        ? 34 * sbh
        : sbh * (34 + (5 * a.heads * s) / h);
  return a.layers * perLayer;
}

export interface TrainingMemory {
  weights: number;
  gradients: number;
  optimizer: number;
  activations: number;
  total: number;
}

/** Mixed-precision Adam (Rajbhandari et al. 2019): 2 + 2 + 12 bytes per parameter, all on one replica. */
export function trainingMemory(
  a: Architecture,
  microBatch: number,
  recompute: Recompute,
): TrainingMemory {
  const N = countParams(a).total;
  const weights = 2 * N;
  const gradients = 2 * N;
  const optimizer = 12 * N;
  const activations = activationBytes(a, microBatch, recompute);
  return {
    weights,
    gradients,
    optimizer,
    activations,
    total: weights + gradients + optimizer + activations,
  };
}

export interface InferenceMemory {
  weights: number;
  kvCache: number;
  total: number;
}

export function inferenceMemory(
  a: Architecture,
  precision: Precision,
  contextTokens: number,
  batch: number,
): InferenceMemory {
  const weights = countParams(a).total * BYTES[precision];
  const kvCache = kvBytesPerToken(a, BYTES[precision]) * contextTokens * batch;
  return { weights, kvCache, total: weights + kvCache };
}

export interface DecodeBound {
  computeSeconds: number;
  memorySeconds: number;
  /** Lower bound per decoding step (all sequences in the batch advance one token). */
  stepSeconds: number;
  tokensPerSecond: number;
  memoryBound: boolean;
}

/** Roofline lower bound (Williams, Waterman and Patterson) for one decoding step: the active weights are read once per step
 *  and each sequence reads its own KV cache. */
export function decodeBound(
  a: Architecture,
  precision: Precision,
  contextTokens: number,
  batch: number,
  peakFlops: number,
  bandwidth: number,
): DecodeBound {
  const flops = inferenceFlops(a, contextTokens, 1).decodePerToken * batch;
  const bytes =
    countParams(a).active * BYTES[precision] +
    kvBytesPerToken(a, BYTES[precision]) * contextTokens * batch;
  const computeSeconds = flops / peakFlops;
  const memorySeconds = bytes / bandwidth;
  const stepSeconds = Math.max(computeSeconds, memorySeconds);
  return {
    computeSeconds,
    memorySeconds,
    stepSeconds,
    tokensPerSecond: batch / stepSeconds,
    memoryBound: memorySeconds >= computeSeconds,
  };
}
