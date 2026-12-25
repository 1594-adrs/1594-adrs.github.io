import { Architecture } from '../engine/architecture';
import { ACCELERATORS } from '../engine/hardware';
import { LAWS, LawId } from '../engine/laws';
import { defaultState } from './defaults';
import { CalculatorState } from './flops-state.model';

export const SHARE_VERSION = 1;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function buildShareHash(state: CalculatorState): string {
  return `#s=${toBase64Url(JSON.stringify({ v: SHARE_VERSION, ...state }))}`;
}

export function extractShareFragment(hash: string): string | null {
  return /#s=([^&]+)/.exec(hash)?.[1] ?? null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

function parseArch(v: unknown, fallback: Architecture): Architecture {
  if (!isRecord(v)) return fallback;
  const int = (k: keyof Architecture, max: number) =>
    Math.round(num(v[k], fallback[k] as number, 1, max));
  const arch: Architecture = {
    layers: int('layers', 1000),
    dModel: int('dModel', 1e6),
    heads: int('heads', 1e4),
    kvHeads: int('kvHeads', 1e4),
    headDim: int('headDim', 1e4),
    ffn: int('ffn', 1e7),
    ffnType: pick(v['ffnType'], ['gelu', 'swiglu'] as const, fallback.ffnType),
    vocab: int('vocab', 1e7),
    tiedEmbeddings:
      typeof v['tiedEmbeddings'] === 'boolean' ? v['tiedEmbeddings'] : fallback.tiedEmbeddings,
    context: int('context', 1e8),
  };
  const moe = v['moe'];
  if (isRecord(moe)) {
    const experts = Math.round(num(moe['experts'], 0, 1, 1e5));
    const active = Math.round(num(moe['active'], 0, 1, experts));
    const expertFfn = Math.round(num(moe['expertFfn'], 0, 1, 1e7));
    if (experts && active && expertFfn) {
      arch.moe = {
        experts,
        active,
        expertFfn,
        shared: Math.round(num(moe['shared'], 0, 0, 1e3)),
        denseLayers: Math.round(num(moe['denseLayers'], 0, 0, arch.layers)),
      };
    }
  }
  const mla = v['mla'];
  if (isRecord(mla)) {
    const f = (k: string) => Math.round(num(mla[k], 0, 0, 1e6));
    if (f('kvRank') > 0) {
      arch.mla = {
        qRank: f('qRank'),
        kvRank: f('kvRank'),
        nopeDim: f('nopeDim'),
        ropeDim: f('ropeDim'),
        vDim: f('vDim'),
      };
    }
  }
  const extra = num(v['extraParams'], 0, 0, 1e13);
  const extraPerLayer = num(v['extraParamsPerLayer'], 0, 0, 1e12);
  if (extra) arch.extraParams = extra;
  if (extraPerLayer) arch.extraParamsPerLayer = extraPerLayer;
  arch.kvHeads = Math.min(arch.kvHeads, arch.heads);
  return arch;
}

/** Validated state, or null when the payload is not a version this build reads. Bad fields fall back to defaults. */
export function parseShareState(encoded: string): CalculatorState | null {
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(encoded));
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw['v'] !== SHARE_VERSION) return null;
  const d = defaultState();
  const lawIds = LAWS.map((l) => l.id);
  const overrides: CalculatorState['overrides'] = {};
  if (isRecord(raw['overrides'])) {
    for (const [id, o] of Object.entries(raw['overrides'])) {
      if (!lawIds.includes(id as LawId) || !isRecord(o)) continue;
      const clean: Record<string, number> = {};
      for (const [k, val] of Object.entries(o))
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) clean[k] = val;
      overrides[id as LawId] = clean;
    }
  }
  return {
    mode: pick(raw['mode'], ['compute', 'params', 'tokens', 'manual'] as const, d.mode),
    compute: num(raw['compute'], d.compute, 1, 1e40),
    params: num(raw['params'], d.params, 1, 1e20),
    tokens: num(raw['tokens'], d.tokens, 1, 1e22),
    lawId: pick(raw['lawId'], lawIds, d.lawId),
    overrides,
    inferenceTokens: num(raw['inferenceTokens'], 0, 0, 1e22),
    uniqueTokens: num(raw['uniqueTokens'], 0, 0, 1e22),
    presetId: typeof raw['presetId'] === 'string' ? raw['presetId'].slice(0, 40) : d.presetId,
    arch: parseArch(raw['arch'], d.arch),
    attention: pick(raw['attention'], ['full', 'causal'] as const, d.attention),
    recompute: pick(raw['recompute'], ['none', 'selective', 'full'] as const, d.recompute),
    microBatch: Math.round(num(raw['microBatch'], d.microBatch, 1, 1e4)),
    prompt: Math.round(num(raw['prompt'], d.prompt, 0, 1e8)),
    generated: Math.round(num(raw['generated'], d.generated, 0, 1e8)),
    batch: Math.round(num(raw['batch'], d.batch, 1, 1e5)),
    inferencePrecision: pick(
      raw['inferencePrecision'],
      ['fp32', 'bf16', 'fp8', 'int4'] as const,
      d.inferencePrecision,
    ),
    acceleratorId: pick(
      raw['acceleratorId'],
      ACCELERATORS.map((a) => a.id),
      d.acceleratorId,
    ),
    devices: Math.round(num(raw['devices'], d.devices, 1, 1e7)),
    mfu: num(raw['mfu'], d.mfu, 0.001, 1),
    trainPrecision: pick(raw['trainPrecision'], ['bf16', 'fp8'] as const, d.trainPrecision),
    price: num(raw['price'], d.price, 0, 1e4),
    pue: num(raw['pue'], d.pue, 1, 5),
    nodeFactor: num(raw['nodeFactor'], d.nodeFactor, 1, 5),
    carbon: num(raw['carbon'], d.carbon, 0, 2000),
    runSource: pick(raw['runSource'], ['plan', 'architecture'] as const, d.runSource),
    schedule: pick(
      raw['schedule'],
      ['cosine', 'wsd', 'constant', 'inverse-sqrt'] as const,
      d.schedule,
    ),
    peakLr: num(raw['peakLr'], d.peakLr, 1e-9, 10),
    warmupSteps: Math.round(num(raw['warmupSteps'], d.warmupSteps, 0, 1e9)),
    floor: num(raw['floor'], d.floor, 0, 1),
    decayFraction: num(raw['decayFraction'], d.decayFraction, 0.01, 1),
    batchTokens: num(raw['batchTokens'], d.batchTokens, 1, 1e12),
  };
}
