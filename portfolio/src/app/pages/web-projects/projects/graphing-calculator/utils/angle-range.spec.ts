import { describe, it, expect } from 'vitest';
import { convertAngleText } from './angle-range';
import { formatFixed } from './format-value';

describe('convertAngleText', () => {
  it.each([
    ['pi', 'deg', '180'],
    ['2*pi', 'deg', '360'],
    ['-pi/2', 'deg', '-90'],
    ['1', 'deg', '57.2957795131'],
    ['180', 'rad', 'pi'],
    ['90', 'rad', 'pi/2'],
    ['-60', 'rad', '-pi/3'],
    ['720', 'rad', '4*pi'],
    ['0', 'rad', '0'],
    ['1', 'rad', '0.0174532925199'],
    ['abc', 'rad', 'abc'],
    ['', 'deg', ''],
  ] as const)('%s → %s gives %s', (text, to, out) => {
    expect(convertAngleText(text, to)).toBe(out);
  });

  it('round-trips a typed range', () => {
    expect(convertAngleText(convertAngleText('3*pi/4', 'deg'), 'rad')).toBe('3*pi/4');
  });
});

describe('formatFixed', () => {
  it('never prints a negative zero', () => {
    expect(formatFixed(-2.9e-22)).toBe('0.000');
    expect(formatFixed(-0.0004)).toBe('0.000');
    expect(formatFixed(-0.0006)).toBe('-0.001');
    expect(formatFixed(1.5)).toBe('1.500');
  });
});
