import { describe, expect, it } from 'vitest';
import {
  deepseekPeakLr,
  learningRate,
  porianPeakLr,
  Schedule,
  sqrtScaledLr,
  linearScaledLr,
} from './learning-rate';

const s: Schedule = {
  kind: 'cosine',
  peak: 3e-4,
  warmupSteps: 2000,
  totalSteps: 100000,
  floor: 0.1,
  decayFraction: 0.2,
};

describe('learning rate', () => {
  it('cosine: linear warm-up, peak, floor at the end', () => {
    expect(learningRate(s, 0)).toBe(0);
    expect(learningRate(s, 1000)).toBeCloseTo(1.5e-4, 12);
    expect(learningRate(s, 2000)).toBeCloseTo(3e-4, 12);
    expect(learningRate(s, 100000)).toBeCloseTo(3e-5, 12);
    expect(learningRate(s, 51000)).toBeCloseTo(1.65e-4, 12);
  });

  it('WSD stays at the peak until the decay phase', () => {
    const w: Schedule = { ...s, kind: 'wsd' };
    expect(learningRate(w, 79999)).toBeCloseTo(3e-4, 12);
    expect(learningRate(w, 90000)).toBeCloseTo(1.65e-4, 12);
    expect(learningRate(w, 100000)).toBeCloseTo(3e-5, 12);
  });

  it('inverse square root halves at four times the warm-up', () => {
    expect(learningRate({ ...s, kind: 'inverse-sqrt' }, 8000)).toBeCloseTo(1.5e-4, 12);
  });

  it('DeepSeek LLM fit gives 4.2e-4 at 1e23 FLOP, the value chosen for their 7B', () => {
    expect(deepseekPeakLr(1e23)).toBeCloseTo(4.2e-4, 5);
  });

  it('Porian fit decreases with size', () => {
    expect(porianPeakLr(1e8)).toBeGreaterThan(porianPeakLr(1e9));
  });

  it('batch rules', () => {
    expect(sqrtScaledLr(1e-4, 1, 4)).toBeCloseTo(2e-4, 12);
    expect(linearScaledLr(1e-4, 1, 4)).toBeCloseTo(4e-4, 12);
  });
});
