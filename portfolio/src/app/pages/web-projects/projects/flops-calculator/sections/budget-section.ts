import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ChartBand, ChartRegion, ChartSeries } from '../chart/chart.model';
import { LogChart } from '../chart/log-chart';
import { SERIES_COLORS } from '../chart/palette';
import { logSpace } from '../chart/scale';
import { QuantityInput } from '../components/quantity-input';
import { count, percent, sci } from '../engine/format';
import { allocate, getLaw, LAWS, LawId, RangeIssue } from '../engine/laws';
import { REFERENCE_RUNS } from '../engine/references';
import { allocationBand } from '../engine/uncertainty';
import { FlopsState } from '../state/flops-state';
import { PlanMode } from '../state/flops-state.model';

@Component({
  selector: 'app-budget-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [QuantityInput, LogChart],
  templateUrl: './budget-section.html',
  styleUrls: ['../flops-shared.css', './budget-section.css'],
})
export class BudgetSection {
  readonly fs = inject(FlopsState);
  readonly laws = LAWS;
  readonly colors = SERIES_COLORS;
  readonly sci = sci;
  readonly count = count;
  readonly percent = percent;

  readonly modes: { id: PlanMode; label: string }[] = [
    { id: 'compute', label: 'A compute budget' },
    { id: 'params', label: 'A model size' },
    { id: 'tokens', label: 'A dataset size' },
    { id: 'manual', label: 'Both model and data' },
  ];

  colorOf(id: LawId): string {
    return SERIES_COLORS[LAWS.findIndex((l) => l.id === id)];
  }

  issueText(i: RangeIssue): string {
    const names = { N: 'Parameters', D: 'Tokens', C: 'Compute' };
    const side = i.value > i.range.max ? 'above' : 'below';
    return `${names[i.variable]} ${sci(i.value)} is ${sci(i.factor, 2)}× ${side} the fitted range (${sci(i.range.min)} – ${sci(i.range.max)}).`;
  }

  readonly budgets = logSpace(1e18, 1e28, 41);

  readonly chartSeries = computed<ChartSeries[]>(() =>
    LAWS.map((law, i) => {
      const spec = this.fs.specFor(law.id);
      return {
        id: law.id,
        label: law.name,
        color: SERIES_COLORS[i],
        dashed: law.status === 'heuristic',
        width: law.id === this.fs.state().lawId ? 3.5 : 1.5,
        points: this.budgets.map((C) => ({ x: C, y: allocate(spec, C).N })),
      };
    }),
  );

  private readonly epochEdited = computed(
    () => Object.keys(this.fs.state().overrides.epoch2024 ?? {}).length > 0,
  );

  readonly chartBands = computed<ChartBand[]>(() => {
    if (!this.epochEdited()) {
      return [
        {
          id: 'epoch-band',
          label: 'Epoch replication, 95% interval',
          color: SERIES_COLORS[0],
          points: this.budgets.map((C) => {
            const b = allocationBand(C).N;
            return { x: C, low: b.low, high: b.high };
          }),
        },
      ];
    }
    return [];
  });

  readonly regions = computed<ChartRegion[]>(() => {
    const r = this.fs.law().range.C;
    return r
      ? [
          { from: 1e17, to: r.min, label: 'below range' },
          { from: r.max, to: 1e29, label: 'above range' },
        ]
      : [];
  });

  readonly markers = REFERENCE_RUNS.filter((r) =>
    ['gpt3', 'chinchilla', 'llama3', 'deepseek-v3'].includes(r.id),
  ).map((r) => ({
    x: r.compute,
    y: r.activeParams ?? r.params,
    label: r.name,
  }));

  readonly planLine = computed(() => [{ x: this.fs.plan().C, label: 'Your plan' }]);

  readonly lawName = (id: LawId) => getLaw(id).name;

  setMode(mode: PlanMode): void {
    const plan = this.fs.plan();
    this.fs.patch({ mode, compute: plan.C, params: plan.N, tokens: plan.D });
  }
}
