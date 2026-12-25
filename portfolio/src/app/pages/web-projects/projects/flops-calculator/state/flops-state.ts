import { computed, Injectable, signal } from '@angular/core';
import {
  countParams,
  decodeBound,
  inferenceFlops,
  inferenceMemory,
  trainingFlops,
  trainingMemory,
} from '../engine/architecture';
import { dataConstrained } from '../engine/data-constrained';
import { getAccelerator, peakFor } from '../engine/hardware';
import { inferenceOptimal } from '../engine/inference-optimal';
import { Schedule } from '../engine/learning-rate';
import {
  allocate,
  Allocation,
  getLaw,
  LAWS,
  LawId,
  LawSpec,
  loss,
  optimalForParams,
  optimalForTokens,
  rangeIssues,
  withCoefficients,
} from '../engine/laws';
import { THRESHOLDS } from '../engine/references';
import { estimateRun, RUN_DEFAULTS } from '../engine/run';
import { allocationBand, lossBand } from '../engine/uncertainty';
import { defaultState } from './defaults';
import { CalculatorState } from './flops-state.model';
import { LimitedKey, LIMITS, readField, toField } from './limits';

export interface LawRow {
  id: LawId;
  name: string;
  status: 'fit' | 'heuristic';
  alloc: Allocation;
  /** Loss of the plan under this law (NaN when the law has no loss). */
  planLoss: number;
  outOfRange: boolean;
}

@Injectable()
export class FlopsState {
  readonly state = signal<CalculatorState>(defaultState());

  patch(p: Partial<CalculatorState>): void {
    this.state.update((s) => ({ ...s, ...p }));
  }

  readonly limits = LIMITS;

  field(key: LimitedKey, scale = 1): number {
    return toField(this.state()[key], scale);
  }

  commitField(key: LimitedKey, field: HTMLInputElement, scale = 1): void {
    this.patch({ [key]: readField(field, this.state()[key], LIMITS[key], scale) });
  }

  reset(): void {
    this.state.set(defaultState());
  }

  specFor(id: LawId): LawSpec {
    return withCoefficients(getLaw(id).spec, this.state().overrides[id] ?? {});
  }

  setOverride(id: LawId, key: string, value: number): void {
    this.state.update((s) => ({
      ...s,
      overrides: { ...s.overrides, [id]: { ...(s.overrides[id] ?? {}), [key]: value } },
    }));
  }

  clearOverrides(id: LawId): void {
    this.state.update((s) => {
      const overrides = { ...s.overrides };
      delete overrides[id];
      return { ...s, overrides };
    });
  }

  readonly law = computed(() => getLaw(this.state().lawId));
  readonly spec = computed(() => this.specFor(this.state().lawId));
  readonly edited = computed(
    () => Object.keys(this.state().overrides[this.state().lawId] ?? {}).length > 0,
  );

  private allocFor(spec: LawSpec): Allocation {
    const s = this.state();
    switch (s.mode) {
      case 'compute':
        return allocate(spec, s.compute);
      case 'params':
        return optimalForParams(spec, s.params);
      case 'tokens':
        return optimalForTokens(spec, s.tokens);
      case 'manual':
        return { N: s.params, D: s.tokens, C: 6 * s.params * s.tokens };
    }
  }

  readonly plan = computed(() => this.allocFor(this.spec()), {
    equal: (a, b) => a.N === b.N && a.D === b.D && a.C === b.C,
  });
  readonly planLoss = computed(() => loss(this.spec(), this.plan().N, this.plan().D));
  readonly planIssues = computed(() => rangeIssues(this.law().range, this.plan()));

  /** In manual mode each law answers "what is optimal at this budget"; otherwise the same question as the plan. */
  readonly comparison = computed<LawRow[]>(() => {
    const s = this.state();
    const plan = this.plan();
    return LAWS.map((law) => {
      const spec = this.specFor(law.id);
      const alloc = s.mode === 'manual' ? allocate(spec, plan.C) : this.allocFor(spec);
      return {
        id: law.id,
        name: law.name,
        status: law.status,
        alloc,
        planLoss: loss(spec, plan.N, plan.D),
        outOfRange: rangeIssues(law.range, alloc).length > 0,
      };
    });
  });

