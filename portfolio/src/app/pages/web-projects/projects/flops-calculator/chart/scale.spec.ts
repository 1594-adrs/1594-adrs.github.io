import { describe, expect, it } from 'vitest';
import { bandPath, extent, linePath, linearTicks, logSpace, logTicks, makeScale } from './scale';

describe('chart scales', () => {
  it('log scale maps decades evenly and inverts', () => {
    const s = makeScale(1e18, 1e26, 0, 800, true);
    expect(s(1e22)).toBeCloseTo(400, 9);
    expect(s.invert(400)).toBeCloseTo(1e22, -10);
    expect(s.ticks.length).toBeLessThanOrEqual(9);
  });

  it('ticks', () => {
    expect(logTicks(3e18, 2e21)).toEqual([1e19, 1e20, 1e21]);
    expect(linearTicks(0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  it('ticks end for huge, infinite or zero limits', () => {
    expect(linearTicks(1e16 - 0.2, 1e16 + 4).length).toBeLessThan(12);
    expect(linearTicks(0, Infinity)).toEqual([]);
    expect(logTicks(1, Infinity)).toEqual([]);
    expect(logTicks(0, 1)).toEqual([]);
  });

  it('extent pads and ignores bad values', () => {
    const [a, b] = extent([1e20, NaN, 1e22, -1], true, 0);
    expect(a).toBe(1e20);
    expect(b).toBe(1e22);
  });

  it('paths break on gaps', () => {
    expect(
      linePath([
        [0, 0],
        [1, NaN],
        [2, 2],
        [3, 3],
      ]),
    ).toBe('M0.0,0.0M2.0,2.0L3.0,3.0');
    expect(bandPath([[0, 1, 2]])).toBe('');
    expect(logSpace(1, 100, 3)).toEqual([1, 10, 100]);
  });
});
