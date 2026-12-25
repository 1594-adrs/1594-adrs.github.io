import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ChartSeries } from '../chart/chart.model';
import { LogChart } from '../chart/log-chart';
import { SERIES_COLORS } from '../chart/palette';
import { QuantityInput } from '../components/quantity-input';
import {
  ARCHITECTURE_PRESETS,
  Architecture,
  decodeBound,
  editArchitecture,
  getPreset,
} from '../engine/architecture';
import { bytes, count, duration, percent, sci } from '../engine/format';
import { peakFor } from '../engine/hardware';
import { FlopsState } from '../state/flops-state';
import { ARCH_LIMITS, ArchField, readField } from '../state/limits';

@Component({
  selector: 'app-architecture-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [QuantityInput, LogChart],
  templateUrl: './architecture-section.html',
  styleUrl: './architecture-section.css',
})
export class ArchitectureSection {
  readonly fs = inject(FlopsState);
  readonly presets = ARCHITECTURE_PRESETS;
  readonly sci = sci;
  readonly count = count;
  readonly bytes = bytes;
  readonly duration = duration;
  readonly percent = percent;
  readonly limits = ARCH_LIMITS;

  readonly fields: { key: ArchField; label: string }[] = [
    { key: 'layers', label: 'Layers' },
    { key: 'dModel', label: 'Model width d' },
    { key: 'heads', label: 'Query heads' },
    { key: 'kvHeads', label: 'Key-value heads' },
    { key: 'headDim', label: 'Head dimension' },
    { key: 'ffn', label: 'FFN hidden size' },
    { key: 'vocab', label: 'Vocabulary' },
    { key: 'context', label: 'Training context (tokens)' },
  ];

  readonly preset = computed(() => getPreset(this.fs.state().presetId));

  loadPreset(id: string): void {
    const p = getPreset(id);
    if (p) this.fs.patch({ presetId: id, arch: { ...p.arch } });
  }

  setField(key: ArchField, field: HTMLInputElement): void {
    const current = this.fs.state().arch[key];
    const value = Math.round(readField(field, current, ARCH_LIMITS[key]));
    if (value !== current) this.setArch({ [key]: value });
    field.value = String(this.fs.state().arch[key]);
  }

  setArch(p: Partial<Architecture>): void {
    this.fs.patch({ arch: editArchitecture(this.fs.state().arch, p), presetId: 'custom' });
  }

  usePlan(): void {
    const p = this.preset();
    const tokens = p && Number.isFinite(p.trainingTokens) ? p.trainingTokens : this.fs.plan().D;
    this.fs.patch({ mode: 'manual', params: this.fs.params().active, tokens });
  }

  readonly termRows = computed(() => {
    const t = this.fs.training();
    return t.terms.map((x) => ({ ...x, share: x.flops / t.model }));
  });

  readonly batches = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

  readonly batchLine = computed(() => [{ x: this.fs.state().batch, label: 'Your batch' }]);

  readonly throughput = computed<ChartSeries[]>(() => {
    const s = this.fs.state();
    const acc = this.fs.accelerator();
    const peak = peakFor(
      acc,
      s.inferencePrecision === 'fp8' || s.inferencePrecision === 'int4' ? 'fp8' : 'bf16',
    );
    const ctx = s.prompt + s.generated;
    const pts = this.batches.map((b) => ({
      b,
      r: decodeBound(s.arch, s.inferencePrecision, ctx, b, peak, acc.bandwidth),
    }));
    return [
      {
        id: 'bound',
        label: 'Upper bound on tokens/s',
        color: SERIES_COLORS[0],
        width: 6,
        opacity: 0.5,
        points: pts.map(({ b, r }) => ({ x: b, y: r.tokensPerSecond })),
      },
      {
        id: 'mem',
        label: 'Memory-bandwidth limit',
        color: SERIES_COLORS[1],
        dashed: true,
        points: pts.map(({ b, r }) => ({ x: b, y: b / r.memorySeconds })),
      },
      {
        id: 'cmp',
        label: 'Compute limit',
        color: SERIES_COLORS[2],
        dashed: true,
        points: pts.map(({ b, r }) => ({ x: b, y: b / r.computeSeconds })),
      },
    ];
  });
}
