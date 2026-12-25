import { describe, expect, it } from 'vitest';
import { bytes, count, duration, money, parseQuantity, sci } from './format';

describe('format', () => {
  it('scientific notation with superscripts', () => {
    expect(sci(3.8e25)).toBe('3.8 × 10²⁵');
    expect(sci(1e-4)).toBe('1 × 10⁻⁴');
    expect(sci(12.5, 3)).toBe('12.5');
  });

  it('counts, bytes, durations, money', () => {
    expect(count(4.05e11)).toBe('405B');
    expect(count(1.56e13)).toBe('15.6T');
    expect(bytes(3 * 2 ** 30)).toBe('3 GiB');
    expect(duration(67 * 86400)).toBe('67 days');
    expect(money(5.576e6)).toBe('$5.6M');
  });

  it('parses user quantities', () => {
    expect(parseQuantity('3.8e25')).toBe(3.8e25);
    expect(parseQuantity('405B')).toBe(4.05e11);
    expect(parseQuantity('15.6T')).toBeCloseTo(1.56e13);
    expect(parseQuantity('1,000,000')).toBe(1e6);
    expect(parseQuantity('1,000.5K')).toBe(1000500);
    for (const decimal of ['15,6T', '3,8e25', '1,00', '1.000,5', '1,000,00']) {
      expect(parseQuantity(decimal), decimal).toBeNull();
    }
    expect(parseQuantity('-3')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });

  it('never prints exponent notation in compact formats', () => {
    expect(money(3.2e5)).toBe('$320K');
    expect(count(1.4e2, 2)).toBe('140');
    expect(sci(140, 2)).toBe('140');
    expect(duration(140 * 86400)).toBe('140 days');
  });
});
