export type Range = readonly [min: number, max: number];

/** Accepted values, shared by the form fields and the share-link reader. */
export const LIMITS = {
  compute: [1e10, 1e35],
  params: [1e3, 1e16],
  tokens: [1e3, 1e18],
  inferenceTokens: [1, 1e20],
  uniqueTokens: [1, 1e20],
  microBatch: [1, 1e4],
  prompt: [1, 1e8],
  generated: [1, 1e8],
  batch: [1, 1e5],
  devices: [1, 1e7],
  mfu: [0.01, 1],
  price: [0, 1e4],
  pue: [1, 5],
  nodeFactor: [1, 5],
  carbon: [0, 2000],
  peakLr: [1e-7, 1],
  warmupSteps: [1, 1e8],
  floor: [0, 1],
  decayFraction: [0.01, 1],
  batchTokens: [1e3, 1e9],
} as const satisfies Record<string, Range>;

export type LimitedKey = keyof typeof LIMITS;

export const ARCH_LIMITS = {
  layers: [1, 1000],
  dModel: [1, 1e6],
  heads: [1, 1e4],
  kvHeads: [1, 1e4],
  headDim: [1, 1e4],
  ffn: [1, 1e7],
  vocab: [1, 1e7],
  context: [1, 1e8],
} as const satisfies Record<string, Range>;

export type ArchField = keyof typeof ARCH_LIMITS;

/** Shown value of a field in units of 1/`scale`, without binary noise (0.55 × 100 → 55). */
export function toField(value: number, scale = 1): number {
  return Number((value * scale).toPrecision(12));
}

/** Value typed in a number field, clamped to `range`, or `current` when it is not a number. The
 *  field is rewritten: the binding does not refresh when the accepted value equals the old one. */
export function readField(
  field: HTMLInputElement,
  current: number,
  [min, max]: Range,
  scale = 1,
): number {
  const typed = field.valueAsNumber / scale;
  const value = Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : current;
  field.value = String(toField(value, scale));
  return value;
}
