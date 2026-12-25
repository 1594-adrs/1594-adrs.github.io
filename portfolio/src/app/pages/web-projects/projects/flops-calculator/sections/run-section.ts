import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CHART_INK } from '../chart/palette';
import { logTicks, makeScale } from '../chart/scale';
import { QuantityInput } from '../components/quantity-input';
import { bytes, count, duration, money, percent, sci } from '../engine/format';
import { ACCELERATORS, peakFor } from '../engine/hardware';
import { EPOCH_COUNTS, EU_MODIFICATION_FRACTION, REFERENCE_RUNS } from '../engine/references';
import { PRICE_PRESETS, RUN_DEFAULTS } from '../engine/run';
import { FlopsState } from '../state/flops-state';

const RW = 640;
const RH = 150;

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
  readonly RW = RW;
  readonly RH = RH;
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

  readonly ruler = computed(() => {
    const flops = this.fs.runFlops();
    const lo = Math.min(1e21, flops / 10);
    const hi = Math.max(1e27, flops * 10);
    const x = makeScale(lo, hi, 20, RW - 20, true);
    return {
      ticks: logTicks(lo, hi, 9).map((v) => ({ px: x(v), label: sci(v, 1) })),
      thresholds: this.fs
        .thresholds()
        .filter((t) => t.status !== 'revoked')
        .map((t) => ({ px: x(t.flops), label: sci(t.flops, 1) })),
      refs: this.refs.map((r, i) => ({ px: x(r.compute), label: r.name, row: i % 3 })),
      plan: x(flops),
    };
  });
}
