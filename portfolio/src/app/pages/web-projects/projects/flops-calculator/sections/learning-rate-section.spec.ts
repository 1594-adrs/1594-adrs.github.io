import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { count, sci } from '../engine/format';
import { deepseekBatchTokens, deepseekPeakLr } from '../engine/learning-rate';
import { FlopsState } from '../state/flops-state';
import { LearningRateSection } from './learning-rate-section';

describe('LearningRateSection', () => {
  it('feeds the DeepSeek fits the plan compute across the fitted range', () => {
    TestBed.configureTestingModule({ providers: [FlopsState] });
    const section = TestBed.runInInjectionContext(() => new LearningRateSection());
    for (const C of [1e17, 1e18, 1e19]) {
      section.fs.patch({ mode: 'compute', compute: C });
      const [lr, batch] = section.fits();
      expect(lr.value, String(C)).toBe(sci(deepseekPeakLr(C), 3));
      expect(batch.value, String(C)).toBe(count(deepseekBatchTokens(C)) + ' tokens');
      expect(lr.out).toBe(false);
    }
  });
});