  /** Uncertainty is published only for the Epoch replication, and only while its coefficients are untouched. */
  readonly hasBand = computed(() => this.state().lawId === 'epoch2024' && !this.edited());
  readonly allocationBand = computed(() => (this.hasBand() ? allocationBand(this.plan().C) : null));
  readonly planLossBand = computed(() =>
    this.hasBand() ? lossBand(this.plan().N, this.plan().D) : null,
  );

  readonly inferenceOptimum = computed(() => {
    const s = this.state();
    const spec = this.spec();
    if (s.inferenceTokens <= 0 || spec.kind !== 'parametric') return null;
    return inferenceOptimal(spec.c, this.plan().N, this.plan().D, s.inferenceTokens);
  });

  readonly dataConstraint = computed(() => {
    const s = this.state();
    const spec = this.spec();
    if (s.uniqueTokens <= 0 || spec.kind !== 'parametric') return null;
    return dataConstrained(spec.c, this.plan().N, this.plan().D, s.uniqueTokens);
  });

  readonly params = computed(() => countParams(this.state().arch));
  readonly training = computed(() =>
    trainingFlops(this.state().arch, this.plan().D, this.state().attention),
  );
  readonly inference = computed(() =>
    inferenceFlops(this.state().arch, this.state().prompt, this.state().generated),
  );
  readonly trainMemory = computed(() =>
    trainingMemory(this.state().arch, this.state().microBatch, this.state().recompute),
  );
  readonly inferMemory = computed(() => {
    const s = this.state();
    return inferenceMemory(s.arch, s.inferencePrecision, s.prompt + s.generated, s.batch);
  });

  readonly accelerator = computed(() => getAccelerator(this.state().acceleratorId));
  readonly decode = computed(() => {
    const s = this.state();
    const acc = this.accelerator();
    const peak = peakFor(
      acc,
      s.inferencePrecision === 'fp8' || s.inferencePrecision === 'int4' ? 'fp8' : 'bf16',
    );
    return decodeBound(
      s.arch,
      s.inferencePrecision,
      s.prompt + s.generated,
      s.batch,
      peak,
      acc.bandwidth,
    );
  });

  readonly runFlops = computed(() =>
    this.state().runSource === 'plan' ? this.plan().C : this.training().model,
  );

  private runWith(nodeFactor: number, pue: number) {
    const s = this.state();
    const acc = this.accelerator();
    return estimateRun({
      flops: this.runFlops(),
      devices: s.devices,
      peak: peakFor(acc, s.trainPrecision),
      mfu: s.mfu,
      pricePerDeviceHour: s.price,
      tdp: acc.tdp ?? NaN,
      nodeFactor,
      pue,
      carbonIntensity: s.carbon,
    });
  }

  readonly run = computed(() => this.runWith(this.state().nodeFactor, this.state().pue));
  /** Energy spread from the published range of server overhead and PUE. */
  readonly runEnergyRange = computed(() => ({
    low: this.runWith(RUN_DEFAULTS.nodeFactorRange[0], RUN_DEFAULTS.pueRange[0]).energyKWh,
    high: this.runWith(RUN_DEFAULTS.nodeFactorRange[1], RUN_DEFAULTS.pueRange[1]).energyKWh,
  }));
  readonly memoryFits = computed(() => this.inferMemory().total <= this.accelerator().memoryBytes);

  readonly thresholds = computed(() =>
    THRESHOLDS.map((t) => ({ ...t, crossed: this.runFlops() > t.flops })),
  );

  readonly schedule = computed<Schedule>(() => {
    const s = this.state();
    return {
      kind: s.schedule,
      peak: s.peakLr,
      warmupSteps: s.warmupSteps,
      totalSteps: Math.max(1, Math.round(this.plan().D / s.batchTokens)),
      floor: s.floor,
      decayFraction: s.decayFraction,
    };
  });
}
