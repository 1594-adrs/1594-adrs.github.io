export interface RunInputs {
  flops: number;
  devices: number;
  /** Dense peak FLOP/s per device at the training precision. */
  peak: number;
  /** Model FLOPs utilization, 0-1. */
  mfu: number;
  pricePerDeviceHour: number;
  /** Device power in W; NaN when unknown. */
  tdp: number;
  /** Server power over device TDP (host, network, fans). */
  nodeFactor: number;
  pue: number;
  /** g CO2e per kWh. */
  carbonIntensity: number;
}

export interface RunResult {
  seconds: number;
  deviceHours: number;
  cost: number;
  energyKWh: number;
  co2Tonnes: number;
}

/** t = C / (n * peak * MFU), the hardware method of Epoch AI and of the EU guidelines (Annex A.2). */
export function estimateRun(i: RunInputs): RunResult {
  const seconds = i.flops / (i.devices * i.peak * i.mfu);
  const deviceHours = (seconds / 3600) * i.devices;
  const energyKWh = (deviceHours * i.tdp * i.nodeFactor * i.pue) / 1000;
  return {
    seconds,
    deviceHours,
    cost: deviceHours * i.pricePerDeviceHour,
    energyKWh,
    co2Tonnes: (energyKWh * i.carbonIntensity) / 1e6,
  };
}

/** Sources for the defaults (consulted 2026-12-24). */
export const RUN_DEFAULTS = {
  mfu: 0.4,
  nodeFactor: 1.4,
  nodeFactorRange: [1.4, 1.82] as const,
  pue: 1.1,
  pueRange: [1.09, 1.52] as const,
  carbonIntensity: 458,
  pricePerDeviceHour: 4.5,
};

export interface PricePreset {
  label: string;
  price: number;
  source: string;
}

export const PRICE_PRESETS: readonly PricePreset[] = [
  { label: 'DeepSeek-V3 assumption, H800', price: 2, source: 'DeepSeek-AI 2024, Table 1' },
  {
    label: 'Specialist cloud, H100 on demand',
    price: 4.5,
    source: 'Nebius $4.50, Lambda $4.59, RunPod $4.39 (list prices, 2026-12-24)',
  },
  {
    label: 'Hyperscaler list, H100',
    price: 12.29,
    source: 'Azure ND96isr H100 v5, eastus, $98.32 per 8 GPUs (2026-12-24)',
  },
];
