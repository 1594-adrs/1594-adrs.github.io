import { describe, it, expect, vi } from 'vitest';
import { LAYER_SHIFT_PX, startHeroParallax } from './hero-parallax';

interface FakeWin {
  win: Window;
  listeners: Map<string, EventListener>;
  frames: FrameRequestCallback[];
  flush: (n?: number) => void;
  requestPermission: ReturnType<typeof vi.fn>;
}

function fakeWindow(opts: { reduced?: boolean; fine?: boolean }): FakeWin {
  const listeners = new Map<string, EventListener>();
  const frames: FrameRequestCallback[] = [];
  const requestPermission = vi.fn(() => Promise.resolve('granted'));
  const win = {
    innerWidth: 1000,
    scrollY: 0,
    innerHeight: 800,
    matchMedia: (q: string) => ({
      matches: q.includes('reduced-motion')
        ? !!opts.reduced
        : q.includes('pointer: fine') && !!opts.fine,
    }),
    addEventListener: vi.fn((type: string, fn: EventListener) => listeners.set(type, fn)),
    removeEventListener: vi.fn((type: string) => listeners.delete(type)),
    requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb),
    cancelAnimationFrame: vi.fn(),
    document,
    screen: { orientation: { angle: 0 } },
    DeviceOrientationEvent: { requestPermission },
  } as unknown as Window;
  const flush = (n = 200) => {
    for (let i = 0; i < n && frames.length; i++) frames.shift()!(0);
  };
  return { win, listeners, frames, flush, requestPermission };
}

function layers(): HTMLElement[] {
  return LAYER_SHIFT_PX.map(() => document.createElement('div'));
}

/** jsdom 30 keeps `-6.00px` and jsdom 31 writes `-6px`: compare the numbers. */
function shiftOf(el: HTMLElement): number[] {
  return (el.style.transform.match(/-?[\d.]+(?=px)/g) ?? []).slice(0, 2).map(Number);
}

describe('startHeroParallax', () => {
  it('moves nearer layers further, against the pointer, and settles on the target', () => {
    const f = fakeWindow({ fine: true });
    const els = layers();
    startHeroParallax(() => els, f.win);

    f.listeners.get('pointermove')!({ pointerType: 'mouse', clientX: 1000, clientY: 400 } as never);
    f.flush();

    expect(f.frames.length).toBe(0);
    expect(els.map(shiftOf)).toEqual(LAYER_SHIFT_PX.map((px) => [-px, 0]));
  });

  it('ignores touch pointers', () => {
    const f = fakeWindow({ fine: true });
    const els = layers();
    startHeroParallax(() => els, f.win);
    f.listeners.get('pointermove')!({ pointerType: 'touch', clientX: 0, clientY: 0 } as never);
    expect(f.frames.length).toBe(0);
  });

  it('ignores the pointer once the hero is scrolled away', () => {
    const f = fakeWindow({ fine: true });
    (f.win as { scrollY: number }).scrollY = 2000;
    startHeroParallax(layers, f.win);
    f.listeners.get('pointermove')!({ pointerType: 'mouse', clientX: 0, clientY: 0 } as never);
    expect(f.frames.length).toBe(0);
  });

  it('uses device tilt on coarse pointers, relative to the first reading', () => {
    const f = fakeWindow({ fine: false });
    const els = layers();
    startHeroParallax(() => els, f.win);
    expect(f.listeners.has('pointermove')).toBe(false);

    const tilt = f.listeners.get('deviceorientation')!;
    tilt({ beta: 40, gamma: 0 } as never);
    tilt({ beta: 40, gamma: 50 } as never);
    f.flush();

    expect(shiftOf(els[2])).toEqual([-LAYER_SHIFT_PX[2], 0]);
  });

  it('ignores tilt once the hero is scrolled away', () => {
    const f = fakeWindow({ fine: false });
    (f.win as { scrollY: number }).scrollY = 2000;
    startHeroParallax(layers, f.win);
    f.listeners.get('deviceorientation')!({ beta: 40, gamma: 30 } as never);
    expect(f.frames.length).toBe(0);
  });

  it('never asks for the iOS motion permission', () => {
    const f = fakeWindow({ fine: false });
    startHeroParallax(layers, f.win);
    expect(f.requestPermission).not.toHaveBeenCalled();
  });

  it('stays static and adds no listeners with reduced motion', () => {
    const f = fakeWindow({ fine: true, reduced: true });
    const els = layers();
    startHeroParallax(() => els, f.win);
    expect(f.win.addEventListener).not.toHaveBeenCalled();
    expect(els.every((el) => el.style.transform === '')).toBe(true);
  });

  it('removes its listeners on teardown', () => {
    const f = fakeWindow({ fine: true });
    const stop = startHeroParallax(layers, f.win);
    stop();
    expect(f.listeners.size).toBe(0);
  });
});
