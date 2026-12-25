import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { elementWidth } from '../chart/element-width';
import { flagRows } from '../chart/labels';
import { CHART_INK } from '../chart/palette';
import { logTicks, makeScale } from '../chart/scale';
import { QuantityInput } from '../components/quantity-input';
import { bytes, count, duration, money, percent, sci } from '../engine/format';
import { ACCELERATORS, peakFor } from '../engine/hardware';
import { EPOCH_COUNTS, EU_MODIFICATION_FRACTION, REFERENCE_RUNS } from '../engine/references';
import { PRICE_PRESETS, RUN_DEFAULTS } from '../engine/run';
import { FlopsState } from '../state/flops-state';

const PAD = 34;
const ROW_H = 18;
const THRESHOLD_LABELS: Record<string, string> = {
  'eu-gpai': 'EU guideline',
  'eu-systemic': 'EU AI Act',
  'us-states': 'CA, NY laws',
};

@Component({
  selector: 'app-run-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [QuantityInput],
  templateUrl: './run-section.html',
  styleUrls: ['../flops-shared.css', './run-section.css'],
})
export class RunSection {
  readonly fs = inject(FlopsState);
  readonly accelerators = ACCELERATORS;
  readonly prices = PRICE_PRESETS;
  readonly refs = REFERENCE_RUNS;
  readonly epoch = EPOCH_COUNTS;
  readonly euFraction = EU_MODIFICATION_FRACTION;
  readonly defaults = RUN_DEFAULTS;
  readonly ink = CHART_INK;
  readonly PAD = PAD;
  readonly sci = sci;
  readonly count = count;
  readonly duration = duration;
  readonly money = money;
  readonly percent = percent;
  readonly bytes = bytes;

  readonly peak = computed(() => peakFor(this.fs.accelerator(), this.fs.state().trainPrecision));
  readonly noFp8 = computed(
    () => this.fs.state().trainPrecision === 'fp8' && !this.fs.accelerator().fp8,
  );

  private readonly rulerBox = viewChild<ElementRef<HTMLElement>>('rulerBox');
  readonly RW = elementWidth(this.rulerBox, 640);

  readonly ruler = computed(() => {
    const width = this.RW();
    const flops = this.fs.runFlops();
    const lo = Math.min(1e21, flops / 10);
    const hi = Math.max(1e27, flops * 10);
    const x = makeScale(lo, hi, PAD, width - PAD, true);

    const thresholds = this.fs
      .thresholds()
      .filter((t) => t.status !== 'revoked')
      .map((t) => ({ px: x(t.flops), label: THRESHOLD_LABELS[t.id] ?? t.label }));
    const refs = this.refs.map((r) => ({ px: x(r.compute), label: r.name }));
    const topFlags = flagRows(
      thresholds.map((t) => ({ ...t, px: t.px + 6 })),
      width - 8,
    );
    const refFlags = flagRows(refs, width - 8);
    const topRows = 1 + Math.max(...topFlags.map((f) => f.row));
    const refRows = 1 + Math.max(...refFlags.map((f) => f.row));
    const axis = 24 + (topRows + refRows) * ROW_H;

    const placedThresholds = thresholds.map((t, i) => ({
      ...t,
      x: topFlags[i].x,
      y: 20 + (topRows - 1 - topFlags[i].row) * ROW_H,
      fill: CHART_INK.threshold,
    }));
    const placedRefs = refs.map((r, i) => ({
      ...r,
      x: refFlags[i].x,
      y: axis - 14 - refFlags[i].row * ROW_H,
      fill: CHART_INK.text,
    }));
    return {
      axis,
      height: axis + 52,
      ticks: logTicks(lo, hi, Math.max(3, Math.floor(width / 60))).map((v) => ({
        px: x(v),
        label: sci(v, 1).replace(/^1 × /, ''),
      })),
      thresholds: placedThresholds,
      refs: placedRefs,
      labels: [...placedRefs, ...placedThresholds],
      plan: x(flops),
    };
  });
}
