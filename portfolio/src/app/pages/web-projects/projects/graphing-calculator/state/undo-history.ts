import { signal } from '@angular/core';

export const UNDO_LIMIT = 50;
/** Changes closer together than this are one undo step (a typing burst, a slider drag). */
export const COALESCE_MS = 1000;

/**
 * Undo/redo over whole-app snapshots. `observe` is fed every state after a change; the state
 * before a burst of changes becomes the undo step.
 */
export class UndoHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  private current: T | null = null;
  private lastChange = -Infinity;
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);

  constructor(
    private readonly keyOf: (state: T) => string,
    private readonly now: () => number = Date.now,
    private readonly limit = UNDO_LIMIT,
  ) {}

  observe(state: T): void {
    if (this.current === null || this.keyOf(state) === this.keyOf(this.current)) {
      this.current = state;
      return;
    }
    const t = this.now();
    if (t - this.lastChange > COALESCE_MS) {
      this.past.push(this.current);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
    this.lastChange = t;
    this.current = state;
    this.sync();
  }

  /** The next change is its own step, however soon it follows the last one. */
  checkpoint(): void {
    this.lastChange = -Infinity;
  }

  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.current = state;
    this.lastChange = -Infinity;
    this.sync();
  }

  undo(): T | null {
    return this.step(this.past, this.future);
  }

  redo(): T | null {
    return this.step(this.future, this.past);
  }

  /** The state as the app rebuilt it after an undo/redo, so it is not taken for a new change. */
  adopt(state: T): void {
    this.current = state;
  }

  private step(from: T[], to: T[]): T | null {
    const target = from.pop();
    if (target === undefined || this.current === null) return null;
    to.push(this.current);
    this.current = target;
    this.lastChange = -Infinity;
    this.sync();
    return target;
  }

  private sync(): void {
    this.canUndo.set(this.past.length > 0);
    this.canRedo.set(this.future.length > 0);
  }
}
