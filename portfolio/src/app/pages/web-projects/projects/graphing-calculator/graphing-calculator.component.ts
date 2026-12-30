import {
  Component,
  ChangeDetectionStrategy,
  signal,
  computed,
  effect,
  afterRenderEffect,
  afterNextRender,
  ElementRef,
  Injector,
  DestroyRef,
  viewChild,
  AfterViewInit,
  OnDestroy,
  NgZone,
  inject,
  PLATFORM_ID,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Viewport } from './canvas/viewport';
import { drawGrid, drawPolarGrid } from './canvas/grid-renderer';
import { Solid3DComponent } from './canvas/solid-3d/solid-3d.component';
import { HelpModalComponent } from './help-modal/help-modal.component';
import {
  drawFunction,
  drawIntegralArea,
  drawPolarSector,
  drawCrosshair,
  drawAreaBetween,
  drawParametric,
  drawPolar,
  drawInequality,
  drawImplicitInequality,
  drawAsymptote,
  drawExplicitY,
} from './canvas/graph-renderer';
import { drawImplicitCurve } from './canvas/implicit-renderer';
import { drawConicCurve } from './canvas/conic-renderer';
import { dependsOn } from './engine/symbolic-diff';
import { detectConic, detectConicDomain } from './engine/conic-detector';
import type { ConicInfo } from './engine/conic-detector';
import { detectAsymptotes } from './engine/asymptote-detector';
import { drawSolidRegion } from './canvas/solid-region-renderer';
import { parse, lowercaseExponentWarning } from './engine/parser';
import type { ExpressionNode } from './engine/parser';
import { assertKnownNames, evalExpression, compileExpression } from './engine/evaluator';
import { polarSectorArea } from './engine/polar-area';
import { integrateAdaptive } from './engine/quadrature';
import { areaSingle } from './engine/calculus';
import { findIntersections } from './engine/intersection-finder';
import { findAxisCrossings } from './canvas/utils';
import { findNearestCurvePoint } from './canvas/curve-locator';
import type { TraceCurve } from './canvas/curve-locator';
import { drawTracePoint, drawPointOfInterest } from './canvas/trace-renderer';
import {
  drawLimitMarker,
  drawNewtonSteps,
  drawSequence,
  drawTangentOverlay,
  drawTaylorPolynomial,
} from './canvas/calculus-renderer';
import { drawSlopeField } from './canvas/slope-field-renderer';
import { computePointsOfInterest } from './engine/critical-points';
import type { NamedCurve, PointOfInterest } from './engine/critical-points';
import { parseLimitText } from './engine/parse-limit';
import { computeAreaRegions } from './engine/area-splitter';
import { detectCurveMode, maskNested, unwrapParametricPair } from './engine/mode-detector';
import { isParamName, POLAR_SQUARED } from './engine/mode-detector';
import { substituteParams } from './engine/params';
import {
  domainBounds,
  gateAst,
  gatedConicBranches,
  intersectDomains,
  isEmptyDomain,
  splitDomain,
  type CurveDomain,
} from './engine/domain';
import { remapIndex, type RowOp } from './engine/row-index';
import { FUNCTION_COLORS } from './utils/color';
import { MathInput } from './components/math-input/math-input';
import {
  hideMathKeyboard,
  isMathliveReady,
  loadMathlive,
  onMathKeyboardGeometry,
  onMathKeyboardVisibility,
  showMathKeyboard,
} from './components/math-input/mathlive-loader';
import { ConicAssistantComponent } from './components/conic-assistant/conic-assistant.component';
import { SolidPanelComponent } from './components/solid-panel/solid-panel.component';
import { CalculusPanel } from './components/calculus-panel/calculus-panel';
import { ValueTable } from './components/value-table/value-table';
import { MathRendererComponent } from './components/math-renderer/math-renderer.component';
import { ColorPicker } from './components/color-picker/color-picker';
import { ParamSlider } from './components/param-slider/param-slider';
import { SolidToolState } from './state/solid-tool.state';
import { GraphInteractionState } from './state/graph-interaction.state';
import { UiLayoutState } from './state/ui-layout.state';
import { CalculusToolState, parseLimitPoint } from './state/calculus-tool.state';
import { ParamSlidersState, resolveRows } from './state/param-sliders.state';
import { UndoHistory } from './state/undo-history';
import { withRowId, type CalculatorRow } from './state/row-identity';
import { friendlyExpressionError } from './utils/expression-error';
import { IntegralExtrasState, centroidFor } from './state/integral-extras.state';
import { CanvasThemeState } from './state/canvas-theme.state';
import { setCanvasPalette } from './canvas/palette';
import { IntegralExtras } from './components/integral-extras/integral-extras';
import { drawCentroid, drawRiemannPanels } from './canvas/integral-extras-renderer';
import { derivativeOf, differentialCurveOf, tangentAt } from './state/derivative-view';
import { SHEET_MEDIA, keyboardSheetFraction, sheetHeightPx } from './state/ui-layout.state';
import type { ToolTab, SheetSnap } from './state/ui-layout.state';
import { IconComponent } from '../../../../shared/icons/icon.component';
import { ShortcutsPopover } from './components/shortcuts-popover/shortcuts-popover';
import {
  buildShareHash,
  CALCULUS_TEXT_KEYS,
  extractShareFragment,
  MAX_RAW_LENGTH,
  parseShareState,
  RANGE_KEYS,
  serializeShareState,
  SHARE_STATE_VERSION,
  type ShareCurveMode,
  type ShareState,
} from './state/share-state';
import { formatFixed, formatValue } from './utils/format-value';
import { convertAngleText } from './utils/angle-range';
import {
  conicInfoLines,
  describeIntegral,
  describePolarArea,
  areaLabel,
  areaLimitNotes,
  exponentNote,
  limitErrorMessage,
  POLAR_TWICE_NOTE,
  polarTracedTwice,
  regionAreaText,
  statusValueText,
  sumRegions,
  type ResultRow,
} from './utils/result-format';
import { downloadCanvasAsPng, downloadUrl } from './utils/export-png';
import type {
  MathExpression,
  MultiFunctionAreaConfig,
  CurveMode,
} from './models/calculator.models';
import { MAX_CURVE_ROWS, MAX_ROWS, MAX_SLIDER_ROWS } from './models/calculator.models';

/** Screen-px hit radius for snapping the pointer to a curve (trace mode). */
const TRACE_SNAP_PX = 12;
/** Click/tap hit radius for a point of interest; wider on coarse (touch) pointers. */
const POI_HIT_PX_FINE = 12;
const POI_HIT_PX_COARSE = 22;
/** Debounce for recomputing points of interest after a pan/zoom. */
const POI_RECOMPUTE_DELAY_MS = 150;
/** Quiet time before the tangent readout under the pointer is announced to screen readers. */
const TANGENT_ANNOUNCE_DELAY_MS = 600;
const NO_TANGENT_TEXT = 'No visible curve supports a tangent line.';
/** Quiet time after the last wheel/key/button view change before the full-resolution redraw. */
const GESTURE_IDLE_MS = 150;
/** Movement (screen px) beyond which a single-finger touch commits to panning
 *  instead of holding still to trace a curve. */
const TOUCH_PAN_THRESHOLD_PX = 10;
/** Rows longer than this skip the inequality regex split (it is quadratic on long input). */
const MAX_INEQUALITY_RAW = 500;
const ERROR_REVEAL_MS = 700;
const AUTOSAVE_KEY = 'graphing-calculator:autosave';
const AUTOSAVE_DELAY_MS = 500;
/** Backing-store budget: high-DPR screens get full resolution until the canvas is this large. */
const MAX_CANVAS_PIXELS = 6e6;
const CYCLE_MODES: readonly ShareCurveMode[] = [
  'explicit',
  'explicit-y',
  'parametric',
  'polar',
  'implicit',
];
const MODE_NAMES: Record<ShareCurveMode, string> = {
  explicit: 'y = f(x)',
  'explicit-y': 'x = g(y)',
  parametric: 'parametric',
  polar: 'polar r(θ)',
  implicit: 'implicit',
};
const EXAMPLES: readonly string[] = ['x^2 + y^2 = 4', 'r = 1 + cos(t)', '(cos(3t), sin(2t))'];

const formatExpressionError = friendlyExpressionError;

/** What undo and the autosave compare: everything but the view (pan/zoom). */
const contentKey = (s: ShareState): string => JSON.stringify({ ...s, viewport: null });

function newRow(raw: string, color: string, mode: MathExpression['mode']): CalculatorRow {
  return withRowId({ raw, ast: null, color, visible: true, mode, error: null });
}

/** Whether a text-editing control has the focus (its own undo handles Ctrl+Z). */
function isTextTarget(target: EventTarget | null): boolean {
  return !!(target as Element | null)?.closest?.(
    'input:not([type=range], [type=checkbox], [type=radio], [type=color]), textarea, select, math-field, [contenteditable=""], [contenteditable="true"]',
  );
}

function domainSeed(
  rows: readonly (MathExpression | undefined)[],
  variable: CurveDomain['variable'],
): [number, number] | null {
  const d = intersectDomains(
    rows.map((r) => r?.domain),
    variable,
  );
  return d && d.lo !== null && d.hi !== null && d.lo < d.hi ? [d.lo, d.hi] : null;
}

/** Clears the parameter range a previous `{cond}` wrote, keeping one typed in the range inputs. */
function dropDomainRange(fn: MathExpression): MathExpression {
  const d = fn.domain;
  if (!d || (d.variable !== 'theta' && d.variable !== 't')) return fn;
  const [minKey, maxKey] =
    d.variable === 'theta' ? (['thetaMin', 'thetaMax'] as const) : (['tMin', 'tMax'] as const);
  const out = { ...fn };
  if (d.lo !== null && out[minKey] === String(d.lo)) out[minKey] = undefined;
  if (d.hi !== null && out[maxKey] === String(d.hi)) out[maxKey] = undefined;
  return out;
}

/** Rounds an auto-detected solid bound to a friendly display precision. */
function roundLimit(v: number): number {
  return Math.round(v * 10000) / 10000;
}

/** Limit fields that accept ±∞. */
const INTEGRAL_KEYS: ReadonlySet<string> = new Set(['integralA', 'integralB']);

@Component({
  selector: 'app-graphing-calculator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    Solid3DComponent,
    HelpModalComponent,
    MathInput,
    ConicAssistantComponent,
    SolidPanelComponent,
    CalculusPanel,
    IntegralExtras,
    MathRendererComponent,
    ValueTable,
    ColorPicker,
    ParamSlider,
    IconComponent,
    ShortcutsPopover,
  ],
  host: {
    '[style.--kb-h.px]': 'kbHeight()',
    '(document:keydown)': 'onDocumentKeyDown($event)',
  },
  providers: [
    SolidToolState,
    GraphInteractionState,
    UiLayoutState,
    CalculusToolState,
    IntegralExtrasState,
    ParamSlidersState,
    CanvasThemeState,
  ],
  templateUrl: './graphing-calculator.component.html',
  styleUrls: [
    './graphing-calculator.component.css',
    './canvas.css',
    './function-list.css',
    './results.css',
  ],
})
export class GraphingCalculatorComponent implements AfterViewInit, OnDestroy {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  // Captured as early as possible (a field initializer runs in the constructor, before
  // ngAfterViewInit and before any later router/hydration activity gets a chance to touch
  // `location.hash`), so a share link survives even if something clears the hash later.
  private pendingShareFragment: string | null = this.isBrowser
    ? extractShareFragment(location.hash)
    : null;
  private ngZone = inject(NgZone);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  solidToolState = inject(SolidToolState);
  interactionState = inject(GraphInteractionState);
  uiLayout = inject(UiLayoutState);
  calculusState = inject(CalculusToolState);
  /** Free parameters: slider rows (`a = 2`) and the rows that use them. */
  paramSliders = inject(ParamSlidersState);
  protected readonly MAX_CURVE_ROWS = MAX_CURVE_ROWS;
  protected readonly MAX_SLIDER_ROWS = MAX_SLIDER_ROWS;
  integralExtras = inject(IntegralExtrasState);
  canvasTheme = inject(CanvasThemeState);

  canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('graphCanvas');
  helpBtn = viewChild<ElementRef<HTMLButtonElement>>('helpBtn');
  private panelScroll = viewChild<ElementRef<HTMLElement>>('panelScroll');
  private toolTabs = viewChild<ElementRef<HTMLElement>>('toolTabs');
  // Template ref (not the class token): a class-token query would keep Three.js in the route chunk.
  solid3dRef = viewChild<Solid3DComponent>('solid3d');

  functions = signal<CalculatorRow[]>([newRow('sin(x)', FUNCTION_COLORS[0], 'explicit')]);

  readonly history = new UndoHistory<ShareState>(contentKey);
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private windowListeners: AbortController | null = null;
  protected readonly EXAMPLES = EXAMPLES;
  allRowsEmpty = computed(() => this.functions().every((f) => !f.raw.trim()));
  private typingIndex = signal<number | null>(null);
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  shareFallbackUrl = signal<string | null>(null);
  /** Not autosaved until changed, so the previous autosave survives a link only looked at. */
  private unsavedLinkKey: string | null = null;
  /** What this tab last read or wrote: an untouched tab must not overwrite another tab's work. */
  private savedText: string | null = null;
  private savedKey = '';
  turnText = computed(() => (this.angleUnit() === 'deg' ? '360' : '2*pi'));

  /** Rows by kind: a new empty row is a curve until it turns into a slider (`a = 1`). */
  protected readonly sliderRowCount = computed(
    () => this.functions().filter((f) => f.mode === 'slider').length,
  );
  protected readonly curveRowCount = computed(
    () => this.functions().length - this.sliderRowCount(),
  );
  protected readonly curvesFull = computed(
    () => this.curveRowCount() >= MAX_CURVE_ROWS || this.functions().length >= MAX_ROWS,
  );
  protected readonly slidersFull = computed(
    () => this.sliderRowCount() >= MAX_SLIDER_ROWS || this.functions().length >= MAX_ROWS,
  );

  activeIntegral = signal<{ fnIndex: number; a: number; b: number } | null>(null);
  showSolidTool = signal(false);
  activeMultiArea = signal<MultiFunctionAreaConfig | null>(null);
  angleUnit = signal<'deg' | 'rad'>('rad');
  limitErrors = signal<Record<string, boolean>>({});
  private limitTexts = signal<Record<string, string>>({});
  showKeyboard = signal(false);
  rowDraggable = signal(true);
  fnIssues = signal<Record<number, string[]>>({});
  /** On-screen height of the math keyboard (0 hidden); drives `--kb-h` so the layout makes room. */
  kbHeight = signal(0);
  private keyboardUnsub: (() => void) | null = null;
  private keyboardGeoUnsub: (() => void) | null = null;
  show3DSolid = signal(false);
  showHelp = signal(false);
  showConicAssistant = signal(false);
  gridMode = signal<'cartesian' | 'polar' | 'none'>('cartesian');
  focusedInputIndex = signal<number | null>(null);
  evalPoint = signal<string>('0');
  dragIndex = signal<number | null>(null);
  moveAnnouncement = signal<string>('');
  poiAnnouncement = signal<string>('');
  tableOpenIndex = signal<number | null>(null);
  shareNotice = signal<string>('');
  /** Debounced screen-reader text for the tangent at the traced point. */
  tangentAnnouncement = signal<string>('');
  private tangentTimerId: ReturnType<typeof setTimeout> | null = null;
  /** Row whose "f′ unavailable" reason is shown under it (tap/click on the disabled f′ button). */
  derivHintIndex = signal<number | null>(null);
  /** True while a finger-lifted trace point is kept on screen (touch has no hover). */
  private touchHeld = false;

