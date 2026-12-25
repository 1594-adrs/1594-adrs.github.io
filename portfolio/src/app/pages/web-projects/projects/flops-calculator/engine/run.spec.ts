import { describe, expect, it } from 'vitest';
import { estimateRun } from './run';

const base = { pricePerDeviceHour: 0, tdp: 700, nodeFactor: 1, pue: 1, carbonIntensity: 0 };
const days = (s: number) => s / 86400;

describe('run estimate', () => {
  it('GPT-3 on 1,024 A100 at 140 TFLOP/s with 8TP takes 34 days (Narayanan et al. 2021)', () => {
    const r = estimateRun({
      ...base,
      flops: 8 * 3e11 * 1.75e11,
      devices: 1024,
      peak: 312e12,
      mfu: 140 / 312,
    });
    expect(days(r.seconds)).toBeCloseTo(34, 0);
  });

  it('Llama 3 405B on 16,384 H100 at 400 TFLOP/s: about 67 days of continuous compute', () => {
    const r = estimateRun({
      ...base,
      flops: 3.8e25,
      devices: 16384,
      peak: 989.5e12,
      mfu: 400 / 989.5,
    });
    expect(Math.round(days(r.seconds))).toBe(67);
  });

  it('GPT-3 energy: 10,000 V100, 14.8 days, 330 W measured, PUE 1.1 -> 1,287 MWh (Patterson et al. 2021)', () => {
    const seconds = 14.8 * 86400;
    const flops = seconds * 10000 * 125e12 * 0.2;
    const r = estimateRun({
      ...base,
      flops,
      devices: 10000,
      peak: 125e12,
      mfu: 0.2,
      tdp: 300,
      nodeFactor: 330 / 300,
      pue: 1.1,
      carbonIntensity: 429,
    });
    expect(Math.abs(r.energyKWh / 1.287e6 - 1)).toBeLessThan(0.01);
    expect(Math.abs(r.co2Tonnes / 552 - 1)).toBeLessThan(0.01);
  });

  it('DeepSeek-V3: 2.788M GPU-hours at $2 is $5.576M', () => {
    const peak = 989.5e12;
    const flops = 2.788e6 * 3600 * peak * 0.4;
    const r = estimateRun({ ...base, flops, devices: 2048, peak, mfu: 0.4, pricePerDeviceHour: 2 });
    expect(r.deviceHours).toBeCloseTo(2.788e6, -2);
    expect(r.cost).toBeCloseTo(5.576e6, -3);
  });
});
