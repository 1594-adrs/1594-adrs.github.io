import type { CurveMode, MathExpression } from '../models/calculator.models';

/** A row as the calculator keeps it: a stable id for the list DOM and an optional forced type. */
export type CalculatorRow = MathExpression & {
  id?: string;
  /** Curve type chosen with the row's type button; cleared when the text changes. */
  modeOverride?: Exclude<CurveMode, 'slider'>;
};

let nextRowId = 0;

export function withRowId<T extends MathExpression>(row: T): T & { id: string } {
  return { ...row, id: `r${++nextRowId}` };
}
