import type { CurveMode, OverlapMode } from '../models/calculator.models';
import { FUNCTION_COLORS } from '../utils/color';
import { MAX_CURVE_ROWS, MAX_SLIDER_ROWS } from '../models/calculator.models';
import { sliderName } from '../engine/mode-detector';
import type { CrossSectionShape, SolidMethod } from '../engine/solids/solid.types';
import type { RiemannRule } from '../engine/riemann';
import type { CalculusMode, LimitSide } from './calculus-tool.state';
import type { OdeSolver } from './calculus-f8-view';

/** Current on-the-wire share format. v2 adds the f′ and tangent toggles; v3 the view settings
 *  (angle unit, grid, theme, normal, value table, curve type), Riemann and calculus state.
 *  Older links (same shape without them) still load. Any other version is ignored. */
export const SHARE_STATE_VERSION = 3;
const READABLE_VERSIONS: readonly unknown[] = [1, 2, 3];

/** Curve types a row can be forced to (the row's type button). */
export type ShareCurveMode = Exclude<CurveMode, 'slider'>;
const CURVE_MODES: readonly string[] = [
  'explicit',
  'explicit-y',
  'parametric',
  'polar',
  'implicit',
];

interface ShareFunction {
  raw: string;
  color: string;
  visible: boolean;
  /** v2: plot f′ too (only written when true). */
  derivative?: boolean;
  /** Slider rows (`a = 2`): the range. Optional, so v2 keeps loading either way (no bump). */
  slider?: { min: number; max: number; step: number };
  /** v3: curve type chosen with the row's type button (only written when forced). */
  mode?: ShareCurveMode;
  /** Parameter range fields as typed (only written when set); optional, so no version bump. */
  tMin?: string;
  tMax?: string;
  thetaMin?: string;
  thetaMax?: string;
}

export const RANGE_KEYS = ['tMin', 'tMax', 'thetaMin', 'thetaMax'] as const;

interface ShareViewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

interface ShareIntegralTool {
  fnIndex: number;
  a: number;
  b: number;
}

interface ShareAreaTool {
  functionIndices: number[];
  a: number;
  b: number;
  overlapMode: OverlapMode;
}

interface ShareSolidTool {
  method: SolidMethod;
  curveIndices: number[];
  a: string;
  b: string;
  axisValue: string;
  shape: CrossSectionShape;
  heightRatio: string;
}

interface ShareTool {
  active: 'integral' | 'solid' | 'area' | null;
  integral?: ShareIntegralTool;
  area?: ShareAreaTool;
  solid?: ShareSolidTool;
}

/** Calculus panel text fields, restored verbatim (each is a signal of CalculusToolState). */
export const CALCULUS_TEXT_KEYS = [
  'limitX0Text',
  'newtonX0Text',
  'stepsText',
  'taylorCenterText',
  'taylorOrderText',
  'odeSlopeText',
  'odeX0Text',
  'odeY0Text',
  'odeStepText',
  'odeXEndText',
  'seriesTermText',
  'seriesStartText',
] as const;
export type CalculusTextKey = (typeof CALCULUS_TEXT_KEYS)[number];

export interface ShareCalculus {
  mode: CalculusMode;
  fnIndex: number;
  side: LimitSide;
  odeMethod: OdeSolver;
  texts: Partial<Record<CalculusTextKey, string>>;
}

export interface ShareState {
  v: number;
  functions: ShareFunction[];
  viewport: ShareViewport;
  tool: ShareTool;
  /** v2: tangent at the trace point (only written when true). */
  tangent?: boolean;
  /** v3 fields below are only written when they differ from the default. */
  normal?: boolean;
  angle?: 'deg';
  grid?: 'polar' | 'none';
  theme?: 'light';
  /** Row whose table of values is open. */
  table?: number;
  riemann?: { rule: RiemannRule; n: string };
  /** Present when the calculus panel is open. */
  calculus?: ShareCalculus;
}

function toBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Serializes app state to a base64url string suitable for `location.hash` (without the
 *  leading `#s=`). Never throws. */
