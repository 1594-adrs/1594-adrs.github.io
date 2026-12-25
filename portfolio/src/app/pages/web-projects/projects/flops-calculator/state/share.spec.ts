import { describe, expect, it } from 'vitest';
import { ARCHITECTURE_PRESETS } from '../engine/architecture';
import { defaultState } from './defaults';
import { EXAMPLES } from './examples';
import { CalculatorState } from './flops-state.model';
import { ARCH_LIMITS, LIMITS, readField, toField } from './limits';
import { buildShareHash, extractShareFragment, parseShareState } from './share';

const roundTrip = (s: CalculatorState) => parseShareState(extractShareFragment(buildShareHash(s))!);

describe('share links', () => {
  it('round-trips the defaults, every example and every preset', () => {
    expect(roundTrip(defaultState())).toEqual(defaultState());
    for (const e of EXAMPLES) {
      const s = { ...defaultState(), ...e.patch() };
      expect(roundTrip(s), e.id).toEqual(s);
    }
    for (const p of ARCHITECTURE_PRESETS) {
      const s = { ...defaultState(), presetId: p.id, arch: p.arch };
      expect(roundTrip(s), p.id).toEqual(s);
    }
  });

  it('round-trips every value a field accepts, down to both ends of its range', () => {
    for (const end of [0, 1] as const) {
      const at = (table: Record<string, readonly [number, number]>) =>
        Object.fromEntries(Object.entries(table).map(([k, range]) => [k, range[end]]));
      const s = {
        ...defaultState(),
        ...at(LIMITS),
        arch: { ...defaultState().arch, ...at(ARCH_LIMITS) },
      };
      expect(roundTrip(s)).toEqual(s);
    }
    const off = { ...defaultState(), inferenceTokens: 0, uniqueTokens: 0 };
    expect(roundTrip(off)).toEqual(off);
  });

  it('replaces values out of range or of the wrong type with the defaults', () => {
    const d = defaultState();
    for (const bad of [-1, 1e300, NaN, '5', null, [], {}]) {
      const s = { ...d, compute: bad, devices: bad, mfu: bad, pue: bad, arch: { layers: bad } };
      expect(roundTrip(s as unknown as CalculatorState), String(bad)).toEqual(d);
    }
  });

  it('rejects other versions and broken payloads', () => {
    for (const text of ['', 'x', 'null', '[]', '{"v":2}']) {
      expect(parseShareState(btoa(text)), text).toBeNull();
    }
    expect(parseShareState('%%%')).toBeNull();
    expect(extractShareFragment('#budget')).toBeNull();
  });
});

describe('number fields', () => {
  const field = (value: string) =>
    Object.assign(document.createElement('input'), { type: 'number', value });

  it('clamps to the range, keeps the old value when empty and rewrites the field', () => {
    const over = field('250');
    expect(readField(over, 0.55, LIMITS.mfu, 100)).toBe(1);
    expect(over.value).toBe('100');
    const empty = field('');
    expect(readField(empty, 0.55, LIMITS.mfu, 100)).toBe(0.55);
    expect(empty.value).toBe('55');
  });

  it('shows 0.55 as 55', () => {
    expect(toField(0.55, 100)).toBe(55);
  });
});
