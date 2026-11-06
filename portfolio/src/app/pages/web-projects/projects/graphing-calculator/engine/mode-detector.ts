/**
 * Pure detection of a function-row's curve mode from its raw text.
 *
 * Kept independent from `models/calculator.models` (no import) so this stays a
 * leaf engine module; `DetectedCurveMode` is structurally identical to the
 * app-level `CurveMode` and can be assigned to it directly.
 */
import { splitDomain } from './domain';
import { splitIdentifier } from './parser';

export type DetectedCurveMode =
  'explicit' | 'explicit-y' | 'implicit' | 'parametric' | 'polar' | 'slider';

/** Names bound by the evaluator / mode detection; never free parameters. X, Y, R are included
 *  because `x =`, `y =`, `r =` rows are detected case-insensitively. */
const RESERVED_NAMES = new Set(['x', 'X', 'y', 'Y', 't', 'r', 'R', 'e', 'θ', 'theta', 'pi', 'π']);

/** A free parameter (slider) name: any single letter the evaluator does not bind. */
export function isParamName(name: string): boolean {
  return /^[A-Za-z]$/.test(name) && !RESERVED_NAMES.has(name);
}

/** The names each letter run of `text` stands for, split as the parser does (`2xt`, `xsin(x)`). */
function identifiers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
    const callFollows = /^\s*[(^]/.test(text.slice(m.index + m[0].length));
    out.push(...(splitIdentifier(m[0], callFollows) ?? [m[0]]));
  }
  return out;
}

/** Whether `text` mentions a curve variable (x, y, t, r, theta). */
function mentionsCurveVariable(text: string): boolean {
  return identifiers(text).some((n) => ['x', 'y', 't', 'r', 'theta'].includes(n));
}

/**
 * The parameter a slider row defines (`a = 2` -> 'a'), else null. A slider row is
 * `<param> = <rhs>` with a single top-level `=` and an rhs free of curve variables.
 * shortcut: the RHS must be constant, so `b = 2a` is not supported; upgrade when someone asks.
 * (`b = 2a` still reads as a slider row; its value is reported as invalid.)
 */
export function sliderName(raw: string): string | null {
  const m = /^\s*([A-Za-z])\s*=(.*)$/s.exec(splitDomain(raw).body);
  if (!m || !isParamName(m[1])) return null;
  const rhs = m[2];
  if (!rhs.trim() || /[=<>,!]/.test(maskNested(rhs)) || mentionsCurveVariable(rhs)) return null;
  return m[1];
}

function hasTopLevelComma(raw: string): boolean {
  let depth = 0;
  let commaCount = 0;
  for (const ch of raw) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (ch === ',' && depth === 0) commaCount++;
  }
  return commaCount === 1;
}

/**
 * `(f(t), g(t))` -> `f(t), g(t)`: the Desmos-style pair, when one `(…)` spans the whole text and
 * holds exactly one top-level comma. Anything else is returned unchanged (`(a),(b)` is not a pair).
 */
export function unwrapParametricPair(raw: string): string {
  const t = raw.trim();
  if (t[0] !== '(' || t[t.length - 1] !== ')') return raw;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')' && --depth === 0 && i < t.length - 1) return raw;
  }
  const inner = t.slice(1, -1);
  return hasTopLevelComma(inner) ? inner : raw;
}

/**
 * `raw` with everything inside brackets blanked to spaces (same length, brackets kept), so a
 * relation or `=` search only sees the top level: `y = if(x<0, 1, 2)` is not an inequality.
 * Match on the mask, then slice `raw` with the same indices.
 */
export function maskNested(raw: string): string {
  let depth = 0;
  let out = '';
  for (const ch of raw) {
    if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    out += depth > 0 ? ' '.repeat(ch.length) : ch;
    if (ch === '(' || ch === '[' || ch === '{') depth++;
  }
  return out;
}

/** Whether curve variable `name` (x/y/t) appears in `expr` under the parser's split rule: `2y`,
 *  `xy`, `ye^2` mention it, the 'x' inside 'exp' does not. */
function containsVariable(expr: string, name: string): boolean {
  return identifiers(expr).includes(name);
}

/** `r^2 = f(θ)` (lemniscates): drawn as r = ±√f. */
export const POLAR_SQUARED = /^r\s*(?:\^\s*\(?\s*2\s*\)?|²)\s*=\s*/i;

/**
 * Detects the curve mode from raw input text.
 *
 * `x = g(y)` (explicit-y) is only picked when the right-hand side does not
 * reference `x` and does reference `y` — so `x = y^2 + x` still falls through
 * to implicit (self-referential), and a bare `x = 3` keeps today's behavior
 * of being treated as an implicit vertical line.
 */
export function detectCurveMode(raw: string): DetectedCurveMode {
  if (sliderName(raw)) return 'slider';
  raw = splitDomain(raw).body;
  const trimmed = unwrapParametricPair(raw).trim();

  if (/^r\s*=/i.test(trimmed)) return 'polar';
  const squared = POLAR_SQUARED.exec(trimmed);
  if (squared && !/(?<![A-Za-z])r(?![A-Za-z])/i.test(trimmed.slice(squared[0].length)))
    return 'polar';
  const top = maskNested(trimmed);
  if (/[<>]/.test(top)) return 'implicit';
  if (hasTopLevelComma(trimmed)) return 'parametric';

  const xEqualsMatch = /^x\s*=\s*(.*)$/i.exec(trimmed);
  if (xEqualsMatch) {
    const rhs = xEqualsMatch[1];
    if (!containsVariable(rhs, 'x') && containsVariable(rhs, 'y')) return 'explicit-y';
  }

  if (/=/.test(top) && !/^[yY]\s*=/.test(trimmed)) return 'implicit';
  return 'explicit';
}
