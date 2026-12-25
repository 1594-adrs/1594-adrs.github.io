import { Architecture, AttentionConvention, Precision, Recompute } from '../engine/architecture';
import { ScheduleKind } from '../engine/learning-rate';
import { LawId } from '../engine/laws';

export type PlanMode = 'compute' | 'params' | 'tokens' | 'manual';
export type RunSource = 'plan' | 'architecture';

/** Everything the user can set; it is what a share link carries. */
export interface CalculatorState {
  mode: PlanMode;
  compute: number;
  params: number;
  tokens: number;
  lawId: LawId;
  overrides: Partial<Record<LawId, Record<string, number>>>;
  /** 0 = not used. */
  inferenceTokens: number;
  /** 0 = unlimited. */
  uniqueTokens: number;
  presetId: string;
  arch: Architecture;
  attention: AttentionConvention;
  recompute: Recompute;
  microBatch: number;
  prompt: number;
  generated: number;
  batch: number;
  inferencePrecision: Precision;
  acceleratorId: string;
  devices: number;
  mfu: number;
  trainPrecision: 'bf16' | 'fp8';
  price: number;
  pue: number;
  nodeFactor: number;
  carbon: number;
  runSource: RunSource;
  schedule: ScheduleKind;
  peakLr: number;
  warmupSteps: number;
  floor: number;
  decayFraction: number;
  batchTokens: number;
}
