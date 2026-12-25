import {
  Injectable,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  Signal,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { compileExpression } from '../engine/evaluator';
import { gatedConicBranches, intersectDomains } from '../engine/domain';
import { parseLimitText, type ParsedLimit } from '../engine/parse-limit';
import { computeSolid } from '../engine/solids';
import { curveModeMatchesVariable, validateSolidSpec } from '../engine/solids/solid-validation';
import type {
  CrossSectionShape,
  IntegrationVariable,
  SolidCurve,
  SolidIssue,
  SolidMethod,
  SolidResult,
  SolidSpec,
} from '../engine/solids/solid.types';
import type { DetectedCurveMode } from '../engine/mode-detector';
import { remapIndex, type RowOp } from '../engine/row-index';
import type { MathExpression } from '../models/calculator.models';

type SolidFieldKey = 'curves' | 'a' | 'b' | 'axis' | 'shape' | 'ratio';

/** One row of the curve-selection checklist rendered by the solid panel. */
interface SolidCurveOption {
  index: number;
  fn: MathExpression;
  selected: boolean;
  compatible: boolean;
  /** Reason the checkbox is disabled, shown as a tooltip; empty when compatible. */
  reason: string;
}

const MAX_CURVES = 5;
const SWEEP_DURATION_MS = 4000;
const SLOW_COMPUTE_MS = 200;
const SLOW_DEBOUNCE_MS = 300;
const DEFAULT_METHOD: SolidMethod = 'disk-washer';

function methodOrientation(
  method: SolidMethod,
  variable: IntegrationVariable,
): 'horizontal' | 'vertical' {
  if (method === 'disk-washer') return variable === 'x' ? 'horizontal' : 'vertical';
  return variable === 'x' ? 'vertical' : 'horizontal';
}

/** Whether a function row can be used as a solid curve for the given integration variable. */
function curveCompatible(fn: MathExpression, variable: IntegrationVariable): boolean {
  if (fn.mode === 'explicit' || fn.mode === 'explicit-y') {
    return curveModeMatchesVariable(fn.mode as DetectedCurveMode, variable);
  }
  // Implicit conics are read through their first y-branch, so only with variable x.
  return fn.mode === 'implicit' && variable === 'x';
}

function incompatibilityReason(fn: MathExpression, variable: IntegrationVariable): string {
  if (!fn.visible) return 'Hidden curves are not used in the solid.';
  if (fn.mode === 'polar' || fn.mode === 'parametric') {
    return 'Polar and parametric curves are not supported in solids.';
  }
  if (fn.mode === 'explicit-y' && variable === 'x') return 'x = g(y) rows need variable y.';
  if (fn.mode === 'explicit' && variable === 'y') return 'y = f(x) rows need variable x.';
  if (variable === 'y') return 'Implicit curves only support variable x.';
  return 'This curve is undefined or unusable with the current selection.';
}

/**
 * State for the "solids by integration" tool panel: curve/method/bounds selection, the derived
 * SolidSpec, validation issues, the computed SolidResult, and the sweep-animation loop.
 * Provided at the calculator component level so the panel, canvas and 3D view share one instance.
 */
@Injectable()
export class SolidToolState implements OnDestroy {
  private ngZone = inject(NgZone);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private functionsSignal: Signal<MathExpression[]> = signal([]);
  private angleUnitSignal: Signal<'deg' | 'rad'> = signal('rad');

  method = signal<SolidMethod>(DEFAULT_METHOD);
  curveIndices = signal<number[]>([]);
  aText = signal('0');
  bText = signal('1');
  axisValueText = signal('0');
  shape = signal<CrossSectionShape>('square');
  heightRatioText = signal('1');
  sweepT = signal<number | null>(null);
  playing = signal(false);

  private rafId: number | null = null;
  private boundsTyped = false;
  private slowCompute = false;
  private lastResult: SolidResult | null = null;
  private lastSpec: SolidSpec | null = null;
  private settledSpec = signal<SolidSpec | null>(null);
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  /** Wires the function list (and optional angle unit) this tool reads curves from. */
  connect(functions: Signal<MathExpression[]>, angleUnit?: Signal<'deg' | 'rad'>): void {
    this.functionsSignal = functions;
    if (angleUnit) this.angleUnitSignal = angleUnit;
  }

  functions = computed(() => this.functionsSignal());

  private aParsed = computed<ParsedLimit>(() => parseLimitText(this.aText()));
  private bParsed = computed<ParsedLimit>(() => parseLimitText(this.bText()));
  private axisValueParsed = computed<ParsedLimit>(() => parseLimitText(this.axisValueText()));
  private heightRatioParsed = computed<ParsedLimit>(() => parseLimitText(this.heightRatioText()));

  a = computed(() => this.aParsed().value ?? NaN);
  b = computed(() => this.bParsed().value ?? NaN);
  axisValue = computed(() => this.axisValueParsed().value ?? NaN);
  heightRatio = computed(() => this.heightRatioParsed().value ?? undefined);

  /** Inferred from the first selected curve compatible with an explicit variable; 'x' by default. */
  variable = computed<IntegrationVariable>(() => {
    const fns = this.functionsSignal();
    for (const idx of this.curveIndices()) {
      const fn = fns[idx];
      if (!fn) continue;
      if (fn.mode === 'explicit-y') return 'y';
      if (fn.mode === 'explicit') return 'x';
    }
    return 'x';
  });

  /** Derived, not chosen: the axis orientation implied by method + variable. */
  axisOrientation = computed(() => methodOrientation(this.method(), this.variable()));

  curveOptions = computed<SolidCurveOption[]>(() => {
    const variable = this.variable();
    const selected = this.curveIndices();
    const full = selected.length >= MAX_CURVES;
    // Slider rows (`a = 2`) are not curves: never offered.
    return this.functionsSignal().flatMap((fn, index) => {
      if (fn.mode === 'slider') return [];
      const isSelected = selected.includes(index);
      const usable = fn.visible && curveCompatible(fn, variable);
      // A selected row stays enabled so it can always be unticked, even once it became unusable.
      return {
        index,
        fn,
        selected: isSelected,
        compatible: isSelected || (usable && !full),
        reason: !usable
          ? incompatibilityReason(fn, variable)
          : !isSelected && full
            ? `At most ${MAX_CURVES} curves.`
            : '',
      };
    });
  });

  // Same rows (by identity) -> same array, so editing an unrelated row does not recompute the solid.
  private selectedRows = computed(
    () => {
      const fns = this.functionsSignal();
      const variable = this.variable();
      return this.curveIndices().flatMap((idx) => {
        const fn = fns[idx];
        return fn && fn.visible && curveCompatible(fn, variable) ? [{ fn, idx }] : [];
      });
    },
    {
      equal: (p, q) =>
        p.length === q.length && p.every((r, i) => r.fn === q[i].fn && r.idx === q[i].idx),
    },
  );

  private selectedCurves = computed<SolidCurve[]>(() => {
    const au = this.angleUnitSignal();
    const curves: SolidCurve[] = [];
    for (const { fn, idx } of this.selectedRows()) {
      const built = buildCurve(fn, idx, au);
      if (!built) continue;
      curves.push(built);
      if (curves.length >= MAX_CURVES) break;
    }
    return curves;
  });

  spec = computed<SolidSpec | null>(() => {
    const curves = this.selectedCurves();
    if (curves.length === 0) return null;
    const method = this.method();
    const variable = this.variable();
    const spec: SolidSpec = { method, variable, curves, a: this.a(), b: this.b() };
    if (method === 'disk-washer' || method === 'shell') {
      // No number, no axis: validation reports it instead of building messages from NaN.
      const value = this.axisValue();
      if (Number.isFinite(value)) spec.axis = { orientation: this.axisOrientation(), value };
    } else {
      spec.shape = this.shape();
      if (spec.shape === 'rectangle') spec.heightRatio = this.heightRatio();
    }
    return spec;
  });

  private staticIssues = computed<SolidIssue[]>(() => {
    const spec = this.spec();
    if (!spec) {
      return [
        {
          code: 'no-curves',
          severity: 'error',
          message: 'Select at least one curve for the solid.',
          field: 'curves',
        },
      ];
    }
    return validateSolidSpec(spec);
  });

  /** After a compute slower than SLOW_COMPUTE_MS, recomputes only once inputs are quiet. */
  result = computed<SolidResult | null>(() => {
    const spec = this.spec();
    if (!spec || this.staticIssues().some((i) => i.severity === 'error')) {
      this.lastSpec = null;
      return (this.lastResult = null);
    }
    if (this.slowCompute && spec !== this.settledSpec()) {
      this.scheduleSettle(spec);
      return this.lastResult;
    }
    const start = performance.now();
    const result = computeSolid(spec);
    this.slowCompute = this.isBrowser && performance.now() - start > SLOW_COMPUTE_MS;
    this.lastSpec = spec;
    return (this.lastResult = result);
  });

  /** The spec `result` was computed from: its pieces index these curves, not the ones in `spec`. */
  resultSpec = computed<SolidSpec | null>(() => (this.result() ? this.lastSpec : this.spec()));

  private scheduleSettle(spec: SolidSpec): void {
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.settledSpec.set(spec);
    }, SLOW_DEBOUNCE_MS);
  }

  issues = computed<SolidIssue[]>(() => [...this.staticIssues(), ...(this.result()?.issues ?? [])]);

  fieldErrors = computed<Partial<Record<SolidFieldKey, string>>>(() => {
    const errs: Partial<Record<SolidFieldKey, string>> = {};
    if (this.aParsed().invalid) errs.a = 'Enter a number or expression, e.g. pi.';
    if (this.bParsed().invalid) errs.b = 'Enter a number or expression, e.g. pi.';
    const method = this.method();
    if ((method === 'disk-washer' || method === 'shell') && this.axisValueParsed().invalid) {
      errs.axis = 'Enter a number or expression, e.g. pi.';
    }
    if (
      method === 'cross-section' &&
      this.shape() === 'rectangle' &&
      this.heightRatioParsed().invalid
    ) {
      errs.ratio = 'Enter a number or expression, e.g. pi.';
    }
    for (const issue of this.issues()) {
      if (issue.severity === 'error' && issue.field && !errs[issue.field]) {
        errs[issue.field] = issue.message;
      }
    }
    return errs;
  });

  sweepArea = computed<number | null>(() => {
    const result = this.result();
    const t = this.sweepT();
    const spec = this.resultSpec();
    if (!result || !spec || t === null || t < spec.a - 1e-9 || t > spec.b + 1e-9) return null;
    const v = result.sliceArea(t);
    return Number.isFinite(v) ? v : null;
  });

  setMethod(method: SolidMethod): void {
    this.method.set(method);
  }

  toggleCurve(index: number): void {
    this.curveIndices.update((cur) => {
      if (cur.includes(index)) return cur.filter((i) => i !== index);
      if (cur.length >= MAX_CURVES) return cur;
      return [...cur, index].sort((x, y) => x - y);
    });
    if (!this.boundsTyped) this.seedFromDomains();
  }

  setA(text: string): void {
    this.boundsTyped = true;
    this.aText.set(text);
  }

  setB(text: string): void {
    this.boundsTyped = true;
    this.bText.set(text);
  }

  seedBounds(a: string, b: string): void {
    this.boundsTyped = false;
    this.aText.set(a);
    this.bText.set(b);
    this.seedFromDomains();
  }

  private seedFromDomains(): void {
    const fns = this.functionsSignal();
    const d = intersectDomains(
      this.curveIndices().map((i) => fns[i]?.domain),
      this.variable(),
    );
    if (!d || d.lo === null || d.hi === null || d.lo >= d.hi) return;
    this.aText.set(String(d.lo));
    this.bText.set(String(d.hi));
  }

  setAxisValue(text: string): void {
    this.axisValueText.set(text);
  }

  setShape(shape: CrossSectionShape): void {
    this.shape.set(shape);
  }

  setHeightRatio(text: string): void {
    this.heightRatioText.set(text);
  }

  /** Keeps curveIndices pointing at the same rows after a row is removed. */
  handleFunctionRemoved(index: number): void {
    this.remapCurves({ remove: index });
  }

  /** Keeps curveIndices pointing at the same rows after a row is moved. */
  handleFunctionMoved(sourceIndex: number, targetIndex: number): void {
    this.remapCurves({ from: sourceIndex, to: targetIndex });
  }

  private remapCurves(op: RowOp): void {
    this.curveIndices.update((idxs) =>
      idxs.flatMap((i) => {
        const n = remapIndex(i, op);
        return n === null ? [] : [n];
      }),
    );
  }

  setSweepT(t: number): void {
    this.pause();
    this.sweepT.set(t);
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  /** Starts (or restarts) the sweep animation from a to b over ~4s. Never called automatically. */
  play(): void {
    if (!this.isBrowser) return;
    const a = this.a();
    const b = this.b();
    if (!this.spec() || !Number.isFinite(a) || !Number.isFinite(b) || b <= a) return;

    if (this.prefersReducedMotion()) {
      this.sweepT.set(b);
      this.playing.set(false);
      return;
    }

    this.playing.set(true);
    const start = performance.now();
    this.ngZone.runOutsideAngular(() => {
      const step = (now: number) => {
        if (!this.playing()) return;
        const frac = Math.min(1, (now - start) / SWEEP_DURATION_MS);
        this.sweepT.set(a + frac * (b - a));
        if (frac >= 1) {
          this.rafId = null;
          this.playing.set(false);
          return;
        }
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
    });
  }

  pause(): void {
    this.playing.set(false);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  reset(): void {
    this.pause();
    this.sweepT.set(null);
  }

  ngOnDestroy(): void {
    this.pause();
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
  }
}

/** Builds a SolidCurve adapter for a function row, matching the calculator's existing evaluation
 *  paths per curve mode. Returns null when the row can't be evaluated (e.g. an implicit curve with
 *  no explicit-y branch). */
function buildCurve(fn: MathExpression, index: number, au: 'deg' | 'rad'): SolidCurve | null {
  const label = `f${index + 1}`;
  // Numerics use the gated ast; the formula shows the ungated body.
  if (fn.mode === 'explicit' && fn.ast) {
    const compiled = compileExpression(fn.ast, au);
    return { fn: (x) => compiled(x, NaN), ast: fn.bodyAst ?? fn.ast, label, color: fn.color };
  }
  if (fn.mode === 'explicit-y' && fn.ast) {
    const compiled = compileExpression(fn.ast, au);
    return { fn: (y) => compiled(NaN, y), ast: fn.bodyAst ?? fn.ast, label, color: fn.color };
  }
  if (fn.mode === 'implicit' && fn.ast) {
    const branches = gatedConicBranches(fn.bodyAst ?? fn.ast, fn.ast);
    if (!branches || branches.length === 0) return null;
    const branchFn = branches[0].fn;
    return { fn: (x) => branchFn(x) ?? NaN, ast: null, label, color: fn.color };
  }
  return null;
}
