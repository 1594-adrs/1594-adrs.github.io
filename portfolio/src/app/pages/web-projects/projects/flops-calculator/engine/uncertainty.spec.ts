import { describe, expect, it } from 'vitest';
import { allocationBand, band, EPOCH_DRAWS, lossBand } from './uncertainty';

describe('uncertainty', () => {
  it('bootstrap draws are centred on the published Epoch estimates', () => {
    const E = band(EPOCH_DRAWS.map((d) => (d.kind === 'parametric' ? d.c.E : NaN)));
    const alpha = band(EPOCH_DRAWS.map((d) => (d.kind === 'parametric' ? d.c.alpha : NaN)));
    expect(Math.abs(E.mid - 1.8172)).toBeLessThan(0.02);
    expect(Math.abs(alpha.mid - 0.3478)).toBeLessThan(0.01);
    expect(E.high - E.low).toBeGreaterThan(0.05);
  });

  it('tokens-per-parameter band at 1e26 matches the 4-40 range of Besiroglu et al.', () => {
    const r = allocationBand(1e26).ratio;
    expect(r.low).toBeGreaterThan(3);
    expect(r.low).toBeLessThan(7);
    expect(r.high).toBeGreaterThan(30);
    expect(r.high).toBeLessThan(55);
  });

  it('the band widens with extrapolation', () => {
    const inside = lossBand(1e9, 2e10);
    const outside = lossBand(1e12, 2e13);
    expect(outside.high - outside.low).toBeGreaterThan(inside.high - inside.low);
    expect(inside.low).toBeLessThan(inside.mid);
    expect(inside.mid).toBeLessThan(inside.high);
  });
});
