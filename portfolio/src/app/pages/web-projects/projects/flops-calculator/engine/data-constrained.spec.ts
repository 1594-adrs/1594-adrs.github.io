import { describe, expect, it } from 'vitest';
import { dataConstrained, effectiveUnits } from './data-constrained';
import { getLaw } from './laws';

describe('data-constrained (Muennighoff et al. 2023)', () => {
  it('worked example of Appendix A', () => {
    expect(effectiveUnits(1, 4, 3)).toBeCloseTo(3.21, 2);
    const plateau = effectiveUnits(1, 100, 3);
    expect(plateau).toBeGreaterThan(3.99);
    expect(plateau).toBeLessThan(4);
  });

  const spec = getLaw('muennighoff2023').spec;
  const c = spec.kind === 'parametric' ? spec.c : null!;

  it('one epoch over enough data equals the base law', () => {
    const r = dataConstrained(c, 1e9, 2e10, 1e12);
    expect(r.epochs).toBe(1);
    expect(r.loss).toBeCloseTo(r.freshLoss, 10);
  });

  it('repeating data costs loss, more with more epochs; 4 epochs are almost free for a matched model', () => {
    const four = dataConstrained(c, 2.5e8, 2e10, 5e9);
    const forty = dataConstrained(c, 2.5e8, 2e10, 5e8);
    expect(four.epochs).toBe(4);
    expect(four.loss).toBeGreaterThan(four.freshLoss);
    expect(forty.loss).toBeGreaterThan(four.loss);
    expect((four.loss - four.freshLoss) / four.freshLoss).toBeLessThan(0.01);
  });
});