export function serializeShareState(state: ShareState): string {
  const integral = state.tool.integral;
  // JSON turns ±Infinity into null: write non-finite integral bounds as 'inf' / '-inf'.
  const out = integral
    ? {
        ...state,
        tool: {
          ...state.tool,
          integral: { ...integral, a: encodeBound(integral.a), b: encodeBound(integral.b) },
        },
      }
    : state;
  return toBase64Url(JSON.stringify(out));
}

function encodeBound(v: number): number | string {
  return Number.isFinite(v) ? v : v > 0 ? 'inf' : '-inf';
}

/** Integral bound: a bounded number, or the strings 'inf' / '-inf'. */
function decodeIntegralBound(v: unknown): number | null {
  if (v === 'inf') return Infinity;
  if (v === '-inf') return -Infinity;
  return isBoundNumber(v) ? v : null;
}

/** Rows in a link: curves and sliders are capped separately (see parseShareState). */
const MAX_FUNCTIONS = MAX_CURVE_ROWS + MAX_SLIDER_ROWS;
/** Longest row text, in the app and in links (the parser caps each parsed piece at the same). */
export const MAX_RAW_LENGTH = 500;
/** Looser than what Viewport.zoom/pan can reach, so a saved view never fails the check. */
const MAX_VIEWPORT_ABS = 1e16;
const MIN_RELATIVE_WIDTH = Number.EPSILON * 100;
const DEFAULT_VIEWPORT: ShareViewport = { xMin: -10, xMax: 10, yMin: -7, yMax: 7 };
const MAX_TOOL_BOUND = 1e6;
const MAX_BOUND_TEXT_LENGTH = 100;
const MAX_CURVES = MAX_FUNCTIONS;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const METHODS: readonly string[] = ['disk-washer', 'shell', 'cross-section'];
const SHAPES: readonly string[] = [
  'square',
  'rectangle',
  'equilateral-triangle',
  'right-isosceles-leg',
  'right-isosceles-hypotenuse',
  'semicircle',
];
const OVERLAP_MODES: readonly string[] = ['pairwise', 'all'];
const RIEMANN_RULES: readonly string[] = ['left', 'right', 'mid', 'trap', 'simpson'];
const CALCULUS_MODES: readonly string[] = ['limit', 'newton', 'taylor', 'ode', 'series'];
const LIMIT_SIDES: readonly string[] = ['both', '-', '+'];
const ODE_SOLVERS: readonly string[] = ['rk45', 'euler', 'rk4'];

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Returns a sanitized function row, or null when the shape is wrong or `raw` is too long.
 *  An invalid `color` is replaced by the palette color for its slot. */
function sanitizeFunction(f: unknown, index: number): ShareFunction | null {
  if (!isRecord(f)) return null;
  const { raw, color, visible, derivative, slider, mode } = f;
  if (typeof raw !== 'string' || raw.length > MAX_RAW_LENGTH) return null;
  if (typeof visible !== 'boolean') return null;
  const safeColor =
    typeof color === 'string' && COLOR_RE.test(color)
      ? color
      : FUNCTION_COLORS[index % FUNCTION_COLORS.length];
  const out: ShareFunction = { raw, color: safeColor, visible };
  if (derivative === true) out.derivative = true;
  const bounds = sanitizeSlider(slider);
  if (bounds) out.slider = bounds;
  if (typeof mode === 'string' && CURVE_MODES.includes(mode)) out.mode = mode as ShareCurveMode;
  for (const key of RANGE_KEYS) {
    const v = f[key];
    if (isBoundText(v) && v.trim()) out[key] = v;
  }
  return out;
}

/** Slider range, or null (dropped, link kept) unless finite, bounded, min < max, 0 < step ≤ span. */
function sanitizeSlider(v: unknown): ShareFunction['slider'] | null {
  if (!isRecord(v)) return null;
  const { min, max, step } = v;
  if (![min, max, step].every((n) => isFiniteNumber(n) && Math.abs(n) <= MAX_TOOL_BOUND)) {
    return null;
  }
  const [lo, hi, st] = [min, max, step] as number[];
  return lo < hi && st > 0 && st <= hi - lo ? { min: lo, max: hi, step: st } : null;
}

