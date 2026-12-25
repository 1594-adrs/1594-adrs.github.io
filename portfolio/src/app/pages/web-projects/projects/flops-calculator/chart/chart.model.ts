export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  points: readonly { x: number; y: number }[];
  dashed?: boolean;
  /** Stroke width in pixels, 2 by default. */
  width?: number;
  opacity?: number;
}

export interface ChartBand {
  id: string;
  label: string;
  color: string;
  points: readonly { x: number; low: number; high: number }[];
}

export interface ChartRegion {
  from: number;
  to: number;
  label: string;
}

export interface ChartLine {
  x: number;
  label: string;
}

export interface ChartMarker {
  x: number;
  y: number;
  label: string;
  /** The user's own plan, drawn in the accent colour instead of the neutral ink. */
  own?: boolean;
}

export type AxisFormat = 'sci' | 'count' | 'plain';
