import { parseLimitText } from './parse-limit';

describe('parseLimitText', () => {
  it.each([
    ['2', 2],
    ['-1.5', -1.5],
    ['1e3', 1000],
    ['pi/2', Math.PI / 2],
    ['2*pi', 2 * Math.PI],
    ['((1)/(3))', 1 / 3],
    ['1*e*6', 1e6],
    ['-1*e*6', -1e6],
    ['1*e-3', 0.001],
    ['2*e', 2 * Math.E],
  ])('parses %s', (text, expected) => {
    const r = parseLimitText(text);
    expect(r.invalid).toBe(false);
    expect(r.value).toBeCloseTo(expected, 10);
  });

  it.each([
    ['2e-1', 0.2],
    ['2*e-1', 0.2],
    ['3*e+2', 300],
    ['1*e*6', 1e6],
  ])('marks %s, read as scientific notation, as possibly Euler’s e', (text, value) => {
    expect(parseLimitText(text)).toEqual({ value, invalid: false, ambiguousExponent: true });
  });

  it.each(['2', '1E6', '2*e', 'e-1', '2*e-x', 'pi/2'])('does not mark %s', (text) => {
    expect(parseLimitText(text).ambiguousExponent).toBeUndefined();
  });

  it('treats empty text as unset, not invalid', () => {
    expect(parseLimitText('  ')).toEqual({ value: null, invalid: false });
  });

  it.each(['pi/', 'abc', '2*', 'Infinity', '1E999', '0x10', '0b11', '0o7'])(
    'flags %s as invalid',
    (text) => {
      expect(parseLimitText(text)).toEqual({ value: null, invalid: true });
    },
  );
});
