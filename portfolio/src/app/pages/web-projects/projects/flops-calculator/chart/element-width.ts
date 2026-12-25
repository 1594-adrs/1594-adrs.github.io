import { effect, ElementRef, Signal, signal } from '@angular/core';

/** Live content width of an element, so an SVG can be laid out in real pixels; `fallback` until measured. */
export function elementWidth(
  ref: Signal<ElementRef<Element> | undefined>,
  fallback: number,
): Signal<number> {
  const width = signal(fallback);
  effect((onCleanup) => {
    const el = ref()?.nativeElement;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) width.set(w);
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });
  return width;
}