  /** Whether any visible row can be traced for a tangent / normal (implicit curves cannot). */
  canTangent = computed(() =>
    this.functions().some((f) => f.visible && !f.error && !!differentialCurveOf(f)),
  );

  /** f′ per row (or why not), for the row toggle, its formula line and the dashed curve. */
  derivatives = computed(() => {
    const au = this.angleUnit();
    return this.functions().map((f) => derivativeOf(f, au));
  });
  private shareNoticeTimerId: ReturnType<typeof setTimeout> | null = null;

  /** Accessible description of what's currently on the canvas, for aria-describedby. */
  canvasDescription = computed(() => {
    const parts: string[] = [];
    const descriptions = this.functions()
      .filter((f) => f.visible && f.raw.trim() && f.mode !== 'slider')
      .map((f) => this.describeFunctionForA11y(f));
    parts.push(
      descriptions.length > 0 ? `Graph of ${descriptions.join(', ')}.` : 'No functions plotted.',
    );
    if (this.showSolidTool()) parts.push('Solid of revolution tool active.');
    if (this.activeIntegral()) parts.push('Integral tool active.');
    if (this.activeMultiArea()) parts.push('Area between curves tool active.');
    if (this.calculusState.open()) parts.push('Calculus tool active.');
    if (this.interactionState.showTangent()) {
      parts.push('Tangent line shown at the traced point.');
    }
    if (this.poiAnnouncement()) parts.push(this.poiAnnouncement());
    return parts.join(' ');
  });

  private describeFunctionForA11y(f: MathExpression): string {
    switch (f.mode) {
      case 'explicit':
        return `y = ${f.raw}`;
      case 'explicit-y':
        return `x = ${f.raw.replace(/^[xX]\s*=\s*/, '')}`;
      case 'parametric':
        return `parametric curve ${f.raw}`;
      case 'polar':
        return `polar curve ${f.raw}`;
      default:
        return f.raw;
    }
  }

  evalResults = computed(() => {
    const point = parseLimitText(this.evalPoint()).value;
    if (point === null) return [];
    const au = this.angleUnit();
    const text = this.evalPoint().trim();
    return this.functions().flatMap((f, fnIndex) => {
      if (!f.visible || !f.ast || (f.mode !== 'explicit' && f.mode !== 'polar')) return [];
      const value = compileExpression(f.ast, au)(point, 0);
      const label =
        f.mode === 'polar' ? `f${fnIndex + 1}: r(θ = ${text})` : `f${fnIndex + 1}(${text})`;
      return [{ fnIndex, color: f.color, label, value: formatValue(value) }];
    });
  });

  evalPointError = computed(() => limitErrorMessage(parseLimitText(this.evalPoint()).invalid));

  /** Color of the solid's first curve, for the 3D view; falls back to the default palette. */
  solidColor = computed(() => this.solidToolState.spec()?.curves[0]?.color ?? FUNCTION_COLORS[0]);
  solid3dColor = computed(() => this.canvasTheme.palette().curve(this.solidColor()));

  hasSolidResult = computed(() => {
    const result = this.solidToolState.result();
    return !!result && result.volume !== null;
  });

  viewport = new Viewport();
  mousePos = signal<{ x: number; y: number } | null>(null);
  isDragging = signal(false);
  lastDrag = signal<{ x: number; y: number } | null>(null);

  private resizeObserver: ResizeObserver | null = null;
  private renderRequested = false;
  private animFrameId = 0;
  private blurTimerId: ReturnType<typeof setTimeout> | null = null;
  private poiTimer: ReturnType<typeof setTimeout> | null = null;
  private poiKey: string | null = null;
  private touchAnchor: { x: number; y: number } | null = null;
  private touchPanEngaged = false;
  private touchPinched = false;

  /** Canvas size in CSS px (logical drawing space — what Viewport/renderers use) and
   *  its bounding rect, cached by `measureCanvas()` (the ResizeObserver callback and
   *  gesture starts) instead of re-measured on every pointer event/frame. */
  private cssWidth = 0;
  private cssHeight = 0;
  private cachedRect: DOMRect | null = null;
  /** Backing-store scale for crisp rendering on high-DPI screens; capped at 2x. */
  private dpr = 1;
  /** True while a pan/zoom/touch gesture is in progress — implicit curves and
   *  point-of-interest keys use a coarser grid / skip work while this is set,
   *  and settle to full detail once the gesture ends. */
  private gestureActive = false;

  /** Re-reads the canvas's CSS size, device-pixel ratio and bounding rect. Called from
   *  the ResizeObserver and at the start of a drag/touch gesture — not per event/frame. */
  private measureCanvas(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const parentWidth = parent?.clientWidth ?? 0;
    const parentHeight = parent?.clientHeight ?? 0;
    // Falls back to the canvas element's own (attribute) size when the parent hasn't
    // been laid out yet — e.g. jsdom in unit tests, which never computes real layout
    // and leaves clientWidth/clientHeight at 0, so tests size against the canvas's
    // default 300x150 the same way the pre-DPR-aware code implicitly did.
    const prevWidth = this.cssWidth;
    const prevHeight = this.cssHeight;
    this.cssWidth = parentWidth > 0 ? parentWidth : canvas.width || 300;
    this.cssHeight = parentHeight > 0 ? parentHeight : canvas.height || 150;
    this.cachedRect = canvas.getBoundingClientRect();
    // Equal x/y scale, like Desmos/GeoGebra: fit once on the first measurement (the
    // initial or share-link view), then keep the user's zoom across resizes.
    if (!this.aspectFitted) {
      this.viewport.fitAspect(this.cssWidth, this.cssHeight);
      this.aspectFitted = true;
    } else if (prevWidth !== this.cssWidth || prevHeight !== this.cssHeight) {
      this.viewport.keepScaleOnResize(prevWidth, this.cssWidth, this.cssHeight);
      // The applied inset shift was frac*prevHeight/2 px; the centre must move with the new height.
      if (this.appliedInsetFrac && prevHeight > 0) {
        const dy = (this.appliedInsetFrac * (prevHeight - this.cssHeight)) / 2;
        this.viewport.pan(0, dy, this.cssWidth, this.cssHeight);
      }
    }
    this.syncSheetInset();
    const screenDpr =
      typeof devicePixelRatio !== 'undefined' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    this.dpr = Math.min(
      screenDpr,
      3,
      Math.sqrt(MAX_CANVAS_PIXELS / (this.cssWidth * this.cssHeight)),
    );
  }