function isValidViewport(v: unknown): v is ShareViewport {
  if (!isRecord(v)) return false;
  const { xMin, xMax, yMin, yMax } = v;
  if (!isFiniteNumber(xMin) || !isFiniteNumber(xMax)) return false;
  if (!isFiniteNumber(yMin) || !isFiniteNumber(yMax)) return false;
  const validAxis = (lo: number, hi: number): boolean => {
    if (lo >= hi) return false;
    if (Math.abs(lo) > MAX_VIEWPORT_ABS || Math.abs(hi) > MAX_VIEWPORT_ABS) return false;
    const magnitude = Math.max(Math.abs(lo), Math.abs(hi));
    return hi - lo >= magnitude * MIN_RELATIVE_WIDTH;
  };
  return validAxis(xMin, xMax) && validAxis(yMin, yMax);
}

function isBoundNumber(v: unknown): v is number {
  return isFiniteNumber(v) && Math.abs(v) <= MAX_TOOL_BOUND;
}

function isBoundText(v: unknown): v is string {
  return typeof v === 'string' && v.length <= MAX_BOUND_TEXT_LENGTH;
}

function isIndexArray(v: unknown, min: number, max: number): v is number[] {
  if (!Array.isArray(v) || v.length < min || v.length > max) return false;
  const seen = new Set<number>();
  for (const i of v) {
    if (!Number.isInteger(i) || i < 0 || i >= MAX_CURVES || seen.has(i)) return false;
    seen.add(i);
  }
  return true;
}

function sanitizeIntegral(t: unknown): ShareIntegralTool | null {
  if (!isRecord(t)) return null;
  const { fnIndex, a, b } = t;
  if (!Number.isInteger(fnIndex) || (fnIndex as number) < 0 || (fnIndex as number) >= MAX_CURVES) {
    return null;
  }
  const lo = decodeIntegralBound(a);
  const hi = decodeIntegralBound(b);
  if (lo === null || hi === null) return null;
  return { fnIndex: fnIndex as number, a: lo, b: hi };
}

function sanitizeArea(t: unknown): ShareAreaTool | null {
  if (!isRecord(t)) return null;
  const { functionIndices, a, b, overlapMode } = t;
  if (!isIndexArray(functionIndices, 1, MAX_CURVES)) return null;
  if (!isBoundNumber(a) || !isBoundNumber(b)) return null;
  if (typeof overlapMode !== 'string' || !OVERLAP_MODES.includes(overlapMode)) return null;
  return { functionIndices, a, b, overlapMode: overlapMode as OverlapMode };
}

function sanitizeSolid(t: unknown): ShareSolidTool | null {
  if (!isRecord(t)) return null;
  const { method, curveIndices, a, b, axisValue, shape, heightRatio } = t;
  if (typeof method !== 'string' || !METHODS.includes(method)) return null;
  if (typeof shape !== 'string' || !SHAPES.includes(shape)) return null;
  if (!isIndexArray(curveIndices, 0, MAX_CURVES)) return null;
  if (!isBoundText(a) || !isBoundText(b) || !isBoundText(axisValue) || !isBoundText(heightRatio)) {
    return null;
  }
  return {
    method: method as SolidMethod,
    curveIndices,
    a,
    b,
    axisValue,
    shape: shape as CrossSectionShape,
    heightRatio,
  };
}

/** Returns a tool whose body is validated; an invalid body is dropped (active -> null)
 *  rather than failing the whole link. Null only when the envelope itself is malformed. */
function sanitizeTool(t: unknown): ShareTool | null {
  if (!isRecord(t)) return null;
  const active = t['active'];
  if (active !== null && active !== 'integral' && active !== 'solid' && active !== 'area') {
    return null;
  }
  const tool: ShareTool = { active };
  if (active === 'integral') {
    const integral = sanitizeIntegral(t['integral']);
    if (integral) tool.integral = integral;
    else tool.active = null;
  } else if (active === 'area') {
    const area = sanitizeArea(t['area']);
    if (area) tool.area = area;
    else tool.active = null;
  } else if (active === 'solid') {
    const solid = sanitizeSolid(t['solid']);
    if (solid) tool.solid = solid;
    else tool.active = null;
  }
  return tool;
}

function isRowIndex(v: unknown, rows: number): v is number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) < rows;
}

function sanitizeRiemann(v: unknown): ShareState['riemann'] | null {
  if (!isRecord(v)) return null;
  const { rule, n } = v;
  if (typeof rule !== 'string' || !RIEMANN_RULES.includes(rule) || !isBoundText(n)) return null;
  return { rule: rule as RiemannRule, n };
}

