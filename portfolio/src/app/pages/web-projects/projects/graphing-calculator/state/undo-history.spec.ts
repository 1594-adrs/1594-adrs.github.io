import { describe, it, expect } from 'vitest';
import { UndoHistory, UNDO_LIMIT } from './undo-history';

function setup() {
  let t = 0;
  const clock = { advance: (ms: number) => (t += ms) };
  const h = new UndoHistory<string>(
    (s) => s,
    () => t,
  );
  h.reset('a');
  return { h, clock };
}

describe('UndoHistory', () => {
  it('coalesces a typing burst into one step and separates bursts', () => {
    const { h, clock } = setup();
    h.observe('ab');
    clock.advance(200);
    h.observe('abc');
    clock.advance(2000);
    h.observe('abcd');
    expect(h.undo()).toBe('abc');
    expect(h.undo()).toBe('a');
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBe('abc');
    expect(h.redo()).toBe('abcd');
  });

  it('a checkpoint makes the next change its own step', () => {
    const { h, clock } = setup();
    h.observe('ab');
    clock.advance(10);
    h.checkpoint();
    h.observe('b');
    expect(h.undo()).toBe('ab');
  });

  it('ignores states with an unchanged key and drops redo on a new change', () => {
    const { h, clock } = setup();
    h.observe('a');
    expect(h.canUndo()).toBe(false);
    h.observe('b');
    h.undo();
    h.adopt('a');
    h.observe('a');
    expect(h.canRedo()).toBe(true);
    clock.advance(5);
    h.observe('c');
    expect(h.canRedo()).toBe(false);
    expect(h.undo()).toBe('a');
  });

  it(`keeps at most ${UNDO_LIMIT} steps`, () => {
    const { h, clock } = setup();
    for (let i = 0; i < UNDO_LIMIT + 10; i++) {
      clock.advance(5000);
      h.observe(`s${i}`);
    }
    let n = 0;
    while (h.undo() !== null) n++;
    expect(n).toBe(UNDO_LIMIT);
  });
});
