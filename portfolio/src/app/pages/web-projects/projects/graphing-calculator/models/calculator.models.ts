import type { CurveDomain } from '../engine/domain';
import type { ExpressionNode } from '../engine/parser';

export type { ConicType } from '../engine/types';

export type CurveMode = 'explicit' | 'explicit-y' | 'implicit' | 'parametric' | 'polar' | 'slider';

/** Slider range of a `a = 2` row; the value itself lives in the row text. */
export interface SliderBounds {
  min: number;
  max: number;
  step: number;
}
export type OverlapMode = 'pairwise' | 'all';

export interface MathExpression {
  raw: string;
  ast: ExpressionNode | null;
  bodyAst?: ExpressionNode | null;
  domain?: CurveDomain | null;
  color: string;
  visible: boolean;
  mode: CurveMode;
  paramX?: ExpressionNode | null;
  paramY?: ExpressionNode | null;
  tMin?: string;
  tMax?: string;
  thetaMin?: string;
  thetaMax?: string;
  /** Polar row written as `r^2 = f`: `ast` is √f and the renderer also draws −√f. */
  polarSquared?: boolean;
  inequalityOp?: '>' | '<' | '>=' | '<=';
  /** f′ toggle: also plot the derivative (explicit rows only). */
  showDerivative?: boolean;
  /** Inline validation message (parse or unknown-variable/function), or null when valid. */
  error: string | null;
  /** Slider rows only: the editable range (the value is parsed from `raw`). */
  slider?: SliderBounds;
  /** Free parameters this row uses that no slider row defines (drives the "add slider" action). */
  missingParams?: string[];
}

export interface MultiFunctionAreaConfig {
  functionIndices: number[];
  a: number;
  b: number;
  overlapMode: OverlapMode;
}

/** Row caps, counted separately: slider rows (`a = 1`) never count as curves. */
export const MAX_CURVE_ROWS = 10;
export const MAX_SLIDER_ROWS = 10;
/** Editing a slider into a curve can pass a cap by itself; every place that adds rows stops here. */
export const MAX_ROWS = MAX_CURVE_ROWS + MAX_SLIDER_ROWS;
