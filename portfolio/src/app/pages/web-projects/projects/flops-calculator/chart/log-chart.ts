import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  PLATFORM_ID,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { count, sci } from '../engine/format';
import { downloadCanvasAsPng } from '../../graphing-calculator/utils/export-png';
import {
  AxisFormat,
  ChartBand,
  ChartLine,
  ChartMarker,
  ChartRegion,
  ChartSeries,
} from './chart.model';
import { CHART_INK } from './palette';
import { elementWidth } from './element-width';
import { CHAR_W, placeLabels } from './labels';
import { bandPath, extent, linearTicks, linePath, logTicks, makeScale } from './scale';

const TOP = 32;
const RIGHT = 20;
const BOTTOM = 46;
/** Below this width the tooltip docks under the plot instead of floating over it. */
const NARROW = 520;

let nextId = 0;

@Component({
  selector: 'app-log-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './log-chart.html',
  styleUrl: './log-chart.css',
})
export class LogChart {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly series = input<readonly ChartSeries[]>([]);
  readonly bands = input<readonly ChartBand[]>([]);
  readonly regions = input<readonly ChartRegion[]>([]);
  readonly lines = input<readonly ChartLine[]>([]);
  readonly markers = input<readonly ChartMarker[]>([]);
  readonly xLabel = input('');
  readonly yLabel = input('');
  readonly xLog = input(true);
  readonly yLog = input(false);
  readonly xFormat = input<AxisFormat>('sci');
  readonly yFormat = input<AxisFormat>('plain');
  readonly xDomain = input<[number, number] | null>(null);
  readonly yDomain = input<[number, number] | null>(null);
  readonly caption = input.required<string>();
  readonly fileName = input('chart');
  readonly empty = input('No data to draw for these inputs.');

  readonly id = `chart-${nextId++}`;
  readonly ink = CHART_INK;
  readonly top = TOP;
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('svg');
  private readonly plot = viewChild<ElementRef<HTMLElement>>('plot');
  /** The viewBox is the rendered size, so 12px text is 12px on every screen. */
  readonly W = elementWidth(this.plot, 640);
  readonly H = computed(() => Math.round(Math.min(440, Math.max(300, this.W() * 0.5))));
  readonly narrow = computed(() => this.W() < NARROW);
  readonly right = computed(() => this.W() - RIGHT);
  readonly bottom = computed(() => this.H() - BOTTOM);
  readonly left = computed(
    () => Math.max(3, ...this.yTicks().map((t) => t.label.length)) * CHAR_W + 14,
  );
  /** Index into `xs()` under the cursor, or null. */
  readonly cursor = signal<number | null>(null);

  readonly hasData = computed(() =>
    this.series().some((s) => s.points.some((p) => Number.isFinite(p.y))),
  );

  readonly xDom = computed<[number, number]>(
    () =>
      this.xDomain() ??
      extent(
        [
          ...this.series().flatMap((s) => s.points.map((p) => p.x)),
          ...this.bands().flatMap((b) => b.points.map((p) => p.x)),
        ],
        this.xLog(),
        0,
      ),
  );

  readonly yDom = computed<[number, number]>(
    () =>
      this.yDomain() ??
      extent(
        [
          ...this.series().flatMap((s) => s.points.map((p) => p.y)),
          ...this.bands().flatMap((b) => b.points.flatMap((p) => [p.low, p.high])),
          ...this.markers().map((m) => m.y),
        ],
        this.yLog(),
      ),
  );

  readonly x = computed(() =>
    makeScale(this.xDom()[0], this.xDom()[1], this.left(), this.right(), this.xLog()),
  );
  readonly y = computed(() =>
    makeScale(this.yDom()[0], this.yDom()[1], this.bottom(), TOP, this.yLog()),
  );

  private inX(v: number): boolean {
    const [a, b] = this.xDom();
    return v >= a && v <= b;
  }

  private inY(v: number): boolean {
    const [a, b] = this.yDom();
    return v >= a && v <= b;
  }

  readonly paths = computed(() =>
    this.series().map((s) => ({
      ...s,
      d: linePath(
        s.points.map((p) => [
          this.inX(p.x) ? this.x()(p.x) : NaN,
          this.inY(p.y) ? this.y()(p.y) : NaN,
        ]),
      ),
    })),
  );

  readonly bandPaths = computed(() =>
    this.bands().map((b) => ({
      ...b,
      d: bandPath(
        b.points.map((p) => [
          this.x()(p.x),
          this.y()(Math.max(this.yDom()[0], p.low)),
          this.y()(Math.min(this.yDom()[1], p.high)),
        ]),
      ),
    })),
  );

  readonly regionRects = computed(() =>
    this.regions()
      .map((r) => {
        const [a, b] = this.xDom();
        const from = Math.max(a, r.from);
        const to = Math.min(b, r.to);
        if (!(to > from)) return null;
        const x0 = this.x()(from);
        return { label: r.label, x: x0, w: this.x()(to) - x0 };
      })
      .filter((r) => r !== null),
  );

  readonly vlines = computed(() =>
    this.lines()
      .filter((l) => this.inX(l.x))
      .map((l) => ({ ...l, px: this.x()(l.x) })),
  );
  /** Label of a vertical line: to its right, or to its left when it would leave the plot. */
  lineLabelX(px: number, label: string): number {
    const w = label.length * CHAR_W;
    return px + 6 + w > this.right() ? px - 6 - w : px + 6;
  }

