import { getPreset } from '../engine/architecture';
import { DEFAULT_LAW_ID } from '../engine/laws';
import { RUN_DEFAULTS } from '../engine/run';
import { CalculatorState } from './flops-state.model';

export const DEFAULT_PRESET_ID = 'llama31-8b';

export function defaultState(): CalculatorState {
  return {
    mode: 'compute',
    compute: 1e23,
    params: 7e9,
    tokens: 1.4e11,
    lawId: DEFAULT_LAW_ID,
    overrides: {},
    inferenceTokens: 0,
    uniqueTokens: 0,
    presetId: DEFAULT_PRESET_ID,
    arch: { ...getPreset(DEFAULT_PRESET_ID)!.arch },
    attention: 'full',
    recompute: 'selective',
    microBatch: 1,
    prompt: 1000,
    generated: 500,
    batch: 1,
    inferencePrecision: 'bf16',
    acceleratorId: 'h100',
    devices: 1024,
    mfu: RUN_DEFAULTS.mfu,
    trainPrecision: 'bf16',
    price: RUN_DEFAULTS.pricePerDeviceHour,
    pue: RUN_DEFAULTS.pue,
    nodeFactor: RUN_DEFAULTS.nodeFactor,
    carbon: RUN_DEFAULTS.carbonIntensity,
    runSource: 'plan',
    schedule: 'cosine',
    peakLr: 3e-4,
    warmupSteps: 2000,
    floor: 0.1,
    decayFraction: 0.2,
    batchTokens: 4e6,
  };
}
