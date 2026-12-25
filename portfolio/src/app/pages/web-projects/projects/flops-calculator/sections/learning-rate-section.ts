import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ChartSeries } from '../chart/chart.model';
import { LogChart } from '../chart/log-chart';
import { SERIES_COLORS } from '../chart/palette';
import { QuantityInput } from '../components/quantity-input';
import { count, sci } from '../engine/format';
import {
  deepseekBatchTokens,
  deepseekPeakLr,
  learningRate,
  porianPeakLr,
  PUBLISHED_SCHEDULES,
  sqrtScaledLr,
} from '../engine/learning-rate';
import { FlopsState } from '../state/flops-state';

@Component({
  selector: 'app-learning-rate-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LogChart, QuantityInput],
  templateUrl: './learning-rate-section.html',
})
export class LearningRateSection {
  readonly fs = inject(FlopsState);
  readonly published = PUBLISHED_SCHEDULES;
  readonly sci = sci;
  readonly count = count;

  readonly curve = computed<ChartSeries[]>(() => {
    const s = this.fs.schedule();
    const n = 160;
    return [
      {
        id: 'lr',
        label: 'Learning rate',
        color: SERIES_COLORS[0],
        points: Array.from({ length: n }, (_, i) => {
          const step = Math.round((s.totalSteps * i) / (n - 1));
          return { x: step, y: learningRate(s, step) };
        }),
      },
    ];
  });

  readonly fits = computed(() => {
    const plan = this.fs.plan();
    const emb = this.fs.params().embedding;
    const nonEmbeddingC = 6 * Math.max(plan.N - emb, plan.N * 0.5) * plan.D;
    return [
      {
        label: 'DeepSeek LLM peak learning rate',
        value: sci(deepseekPeakLr(nonEmbeddingC), 3),
        kind: 'fit',
        detail: '0.3118 · C^−0.125, fitted on 10¹⁷–2·10¹⁹ FLOP with their data and schedule',
        out: nonEmbeddingC < 1e17 || nonEmbeddingC > 2e19,
      },
      {
        label: 'DeepSeek LLM batch size',
        value: count(deepseekBatchTokens(nonEmbeddingC)) + ' tokens',
        kind: 'fit',
        detail: '0.292 · C^0.3271, same fit',
        out: nonEmbeddingC < 1e17 || nonEmbeddingC > 2e19,
      },
      {
        label: 'Porian et al. peak learning rate',
        value: sci(porianPeakLr(plan.N), 3),
        kind: 'fit',
        detail: '3.7 · N^−0.36, swept from 5M to 220M parameters with AdamW',
        out: plan.N < 5e6 || plan.N > 2.2e8,
      },
      {
        label: 'Square-root rule if the batch doubles',
        value: sci(sqrtScaledLr(this.fs.state().peakLr, 1, 2), 3),
        kind: 'law',
        detail:
          'Adam: batch × k → learning rate × √k (Malladi et al. 2022, derived from the SDE limit)',
        out: false,
      },
      {
        label: 'Warm-up of 1–2% of the steps, decay to 10%',
        value: count(Math.round(this.fs.schedule().totalSteps * 0.015)) + ' steps',
        kind: 'heuristic',
        detail: 'Common practice in GPT-3, Gopher and Llama 2; not derived from a law',
        out: false,
      },
    ];
  });
}