  /** A DPR change resizes no CSS box, so the ResizeObserver misses it; re-armed after each one. */
  private watchPixelRatio(signal: AbortSignal): void {
    if (typeof matchMedia === 'undefined' || typeof devicePixelRatio === 'undefined') return;
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        if (signal.aborted) return;
        this.measureCanvas();
        this.requestRender();
        this.watchPixelRatio(signal);
      },
      { once: true, signal },
    );
  }

  private aspectFitted = false;
  /** False until the share link / autosave is applied: nothing is saved over it before. */
  private stateRestored = false;
  /** Offscreen cache of the last scene, blitted under the pointer overlay. */
  private sceneCanvas: HTMLCanvasElement | null = null;
  private sceneDirty = true;

  /** Fraction of the canvas height already compensated for in the viewport centre. */
  private appliedInsetFrac = 0;

  /** Only for a sheet over the canvas, and not when it covers nearly everything. */
  private targetInsetFrac(): number {
    if (!this.isBrowser || !this.isSheetLayout()) return 0;
    if (this.kbHeight() > 0) {
      const frac = keyboardSheetFraction(untracked(() => this.cssHeight));
      return frac < 0.9 ? frac : 0;
    }
    return this.uiLayout.sheetCoverFraction(untracked(() => this.cssHeight));
  }

  private isSheetLayout(): boolean {
    return typeof matchMedia !== 'undefined' && matchMedia(SHEET_MEDIA).matches;
  }

  /** Bottom fraction of the 3D view hidden by the mobile sheet. */
  solidSheetInset = computed(() => this.targetInsetFrac());

  /** Shifts the view so the plot stays centred in the area above the bottom sheet. */
  private syncSheetInset(): void {
    const next = untracked(() => this.targetInsetFrac());
    if (next === this.appliedInsetFrac || !(this.cssWidth > 0 && this.cssHeight > 0)) return;
    this.viewport.shiftForBottomInset(this.appliedInsetFrac, next, this.cssWidth, this.cssHeight);
    this.appliedInsetFrac = next;
  }

  private getCanvasRect(canvas: HTMLCanvasElement): DOMRect {
    if (!this.cachedRect) this.cachedRect = canvas.getBoundingClientRect();
    return this.cachedRect;
  }

  private canvasListenerController: AbortController | null = null;

  // --- Mobile bottom-sheet drag (handle pointer events; see UiLayoutState for snap state) ---
  private sheetDragStartY = 0;
  private sheetDragStartHeight = 0;
  private sheetDragMoved = false;
  private sheetPointerController: AbortController | null = null;

  private currentSheetHeightPx(): number {
    if (!this.isBrowser) return 0;
    return sheetHeightPx(this.uiLayout.sheetSnap(), window.innerHeight);
  }

  onSheetHandlePointerDown(event: PointerEvent): void {
    if (!this.isBrowser) return;
    this.sheetDragStartY = event.clientY;
    this.sheetDragStartHeight = this.currentSheetHeightPx();
    this.sheetDragMoved = false;
    this.sheetPointerController?.abort();
    this.uiLayout.dragOffsetPx.set(this.sheetDragStartHeight);
    this.uiLayout.dragging.set(true);
    this.sheetPointerController = new AbortController();
    const { signal } = this.sheetPointerController;
    window.addEventListener('pointermove', (e) => this.onSheetPointerMove(e), { signal });
    window.addEventListener('pointerup', () => this.onSheetPointerUp(), { signal });
    window.addEventListener('pointercancel', () => this.onSheetPointerUp(), { signal });
  }

  private onSheetPointerMove(event: PointerEvent): void {
    const deltaY = this.sheetDragStartY - event.clientY;
    if (Math.abs(deltaY) > 6) this.sheetDragMoved = true;
    if (!this.sheetDragMoved) return;
    const vh = window.innerHeight;
    const next = Math.min(vh * 0.92, Math.max(vh * 0.12, this.sheetDragStartHeight + deltaY));
    this.uiLayout.dragOffsetPx.set(next);
  }

  private onSheetPointerUp(): void {
    this.sheetPointerController?.abort();
    this.sheetPointerController = null;
    this.uiLayout.dragging.set(false);
    if (this.sheetDragMoved) {
      const vh = window.innerHeight;
      const h = this.uiLayout.dragOffsetPx();
      const targets = (['peek', 'half', 'full'] as const).map((snap): [SheetSnap, number] => [
        snap,
        sheetHeightPx(snap, vh),
      ]);
      let best = targets[0][0];
      let bestDist = Infinity;
      for (const [snap, target] of targets) {
        const d = Math.abs(h - target);
        if (d < bestDist) {
          bestDist = d;
          best = snap;
        }
      }
      this.uiLayout.setSheet(best);
    }
    this.uiLayout.dragOffsetPx.set(0);
  }

  /** Tap (as opposed to drag) on the sheet handle: cycle to the next snap height.
   *  A prior drag already committed a snap in `onSheetPointerUp`, so this no-ops then. */
  onSheetHandleClick(): void {
    if (this.sheetDragMoved) {
      this.sheetDragMoved = false;
      return;
    }
    this.uiLayout.cycleSheet();
  }

  /** Opens/closes a tool panel via the tab bar, closing any other active tool first —
   *  the underlying activate/toggle methods remain the single source of truth. */
  selectTool(tab: ToolTab): void {
    const target = tab === this.uiLayout.activeTool() ? 'none' : tab;
    this.limitErrors.set({});
    this.limitTexts.set({});
    if (this.activeIntegral() && target !== 'integral') this.activeIntegral.set(null);
    if (this.showSolidTool() && target !== 'solids') this.toggleSolidTool();
    if (this.activeMultiArea() && target !== 'area') this.activeMultiArea.set(null);
    if (this.showConicAssistant() && target !== 'conics') this.showConicAssistant.set(false);
    this.calculusState.open.set(target === 'calculus');
    if (target === 'integral' && !this.activeIntegral()) this.activateIntegral();
    else if (target === 'solids' && !this.showSolidTool()) this.toggleSolidTool();
    else if (target === 'area' && !this.activeMultiArea()) this.activateMultiArea();
    else if (target === 'conics') this.showConicAssistant.set(true);
    this.requestRender();
    if (target !== 'none') this.revealToolPanel();
  }

  /** Where the panel scrolls whole the tool opens below the list: scroll it up, raising a peek first. */
  private revealToolPanel(): void {
    if (!this.isBrowser || typeof matchMedia === 'undefined') return;
    if (matchMedia('(min-width: 769px) and (min-height: 501px)').matches) return;
    if (this.isSheetLayout() && this.uiLayout.sheetSnap() === 'peek')
      this.uiLayout.setSheet('half');
    requestAnimationFrame(() => {
      const scroll = this.panelScroll()?.nativeElement;
      const tabs = this.toolTabs()?.nativeElement;
      const next = tabs?.nextElementSibling as HTMLElement | null | undefined;
      if (!scroll || !tabs || !next) return;
      scroll.scrollTo({ top: Math.max(0, next.offsetTop - tabs.offsetHeight) });
    });
  }

  /** Attaches the canvas's pointer/wheel/touch handlers via addEventListener instead of
   *  template bindings, with `{ passive: false }` on wheel/touch (they call
   *  preventDefault to stop page scroll/zoom during a graph gesture) — a template
   *  binding can't express that. All listeners share one AbortController, removed in
   *  `ngOnDestroy`. */
  private attachCanvasListeners(canvas: HTMLCanvasElement): void {
    this.canvasListenerController = new AbortController();
    const { signal } = this.canvasListenerController;

    canvas.addEventListener('mousemove', (e) => this.onCanvasMouseMove(e), { signal });
    canvas.addEventListener('mouseleave', () => this.onCanvasMouseLeave(), { signal });
    canvas.addEventListener('wheel', (e) => this.onCanvasWheel(e), { passive: false, signal });
    canvas.addEventListener('mousedown', (e) => this.onCanvasMouseDown(e), { signal });
    // On window: a drag released over the panel or outside the page must still end.
    window.addEventListener('mouseup', () => this.isDragging() && this.onCanvasMouseUp(), {
      signal,
    });
    canvas.addEventListener('click', (e) => this.onCanvasClick(e), { signal });
    canvas.addEventListener('touchstart', (e) => this.onCanvasTouchStart(e), {
      passive: false,
      signal,
    });
    canvas.addEventListener('touchmove', (e) => this.onCanvasTouchMove(e), {
      passive: false,
      signal,
    });
    canvas.addEventListener('touchend', (e) => this.onCanvasTouchEnd(e), {
      passive: false,
      signal,
    });
    canvas.addEventListener('touchcancel', (e) => this.onCanvasTouchEnd(e), {
      passive: false,
      signal,
    });
    // Any scroll (page or ancestor) moves the canvas without resizing it, so the
    // ResizeObserver misses it — drop the cached rect and re-read it lazily.
    const invalidateRect = () => (this.cachedRect = null);
    window.addEventListener('scroll', invalidateRect, { passive: true, capture: true, signal });
    window.addEventListener('resize', invalidateRect, { passive: true, signal });
    this.watchPixelRatio(signal);
  }

  /** `sceneChanged = false` (pointer-only frames) reuses the cached scene under a fresh overlay. */
  private requestRender(sceneChanged = true): void {
    if (sceneChanged) this.sceneDirty = true;
    if (this.renderRequested) return;
    this.renderRequested = true;
    this.animFrameId = requestAnimationFrame(() => {
      this.ngZone.runOutsideAngular(() => {
        this.renderRequested = false;
        this.render();
      });
    });
  }

  /** An evaluator closure for one "area between curves" function: an explicit curve
   *  evaluates its compiled AST directly, an implicit conic uses its first solved
   *  y-branch (matching `solveConicForY`, since `evalExpression`/`evaluate` don't
   *  understand a raw `lhs = rhs` equation AST — evaluating one throws). */
  private buildAreaEvalFn(
    f: MathExpression & { ast: ExpressionNode },
    au: 'rad' | 'deg',
  ): (x: number) => number {
    if (f.mode === 'explicit') {
      const compiled = compileExpression(f.ast, au);
      return (x) => compiled(x, 0);
    }
    const branches = gatedConicBranches(f.bodyAst ?? f.ast, f.ast);
    if (branches && branches.length > 0) {
      const branchFn = branches[0].fn;
      return (x) => branchFn(x) ?? NaN;
    }
    const compiled = compileExpression(f.ast, au);
    return (x) => compiled(x, 0);
  }

  private polarRadius(
    f: MathExpression & { ast: ExpressionNode },
    au: 'rad' | 'deg',
  ): (theta: number) => number {
    const compiled = compileExpression(f.ast, au);
    // Where r is undefined (or r² < 0) there is no curve, so that stretch sweeps no area.
    return (t) => {
      const v = compiled(t, 0);
      return Number.isNaN(v) ? 0 : v;
    };
  }

  /** Radians per unit of the angle setting: polar θ and parametric t are typed in that unit. */
  private angleScale(): number {
    return this.angleUnit() === 'deg' ? Math.PI / 180 : 1;
  }

  private fullTurn(): number {
    return this.angleUnit() === 'deg' ? 360 : 2 * Math.PI;
  }

  /** The "area between curves" tool's geometry (evaluator closures, intersections,
   *  regions) — entirely viewport-independent, so it's memoized here rather than
   *  recomputed on every pan/zoom render frame; `render()` only maps it to screen
   *  coordinates each frame. */
  private multiAreaGeometry = computed(() => {
    const mArea = this.activeMultiArea();
    if (!mArea) return null;
    const au = this.angleUnit();

    if (mArea.functionIndices.length >= 2) {
      const fns = mArea.functionIndices
        .map((i) => this.functions()[i])
        .filter(
          (e): e is MathExpression & { ast: NonNullable<MathExpression['ast']> } =>
            !!e?.ast && e.visible && this.canUseWithTools(e),
        );
      if (fns.length < 2) return null;
      const evalFns = fns.map((f) => this.buildAreaEvalFn(f, au));
      const intersections = findIntersections(evalFns, mArea.a, mArea.b);
      const regions = computeAreaRegions(evalFns, intersections, mArea.a, mArea.b);
      return {
        mode: 'multi' as const,
        fns,
        evalFns,
        intersections,
        regions,
        a: mArea.a,
        b: mArea.b,
      };
    }

    if (mArea.functionIndices.length === 1) {
      const expr = this.functions()[mArea.functionIndices[0]];
      if (!expr?.ast || !expr.visible || !this.canUseWithTools(expr)) return null;
      const fn = this.buildAreaEvalFn(expr as MathExpression & { ast: ExpressionNode }, au);
      return { mode: 'single' as const, expr, fn, a: mArea.a, b: mArea.b };
    }

    return null;
  });

  /** Centroid of the area tool's region (null without a usable selection). */
  private centroid = computed(() => centroidFor(this.multiAreaGeometry()));

  results = computed<ResultRow[]>(() => {
    const res: ResultRow[] = [];
    const au = this.angleUnit();
    const intg = this.activeIntegral();
    if (intg && !this.limitPending('integralA') && !this.limitPending('integralB')) {
      const expr = this.functions()[intg.fnIndex];
      if (expr?.ast && expr.visible && expr.mode === 'polar') {
        const r = this.polarRadius(expr as MathExpression & { ast: ExpressionNode }, au);
        const k = this.angleScale();
        const result = polarSectorArea((th) => r(th / k), intg.a * k, intg.b * k);
        const rows = describePolarArea(splitDomain(expr.raw).body, intg.a, intg.b, result);
        if (polarTracedTwice((th) => r(th / k), intg.a * k, intg.b * k)) {
          rows[0].notes = [...(rows[0].notes ?? []), POLAR_TWICE_NOTE];
        }
        res.push(...rows);
      } else if (expr?.ast && expr.visible && expr.mode === 'explicit') {
        const compiled = compileExpression(expr.ast, au);
        const fn = (x: number) => compiled(x, 0);
        const result = integrateAdaptive(fn, intg.a, intg.b);
        const abs =
          Number.isFinite(intg.a) &&
          Number.isFinite(intg.b) &&
          (result.status === 'ok' || result.status === 'inaccurate')
            ? areaSingle(fn, Math.min(intg.a, intg.b), Math.max(intg.a, intg.b))
            : undefined;
        const { body, cond } = splitDomain(expr.raw);
        const rows = describeIntegral(body, intg.a, intg.b, result, abs);
        const d = expr.domain;
        const leavesDomain =
          !d ||
          (d.lo !== null && Math.min(intg.a, intg.b) < d.lo) ||
          (d.hi !== null && Math.max(intg.a, intg.b) > d.hi);
        if (cond !== null && result.status === 'undefined' && leavesDomain) {
          rows[0].notes = [...(rows[0].notes ?? []), `The curve only exists where ${cond}.`];
        }
        res.push(...rows);
      }
    }
    // Solid-of-revolution / cross-section results are shown inline by <app-solid-panel>
    // (via SolidToolState), not duplicated in this footer.

    const geom =
      this.limitPending('multiA') || this.limitPending('multiB') ? null : this.multiAreaGeometry();
    if (geom?.mode === 'multi') {
      const total = sumRegions(geom.regions);
      const names = geom.fns.map((f) => `f${this.functions().indexOf(f) + 1}`);
      res.push({
        label: areaLabel(geom.a, geom.b, names),
        value: statusValueText(total.status, total.value),
        approx: total.status === 'inaccurate',
        notes: [
          ...areaLimitNotes(geom.a, geom.b),
          ...this.branchNotes(geom.fns),
          ...(total.status === 'divergent'
            ? ['At least one region has infinite area.']
            : total.status === 'undefined'
              ? ['The curves are undefined inside at least one region.']
              : []),
        ],
      });
    } else if (geom?.mode === 'single') {
      const value = geom.b > geom.a ? areaSingle(geom.fn, geom.a, geom.b) : 0;
      const name = `f${this.functions().indexOf(geom.expr) + 1}`;
      res.push({
        label: areaLabel(geom.a, geom.b, [name]),
        value: formatValue(value),
        notes: [...areaLimitNotes(geom.a, geom.b), ...this.branchNotes([geom.expr])],
      });
    }

    const c = geom ? this.centroid() : null;
    if (c) {
      const ok = c.status === 'ok' || c.status === 'inaccurate';
      res.push({
        label: 'Centroid',
        value: ok
          ? `(${formatValue(c.x)}, ${formatValue(c.y)})`
          : c.status === 'undefined' && c.badPoint === undefined && !(c.area > 0)
            ? 'none (the region has zero area)'
            : statusValueText(c.status, NaN, c.badPoint),
        approx: ok && c.status === 'inaccurate',
      });
    }

    return res;
  });

  /** A limit field whose current text has no value (empty or invalid): its old result is stale. */
  private limitPending(key: string): boolean {
    const typed = this.limitTexts()[key];
    if (typed === undefined) return false;
    return (INTEGRAL_KEYS.has(key) ? parseLimitPoint : parseLimitText)(typed).value === null;
  }

  /** The area tool reads an implicit conic through one solved branch: say which. */
  private branchNotes(fns: readonly MathExpression[]): string[] {
    return fns.flatMap((f) => {
      if (f.mode !== 'implicit' || !f.ast) return [];
      const branches = gatedConicBranches(f.bodyAst ?? f.ast, f.ast);
      if (!branches || branches.length < 2) return [];
      const name = `f${this.functions().indexOf(f) + 1}`;
      return [`${name} is an implicit curve: only its branch ${branches[0].label} is used.`];
    });
  }

  hasPolarRow = computed(() => this.functions().some((f) => f.mode === 'polar'));

  integralNote = computed(() => {
    const intg = this.activeIntegral();
    if (!intg) return null;
    const fn = this.functions()[intg.fnIndex];
    const name = `f${intg.fnIndex + 1}`;
    if (!fn || fn.mode === 'slider') return 'Pick a curve to integrate.';
    if (!fn.raw.trim()) return `${name} is empty.`;
    if (!fn.visible) return `${name} is hidden. Show it to integrate it.`;
    if (fn.error) return `${name} has an error.`;
    if (fn.mode !== 'explicit' && fn.mode !== 'polar') {
      return `${name} is ${fn.mode === 'implicit' ? 'an' : 'a'} ${MODE_NAMES[fn.mode]} curve: the integral needs y = f(x) or r = f(θ).`;
    }
    return null;
  });

  integrableRow(fn: MathExpression): boolean {
    return fn.visible && !!fn.ast && (fn.mode === 'explicit' || fn.mode === 'polar');
  }

  /** Empty-state hint for the area tool until it has two usable curves. */
  areaHint = computed(() => {
    const cfg = this.activeMultiArea();
    if (!cfg) return null;
    return cfg.functionIndices.length < 2
      ? 'Select 2 or more curves to see the area between them.'
      : null;
  });

  /** Per-region breakdown and intersection list for the area tool (null for single curves). */
  areaBreakdown = computed(() => {
    const geom = this.multiAreaGeometry();
    if (geom?.mode !== 'multi') return null;
    const name = (i: number) =>
      `f${geom.fns[i] ? this.functions().indexOf(geom.fns[i]) + 1 : i + 1}`;
    return {
      regions: geom.regions.map((r) => ({
        range: `[${formatValue(r.a)}, ${formatValue(r.b)}]`,
        pair: `${name(r.topFunctionIndex)} − ${name(r.bottomFunctionIndex)}`,
        area: regionAreaText(r),
      })),
      intersections: geom.intersections.map((p) => ({
        point: `(${formatValue(p.x)}, ${formatValue(p.y)})`,
        pair: p.functionIndices.map(name).join(' = '),
      })),
    };
  });

  /** Info cards for recognised conics among the visible implicit rows. */
  conicCards = computed(() =>
    this.functions().flatMap((fn, i) => {
      if (fn.mode !== 'implicit' || !fn.visible || !fn.ast) return [];
      const info = this.getConicInfo(fn.bodyAst ?? fn.ast);
      return info ? [{ index: i, color: fn.color, lines: conicInfoLines(info) }] : [];
    }),
  );

  fmt = formatValue;

  /** "use uppercase E" hint for a row's raw text, or null. */
  expHint(raw: string): string | null {
    return lowercaseExponentWarning(raw)?.message ?? null;
  }

  /** Field error text for a limit key (replaces the boolean-only red outline). */
  limitError(key: string): string | null {
    return limitErrorMessage(!!this.limitErrors()[key]);
  }

  limitNote(keyA: string, keyB: string): string | null {
    return exponentNote(this.limitTexts()[keyA], this.limitTexts()[keyB]);
  }

  constructor() {
    // Start the MathLive chunk (a separate lazy chunk, not in the initial bundle) now rather than
    // when the first <app-math-input> finishes rendering; the loader memoizes the promise.
    if (this.isBrowser) void loadMathlive();

    // Re-bind whenever the <canvas> element itself changes (dev-server HMR swaps the
    // template DOM without re-running ngAfterViewInit; any future @if around the canvas
    // would do the same). No-op while it's the element we're already bound to.
    afterRenderEffect(() => {
      const canvas = this.canvasRef()?.nativeElement;
      if (canvas && canvas !== this.boundCanvas && this.viewInitialized) {
        this.ngZone.runOutsideAngular(() => this.bindCanvas(canvas));
      }
    });

    this.solidToolState.connect(this.functions, this.angleUnit);
    this.paramSliders.connect(this.functions, (fn, raw, values) => this.parseRow(fn, raw, values));

    // Snap or keyboard change: re-centre the plot above the sheet and repaint.
    effect(() => {
      this.uiLayout.sheetSnap();
      this.kbHeight();
      if (!this.isBrowser) return;
      this.syncSheetInset();
      this.requestRender();
    });
    this.uiLayout.connect(
      this.activeIntegral,
      this.showSolidTool,
      this.activeMultiArea,
      this.showConicAssistant,
      this.calculusState.open,
    );
    this.calculusState.connect(this.functions, this.angleUnit);
    this.integralExtras.connect(this.functions, this.angleUnit, this.activeIntegral);

    // No traceable curve left: drop the stale tangent text so screen readers don't keep it.
    effect(() => {
      if (this.canTangent()) return;
      if (this.tangentTimerId !== null) clearTimeout(this.tangentTimerId);
      this.tangentTimerId = null;
      this.tangentAnnouncement.set('');
    });

    // f′ curves, the tangent toggles and the calculus overlays are drawn imperatively.
    effect(() => {
      this.derivatives();
      this.interactionState.showTangent();
      this.interactionState.showNormal();
      this.calculusState.limit();
      this.calculusState.newton();
      this.calculusState.taylor();
      this.calculusState.ode();
      this.calculusState.series();
      this.integralExtras.riemann();
      this.centroid();
      this.canvasTheme.theme();
      if (!this.isBrowser) return;
      this.requestRender();
    });

    // The 2D canvas is drawn imperatively (not from template bindings), so solid-panel
    // edits (method/axis/bounds/curve selection) need an explicit trigger to redraw —
    // otherwise the canvas keeps showing the previous axis line / filled region even
    // though the panel's own computed volume is already up to date.
    effect(() => {
      this.solidToolState.spec();
      this.solidToolState.result();
      this.solidToolState.sweepT();
      this.solidToolState.axisOrientation();
      // Leaving the 3D overlay must repaint the (possibly resized) 2D canvas.
      if (this.show3DSolid() || !this.isBrowser) return;
      this.requestRender();
    });

    // The 3D toggle and the canvas controls read show3DSolid: drop it once there is nothing to show.
    effect(() => {
      if (this.show3DSolid() && !this.hasSolidResult()) this.show3DSolid.set(false);
    });

    // Points of interest are memoized off the visible functions; invalidate them and
    // schedule the (debounced) recompute as soon as a function's text/visibility changes
    // (add/edit/remove/hide), rather than waiting for some other render to notice the key
    // changed — this also covers the case where a tool (e.g. solids) is active and would
    // otherwise be the only thing driving further renders. Debounced so a slider drag
    // recomputes on its first tick and once it settles, not on every tick.
    effect(() => {
      this.functions();
      this.poiKey = null;
      this.interactionState.activeIndex.set(null);
      if (!this.isBrowser) return;
      // untracked: the recompute reads many signals; only a row change should re-run this effect
      if (this.interactionState.showPointsOfInterest()) {
        untracked(() => this.schedulePoiRecompute());
      }
      this.requestRender();
    });

    effect(() => {
      const state = this.buildShareState();
      if (!this.isBrowser) return;
      untracked(() => {
        this.history.observe(state);
        this.scheduleAutosave();
      });
    });
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const hadSave = this.restoreAutosave();
    this.history.reset(this.buildShareState());
    // Applied over the autosave as an undo step, so the previous work is one Ctrl+Z away.
    if (this.restoreFromShareLink()) {
      this.unsavedLinkKey = contentKey(this.buildShareState());
      if (hadSave) this.announceShare('Opened a shared link. Undo brings back your previous work.');
    }
    this.savedKey = contentKey(this.buildShareState());
    this.stateRestored = true;
    this.windowListeners = new AbortController();
    const { signal } = this.windowListeners;
    window.addEventListener('hashchange', () => this.onHashChange(), { signal });
    // The router re-writes the URL it navigated to (fragment included) after a hash change.
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e instanceof NavigationEnd && extractShareFragment(location.hash)) this.clearShareHash();
    });
    window.addEventListener('pagehide', () => this.saveNow(), { signal });
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;

    this.ngZone.runOutsideAngular(() => {
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          this.measureCanvas();
          this.requestRender();
        });
      }
      this.bindCanvas(canvas);
      this.viewInitialized = true;
      this.parseAll();
      this.render();
    });
  }

  private boundCanvas: HTMLCanvasElement | null = null;
  private viewInitialized = false;

  /** Points listeners, the ResizeObserver and cached measurements at `canvas`,
   *  releasing whatever element they were bound to before. */
  private bindCanvas(canvas: HTMLCanvasElement): void {
    if (canvas === this.boundCanvas) return;
    this.canvasListenerController?.abort();
    this.boundCanvas = canvas;
    this.cachedRect = null;
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);
    }
    this.measureCanvas();
    this.attachCanvasListeners(canvas);
    this.requestRender();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.keyboardUnsub?.();
    this.keyboardGeoUnsub?.();
    if (this.showKeyboard()) hideMathKeyboard();
    this.resizeObserver?.disconnect();
    this.canvasListenerController?.abort();
    this.sheetPointerController?.abort();
    this.windowListeners?.abort();
    if (this.isBrowser) {
      cancelAnimationFrame(this.animFrameId);
    }
    this.saveNow();
    if (this.typingTimer !== null) clearTimeout(this.typingTimer);
    if (this.blurTimerId !== null) {
      clearTimeout(this.blurTimerId);
      this.blurTimerId = null;
    }
    if (this.poiTimer !== null) {
      clearTimeout(this.poiTimer);
      this.poiTimer = null;
    }
    if (this.shareNoticeTimerId !== null) {
      clearTimeout(this.shareNoticeTimerId);
      this.shareNoticeTimerId = null;
    }
    if (this.tangentTimerId !== null) {
      clearTimeout(this.tangentTimerId);
      this.tangentTimerId = null;
    }
    if (this.wheelIdleTimerId !== null) {
      clearTimeout(this.wheelIdleTimerId);
      this.wheelIdleTimerId = null;
    }
  }

  addFunction(): void {
    if (this.curvesFull()) return;
    const idx = this.functions().length;
    this.functions.update((fns) => [
      ...fns,
      newRow('', FUNCTION_COLORS[idx % FUNCTION_COLORS.length], 'explicit'),
    ]);
    this.focusRow(idx);
  }

  private focusRow(index: number): void {
    if (!this.isBrowser) return;
    afterNextRender(
      () => {
        const field = this.host.nativeElement.querySelector<HTMLElement>(`#fn-input-${index}`);
        field?.scrollIntoView?.({ block: 'nearest' });
        field?.focus();
      },
      { injector: this.injector },
    );
  }

  /** To a button, not a field: a field would open the phone keyboard. */
  private focusAfterRemoval(index: number): void {
    const host = this.host.nativeElement as HTMLElement;
    if (!this.isBrowser || !document.activeElement?.closest('.action-btn.delete')) return;
    afterNextRender(
      () => {
        const buttons = host.querySelectorAll<HTMLElement>('.action-btn.delete');
        const next = buttons[Math.min(index, buttons.length - 1)];
        (next ?? host.querySelector<HTMLElement>('.add-expression-btn'))?.focus();
      },
      { injector: this.injector },
    );
  }

  tryExample(raw: string): void {
    let idx = this.functions().findIndex((f) => f.mode !== 'slider' && !f.raw.trim());
    if (idx < 0) {
      if (this.curvesFull()) return;
      idx = this.functions().length;
      this.addFunction();
    }
    this.updateExpression(idx, raw);
    this.typingIndex.set(null);
  }

  removeFunction(index: number): void {
    this.paramSliders.flush();
    this.history.checkpoint();
    const name = `f${index + 1}`;
    this.functions.update((fns) => fns.filter((_, i) => i !== index));
    if (this.functions().length < 2) {
      this.activeMultiArea.set(null);
    }
    this.solidToolState.handleFunctionRemoved(index);
    this.calculusState.handleFunctionRemoved(index);
    this.remapRowRefs({ remove: index });
    this.derivHintIndex.set(null);
    // The removed row may have defined (or duplicated) a slider other rows use.
    this.paramSliders.resolveAll();
    this.announceShare(`Removed ${name}. Undo with Ctrl+Z or the Undo button.`);
    this.focusAfterRemoval(index);
    this.requestRender();
  }

  /** Parses a single-expression body and reports names the evaluator does not know (a typo'd
   *  function), which would otherwise only throw at evaluation time. */
  private parseAndValidate(
    exprText: string,
    variables: readonly string[],
    values: ReadonlyMap<string, number>,
    cond: string | null = null,
  ): { ast: ExpressionNode | null; bodyAst?: ExpressionNode | null; error: string | null } {
    if (!exprText.trim()) return { ast: null, error: null };
    let ast: ExpressionNode;
    try {
      ast = substituteParams(parse(exprText), values);
      assertKnownNames(ast, variables);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ast: null, error: formatExpressionError(message, exprText) };
    }
    if (cond === null) return { ast, error: null };
    const { condAst, error } = this.parseDomain(cond, variables, values);
    if (!condAst) return { ast: null, error };
    return { ast: gateAst(condAst, ast), bodyAst: ast, error: null };
  }

  private parseDomain(
    cond: string,
    variables: readonly string[],
    values: ReadonlyMap<string, number>,
  ): { condAst: ExpressionNode | null; error: string | null } {
    try {
      const condAst = substituteParams(parse(cond), values);
      assertKnownNames(condAst, variables);
      return { condAst, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const unknown = /^Unknown variable: '([^']+)'$/.exec(message)?.[1];
      const vars = variables.join(' and ');
      return {
        condAst: null,
        error:
          unknown && !isParamName(unknown)
            ? `Unknown name '${unknown}': the domain can only use ${vars}`
            : `Domain: ${formatExpressionError(message, cond)}`,
      };
    }
  }

  updateExpression(index: number, raw: string): void {
    const fn = this.functions()[index];
    if (fn?.modeOverride && fn.raw !== raw) {
      this.functions.update((fns) =>
        fns.map((f, i) => (i === index ? { ...f, modeOverride: undefined } : f)),
      );
    }
    this.paramSliders.updateRow(index, raw);
    this.typingIndex.set(index);
    if (this.typingTimer !== null) clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => {
      this.typingTimer = null;
      this.typingIndex.set(null);
    }, ERROR_REVEAL_MS);
    this.requestRender();
  }

  showError(fn: MathExpression, index: number): boolean {
    return !!fn.error && this.typingIndex() !== index;
  }

  /** One row read from `raw`, with the slider values substituted (called by ParamSlidersState,
   *  which handles slider rows and missing parameters itself). */
  private parseRow(
    fn: CalculatorRow,
    raw: string,
    values: ReadonlyMap<string, number>,
  ): MathExpression {
    const long = raw.length > MAX_RAW_LENGTH;
    const { body, cond, error } = long
      ? { body: raw, cond: null, error: `Expressions are limited to ${MAX_RAW_LENGTH} characters` }
      : splitDomain(raw);
    const clean = { ...dropDomainRange(fn), bodyAst: null };
    const row: MathExpression = error
      ? {
          ...clean,
          ast: null,
          mode: fn.modeOverride ?? this.detectMode(raw),
          paramX: null,
          paramY: null,
          inequalityOp: undefined,
          error,
        }
      : this.parseBody(clean, body, values, cond);
    const out: MathExpression = { ...row, raw, bodyAst: row.bodyAst ?? row.ast, domain: null };
    if (cond === null || row.error) return out;
    const au = this.angleUnit();
    const empty = { ...out, ast: null, bodyAst: null, paramX: null, paramY: null };
    if (row.mode !== 'polar' && row.mode !== 'parametric') {
      if (!row.ast) return out;
      const condAst = substituteParams(parse(cond), values);
      const bounds = (v: 'x' | 'y') => domainBounds(condAst, v, {}, au);
      const domain =
        row.mode === 'explicit-y'
          ? bounds('y')
          : row.mode === 'explicit'
            ? bounds('x')
            : (bounds('x') ?? bounds('y'));
      if (domain && isEmptyDomain(domain)) return { ...empty, error: 'The domain is empty' };
      return { ...out, domain };
    }
    // Polar / parametric: the domain is the parameter range, not a gate.
    const polar = row.mode === 'polar';
    const parsed = this.parseDomain(cond, polar ? ['x', 't'] : ['t'], values);
    const domain = parsed.condAst && domainBounds(parsed.condAst, polar ? 'theta' : 't', {}, au);
    if (parsed.error) return { ...empty, error: parsed.error };
    if (!domain) return { ...empty, error: 'The domain must be an interval like {0 <= t <= pi}' };
    if (isEmptyDomain(domain)) return { ...empty, error: 'The domain is empty' };
    const lo = domain.lo === null ? {} : { [polar ? 'thetaMin' : 'tMin']: String(domain.lo) };
    const hi = domain.hi === null ? {} : { [polar ? 'thetaMax' : 'tMax']: String(domain.hi) };
    return { ...out, ...lo, ...hi, domain };
  }

  private parseBody(
    fn: CalculatorRow,
    raw: string,
    values: ReadonlyMap<string, number>,
    cond: string | null,
  ): MathExpression {
    const mode = fn.modeOverride ?? this.detectMode(raw);
    const effectiveRaw = mode === 'explicit' ? this.stripYEquals(raw) : raw;
    if (mode === 'explicit-y') {
      const rhs = raw.trim().replace(/^[xX]\s*=\s*/, '');
      const { ast, bodyAst, error } = this.parseAndValidate(rhs, ['y'], values, cond);
      return {
        ...fn,
        raw,
        ast,
        bodyAst,
        mode,
        paramX: null,
        paramY: null,
        inequalityOp: undefined,
        error,
      };
    }
    if (mode === 'implicit') {
      // Length guard: the lazy `.*?` regex is quadratic on long inputs without an operator.
      const top = maskNested(raw);
      const inequalityMatch = raw.length <= MAX_INEQUALITY_RAW ? /(>=|<=|>|<)/.exec(top) : null;
      // `1 < x^2+y^2 < 4`: the parser desugars the chain to a 1/0 indicator, drawn as `> 0`.
      if (
        inequalityMatch &&
        raw.length <= MAX_INEQUALITY_RAW &&
        top.match(/[<>]=?/g)!.length === 2
      ) {
        const { ast, bodyAst, error } = this.parseAndValidate(raw, ['x', 'y'], values, cond);
        return {
          ...fn,
          raw,
          ast,
          bodyAst,
          mode,
          paramX: null,
          paramY: null,
          inequalityOp: '>',
          error,
        };
      }
      if (inequalityMatch) {
        const lhs = raw.slice(0, inequalityMatch.index).trim();
        const op = inequalityMatch[1] as '>' | '<' | '>=' | '<=';
        const rhs = raw.slice(inequalityMatch.index + op.length).trim();
        // A condition on y needs the 2D test below: this form is evaluated at y = 0.
        const condUsesY = cond !== null && !!this.parseDomain(cond, ['x'], values).error;
        if (/^y$/i.test(lhs) && !condUsesY) {
          const { ast, bodyAst, error } = this.parseAndValidate(rhs, ['x'], values, cond);
          return {
            ...fn,
            raw,
            ast,
            bodyAst,
            mode,
            paramX: null,
            paramY: null,
            inequalityOp: op,
            error,
          };
        }
        const { ast, bodyAst, error } = this.parseAndValidate(
          `(${lhs})-(${rhs})`,
          ['x', 'y'],
          values,
          cond,
        );
        return {
          ...fn,
          raw,
          ast,
          bodyAst,
          mode,
          paramX: null,
          paramY: null,
          inequalityOp: op,
          error,
        };
      }
      if (top.includes('=')) {
        const eqIdx = top.indexOf('=');
        const lhsText = raw.substring(0, eqIdx);
        const rhsText = raw.substring(eqIdx + 1);
        try {
          const lhs = substituteParams(parse(lhsText), values);
          const rhs = substituteParams(parse(rhsText), values);
          assertKnownNames(lhs, ['x', 'y']);
          assertKnownNames(rhs, ['x', 'y']);
          const equation = (left: ExpressionNode, right: ExpressionNode): ExpressionNode => ({
            type: 'BinaryOp',
            operator: '=',
            left,
            right,
          });
          const bodyAst = equation(lhs, rhs);
          let ast = bodyAst;
          if (cond !== null) {
            const { condAst, error } = this.parseDomain(cond, ['x', 'y'], values);
            if (!condAst) throw new Error(error ?? '');
            ast = equation(gateAst(condAst, lhs), gateAst(condAst, rhs));
          }
          return {
            ...fn,
            raw,
            ast,
            bodyAst,
            mode,
            paramX: null,
            paramY: null,
            inequalityOp: undefined,
            error: null,
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            ...fn,
            raw,
            ast: null,
            mode,
            paramX: null,
            paramY: null,
            inequalityOp: undefined,
            error: formatExpressionError(message, raw),
          };
        }
      }
      const { ast, bodyAst, error } = this.parseAndValidate(raw, ['x', 'y'], values, cond);
      return {
        ...fn,
        raw,
        ast,
        bodyAst,
        mode,
        paramX: null,
        paramY: null,
        inequalityOp: undefined,
        error,
      };
    }
    if (mode === 'parametric') {
      const pair = unwrapParametricPair(raw);
      const commas = [...maskNested(pair).matchAll(/,/g)].map((m) => m.index);
      const parts =
        commas.length === 1 ? [pair.slice(0, commas[0]), pair.slice(commas[0] + 1)] : [];
      if (parts.length === 2) {
        const xExpr = parts[0].trim().replace(/^[xX]\s*=\s*/, '');
        const yExpr = parts[1].trim().replace(/^[yY]\s*=\s*/, '');
        try {
          const paramX = substituteParams(parse(xExpr), values);
          const paramY = substituteParams(parse(yExpr), values);
          assertKnownNames(paramX, ['t', 'x']);
          assertKnownNames(paramY, ['t', 'x']);
          return {
            ...fn,
            raw,
            ast: null,
            mode,
            paramX,
            paramY,
            inequalityOp: undefined,
            error: null,
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            ...fn,
            raw,
            ast: null,
            mode,
            paramX: null,
            paramY: null,
            inequalityOp: undefined,
            error: formatExpressionError(message, raw),
          };
        }
      }
      return {
        ...fn,
        raw,
        ast: null,
        mode,
        paramX: null,
        paramY: null,
        inequalityOp: undefined,
        error: null,
      };
    }
    if (mode === 'polar') {
      const squared = POLAR_SQUARED.test(raw);
      const rhs = raw.replace(squared ? POLAR_SQUARED : /^r\s*=\s*/i, '');
      const expr = squared ? `sqrt(${rhs})` : rhs;
      // `t` (what the θ key emits) is an alias of `x`: both bind the polar angle.
      const { ast, error } = this.parseAndValidate(expr, ['x', 't'], values);
      return {
        ...fn,
        raw,
        ast,
        mode,
        paramX: null,
        paramY: null,
        inequalityOp: undefined,
        error,
        polarSquared: squared,
      };
    }
    const { ast, bodyAst, error } = this.parseAndValidate(effectiveRaw, ['x'], values, cond);
    return {
      ...fn,
      raw,
      ast,
      bodyAst,
      mode: 'explicit',
      paramX: null,
      paramY: null,
      inequalityOp: undefined,
      error,
    };
  }

  /** f′ row toggle; a no-op on rows it does not apply to (the button says why). */
  toggleDerivative(index: number): void {
    if (!this.derivatives()[index]?.applicable) {
      this.derivHintIndex.update((i) => (i === index ? null : index));
      return;
    }
    this.functions.update((fns) =>
      fns.map((fn, i) => (i === index ? { ...fn, showDerivative: !fn.showDerivative } : fn)),
    );
  }

  toggleVisibility(index: number): void {
    this.functions.update((fns) =>
      fns.map((fn, i) => (i === index ? { ...fn, visible: !fn.visible } : fn)),
    );
    this.requestRender();
  }

  cycleMode(index: number): void {
    this.paramSliders.flush();
    const fns = this.functions();
    const fn = fns[index];
    if (!fn || fn.mode === 'slider') return;
    const detected = this.detectMode(fn.raw);
    const start = CYCLE_MODES.indexOf(fn.mode);
    for (let step = 1; step < CYCLE_MODES.length; step++) {
      const mode = CYCLE_MODES[(start + step) % CYCLE_MODES.length];
      if (mode === 'implicit' && !/[=<>]/.test(fn.raw)) continue;
      const trial = fns.map((f, i) =>
        i === index ? { ...f, modeOverride: mode === detected ? undefined : mode } : f,
      );
      const next = resolveRows(trial, (f, raw, v) => this.parseRow(f, raw, v), new Set([index]));
      const row = next[index];
      if (this.fitsMode(row, mode)) {
        this.history.checkpoint();
        this.functions.set(next);
        this.moveAnnouncement.set(`f${index + 1} is now drawn as ${MODE_NAMES[mode]}.`);
        this.requestRender();
        return;
      }
    }
    this.moveAnnouncement.set(`f${index + 1} has no other curve type.`);
  }

  private fitsMode(row: MathExpression, mode: CurveMode): boolean {
    return row.mode === mode && !row.error && !!(row.ast || row.paramX);
  }

  paramRangeError(fn: MathExpression, key: (typeof RANGE_KEYS)[number]): string | null {
    return limitErrorMessage(parseLimitText(fn[key] ?? '').invalid);
  }

  updateParamRange(
    index: number,
    field: 'tMin' | 'tMax' | 'thetaMin' | 'thetaMax',
    value: string,
  ): void {
    this.functions.update((fns) =>
      fns.map((fn, i) => (i === index ? { ...fn, [field]: value } : fn)),
    );
    this.requestRender();
  }

  private detectMode(raw: string): CurveMode {
    return detectCurveMode(raw);
  }

  private stripYEquals(raw: string): string {
    return raw.trim().replace(/^[yY]\s*=\s*/, '');
  }

  updateIntegralA(value: string): void {
    const v = this.parseLimit(value, 'integralA');
    if (v !== null) {
      this.activeIntegral.update((i) => (i ? { ...i, a: v } : null));
      this.requestRender();
    }
  }

  updateIntegralB(value: string): void {
    const v = this.parseLimit(value, 'integralB');
    if (v !== null) {
      this.activeIntegral.update((i) => (i ? { ...i, b: v } : null));
      this.requestRender();
    }
  }

  activateIntegral(): void {
    const current = this.activeIntegral();
    if (current) {
      this.activeIntegral.set(null);
    } else {
      this.closeSolidTool();
      this.activeMultiArea.set(null);
      const fns = this.functions();
      const usable = fns.findIndex((f) => this.integrableRow(f));
      const first = usable >= 0 ? usable : fns.findIndex((f) => f.mode !== 'slider');
      const fnIndex = Math.max(0, first);
      this.activeIntegral.set({ fnIndex, ...this.integralSeed(fns[fnIndex]) });
    }
    this.requestRender();
  }

  private integralSeed(row: MathExpression | undefined): { a: number; b: number } {
    const [a, b] =
      row?.mode === 'polar'
        ? [this.evalRange(row.thetaMin, 0), this.evalRange(row.thetaMax, this.fullTurn())]
        : (domainSeed([row], 'x') ?? [-2, 2]);
    return { a, b };
  }

  setIntegralCurve(index: number): void {
    const intg = this.activeIntegral();
    const row = this.functions()[index];
    if (!intg || !row) return;
    const wasPolar = this.functions()[intg.fnIndex]?.mode === 'polar';
    const bounds = wasPolar === (row.mode === 'polar') ? intg : this.integralSeed(row);
    this.activeIntegral.set({ fnIndex: index, a: bounds.a, b: bounds.b });
    this.requestRender();
  }

  /** Opens/closes the "solids by integration" panel, seeding a first guess of curves/bounds. */
  toggleSolidTool(): void {
    if (this.showSolidTool()) {
      this.closeSolidTool();
      this.requestRender();
      return;
    }

    this.activeIntegral.set(null);
    this.activeMultiArea.set(null);
    this.showSolidTool.set(true);

    if (this.solidToolState.curveIndices().length === 0) {
      const fns = this.functions();
      const usable = (f: MathExpression) =>
        f.mode === 'explicit-y' ? f.visible && !!f.ast : this.canUseWithTools(f);
      const candidates = fns.flatMap((f, i) => (f.mode !== 'parametric' && usable(f) ? [i] : []));
      const byY = fns[candidates[0]]?.mode === 'explicit-y';
      const indices = candidates.filter((i) => (fns[i].mode === 'explicit-y') === byY).slice(0, 2);
      for (const i of indices) this.solidToolState.toggleCurve(i);

      let a = byY ? this.viewport.yMin : this.viewport.xMin;
      let b = byY ? this.viewport.yMax : this.viewport.xMax;
      const au = this.angleUnit();
      const evalFns = indices.map((i) => {
        const f = fns[i] as MathExpression & { ast: ExpressionNode };
        if (f.mode === 'implicit') return this.buildAreaEvalFn(f, au);
        const compiled = compileExpression(f.ast, au);
        return byY ? (y: number) => compiled(NaN, y) : (x: number) => compiled(x, NaN);
      });
      const conicSpan =
        indices.length === 1 && fns[indices[0]].mode === 'implicit'
          ? detectConicDomain(fns[indices[0]].bodyAst ?? fns[indices[0]].ast!)?.[0]
          : undefined;

      if (conicSpan) {
        a = conicSpan.a;
        b = conicSpan.b;
      } else if (indices.length === 1) {
        const crossings = findAxisCrossings(evalFns[0], a, b, 0);
        if (crossings.length >= 2) {
          const sorted = [...crossings].sort((x, y) => Math.abs(x) - Math.abs(y));
          a = Math.min(sorted[0], sorted[1]);
          b = Math.max(sorted[0], sorted[1]);
        }
      } else if (indices.length >= 2) {
        const intersections = findIntersections(evalFns, a, b);
        if (intersections.length >= 2) {
          const sorted = [...intersections].sort((p, q) => Math.abs(p.x) - Math.abs(q.x));
          a = Math.min(sorted[0].x, sorted[1].x);
          b = Math.max(sorted[0].x, sorted[1].x);
        }
      }

      // Rounding can step outside the curve's domain (sqrt(sin(x)) at 3.1416 > pi).
      const inside = (v: number, step: number): number => {
        const defined = (t: number) => evalFns.every((f) => Number.isFinite(f(t)));
        const rounded = roundLimit(v);
        const inner = roundLimit(rounded + step);
        return !defined(rounded) && defined(inner) ? inner : rounded;
      };
      this.solidToolState.seedBounds(String(inside(a, 1e-4)), String(inside(b, -1e-4)));
    }
    this.requestRender();
  }

  private closeSolidTool(): void {
    this.showSolidTool.set(false);
    this.show3DSolid.set(false);
    this.solidToolState.reset();
  }

  activateMultiArea(): void {
    const current = this.activeMultiArea();
    if (current) {
      this.activeMultiArea.set(null);
    } else {
      this.activeIntegral.set(null);
      this.closeSolidTool();
      const indices = this.functions()
        .flatMap((f, i) => (f.mode === 'slider' || f.mode === 'polar' ? [] : [i]))
        .slice(0, 2);

      let a = -2;
      let b = 2;

      const seed = domainSeed(
        indices.map((i) => this.functions()[i]),
        'x',
      );
      if (seed) {
        [a, b] = seed;
      } else if (indices.length === 1) {
        const expr = this.functions()[indices[0]];
        if (expr?.mode === 'implicit' && expr.ast) {
          const domain = detectConicDomain(expr.bodyAst ?? expr.ast);
          if (domain) {
            a = domain[0].a;
            b = domain[0].b;
          }
        }
      } else if (indices.length >= 2) {
        const au = this.angleUnit();
        const fns = indices
          .map((i) => this.functions()[i])
          .filter(
            (e): e is MathExpression & { ast: NonNullable<MathExpression['ast']> } =>
              !!e?.ast && e.visible && this.canUseWithTools(e),
          );
        if (fns.length >= 2) {
          const evalFns = fns.map((f) => {
            if (f.mode === 'explicit') {
              return (x: number) => evalExpression(f.ast, x, undefined, au);
            }
            const branches = gatedConicBranches(f.bodyAst ?? f.ast, f.ast);
            if (branches && branches.length > 0) {
              const branchFn = branches[0].fn;
              return (x: number) => branchFn(x) ?? NaN;
            }
            return (x: number) => evalExpression(f.ast, x, undefined, au);
          });
          const intersections = findIntersections(evalFns, a, b);
          if (intersections.length >= 2) {
            const sorted = [...intersections].sort((p, q) => Math.abs(p.x) - Math.abs(q.x));
            a = Math.min(sorted[0].x, sorted[1].x);
            b = Math.max(sorted[0].x, sorted[1].x);
          }
        }
      }

      this.activeMultiArea.set({
        functionIndices: indices,
        a,
        b,
        overlapMode: 'pairwise',
      });
    }
    this.requestRender();
  }

  toggleMultiAreaFunction(index: number): void {
    if (this.functions()[index]?.mode === 'slider') return;
    this.activeMultiArea.update((cfg) => {
      if (!cfg) return null;
      const has = cfg.functionIndices.includes(index);
      if (has) {
        return { ...cfg, functionIndices: cfg.functionIndices.filter((i) => i !== index) };
      }
      return { ...cfg, functionIndices: [...cfg.functionIndices, index].sort((p, q) => p - q) };
    });
    this.requestRender();
  }

  updateMultiAreaA(value: string): void {
    const v = this.parseLimit(value, 'multiA');
    if (v !== null) {
      this.activeMultiArea.update((cfg) => (cfg ? { ...cfg, a: v } : null));
      this.requestRender();
    }
  }

  updateMultiAreaB(value: string): void {
    const v = this.parseLimit(value, 'multiB');
    if (v !== null) {
      this.activeMultiArea.update((cfg) => (cfg ? { ...cfg, b: v } : null));
      this.requestRender();
    }
  }

  onCanvasMouseMove(event: MouseEvent): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const rect = this.getCanvasRect(canvas);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    this.mousePos.set({ x, y });

    if (this.isDragging()) {
      const last = this.lastDrag();
      if (last) {
        const dx = x - last.x;
        const dy = y - last.y;
        this.viewport.pan(dx, dy, this.cssWidth, this.cssHeight);
      }
      this.lastDrag.set({ x, y });
    }

    this.requestRender(this.isDragging());
  }

  onCanvasMouseLeave(): void {
    this.mousePos.set(null);
    this.requestRender(false);
  }

  private wheelIdleTimerId: ReturnType<typeof setTimeout> | null = null;

  /** Marks a burst of discrete view changes (wheel ticks, key auto-repeat, +/- buttons) as one
   *  gesture: implicit curves use the coarse grid and POI recompute is skipped until it's quiet. */
  private beginTransientGesture(): void {
    this.gestureActive = true;
    if (this.wheelIdleTimerId !== null) clearTimeout(this.wheelIdleTimerId);
    this.wheelIdleTimerId = setTimeout(() => {
      this.wheelIdleTimerId = null;
      if (!this.isDragging()) this.gestureActive = false;
      this.requestRender();
    }, GESTURE_IDLE_MS);
  }

  onSliderDrag(index: number, value: number): void {
    this.beginTransientGesture();
    this.paramSliders.setSliderValue(index, value);
  }

  onCanvasWheel(event: WheelEvent): void {
    event.preventDefault();
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const rect = this.getCanvasRect(canvas);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const px = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 800 : 1);
    // Trackpad pinch arrives as ctrl+wheel with small deltas: a steeper curve keeps it responsive.
    const factor = Math.min(2, Math.max(0.5, Math.exp(-px * (event.ctrlKey ? 0.01 : 0.0015))));
    this.viewport.zoom(factor, x, y, this.cssWidth, this.cssHeight);

    // A wheel/trackpad zoom fires many events in quick succession.
    this.beginTransientGesture();
    this.requestRender();
  }

  onCanvasMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas) this.cachedRect = canvas.getBoundingClientRect();
    this.gestureActive = true;
    this.isDragging.set(true);
    this.lastDrag.set(null);
  }

  onCanvasMouseUp(): void {
    this.isDragging.set(false);
    this.lastDrag.set(null);
    this.gestureActive = false;
    this.requestRender();
  }

  /** Pins/unpins the nearest point of interest to a click/tap, within a wider hit
   *  radius on coarse (touch) pointers. */
  onCanvasClick(event: MouseEvent): void {
    if (!this.interactionState.showPointsOfInterest()) return;
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const points = this.interactionState.pointsOfInterest();
    if (points.length === 0) return;

    const rect = this.getCanvasRect(canvas);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    const hitRadius = coarse ? POI_HIT_PX_COARSE : POI_HIT_PX_FINE;

    let best: { point: PointOfInterest; distance: number } | null = null;
    for (const p of points) {
      const [sx, sy] = this.viewport.worldToScreen(p.x, p.y, this.cssWidth, this.cssHeight);
      const distance = Math.hypot(sx - x, sy - y);
      if (distance <= hitRadius && (!best || distance < best.distance)) {
        best = { point: p, distance };
      }
    }
    if (best) {
      this.interactionState.togglePin(best.point);
      this.requestRender();
    }
  }

  onCanvasKeyDown(event: KeyboardEvent): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas || event.ctrlKey || event.metaKey || event.altKey) return;

    const PAN_STEP = 30;
    switch (event.key) {
      case '+':
      case '=':
        this.viewport.zoom(
          1.15,
          this.cssWidth / 2,
          this.cssHeight / 2,
          this.cssWidth,
          this.cssHeight,
        );
        break;
      case '-':
      case '_':
        this.viewport.zoom(
          1 / 1.15,
          this.cssWidth / 2,
          this.cssHeight / 2,
          this.cssWidth,
          this.cssHeight,
        );
        break;
      case 'ArrowLeft':
        this.viewport.pan(PAN_STEP, 0, this.cssWidth, this.cssHeight);
        break;
      case 'ArrowRight':
        this.viewport.pan(-PAN_STEP, 0, this.cssWidth, this.cssHeight);
        break;
      case 'ArrowUp':
        this.viewport.pan(0, PAN_STEP, this.cssWidth, this.cssHeight);
        break;
      case 'ArrowDown':
        this.viewport.pan(0, -PAN_STEP, this.cssWidth, this.cssHeight);
        break;
      case 'r':
      case 'R':
        this.resetView();
        return;
      case 'p':
      case 'P':
        this.cyclePointOfInterest();
        return;
      case 't':
      case 'T':
        this.toggleTangentKey();
        return;
      case 'n':
      case 'N':
        this.toggleNormalKey();
        return;
      case 'Escape':
        if (this.interactionState.pinnedPoints().length > 0) {
          this.interactionState.clearPinned();
          this.requestRender();
        }
        return;
      default:
        return;
    }
    event.preventDefault();
    this.beginTransientGesture();
    this.requestRender();
  }

  /** T key / tangent button: toggles the tangent and says so (the readout is otherwise mouse-only). */
  toggleTangentKey(): void {
    if (!this.canTangent()) return this.announceReadout(NO_TANGENT_TEXT);
    this.interactionState.toggleTangent();
    const on = this.interactionState.showTangent();
    if (!on && this.touchHeld) this.releaseTouchTrace();
    this.announceReadout(
      on ? 'Tangent line on. Hover or touch a curve to read it.' : 'Tangent and normal lines off.',
    );
  }

  /** N key / normal button. */
  toggleNormalKey(): void {
    if (!this.canTangent()) return this.announceReadout(NO_TANGENT_TEXT);
    this.interactionState.toggleNormal();
    this.announceReadout(
      this.interactionState.showNormal()
        ? 'Normal line on, with the tangent. Hover or touch a curve to read it.'
        : 'Normal line off.',
    );
  }

  private releaseTouchTrace(): void {
    this.touchHeld = false;
    this.mousePos.set(null);
    this.requestRender();
  }

  /** Cycles the keyboard focus through the currently visible points of interest,
   *  announcing the current one via the canvas's aria-describedby region. */
  private cyclePointOfInterest(): void {
    if (!this.interactionState.showPointsOfInterest()) {
      this.announceReadout('Points of interest are hidden. Turn them on first.');
      return;
    }
    const next = this.interactionState.cycleNext();
    if (!next) {
      this.poiAnnouncement.set('No points of interest in view.');
      this.announceReadout('No points of interest in view.');
      return;
    }
    const { point, index, total } = next;
    const text = `Point of interest ${index + 1} of ${total}: (${formatFixed(point.x)}, ${formatFixed(point.y)}), ${point.label}.`;
    this.poiAnnouncement.set(text);
    this.announceReadout(text);
    this.requestRender();
  }

  onCanvasTouchStart(event: TouchEvent): void {
    event.preventDefault();
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    this.cachedRect = canvas.getBoundingClientRect();
    this.gestureActive = true;

    if (event.touches.length === 1) {
      const touch = event.touches[0];
      const rect = this.cachedRect;
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      this.touchAnchor = { x, y };
      this.touchHeld = false;
      this.touchPinched = false;
      this.touchPanEngaged = false;
      this.isDragging.set(false);
      this.lastDrag.set({ x, y });
      this.mousePos.set({ x, y });
      this.requestRender();
    } else if (event.touches.length === 2) {
      const touch1 = event.touches[0];
      const touch2 = event.touches[1];
      const dx = touch2.clientX - touch1.clientX;
      const dy = touch2.clientY - touch1.clientY;
      this.lastDrag.set({ x: Math.hypot(dx, dy), y: 0 });
      this.touchPinched = true;
    }
  }

  onCanvasTouchMove(event: TouchEvent): void {
    event.preventDefault();
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;

    if (event.touches.length === 1) {
      const touch = event.touches[0];
      const rect = this.getCanvasRect(canvas);
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;

      // A single finger holds still to trace a curve; it only commits to panning
      // once it has moved past a small threshold (a deliberate drag gesture).
      if (!this.touchPanEngaged && this.touchAnchor) {
        const moved = Math.hypot(x - this.touchAnchor.x, y - this.touchAnchor.y);
        if (moved > TOUCH_PAN_THRESHOLD_PX) {
          this.touchPanEngaged = true;
          this.isDragging.set(true);
        }
      }

      if (this.touchPanEngaged) {
        const last = this.lastDrag();
        if (last) {
          const dx = x - last.x;
          const dy = y - last.y;
          this.viewport.pan(dx, dy, this.cssWidth, this.cssHeight);
        }
      }
      this.lastDrag.set({ x, y });
      this.mousePos.set({ x, y });
      this.requestRender(this.touchPanEngaged);
    } else if (event.touches.length === 2) {
      const touch1 = event.touches[0];
      const touch2 = event.touches[1];
      const dx = touch2.clientX - touch1.clientX;
      const dy = touch2.clientY - touch1.clientY;
      const currentDist = Math.hypot(dx, dy);
      const last = this.lastDrag();
      const lastDist = last?.x ?? 0;
      if (lastDist > 0) {
        const factor = currentDist / lastDist;
        const centerX = (touch1.clientX + touch2.clientX) / 2;
        const centerY = (touch1.clientY + touch2.clientY) / 2;
        const rect = this.getCanvasRect(canvas);
        const cx = centerX - rect.left;
        const cy = centerY - rect.top;
        // Keeps the reference distance, so a slow pinch adds up to a step.
        if (factor <= 1.01 && factor >= 0.99) return;
        this.viewport.zoom(factor, cx, cy, this.cssWidth, this.cssHeight);
        this.requestRender();
      }
      this.lastDrag.set({ x: currentDist, y: 0 });
    }
  }

  onCanvasTouchEnd(event: TouchEvent): void {
    if (event.touches.length === 0) {
      this.isDragging.set(false);
      this.lastDrag.set(null);
      this.touchAnchor = null;
      // A still finger leaves its trace (and tangent) in place: touch has no hover. A tap elsewhere,
      // the tangent toggle or a pan/pinch clears it.
      this.touchHeld = !this.touchPanEngaged && !this.touchPinched && !!this.mousePos();
      if (!this.touchHeld) this.mousePos.set(null);
      this.touchPanEngaged = false;
      this.touchPinched = false;
      this.gestureActive = false;
      this.requestRender();
    } else if (event.touches.length === 1) {
      const canvas = this.canvasRef()?.nativeElement;
      if (canvas) {
        const touch = event.touches[0];
        const rect = this.getCanvasRect(canvas);
        const x = touch.clientX - rect.left;
        const y = touch.clientY - rect.top;
        this.lastDrag.set({ x, y });
      }
    }
  }

  resetView(): void {
    const solid3d = this.show3DSolid() ? this.solid3dRef() : undefined;
    if (solid3d) return solid3d.resetView();
    this.viewport.reset();
    this.viewport.fitAspect(this.cssWidth, this.cssHeight);
    this.appliedInsetFrac = 0;
    this.syncSheetInset();
    this.sceneDirty = true;
    this.render();
  }

  zoomIn(): void {
    const solid3d = this.show3DSolid() ? this.solid3dRef() : undefined;
    if (solid3d) return solid3d.zoomBy(-50);
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    this.viewport.zoom(1.3, this.cssWidth / 2, this.cssHeight / 2, this.cssWidth, this.cssHeight);
    this.beginTransientGesture();
    this.requestRender();
  }

  zoomOut(): void {
    const solid3d = this.show3DSolid() ? this.solid3dRef() : undefined;
    if (solid3d) return solid3d.zoomBy(50);
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    this.viewport.zoom(
      1 / 1.3,
      this.cssWidth / 2,
      this.cssHeight / 2,
      this.cssWidth,
      this.cssHeight,
    );
    this.beginTransientGesture();
    this.requestRender();
  }

  toggleGrid(): void {
    this.gridMode.update((m) =>
      m === 'cartesian' ? 'polar' : m === 'polar' ? 'none' : 'cartesian',
    );
    this.requestRender();
  }

  togglePointsOfInterest(): void {
    this.interactionState.toggle();
    this.requestRender();
  }

  /** Converts typed θ/t ranges too; a brace domain is re-read from the text by the re-parse. */
  toggleAngleUnit(): void {
    const to = this.angleUnit() === 'deg' ? 'rad' : 'deg';
    this.functions.update((fns) =>
      fns.map((fn) => {
        if (fn.mode !== 'polar' && fn.mode !== 'parametric') return fn;
        const typed = dropDomainRange(fn);
        const out = { ...fn };
        for (const key of RANGE_KEYS) {
          const text = typed[key];
          if (text) out[key] = convertAngleText(text, to);
        }
        return out;
      }),
    );
    this.angleUnit.set(to);
    this.paramSliders.resolveAll();
  }

  /** Opens/closes the table-of-values panel for a function row (toggles closed if already open). */
  toggleValueTable(index: number): void {
    this.tableOpenIndex.update((cur) => (cur === index ? null : index));
  }

  canShowValueTable(fn: MathExpression): boolean {
    return fn.visible && (fn.mode === 'explicit' || fn.mode === 'explicit-y') && !!fn.ast;
  }

  updateColor(index: number, color: string): void {
    this.functions.update((fns) => fns.map((fn, i) => (i === index ? { ...fn, color } : fn)));
    this.requestRender();
  }

  private buildShareState(): ShareState {
    const active = this.activeIntegral()
      ? 'integral'
      : this.showSolidTool()
        ? 'solid'
        : this.activeMultiArea()
          ? 'area'
          : null;
    const intg = this.activeIntegral();
    const area = this.activeMultiArea();
    const lift = (this.appliedInsetFrac * (this.viewport.yMax - this.viewport.yMin)) / 2;
    const state: ShareState = {
      v: SHARE_STATE_VERSION,
      functions: this.functions().map((f) => ({
        raw: f.raw.slice(0, MAX_RAW_LENGTH),
        color: f.color,
        visible: f.visible,
        ...(f.showDerivative ? { derivative: true } : {}),
        ...(f.slider ? { slider: { ...f.slider } } : {}),
        ...(f.modeOverride ? { mode: f.modeOverride } : {}),
        ...Object.fromEntries(RANGE_KEYS.flatMap((k) => (f[k]?.trim() ? [[k, f[k]]] : []))),
      })),
      viewport: {
        xMin: this.viewport.xMin,
        xMax: this.viewport.xMax,
        yMin: this.viewport.yMin + lift,
        yMax: this.viewport.yMax + lift,
      },
      tool: { active },
    };
    if (intg) state.tool.integral = { fnIndex: intg.fnIndex, a: intg.a, b: intg.b };
    if (area) {
      state.tool.area = {
        functionIndices: area.functionIndices,
        a: area.a,
        b: area.b,
        overlapMode: area.overlapMode,
      };
    }
    if (this.interactionState.showTangent()) state.tangent = true;
    if (this.interactionState.showNormal()) state.normal = true;
    if (this.angleUnit() === 'deg') state.angle = 'deg';
    const grid = this.gridMode();
    if (grid !== 'cartesian') state.grid = grid;
    const table = this.tableOpenIndex();
    if (table !== null) state.table = table;
    const rule = this.integralExtras.riemannRule();
    if (rule) state.riemann = { rule, n: this.integralExtras.riemannNText() };
    if (this.calculusState.open()) {
      const c = this.calculusState;
      state.calculus = {
        mode: c.mode(),
        fnIndex: c.fnIndex(),
        side: c.side(),
        odeMethod: c.odeMethod(),
        texts: Object.fromEntries(CALCULUS_TEXT_KEYS.map((key) => [key, c[key]()])),
      };
    }
    if (this.showSolidTool()) {
      state.tool.solid = {
        method: this.solidToolState.method(),
        curveIndices: this.solidToolState.curveIndices(),
        a: this.solidToolState.aText(),
        b: this.solidToolState.bText(),
        axisValue: this.solidToolState.axisValueText(),
        shape: this.solidToolState.shape(),
        heightRatio: this.solidToolState.heightRatioText(),
      };
    }
    return state;
  }

  async share(): Promise<void> {
    if (!this.isBrowser) return;
    const hash = buildShareHash(this.buildShareState());
    const url = `${location.origin}${location.pathname}${location.search}${hash}`;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) copied = this.copyViaFallbackInput(url);
    this.shareFallbackUrl.set(copied ? null : url);
    this.announceShare(
      copied
        ? 'Link copied to clipboard'
        : 'Could not copy the link. Copy it from the field below.',
    );
  }

  private copyViaFallbackInput(url: string): boolean {
    const input = document.createElement('input');
    input.value = url;
    input.readOnly = true;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(input);
    return ok;
  }

  private announceReadout(text: string): void {
    if (text === this.tangentAnnouncement()) return;
    if (this.tangentTimerId !== null) clearTimeout(this.tangentTimerId);
    this.tangentTimerId = setTimeout(() => {
      this.tangentTimerId = null;
      this.tangentAnnouncement.set(text);
    }, TANGENT_ANNOUNCE_DELAY_MS);
  }

  private announceShare(message: string): void {
    if (this.shareNoticeTimerId !== null) clearTimeout(this.shareNoticeTimerId);
    this.shareNotice.set(message);
    this.shareNoticeTimerId = setTimeout(() => this.shareNotice.set(''), 3000);
  }

  private restoreFromShareLink(): boolean {
    const fragment = this.pendingShareFragment;
    this.pendingShareFragment = null;
    if (!fragment) return false;
    const state = parseShareState(fragment);
    const applied = !!state && this.applyOrRollBack(state);
    if (!applied) this.announceShare('Ignored an invalid share link.');
    this.clearShareHash();
    return applied;
  }

  /** A crafted link or a stale save must never leave the app half-restored. */
  private applyOrRollBack(state: ShareState, keepViewport = false): boolean {
    const before = this.buildShareState();
    try {
      this.applyShareState(state, keepViewport);
      return true;
    } catch {
      this.applyShareState(before);
      return false;
    } finally {
      this.requestRender();
    }
  }

  private onHashChange(): void {
    this.pendingShareFragment = extractShareFragment(location.hash);
    if (!this.pendingShareFragment) return;
    this.saveNow();
    this.history.checkpoint();
    if (!this.restoreFromShareLink()) return;
    this.unsavedLinkKey = contentKey(this.buildShareState());
    this.announceShare('Opened a shared link. Undo brings back your previous work.');
  }

  private restoreAutosave(): boolean {
    let saved: string | null = null;
    try {
      saved = this.savedText = localStorage.getItem(AUTOSAVE_KEY);
    } catch {
      return false;
    }
    const state = saved ? parseShareState(saved) : null;
    return !!state && this.applyOrRollBack(state);
  }

  private scheduleAutosave(): void {
    if (!this.stateRestored) return;
    if (this.autosaveTimer !== null) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => this.saveNow(), AUTOSAVE_DELAY_MS);
  }

  private saveNow(): void {
    if (this.autosaveTimer !== null) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = null;
    if (!this.stateRestored) return;
    const state = this.buildShareState();
    if (this.unsavedLinkKey !== null) {
      if (contentKey(state) === this.unsavedLinkKey) return;
      this.unsavedLinkKey = null;
    }
    try {
      const key = contentKey(state);
      if (key === this.savedKey && localStorage.getItem(AUTOSAVE_KEY) !== this.savedText) return;
      const text = serializeShareState(state);
      localStorage.setItem(AUTOSAVE_KEY, text);
      this.savedText = text;
      this.savedKey = key;
    } catch {
      // Storage full or blocked (private mode): this session just is not saved.
    }
  }

  onDocumentKeyDown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || isTextTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) this.undo();
    else if ((key === 'z' && event.shiftKey) || key === 'y') this.redo();
    else return;
    event.preventDefault();
  }

  undo(): void {
    this.paramSliders.flush();
    this.history.observe(this.buildShareState());
    this.applyHistory(this.history.undo());
  }

  redo(): void {
    this.paramSliders.flush();
    this.applyHistory(this.history.redo());
  }

  private applyHistory(state: ShareState | null): void {
    if (!state) return;
    this.applyOrRollBack(state, true);
    this.history.adopt(this.buildShareState());
  }

  private resetTools(): void {
    this.activeIntegral.set(null);
    this.activeMultiArea.set(null);
    this.closeSolidTool();
    this.solidToolState.curveIndices.set([]);
    this.calculusState.open.set(false);
    this.showConicAssistant.set(false);
    this.limitTexts.set({});
    this.limitErrors.set({});
    this.fnIssues.set({});
  }

  private applyShareState(state: ShareState, keepViewport = false): void {
    this.paramSliders.flush();
    this.resetTools();
    this.angleUnit.set(state.angle ?? 'rad');
    this.functions.set(
      state.functions.map((f) => ({
        ...newRow(f.raw, f.color, 'explicit'),
        visible: f.visible,
        ...(f.slider ? { slider: { ...f.slider } } : {}),
        ...(f.mode ? { modeOverride: f.mode } : {}),
        ...Object.fromEntries(RANGE_KEYS.flatMap((k) => (f[k] ? [[k, f[k]]] : []))),
      })),
    );
    // All rows at once: a row may use a slider defined further down.
    this.paramSliders.resolveAll();
    // A hand-edited link can force a curve type its text cannot be read as: read it as typed.
    const unfit = this.functions().some((f) => f.modeOverride && !this.fitsMode(f, f.modeOverride));
    if (unfit) {
      this.functions.update((fns) =>
        fns.map((f) =>
          f.modeOverride && !this.fitsMode(f, f.modeOverride)
            ? { ...f, modeOverride: undefined }
            : f,
        ),
      );
      this.paramSliders.resolveAll();
    }
    this.functions.update((fns) =>
      fns.map((fn, i) => (state.functions[i]?.derivative ? { ...fn, showDerivative: true } : fn)),
    );
    this.interactionState.showTangent.set(!!state.tangent);
    this.interactionState.showNormal.set(!!state.tangent && !!state.normal);
    this.gridMode.set(state.grid ?? 'cartesian');
    this.tableOpenIndex.set(state.table ?? null);
    this.integralExtras.riemannRule.set(state.riemann?.rule ?? null);
    if (state.riemann) this.integralExtras.riemannNText.set(state.riemann.n);

    if (!keepViewport) {
      this.viewport.xMin = state.viewport.xMin;
      this.viewport.xMax = state.viewport.xMax;
      this.viewport.yMin = state.viewport.yMin;
      this.viewport.yMax = state.viewport.yMax;
      this.appliedInsetFrac = 0;
      if (this.aspectFitted) this.viewport.fitAspect(this.cssWidth, this.cssHeight);
      this.syncSheetInset();
    }

    const tool = state.tool;
    if (tool.active === 'integral' && tool.integral) {
      this.activeIntegral.set(tool.integral);
    } else if (tool.active === 'area' && tool.area) {
      this.activeMultiArea.set({
        functionIndices: tool.area.functionIndices,
        a: tool.area.a,
        b: tool.area.b,
        overlapMode: tool.area.overlapMode,
      });
    } else if (tool.active === 'solid' && tool.solid) {
      this.showSolidTool.set(true);
      this.solidToolState.setMethod(tool.solid.method);
      for (const idx of tool.solid.curveIndices) this.solidToolState.toggleCurve(idx);
      this.solidToolState.setA(tool.solid.a);
      this.solidToolState.setB(tool.solid.b);
      this.solidToolState.setAxisValue(tool.solid.axisValue);
      this.solidToolState.setShape(tool.solid.shape);
      this.solidToolState.setHeightRatio(tool.solid.heightRatio);
    }
    const calc = state.calculus;
    if (calc) {
      const c = this.calculusState;
      c.open.set(true);
      c.mode.set(calc.mode);
      c.select(calc.fnIndex);
      c.side.set(calc.side);
      c.odeMethod.set(calc.odeMethod);
      for (const key of CALCULUS_TEXT_KEYS) {
        const text = calc.texts[key];
        if (text !== undefined) c[key].set(text);
      }
    }
    this.sceneDirty = true;
  }

  /** Drops the `#s=...` fragment from the URL once it's been applied (or rejected), so a
   *  reload/back-navigation doesn't silently re-restore (or re-reject) stale shared state. */
  private clearShareHash(): void {
    if (!this.isBrowser || typeof history === 'undefined') return;
    history.replaceState(null, '', location.pathname + location.search);
  }

  /** Exports the 2D canvas as a PNG, or the 3D view's canvas when it's the one on screen. */
  exportPng(): void {
    if (!this.isBrowser) return;
    if (this.show3DSolid() && this.hasSolidResult()) {
      // 2400×1800 with MSAA can exhaust a phone's GPU memory and lose the context.
      const width = window.matchMedia?.('(pointer: coarse)').matches ? 1600 : 2400;
      const url = this.solid3dRef()?.snapshotPng(width, (width * 3) / 4);
      if (url) downloadUrl(url, 'solid.png');
      else this.announceShare('The 3D view is not ready to export.');
      return;
    }
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas) downloadCanvasAsPng(canvas, 'graph.png');
  }

  canUseWithTools(fn: MathExpression): boolean {
    if (!fn.visible) return false;
    if (fn.mode === 'explicit') return !!fn.ast;
    if (fn.mode === 'implicit') {
      return !!fn.ast && gatedConicBranches(fn.bodyAst ?? fn.ast, fn.ast) !== null;
    }
    if (fn.mode === 'parametric') return !!(fn.paramX && fn.paramY);
    return false;
  }

  /** Set in `ngOnDestroy` so an in-flight lazy load doesn't open the keyboard afterwards. */
  private destroyed = false;

  async toggleKeyboard(): Promise<void> {
    if (this.showKeyboard()) {
      hideMathKeyboard();
      this.showKeyboard.set(false);
      return;
    }
    if (!(await loadMathlive()) || this.destroyed) return;
    this.watchKeyboard();
    showMathKeyboard();
    this.showKeyboard.set(true);
  }

  /** Idempotent: mirrors the keyboard's visibility and height into signals, however it was opened. */
  private watchKeyboard(): void {
    if (!isMathliveReady()) return;
    this.keyboardUnsub ??= onMathKeyboardVisibility((visible) => this.showKeyboard.set(visible));
    this.keyboardGeoUnsub ??= onMathKeyboardGeometry((h) => {
      if (h === this.kbHeight()) return;
      this.kbHeight.set(h);
      if (h > 0) this.revealFocusedField();
    });
  }

  /** After the layout shrinks for the keyboard, keep the field being edited on screen. */
  private revealFocusedField(): void {
    requestAnimationFrame(() =>
      (document.activeElement as HTMLElement | null)
        ?.closest?.('app-math-input')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  /** Row drag is armed on press: a press inside a math field must select text, not drag the row. */
  onRowPointerDown(event: PointerEvent): void {
    const inField = (event.target as Element | null)?.closest?.('app-math-input') != null;
    this.rowDraggable.set(!inField);
  }

  /** Text shown in a limit field: what the user typed while it parses to `num` or is still
   *  incomplete (keeps `pi/2`, and `pi/` mid-typing, instead of echoing 1.5707…), else the number. */
  limitText(key: string, num: number): string {
    const typed = this.limitTexts()[key];
    if (typed === undefined)
      return Number.isFinite(num) || Number.isNaN(num) ? String(num) : num > 0 ? 'inf' : '-inf';
    const { value } = INTEGRAL_KEYS.has(key) ? parseLimitPoint(typed) : parseLimitText(typed);
    return value === null || value === num ? typed : String(num);
  }

  onMathIssues(index: number, issues: string[]): void {
    this.fnIssues.update((m) => ({ ...m, [index]: issues }));
  }

  onInputFocus(index: number): void {
    this.focusedInputIndex.set(index);
    this.watchKeyboard();
  }

  onInputBlur(): void {
    this.typingIndex.set(null);
    if (this.blurTimerId !== null) clearTimeout(this.blurTimerId);
    this.blurTimerId = setTimeout(() => this.focusedInputIndex.set(null), 100);
  }

  onDragStart(index: number, event: DragEvent): void {
    this.dragIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onDragOver(index: number, event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  onDrop(targetIndex: number, event: DragEvent): void {
    event.preventDefault();
    const sourceIndex = this.dragIndex();
    if (sourceIndex === null || sourceIndex === targetIndex) return;
    this.reorderFunction(sourceIndex, targetIndex);
    this.dragIndex.set(null);
  }

  onDragEnd(): void {
    this.dragIndex.set(null);
  }

  /** Moves the function row at `sourceIndex` to `targetIndex`, keeping the active
   *  integral/solid-tool selections pointed at the same underlying function.
   *  Shared by drag-and-drop and the keyboard-accessible move up/down controls. */
  private reorderFunction(sourceIndex: number, targetIndex: number): void {
    this.paramSliders.flush();
    this.history.checkpoint();
    this.functions.update((fns) => {
      const updated = [...fns];
      const [moved] = updated.splice(sourceIndex, 1);
      updated.splice(targetIndex, 0, moved);
      return updated;
    });
    // Order decides which duplicate slider definition wins.
    this.paramSliders.resolveAll();

    this.solidToolState.handleFunctionMoved(sourceIndex, targetIndex);
    this.calculusState.handleFunctionMoved(sourceIndex, targetIndex);
    this.derivHintIndex.set(null);

    this.remapRowRefs({ from: sourceIndex, to: targetIndex });

    this.requestRender();
  }

  /** Re-points the integral, multi-area and value-table selections at the same rows after
   *  `op`; a selection whose row was removed is dropped. */
  private remapRowRefs(op: RowOp): void {
    this.activeIntegral.update((intg) => {
      const n = intg && remapIndex(intg.fnIndex, op);
      return intg && n !== null ? { ...intg, fnIndex: n } : null;
    });
    this.activeMultiArea.update((cfg) => {
      if (!cfg) return null;
      const functionIndices = cfg.functionIndices.flatMap((i) => {
        const n = remapIndex(i, op);
        return n === null ? [] : [n];
      });
      return functionIndices.length < Math.min(2, cfg.functionIndices.length)
        ? null
        : { ...cfg, functionIndices };
    });
    this.tableOpenIndex.update((i) => (i === null ? null : remapIndex(i, op)));
    this.fnIssues.update((issues) => {
      const out: Record<number, string[]> = {};
      for (const [i, list] of Object.entries(issues)) {
        const n = remapIndex(Number(i), op);
        if (n !== null) out[n] = list;
      }
      return out;
    });
  }

  /** Label used in the aria-live announcement and aria-labels for the move up/down controls. */
  functionLabel(index: number): string {
    const fn = this.functions()[index];
    return fn?.raw?.trim() ? `function ${index + 1}, ${fn.raw}` : `function ${index + 1}`;
  }

  canMoveFunctionUp(index: number): boolean {
    return index > 0;
  }

  canMoveFunctionDown(index: number): boolean {
    return index < this.functions().length - 1;
  }

  moveFunctionUp(index: number): void {
    if (!this.canMoveFunctionUp(index)) return;
    const label = this.functionLabel(index);
    this.reorderFunction(index, index - 1);
    this.moveAnnouncement.set(`Moved ${label} up to position ${index}`);
  }

  moveFunctionDown(index: number): void {
    if (!this.canMoveFunctionDown(index)) return;
    const label = this.functionLabel(index);
    this.reorderFunction(index, index + 1);
    this.moveAnnouncement.set(`Moved ${label} down to position ${index + 2}`);
  }

  /** Alt+ArrowUp / Alt+ArrowDown on a function's expression input reorders that row,
   *  reusing the same move logic as the drag handles and the move up/down buttons. */
  onFnInputKeyDown(index: number, event: KeyboardEvent): void {
    if (!event.altKey) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveFunctionUp(index);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveFunctionDown(index);
    }
  }

  onHelpClose(): void {
    this.showHelp.set(false);
    this.helpBtn()?.nativeElement?.focus();
  }

  addConicToGraph(expression: string): void {
    if (this.curvesFull()) return;
    const idx = this.functions().length;
    this.functions.update((fns) => [
      ...fns,
      {
        raw: expression,
        ast: null,
        color: FUNCTION_COLORS[idx % FUNCTION_COLORS.length],
        visible: true,
        mode: 'implicit',
        error: null,
      },
    ]);
    this.updateExpression(idx, expression);
    this.showConicAssistant.set(false);
  }

  private parseLimit(value: string, key: string): number | null {
    this.limitTexts.update((t) => ({ ...t, [key]: value }));
    const { value: v, invalid } = (INTEGRAL_KEYS.has(key) ? parseLimitPoint : parseLimitText)(
      value,
    );
    this.limitErrors.update((e) => ({ ...e, [key]: invalid }));
    return v;
  }

  private evalRange(raw: string | undefined, defaultVal: number): number {
    return parseLimitText(raw ?? '').value ?? defaultVal;
  }

  private parseAll(): void {
    this.functions.update((fns) =>
      fns.map((fn) => {
        if (!fn.raw || fn.ast || fn.error || fn.mode === 'slider') return fn;
        try {
          return { ...fn, ast: parse(fn.raw) };
        } catch {
          return fn;
        }
      }),
    );
  }

  /** Visible explicit / x=g(y) curves, as compiled evaluator closures (built once per
   *  (ast, angle unit) and reused — see `compileExpression`), for the trace search. */
  private buildTraceCurves(): TraceCurve[] {
    const au = this.angleUnit();
    const k = this.angleScale();
    const curves: TraceCurve[] = [];
    this.functions().forEach((fn, index) => {
      if (!fn.visible || !fn.ast) return;
      if (fn.mode === 'explicit') {
        const compiled = compileExpression(fn.ast, au);
        curves.push({
          index,
          color: fn.color,
          mode: 'explicit',
          fn: (x: number) => compiled(x, 0),
        });
      } else if (fn.mode === 'explicit-y') {
        const compiled = compileExpression(fn.ast, au);
        curves.push({
          index,
          color: fn.color,
          mode: 'explicit-y',
          fn: (y: number) => compiled(0, y),
        });
      } else if (fn.mode === 'polar') {
        const compiled = compileExpression(fn.ast, au);
        curves.push({
          index,
          color: fn.color,
          mode: 'parametric',
          xy: (t: number) => {
            const r = compiled(t, 0);
            return [r * Math.cos(t * k), r * Math.sin(t * k)];
          },
          tMin: this.evalRange(fn.thetaMin, 0),
          tMax: this.evalRange(fn.thetaMax, this.fullTurn()),
        });
      }
    });
    // Parametric rows keep their components in paramX / paramY (ast is null).
    this.functions().forEach((fn, index) => {
      if (!fn.visible || fn.mode !== 'parametric' || !fn.paramX || !fn.paramY) return;
      const cx = compileExpression(fn.paramX, au);
      const cy = compileExpression(fn.paramY, au);
      curves.push({
        index,
        color: fn.color,
        mode: 'parametric',
        xy: (t: number) => [cx(t, 0), cy(t, 0)],
        tMin: this.evalRange(fn.tMin, 0),
        tMax: this.evalRange(fn.tMax, this.fullTurn()),
      });
    });
    return curves;
  }

  /** Visible explicit curves, labeled by function slot, for the points-of-interest engine. */
  private buildNamedCurves(): NamedCurve[] {
    const au = this.angleUnit();
    const curves: NamedCurve[] = [];
    this.functions().forEach((fn, index) => {
      if (!fn.visible || !fn.ast || fn.mode !== 'explicit') return;
      const compiled = compileExpression(fn.ast, au);
      curves.push({
        label: `f${index + 1}`,
        fn: (x: number) => compiled(x, 0),
        domain: fn.domain,
      });
    });
    return curves;
  }

  private poiComputeKey(): string {
    const v = this.viewport;
    const fnsKey = this.functions()
      .map((f) => `${f.mode}:${f.visible}:${f.ast ? '1' : '0'}:${f.raw}`)
      .join('|');
    const span = v.xMax - v.xMin;
    // Relative to the span: fixed decimals miss a deep zoom and churn on a far-out pan.
    const view = `${Math.round(v.xMin / (span * 1e-4))},${span.toPrecision(4)}`;
    return `${view}|${this.angleUnit()}|${fnsKey}`;
  }

  /** Recomputes points of interest at once on the first change after an idle spell (a fresh
   *  load or edit shows them without delay), then once more POI_RECOMPUTE_DELAY_MS after the
   *  last change of a burst, so panning, zooming or a slider drag doesn't re-run
   *  root/extrema/intersection search every frame. Skipped entirely while a gesture is active
   *  — not just debounced — so the key string itself isn't rebuilt every drag frame; the
   *  trailing recompute runs once the gesture ends (mouseup/touchend/wheel-idle already
   *  trigger a render). Waits for the view: an earlier run would spend the leading edge on
   *  the pre-restore functions and push the real first result behind the debounce. */
  private schedulePoiRecompute(): void {
    if (this.gestureActive || !this.viewInitialized) return;
    if (this.poiComputeKey() === this.poiKey) return;
    if (this.poiTimer === null) this.runPoiRecompute();
    else clearTimeout(this.poiTimer);
    this.poiTimer = setTimeout(() => {
      this.poiTimer = null;
      if (this.poiComputeKey() !== this.poiKey) this.runPoiRecompute();
    }, POI_RECOMPUTE_DELAY_MS);
  }

  private runPoiRecompute(): void {
    this.poiKey = this.poiComputeKey();
    this.recomputePointsOfInterest();
    this.requestRender();
  }

  private recomputePointsOfInterest(): void {
    const curves = this.buildNamedCurves();
    const points =
      curves.length > 0
        ? computePointsOfInterest(curves, this.viewport.xMin, this.viewport.xMax)
        : [];
    this.interactionState.setPoints(points);
  }

  /** Parsed once per edit (keyed by the MathExpression object itself, which
   *  `updateExpression` only replaces for the row actually being edited) instead of
   *  re-splitting/re-parsing `"(lhs)-(rhs)"` from the raw text on every render frame. */
  private implicitDiffAstCache = new WeakMap<MathExpression, ExpressionNode>();

  /** `detectConic` is viewport-independent (only depends on the AST), so it's cached
   *  per-AST here instead of re-run on every render frame for every implicit function. */
  private conicInfoCache = new WeakMap<ExpressionNode, ConicInfo | null>();

  private getConicInfo(ast: ExpressionNode): ConicInfo | null {
    if (this.conicInfoCache.has(ast)) return this.conicInfoCache.get(ast) ?? null;
    const info = detectConic(ast);
    this.conicInfoCache.set(ast, info);
    return info;
  }

  private getImplicitDiffAst(fn: MathExpression): ExpressionNode | null {
    const cached = this.implicitDiffAstCache.get(fn);
    if (cached) return cached;
    // Built from `fn.ast` (slider values already substituted), not by re-parsing `fn.raw`.
    const eq = fn.ast;
    if (eq?.type !== 'BinaryOp' || eq.operator !== '=') return null;
    const diff: ExpressionNode = {
      type: 'BinaryOp',
      operator: '-',
      left: eq.left,
      right: eq.right,
    };
    this.implicitDiffAstCache.set(fn, diff);
    return diff;
  }

  private render(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Backing store is sized in device pixels (capped at 2x) for crisp rendering on
    // high-DPI screens; every draw call below still works in CSS px (`w`/`h`), matching
    // mouse/touch coordinates — ctx.setTransform bridges the two.
    const targetWidth = Math.max(1, Math.round(this.cssWidth * this.dpr));
    const targetHeight = Math.max(1, Math.round(this.cssHeight * this.dpr));
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }
    const scene = (this.sceneCanvas ??= document.createElement('canvas'));
    if (scene.width !== targetWidth || scene.height !== targetHeight) {
      scene.width = targetWidth;
      scene.height = targetHeight;
      this.sceneDirty = true;
    }
    const sceneCtx = scene.getContext('2d');
    if (!sceneCtx) return;

    const palette = this.canvasTheme.palette();
    setCanvasPalette(palette);
    if (this.sceneDirty) {
      this.sceneDirty = false;
      sceneCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.drawScene(sceneCtx);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(scene, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawPointerOverlay(ctx);
  }

  private drawScene(ctx: CanvasRenderingContext2D): void {
    const w = this.cssWidth;
    const h = this.cssHeight;
    const au = this.angleUnit();
    const coarse = this.gestureActive;
    const palette = this.canvasTheme.palette();
    const ink = palette.curve;
    const k = this.angleScale();

    if (this.gridMode() === 'cartesian') {
      drawGrid(ctx, this.viewport, w, h);
    } else if (this.gridMode() === 'polar') {
      drawPolarGrid(ctx, this.viewport, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = palette.background;
      ctx.fillRect(0, 0, w, h);
    }

    for (const fn of this.functions()) {
      if (!fn.visible || !fn.raw) continue;
      if (fn.mode === 'implicit') {
        if (fn.inequalityOp && fn.ast) {
          const compiled = compileExpression(fn.ast, au);
          const isExplicit = /^\s*y\s*(>=|<=|>|<)/i.test(fn.raw) && !dependsOn(fn.ast, 'y');
          if (isExplicit) {
            const evalFn = (x: number) => compiled(x, 0);
            drawInequality(
              ctx,
              this.viewport,
              evalFn,
              fn.inequalityOp,
              ink(fn.color),
              w,
              h,
              fn.ast,
              au,
            );
          } else {
            drawImplicitInequality(
              ctx,
              this.viewport,
              compiled,
              fn.inequalityOp,
              ink(fn.color),
              w,
              h,
              coarse,
            );
          }
        } else {
          if (!maskNested(fn.raw).includes('=')) continue;
          // A recognized conic (circle/ellipse/parabola/hyperbola) is drawn
          // parametrically — ~300 points — instead of the marching-squares grid;
          // `fn.ast` is already the raw `lhs = rhs` equation detectConic expects.
          // A gated conic falls through to marching squares, which honours the gate.
          const gated = fn.bodyAst && fn.bodyAst !== fn.ast;
          const conic = fn.ast && !gated ? this.getConicInfo(fn.ast) : null;
          if (conic && drawConicCurve(ctx, this.viewport, conic, ink(fn.color), w, h)) {
            continue;
          }
          const diffAst = this.getImplicitDiffAst(fn);
          if (!diffAst) continue;
          const compiled = compileExpression(diffAst, au);
          drawImplicitCurve(ctx, this.viewport, compiled, ink(fn.color), w, h, coarse);
        }
      } else if (fn.mode === 'parametric') {
        if (!fn.paramX || !fn.paramY) continue;
        const compiledX = compileExpression(fn.paramX, au);
        const compiledY = compileExpression(fn.paramY, au);
        const evalX = (tVal: number) => compiledX(tVal, 0);
        const evalY = (tVal: number) => compiledY(tVal, 0);
        const tMin = this.evalRange(fn.tMin, 0);
        const tMax = this.evalRange(fn.tMax, this.fullTurn());
        drawParametric(ctx, this.viewport, evalX, evalY, tMin, tMax, ink(fn.color), w, h, k);
      } else if (fn.mode === 'polar') {
        if (!fn.ast) continue;
        const compiled = compileExpression(fn.ast, au);
        const evalR = (theta: number) => compiled(theta / k, 0);
        const thetaMin = this.evalRange(fn.thetaMin, 0) * k;
        const thetaMax = this.evalRange(fn.thetaMax, this.fullTurn()) * k;
        drawPolar(ctx, this.viewport, evalR, thetaMin, thetaMax, ink(fn.color), w, h);
        if (fn.polarSquared) {
          const neg = (theta: number) => -evalR(theta);
          drawPolar(ctx, this.viewport, neg, thetaMin, thetaMax, ink(fn.color), w, h);
        }
      } else if (fn.mode === 'explicit-y') {
        if (!fn.ast) continue;
        const compiled = compileExpression(fn.ast, au);
        const evalG = (y: number) => compiled(0, y);
        drawExplicitY(ctx, this.viewport, evalG, ink(fn.color), w, h);
      } else {
        if (!fn.ast) continue;
        const compiled = compileExpression(fn.ast, au);
        const evalFn = (x: number) => compiled(x, 0);
        drawFunction(ctx, this.viewport, evalFn, ink(fn.color), w, h, fn.ast, au);
        const asymptotes = detectAsymptotes(
          evalFn,
          this.viewport.xMin,
          this.viewport.xMax,
          fn.ast,
          au,
          fn.domain,
        );
        for (const a of asymptotes) {
          drawAsymptote(ctx, this.viewport, a, w, h);
        }
      }
    }

    const derivatives = this.derivatives();
    this.functions().forEach((fn, i) => {
      const d = derivatives[i]?.ast;
      if (!fn.visible || !fn.showDerivative || !d) return;
      const compiled = compileExpression(d, au);
      const base = fn.ast ? compileExpression(fn.ast, au) : null;
      // f' is only drawn where f itself is defined (e.g. ln(x) has no derivative curve for x < 0)
      const evalD = (x: number) => (base && Number.isNaN(base(x, 0)) ? NaN : compiled(x, 0));
      ctx.save();
      ctx.setLineDash([6, 4]);
      drawFunction(ctx, this.viewport, evalD, ink(fn.color), w, h, d, au);
      ctx.restore();
    });

    const intg = this.activeIntegral();
    if (intg) {
      const expr = this.functions()[intg.fnIndex];
      if (expr?.ast && expr.visible && expr.mode === 'polar') {
        const r = this.polarRadius(expr as MathExpression & { ast: ExpressionNode }, au);
        const sector = (theta: number) => r(theta / k);
        drawPolarSector(ctx, this.viewport, sector, intg.a * k, intg.b * k, ink(expr.color), w, h);
      } else if (expr?.ast && expr.visible && expr.mode === 'explicit') {
        const compiled = compileExpression(expr.ast, au);
        const fn = (x: number) => compiled(x, 0);
        drawIntegralArea(ctx, this.viewport, fn, intg.a, intg.b, ink(expr.color), w, h);
        const riemann = this.integralExtras.riemann();
        if (riemann?.panels.length) {
          drawRiemannPanels(ctx, this.viewport, riemann.panels, riemann.rule, w, h);
        }
      }
    }

    // Geometry (evaluator closures / intersections / regions) is memoized in
    // `multiAreaGeometry` — viewport-independent, so it isn't recomputed here on
    // every pan/zoom frame; this just maps it to the current screen coordinates.
    // Also fixes a bug where an implicit conic's evalFn always went through
    // `evalExpression` on the raw `lhs = rhs` AST (an unsupported operator, so it
    // threw) instead of branching through `solveConicForY` like `buildAreaEvalFn` does.
    const geom = this.multiAreaGeometry();
    if (geom?.mode === 'multi') {
      const { fns, evalFns, intersections, regions } = geom;
      for (const region of regions) {
        const topFn = evalFns[region.topFunctionIndex];
        const bottomFn = evalFns[region.bottomFunctionIndex];
        const topColor = ink(fns[region.topFunctionIndex].color);
        drawAreaBetween(ctx, this.viewport, topFn, bottomFn, region.a, region.b, topColor, w, h);
      }

      for (const pt of intersections) {
        const [sx, sy] = this.viewport.worldToScreen(pt.x, pt.y, w, h);
        ctx.fillStyle = palette.intersection;
        ctx.beginPath();
        ctx.arc(sx, sy, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.intersectionGuide;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (geom?.mode === 'single') {
      drawIntegralArea(ctx, this.viewport, geom.fn, geom.a, geom.b, ink(geom.expr.color), w, h);
    }
    const centroid = this.centroid();
    if (centroid) drawCentroid(ctx, this.viewport, centroid.x, centroid.y, w, h);

    if (this.showSolidTool()) {
      const spec = this.solidToolState.resultSpec();
      const result = this.solidToolState.result();
      if (spec && result) {
        drawSolidRegion(
          ctx,
          this.viewport,
          palette.theme === 'dark'
            ? spec
            : { ...spec, curves: spec.curves.map((c) => ({ ...c, color: ink(c.color) })) },
          result.pieces,
          this.solidToolState.sweepT(),
          w,
          h,
        );
      }
    }

    const limit = this.calculusState.limit();
    if (limit) {
      drawLimitMarker(
        ctx,
        this.viewport,
        { x0: limit.x0, value: limit.result.value, text: limit.text, color: ink(limit.color) },
        w,
        h,
      );
    }
    const newtonRun = this.calculusState.newton();
    if (newtonRun) drawNewtonSteps(ctx, this.viewport, newtonRun.rows, ink(newtonRun.color), w, h);
    const taylorRun = this.calculusState.taylor();
    if (taylorRun) {
      drawTaylorPolynomial(ctx, this.viewport, { ...taylorRun, color: ink(taylorRun.color) }, w, h);
    }
    const odeRun = this.calculusState.ode();
    if (odeRun) drawSlopeField(ctx, this.viewport, odeRun, w, h);
    const seriesRun = this.calculusState.series();
    if (seriesRun) drawSequence(ctx, this.viewport, seriesRun, w, h);

    if (this.interactionState.showPointsOfInterest()) {
      this.schedulePoiRecompute();
      const activeIndex = this.interactionState.activeIndex();
      const pinned = this.interactionState.pinnedPoints();
      this.interactionState.pointsOfInterest().forEach((p, i) => {
        const [sx, sy] = this.viewport.worldToScreen(p.x, p.y, w, h);
        const isActive = i === activeIndex;
        const pin = pinned.find((pt) => Math.abs(pt.x - p.x) < 1e-9 && Math.abs(pt.y - p.y) < 1e-9);
        const label =
          isActive || pin ? `(${formatFixed(p.x)}, ${formatFixed(p.y)}) · ${p.label}` : null;
        drawPointOfInterest(ctx, sx, sy, p.x, p.y, label, isActive || !!pin, w, h);
      });
    }
  }

  private drawPointerOverlay(ctx: CanvasRenderingContext2D): void {
    const w = this.cssWidth;
    const h = this.cssHeight;
    const au = this.angleUnit();
    const palette = this.canvasTheme.palette();
    const ink = palette.curve;
    const mouse = this.mousePos();
    if (mouse && !this.isDragging()) {
      const traceCurves = this.buildTraceCurves();
      const trace = findNearestCurvePoint(
        traceCurves,
        mouse.x,
        mouse.y,
        this.viewport,
        w,
        h,
        TRACE_SNAP_PX,
      );
      const traceFn = trace ? this.functions()[trace.curveIndex] : undefined;
      const tangent =
        trace && traceFn && this.interactionState.showTangent()
          ? tangentAt(
              traceFn,
              traceFn.mode === 'explicit' || traceFn.mode === 'explicit-y'
                ? trace.worldX
                : trace.param,
              traceFn.mode === 'explicit-y' ? trace.worldY : undefined,
              au,
              this.interactionState.showNormal(),
            )
          : null;
      if (trace && tangent) {
        drawTangentOverlay(
          ctx,
          this.viewport,
          tangent,
          [trace.screenX, trace.screenY],
          ink(trace.color),
          this.interactionState.showNormal(),
          w,
          h,
        );
        this.announceReadout(tangent.summary);
      } else if (trace) {
        drawTracePoint(
          ctx,
          trace.screenX,
          trace.screenY,
          trace.worldX,
          trace.worldY,
          ink(trace.color),
          w,
          h,
        );
      } else {
        const intgFn = this.activeIntegral();
        let activeFn: ((x: number) => number) | null = null;
        if (intgFn) {
          const expr = this.functions()[intgFn.fnIndex];
          if (expr?.ast && expr.visible && expr.mode === 'explicit') {
            const compiled = compileExpression(expr.ast, au);
            activeFn = (x: number) => compiled(x, 0);
          }
        }
        drawCrosshair(ctx, this.viewport, mouse.x, mouse.y, activeFn, palette.muted, w, h);
      }
    }
  }
}
