import { describe, expect, it } from 'vitest';
import {
  activationBytes,
  Architecture,
  countParams,
  decodeBound,
  editArchitecture,
  getPreset,
  inferenceFlops,
  kvBytesPerToken,
  trainingFlops,
  trainingMemory,
} from './architecture';

const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1)).toBeLessThan(tol);
const arch = (id: string) => getPreset(id)!.arch;

describe('parameter counts against published totals', () => {
  it('dense models (Hugging Face safetensors totals)', () => {
    near(countParams(arch('llama2-7b')).total, 6738417664, 1e-4);
    near(countParams(arch('llama31-8b')).total, 8030261248, 1e-4);
    near(countParams(arch('llama31-405b')).total, 405853388800, 1e-4);
    const llama2_70b: Architecture = { ...arch('llama31-70b'), vocab: 32000, context: 4096 };
    near(countParams(llama2_70b).total, 68976653312, 1e-4);
  });

  it('GPT-3 and Chinchilla (papers)', () => {
    near(countParams(arch('gpt3-175b')).total, 1.746e11, 0.005);
    near(countParams(arch('chinchilla-70b')).total, 7e10, 0.01);
  });

  it('mixture-of-experts: total and active', () => {
    near(countParams(arch('mixtral-8x7b')).total, 46702792704, 1e-3);
    near(countParams(arch('mixtral-8x7b')).active, 1.29e10, 0.02);
    near(countParams(arch('deepseek-v3')).total, 6.71e11, 0.01);
    near(countParams(arch('deepseek-v3')).active, 3.7e10, 0.03);
    near(countParams(arch('gpt-oss-120b')).total, 116829156672, 0.005);
  });
});

describe('editing a preset', () => {
  it('keeps dense layers and key-value heads within the new sizes', () => {
    const a = editArchitecture(arch('deepseek-v3'), { layers: 2, heads: 1 });
    expect(a.moe!.denseLayers).toBe(2);
    expect(a.kvHeads).toBe(1);
    const p = countParams(a);
    expect(p.active).toBeGreaterThan(0);
    expect(p.total).toBeGreaterThanOrEqual(p.active);
    expect(arch('deepseek-v3').moe!.denseLayers).toBe(3);
  });

  it('scales the position parameters of GPT-3 and Chinchilla with the sizes they come from', () => {
    expect(editArchitecture(arch('gpt3-175b'), { context: 4096 }).extraParams).toBe(4096 * 12288);
    expect(editArchitecture(arch('gpt3-175b'), { vocab: 1000 }).extraParams).toBe(2048 * 12288);
    const c = editArchitecture(arch('chinchilla-70b'), { dModel: 4096, heads: 32 });
    expect(c.extraParamsPerLayer).toBe(4096 * 32 * 128);
  });
});

describe('FLOPs', () => {
  it('GPT-3: 6ND equals the reported 3.14e23 and the full count adds attention and the head', () => {
    const t = trainingFlops(arch('gpt3-175b'), 3e11, 'full');
    near(t.sixND, 3.14e23, 0.005);
    expect(t.ratio).toBeGreaterThan(1);
    expect(t.ratio).toBeLessThan(1.15);
  });

  it('Chinchilla: close to the 6.3e23 of the exact count in Hoffmann et al. App. F', () => {
    near(trainingFlops(arch('chinchilla-70b'), 1.4e12, 'full').model, 6.3e23, 0.04);
  });

  it('causal halving lowers only the attention term', () => {
    const a = arch('llama31-405b');
    const full = trainingFlops(a, 1e12, 'full');
    const causal = trainingFlops(a, 1e12, 'causal');
    const scores = (t: typeof full) => t.terms.find((x) => x.key === 'attention-scores')!.flops;
    near(scores(causal), scores(full) / 2, 1e-12);
    near(full.model - causal.model, scores(full) / 2, 1e-9);
    near(full.withRecompute, (full.model * 4) / 3, 1e-12);
  });

  it('decode cost per token is about 2N for short context (2N also counts the input embedding)', () => {
    const a = arch('llama2-7b');
    const f = inferenceFlops(a, 1, 1);
    near(f.decodePerToken, f.twoN - 2 * a.vocab * a.dModel, 0.001);
    expect(inferenceFlops(a, 4000, 1).decodePerToken).toBeGreaterThan(f.decodePerToken);
  });

  it('prefill of P tokens equals P decode steps minus the P-1 unneeded logits', () => {
    const a = arch('llama2-7b');
    const prefill = inferenceFlops(a, 1000, 0).prefill;
    const decode = inferenceFlops(a, 0, 1000).decode;
    near(decode - prefill, 999 * 2 * a.dModel * a.vocab, 1e-9);
  });
});

describe('memory', () => {
  it('KV cache of Llama 3.1 405B at 8,193 tokens in BF16 is 3.94 GiB (GQA, 8 KV heads)', () => {
    expect((kvBytesPerToken(arch('llama31-405b'), 2) * 8193) / 2 ** 30).toBeCloseTo(3.94, 2);
  });

  it('MLA caches the latent, about 1/57 of the equivalent multi-head cache', () => {
    const v3 = arch('deepseek-v3');
    expect(kvBytesPerToken(v3, 2)).toBe(61 * 576 * 2);
  });

  it('mixed-precision Adam needs 16 bytes per parameter (ZeRO paper: 7.5B -> 120 GB)', () => {
    const a: Architecture = { ...arch('llama2-7b') };
    const m = trainingMemory(a, 1, 'full');
    near(m.weights + m.gradients + m.optimizer, 16 * countParams(a).total, 1e-12);
  });

  it('selective recomputation saves about 70% of GPT-3 activations (Korthikanti et al.)', () => {
    const a = arch('gpt3-175b');
    const saving = 1 - activationBytes(a, 1, 'selective') / activationBytes(a, 1, 'none');
    expect(saving).toBeCloseTo(0.7, 2);
  });

  it('decoding a 7B model at batch 1 on an A100 is memory bound (~7 ms vs 0.045 ms of compute)', () => {
    const b = decodeBound(arch('llama2-7b'), 'bf16', 1, 1, 312e12, 2039e9);
    expect(b.memoryBound).toBe(true);
    expect(b.memorySeconds * 1e3).toBeGreaterThan(6.4);
    expect(b.memorySeconds * 1e3).toBeLessThan(7.0);
    expect(b.computeSeconds * 1e3).toBeCloseTo(0.043, 2);
  });
});