  readonly dots = computed(() => {
    const points = this.markers()
      .filter((m) => this.inX(m.x) && this.inY(m.y))
      .map((m) => ({ ...m, px: this.x()(m.x), py: this.y()(m.y) }));
    const taken = this.vlines().map((l) => {
      const x0 = this.lineLabelX(l.px, l.label);
      return { x0, x1: x0 + l.label.length * CHAR_W, y0: TOP, y1: TOP + 18 };
    });
    const bounds = { x0: this.left(), x1: this.right(), y0: TOP, y1: this.bottom() };
    const labels = placeLabels(points, bounds, taken);
    return points.map((p, i) => ({ ...p, lx: labels[i].x, ly: labels[i].y }));
  });

  readonly xTicks = computed(() => {
    const [min, max] = this.xDom();
    const plotW = this.right() - this.left();
    const ticks = this.xLog()
      ? logTicks(min, max, Math.max(3, Math.floor(plotW / 56)))
      : linearTicks(min, max, Math.max(2, Math.floor(plotW / 100)));
    return ticks.map((v) => ({ v, px: this.x()(v), label: this.tick(v, this.xFormat()) }));
  });
  readonly yTicks = computed(() =>
    this.y().ticks.map((v) => ({ v, px: this.y()(v), label: this.tick(v, this.yFormat()) })),
  );

  /** On an axis 10²³ reads faster than 1 × 10²³. */
  private tick(v: number, f: AxisFormat): string {
    return this.fmt(v, f).replace(/^1 × /, '');
  }

  /** Shared x positions: those of the first series. */
  readonly xs = computed(
    () =>
      this.series()[0]
        ?.points.map((p) => p.x)
        .filter((v) => this.inX(v)) ?? [],
  );

  readonly readout = computed(() => {
    const i = this.cursor();
    const xs = this.xs();
    if (i === null || i >= xs.length) return null;
    const xv = xs[i];
    const rows = this.series().map((s) => ({
      label: s.label,
      color: s.color,
      value: this.nearest(s.points, xv),
    }));
    const bandRows = this.bands().map((b) => {
      const p = b.points.reduce(
        (best, q) => (Math.abs(Math.log(q.x / xv)) < Math.abs(Math.log(best.x / xv)) ? q : best),
        b.points[0],
      );
      return p
        ? `${b.label}: ${this.fmt(p.low, this.yFormat())} – ${this.fmt(p.high, this.yFormat())}`
        : '';
    });
    return { x: xv, px: this.x()(xv), xText: this.fmt(xv, this.xFormat()), rows, bandRows };
  });

  readonly tableRows = computed(() => {
    const xs = this.xs();
    const step = Math.max(1, Math.ceil(xs.length / 12));
    return xs
      .filter((_, i) => i % step === 0 || i === xs.length - 1)
      .map((xv) => ({
        x: this.fmt(xv, this.xFormat()),
        ys: this.series().map((s) => this.fmt(this.nearest(s.points, xv), this.yFormat())),
      }));
  });

  private nearest(points: readonly { x: number; y: number }[], xv: number): number {
    let best = NaN;
    let dist = Infinity;
    for (const p of points) {
      const d = Math.abs(p.x - xv) / Math.max(Math.abs(xv), 1e-300);
      if (d < dist) {
        dist = d;
        best = p.y;
      }
    }
    return dist < 0.02 ? best : NaN;
  }

  fmt(v: number, f: AxisFormat): string {
    if (!Number.isFinite(v)) return '—';
    if (f === 'count') return count(v, 3);
    if (f === 'sci') return sci(v, 2);
    return sci(v, 3);
  }

  onPointer(e: PointerEvent): void {
    const svg = this.svg()?.nativeElement;
    const xs = this.xs();
    if (!svg || xs.length === 0) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * this.W();
    const target = this.x().invert(px);
    let best = 0;
    xs.forEach((v, i) => {
      if (Math.abs(this.x()(v) - px) < Math.abs(this.x()(xs[best]) - px)) best = i;
    });
    this.cursor.set(Number.isFinite(target) ? best : null);
  }

  /** A finger leaves the plot on every tap, so only a mouse clears the readout; blur does it for touch. */
  onLeave(e: PointerEvent): void {
    if (e.pointerType === 'mouse') this.cursor.set(null);
  }

  onKey(e: KeyboardEvent): void {
    const n = this.xs().length;
    if (n === 0) return;
    const i = this.cursor() ?? Math.floor(n / 2);
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowRight') this.cursor.set(Math.min(n - 1, i + step));
    else if (e.key === 'ArrowLeft') this.cursor.set(Math.max(0, i - step));
    else if (e.key === 'Home') this.cursor.set(0);
    else if (e.key === 'End') this.cursor.set(n - 1);
    else if (e.key === 'Escape') this.cursor.set(null);
    else return;
    e.preventDefault();
  }

  exportPng(): void {
    const svg = this.svg()?.nativeElement;
    if (!this.isBrowser || !svg) return;
    const W = this.W();
    const H = this.H();
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('font-family', 'Consolas, Menlo, monospace');
    clone.setAttribute('width', String(W * 2));
    clone.setAttribute('height', String(H * 2));
    clone.querySelectorAll('[data-no-export]').forEach((n) => n.remove());
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml',
    });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = W * 2;
      canvas.height = H * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = CHART_INK.surface;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        downloadCanvasAsPng(canvas, `${this.fileName()}.png`);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }
}