function sanitizeCalculus(v: unknown, rows: number): ShareCalculus | null {
  if (!isRecord(v)) return null;
  const { mode, fnIndex, side, odeMethod, texts } = v;
  if (typeof mode !== 'string' || !CALCULUS_MODES.includes(mode)) return null;
  if (typeof side !== 'string' || !LIMIT_SIDES.includes(side)) return null;
  if (typeof odeMethod !== 'string' || !ODE_SOLVERS.includes(odeMethod)) return null;
  if (!isRowIndex(fnIndex, Math.max(rows, 1)) || !isRecord(texts)) return null;
  const out: ShareCalculus['texts'] = {};
  for (const key of CALCULUS_TEXT_KEYS) {
    const t = texts[key];
    if (typeof t === 'string' && t.length <= MAX_RAW_LENGTH) out[key] = t;
  }
  return {
    mode: mode as CalculusMode,
    fnIndex,
    side: side as LimitSide,
    odeMethod: odeMethod as OdeSolver,
    texts: out,
  };
}

/** v3 view settings; an invalid one is dropped, never the link. */
function sanitizeSettings(parsed: Record<string, unknown>, state: ShareState): void {
  const rows = state.functions.length;
  if (parsed['normal'] === true) state.normal = true;
  if (parsed['angle'] === 'deg') state.angle = 'deg';
  if (parsed['grid'] === 'polar' || parsed['grid'] === 'none') state.grid = parsed['grid'];
  if (parsed['theme'] === 'light') state.theme = 'light';
  if (isRowIndex(parsed['table'], rows)) state.table = parsed['table'];
  const riemann = sanitizeRiemann(parsed['riemann']);
  if (riemann) state.riemann = riemann;
  const calculus = sanitizeCalculus(parsed['calculus'], rows);
  if (calculus) state.calculus = calculus;
}

/** Strictly validates and sanitizes the decoded object and its version. Returns a freshly
 *  built state (unknown fields dropped), or null on any parse or validation failure, so a
 *  bad/foreign link is ignored rather than partially applied. A malformed tool body only
 *  drops the tool; a missing or out-of-range view falls back to the default view. */
export function parseShareState(encoded: string): ShareState | null {
  try {
    const json = fromBase64Url(encoded);
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) return null;
    if (!READABLE_VERSIONS.includes(parsed['v'])) return null;
    const rawFunctions = parsed['functions'];
    if (!Array.isArray(rawFunctions) || rawFunctions.length > MAX_FUNCTIONS) return null;
    const functions: ShareFunction[] = [];
    for (let i = 0; i < rawFunctions.length; i++) {
      const fn = sanitizeFunction(rawFunctions[i], i);
      if (!fn) return null;
      functions.push(fn);
    }
    // Over-cap links are rejected whole (not trimmed): trimming would shift row indices the tools use.
    const sliders = functions.filter((f) => sliderName(f.raw) !== null).length;
    if (sliders > MAX_SLIDER_ROWS || functions.length - sliders > MAX_CURVE_ROWS) return null;
    const raw = parsed['viewport'];
    const viewport = isValidViewport(raw) ? raw : DEFAULT_VIEWPORT;
    const tool = sanitizeTool(parsed['tool']);
    if (!tool) return null;
    const state: ShareState = {
      v: SHARE_STATE_VERSION,
      functions,
      viewport: {
        xMin: viewport.xMin,
        xMax: viewport.xMax,
        yMin: viewport.yMin,
        yMax: viewport.yMax,
      },
      tool,
    };
    if (parsed['tangent'] === true) state.tangent = true;
    sanitizeSettings(parsed, state);
    return state;
  } catch {
    return null;
  }
}

/** Builds the `#s=...` hash fragment (including the leading `#`) for `state`. */
export function buildShareHash(state: ShareState): string {
  return `#s=${serializeShareState(state)}`;
}

/** Extracts the encoded payload from a `location.hash`-shaped string, or null if it doesn't
 *  contain a `#s=` share fragment. */
export function extractShareFragment(hash: string): string | null {
  const match = /#s=([^&]+)/.exec(hash);
  return match ? match[1] : null;
}
