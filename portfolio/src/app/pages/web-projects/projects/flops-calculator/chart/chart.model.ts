export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  points: readonly { x: number; y: number }[];
  dashed?: boolean;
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
}

export type AxisFormat = 'sci' | 'count' | 'plain';
