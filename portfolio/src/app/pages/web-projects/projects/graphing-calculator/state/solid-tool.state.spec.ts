import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { SolidToolState } from './solid-tool.state';
import { parse } from '../engine/parser';
import { FUNCTION_COLORS } from '../utils/color';
import type { MathExpression } from '../models/calculator.models';

function explicitFn(raw: string, color = FUNCTION_COLORS[0]): MathExpression {
  return { raw, ast: parse(raw), color, visible: true, mode: 'explicit', error: null };
}

/** `rhs` is the y-side expression, e.g. 'y' for "x = y" (ast is stored in terms of y only). */
function explicitYFn(rhs: string, color = FUNCTION_COLORS[1]): MathExpression {
  return {
    raw: `x=${rhs}`,
    ast: parse(rhs),
    color,
    visible: true,
    mode: 'explicit-y',
    error: null,
  };
}

describe('SolidToolState', () => {
  let state: SolidToolState;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [SolidToolState] });
    state = TestBed.inject(SolidToolState);
  });

  it('has no spec until a curve is selected', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x')]));
    expect(state.spec()).toBeNull();
    expect(state.issues().some((i) => i.code === 'no-curves')).toBe(true);
  });

  it('computes disk/washer volume for y=x on [0,1] as π/3', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x')]));
    state.toggleCurve(0);
    state.setA('0');
    state.setB('1');
    const result = state.result();
    expect(result).not.toBeNull();
    expect(result!.volume).toBeCloseTo(Math.PI / 3, 5);
    expect(result!.exact).toBe('π/3');
  });

  it('infers variable y from an explicit-y curve and derives axis orientation', () => {
    state.connect(signal<MathExpression[]>([explicitYFn('y')]));
    state.toggleCurve(0);
    expect(state.variable()).toBe('y');
    // disk-washer + variable y -> vertical axis (x = k)
    expect(state.axisOrientation()).toBe('vertical');
  });

  it('reports a field error for a >= b', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x')]));
    state.toggleCurve(0);
    state.setA('2');
    state.setB('1');
    expect(state.fieldErrors().a).toBeTruthy();
  });

  it('reports an invalid-expression field error for an unparsable bound', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x')]));
    state.toggleCurve(0);
    state.setA('not-a-number');
    expect(state.fieldErrors().a).toBeTruthy();
  });

  it('caps curve selection at 5, rejecting a 6th', () => {
    state.connect(
      signal<MathExpression[]>([
        explicitFn('x'),
        explicitFn('x+1'),
        explicitFn('x+2'),
        explicitFn('x+3'),
        explicitFn('x+4'),
        explicitFn('x+5'),
      ]),
    );
    for (let i = 0; i < 6; i++) state.toggleCurve(i);
    expect(state.curveIndices()).toEqual([0, 1, 2, 3, 4]);
  });

  it('disables the unselected checkboxes once 5 curves are selected', () => {
    state.connect(
      signal<MathExpression[]>(['x', 'x+1', 'x+2', 'x+3', 'x+4', 'x+5'].map((r) => explicitFn(r))),
    );
    for (let i = 0; i < 5; i++) state.toggleCurve(i);
    const options = state.curveOptions();
    expect(options[5]).toEqual(
      expect.objectContaining({ compatible: false, reason: 'At most 5 curves.' }),
    );
    expect(options[0].compatible).toBe(true);
  });

  it('keeps a selected curve that became hidden enabled so it can be unticked', () => {
    const fns = signal<MathExpression[]>([explicitFn('x'), explicitFn('x^2')]);
    state.connect(fns);
    state.toggleCurve(0);
    state.toggleCurve(1);
    fns.update((f) => [f[0], { ...f[1], visible: false }]);
    const hidden = state.curveOptions()[1];
    expect(hidden.compatible).toBe(true);
    expect(hidden.reason).toBe('Hidden curves are not used in the solid.');
    state.toggleCurve(1);
    expect(state.curveIndices()).toEqual([0]);
  });

  it('keeps the same spec when an unselected row is edited', () => {
    const fns = signal<MathExpression[]>([explicitFn('x'), explicitFn('x^2')]);
    state.connect(fns);
    state.toggleCurve(0);
    const before = state.spec();
    fns.update((f) => [f[0], explicitFn('x^3')]);
    expect(state.spec()).toBe(before);
    fns.update((f) => [explicitFn('2x'), f[1]]);
    expect(state.spec()).not.toBe(before);
  });

  it('disables an explicit-y curve when the variable is x', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x'), explicitYFn('y')]));
    state.toggleCurve(0);
    const options = state.curveOptions();
    expect(options[1].compatible).toBe(false);
  });

  it('never offers or uses a slider row', () => {
    const slider: MathExpression = {
      raw: 'a = 1',
      ast: null,
      color: FUNCTION_COLORS[1],
      visible: true,
      mode: 'slider',
      error: null,
      slider: { min: -10, max: 10, step: 0.1 },
    };
    state.connect(signal<MathExpression[]>([slider, explicitFn('x')]));
    expect(state.curveOptions().map((o) => o.index)).toEqual([1]);
    state.toggleCurve(0);
    expect(state.spec()).toBeNull();
  });

  it('shifts curve indices when a function row is removed', () => {
    state.connect(
      signal<MathExpression[]>([explicitFn('x'), explicitFn('x+1'), explicitFn('x+2')]),
    );
    state.toggleCurve(2);
    state.handleFunctionRemoved(0);
    expect(state.curveIndices()).toEqual([1]);
  });

  it('exposes sweepArea for a set sweepT', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x')]));
    state.toggleCurve(0);
    state.setA('0');
    state.setB('1');
    state.setSweepT(0.5);
    expect(state.sweepArea()).toBeCloseTo(Math.PI * 0.25, 5);
    state.setSweepT(3);
    expect(state.sweepArea()).toBeNull();
  });

  it('does not offer polar or parametric rows, and says why', () => {
    const polar: MathExpression = { ...explicitFn('1+cos(x)'), raw: 'r=1+cos(t)', mode: 'polar' };
    const param: MathExpression = {
      raw: '(t, t^2)',
      ast: null,
      paramX: parse('t'),
      paramY: parse('t^2'),
      color: FUNCTION_COLORS[0],
      visible: true,
      mode: 'parametric',
      error: null,
    };
    state.connect(signal<MathExpression[]>([polar, param, explicitFn('x')]));
    const [p, q, x] = state.curveOptions();
    expect([p.compatible, q.compatible, x.compatible]).toEqual([false, false, true]);
    expect(p.reason).toBe('Polar and parametric curves are not supported in solids.');
    expect(q.reason).toBe(p.reason);
  });

  it('a non-numeric axis gives only the field error, never NaN text', () => {
    state.connect(signal<MathExpression[]>([explicitFn('x')]));
    state.toggleCurve(0);
    state.setA('0');
    state.setB('1');
    state.setAxisValue('a*b*c');
    expect(state.result()).toBeNull();
    expect(state.fieldErrors().axis).toContain('Enter a number');
    expect(state.issues().some((i) => /NaN|undefined/.test(i.message))).toBe(false);
  });

  describe('slow solids', () => {
    let clock = 0;
    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(performance, 'now').mockImplementation(() => (clock += 500));
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    it('keeps the last result while the inputs change, then recomputes once they settle', () => {
      state.connect(signal<MathExpression[]>([explicitFn('x')]));
      state.toggleCurve(0);
      state.setA('0');
      state.setB('1');
      const first = state.result();
      expect(first!.volume).toBeCloseTo(Math.PI / 3, 5);
      state.setB('2');
      expect(state.result()).toBe(first);
      state.setB('3');
      expect(state.result()).toBe(first);
      vi.advanceTimersByTime(300);
      expect(state.result()!.volume).toBeCloseTo(9 * Math.PI, 5);
    });

    it('pairs the kept result with the spec it came from when a curve is removed', () => {
      state.connect(signal<MathExpression[]>([explicitFn('x'), explicitFn('x^2')]));
      state.toggleCurve(0);
      state.toggleCurve(1);
      state.setA('0');
      state.setB('1');
      const first = state.result();
      state.toggleCurve(1);
      expect(state.result()).toBe(first);
      expect(state.spec()!.curves.length).toBe(1);
      expect(state.resultSpec()!.curves.length).toBe(2);
      vi.advanceTimersByTime(300);
      expect(state.resultSpec()).toBe(state.spec());
    });

    it('an invalid input still clears the result at once', () => {
      state.connect(signal<MathExpression[]>([explicitFn('x')]));
      state.toggleCurve(0);
      state.setA('0');
      state.setB('1');
      expect(state.result()).not.toBeNull();
      state.setB('-1');
      expect(state.result()).toBeNull();
    });
  });
});
