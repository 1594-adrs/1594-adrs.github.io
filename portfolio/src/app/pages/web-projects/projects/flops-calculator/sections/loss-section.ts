import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ChartBand, ChartRegion, ChartSeries } from '../chart/chart.model';
import { LogChart } from '../chart/log-chart';
import { SERIES_COLORS } from '../chart/palette';
import { logSpace } from '../chart/scale';
import { sci } from '../engine/format';
import { allocate, coefficientsOf, getLaw, hasLoss, LAWS, loss } from '../engine/laws';
import { allocationBand, lossBand } from '../engine/uncertainty';
import { FlopsState } from '../state/flops-state';

type Axis = 'compute' | 'params' | 'tokens';

const COEFFICIENT_LABELS: Record<string, string> = {
  E: 'E, irreducible loss',
  A: 'A, parameter term scale',
  B: 'B, data term scale',
  alpha: 'α, parameter exponent',
  beta: 'β, data exponent',
  Nc: 'N_c',
  Dc: 'D_c',
  alphaN: 'α_N',
  alphaD: 'α_D',
  nOptCoef: 'N_opt coefficient',
  nOptExp: 'N_opt exponent',
  coef: 'D_opt coefficient',
  exp: 'D_opt exponent',
  tokensPerParam: 'Tokens per parameter',
};

@Component({
  selector: 'app-loss-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LogChart],
  templateUrl: './loss-section.html',
  styleUrls: ['../flops-shared.css', './loss-section.css'],
})
export class LossSection {
  readonly fs = inject(FlopsState);
  readonly axis = signal<Axis>('compute');
  readonly overlay = signal(false);
  readonly sci = sci;

  readonly lossLaws = LAWS.filter((l) => hasLoss(l.spec));
  readonly canPlot = computed(() => hasLoss(this.fs.spec()));

  readonly xs = computed(() => {
    switch (this.axis()) {
      case 'compute':
        return logSpace(1e17, 1e28, 45);
      case 'params':
        return logSpace(1e6, 1e13, 45);
      case 'tokens':
        return logSpace(1e8, 1e15, 45);
    }
  });

  readonly caption = computed(
    () =>
      ({
        compute: 'Predicted loss when each compute budget is split optimally',
        params: 'Predicted loss as the model grows, with your training tokens',
        tokens: 'Predicted loss as the dataset grows, with your model size',
      })[this.axis()],
  );

  readonly xLabel = computed(
    () =>
      ({
        compute: 'Training compute (FLOP)',
        params: 'Parameters N, at your D',
        tokens: 'Training tokens D, at your N',
      })[this.axis()],
  );

  private curve(spec: ReturnType<FlopsState['specFor']>) {
    const plan = this.fs.plan();
    return this.xs().map((x) => {
      if (this.axis() === 'compute') {
        const a = allocate(spec, x);
        return { x, y: loss(spec, a.N, a.D) };
      }
      return { x, y: this.axis() === 'params' ? loss(spec, x, plan.D) : loss(spec, plan.N, x) };
    });
  }

  readonly series = computed<ChartSeries[]>(() => {
    const id = this.fs.state().lawId;
    const others = this.overlay() ? this.lossLaws.filter((l) => l.id !== id) : [];
    return [getLaw(id), ...others]
      .filter((l) => hasLoss(this.fs.specFor(l.id)))
      .map((l) => ({
        id: l.id,
        label: l.id === id ? `${l.name}${this.fs.edited() ? ' (edited)' : ''}` : l.name,
        color: SERIES_COLORS[LAWS.findIndex((x) => x.id === l.id)],
        dashed: l.id !== id,
        points: this.curve(this.fs.specFor(l.id)),
      }));
  });

  readonly bands = computed<ChartBand[]>(() => {
    if (!this.fs.hasBand()) return [];
    const plan = this.fs.plan();
    return [
      {
        id: 'band',
        label: '95% interval (Epoch bootstrap)',
        color: SERIES_COLORS[0],
        points: this.xs().map((x) => {
          const b =
            this.axis() === 'compute'
              ? allocationBand(x).loss
              : this.axis() === 'params'
                ? lossBand(x, plan.D)
                : lossBand(plan.N, x);
          return { x, low: b.low, high: b.high };
        }),
      },
    ];
  });

  readonly regions = computed<ChartRegion[]>(() => {
    const key = ({ compute: 'C', params: 'N', tokens: 'D' } as const)[this.axis()];
    const r = this.fs.law().range[key];
    return r
      ? [
          { from: 1, to: r.min, label: 'below' },
          { from: r.max, to: 1e30, label: 'above' },
        ]
      : [];
  });

  readonly markers = computed(() => {
    const plan = this.fs.plan();
    const x = { compute: plan.C, params: plan.N, tokens: plan.D }[this.axis()];
    const y = this.fs.planLoss();
    return Number.isFinite(y) ? [{ x, y, label: 'Your plan', own: true }] : [];
  });

  readonly yDomain = computed<[number, number] | null>(() => {
    const ys = this.series()
      .flatMap((s) => s.points.map((p) => p.y))
      .filter((v) => Number.isFinite(v));
    if (!ys.length) return null;
    const lo = Math.min(...ys);
    return [Math.max(0, lo - 0.2), Math.min(Math.max(...ys), lo + 4)];
  });

  readonly coefficients = computed(() => {
    const id = this.fs.state().lawId;
    const original = coefficientsOf(getLaw(id).spec);
    const current = coefficientsOf(this.fs.specFor(id));
    return Object.keys(original).map((k) => ({
      key: k,
      label: COEFFICIENT_LABELS[k] ?? k,
      original: original[k],
      value: current[k],
      changed: current[k] !== original[k],
    }));
  });

  setCoefficient(key: string, raw: string): void {
    const v = Number(raw);
    if (Number.isFinite(v) && v > 0) this.fs.setOverride(this.fs.state().lawId, key, v);
  }
}
