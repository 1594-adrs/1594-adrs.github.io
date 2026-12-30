export interface Accelerator {
  id: string;
  name: string;
  /** Dense peak FLOP/s (vendor sparse figures halved). */
  bf16: number;
  fp8?: number;
  memoryBytes: number;
  bandwidth: number;
  /** Board power in W; undefined when the vendor does not publish it. */
  tdp?: number;
  year: number;
  source: string;
}

const T = 1e12;
const GB = 1e9;
const GIB = 2 ** 30;

/** Vendor datasheets and product pages, consulted 2026-12-24. */
export const ACCELERATORS: readonly Accelerator[] = [
  {
    id: 'v100',
    name: 'NVIDIA V100 SXM2',
    bf16: 125 * T,
    memoryBytes: 32 * GB,
    bandwidth: 900 * GB,
    tdp: 300,
    year: 2017,
    source: 'NVIDIA V100 datasheet (FP16 tensor; no BF16)',
  },
  {
    id: 'a100',
    name: 'NVIDIA A100 80GB SXM',
    bf16: 312 * T,
    memoryBytes: 80 * GB,
    bandwidth: 2039 * GB,
    tdp: 400,
    year: 2020,
    source: 'NVIDIA A100 datasheet',
  },
  {
    id: 'h100',
    name: 'NVIDIA H100 SXM',
    bf16: 989.5 * T,
    fp8: 1979 * T,
    memoryBytes: 80 * GB,
    bandwidth: 3350 * GB,
    tdp: 700,
    year: 2022,
    source: 'NVIDIA H100 product page (sparse figures halved)',
  },
  {
    id: 'h200',
    name: 'NVIDIA H200 SXM',
    bf16: 989.5 * T,
    fp8: 1979 * T,
    memoryBytes: 141 * GB,
    bandwidth: 4800 * GB,
    tdp: 700,
    year: 2023,
    source: 'NVIDIA H200 product page (sparse figures halved)',
  },
  {
    id: 'b200',
    name: 'NVIDIA B200',
    bf16: 2250 * T,
    fp8: 4500 * T,
    memoryBytes: 180 * GB,
    bandwidth: 8000 * GB,
    tdp: 1000,
    year: 2024,
    source:
      'NVIDIA DGX B200 page (memory, bandwidth) and HGX B200 table (8-GPU sparse totals / 8 / 2); B200 carbon footprint summary (TDP)',
  },
  {
    id: 'mi300x',
    name: 'AMD Instinct MI300X',
    bf16: 1307.4 * T,
    fp8: 2614.9 * T,
    memoryBytes: 192 * GB,
    bandwidth: 5300 * GB,
    tdp: 750,
    year: 2023,
    source: 'AMD MI300X product page',
  },
  {
    id: 'mi355x',
    name: 'AMD Instinct MI355X',
    bf16: 2500 * T,
    fp8: 5000 * T,
    memoryBytes: 288 * GB,
    bandwidth: 8000 * GB,
    tdp: 1400,
    year: 2025,
    source: 'AMD MI355X product page',
  },
  {
    id: 'tpu-v5p',
    name: 'Google TPU v5p',
    bf16: 459 * T,
    fp8: 459 * T,
    memoryBytes: 95 * GIB,
    bandwidth: 2765 * GB,
    year: 2023,
    source: 'Google Cloud TPU v5p docs (power not published)',
  },
  {
    id: 'tpu-v6e',
    name: 'Google TPU v6e (Trillium)',
    bf16: 918 * T,
    fp8: 918 * T,
    memoryBytes: 32 * GB,
    bandwidth: 1638 * GB,
    year: 2024,
    source: 'Google Cloud TPU v6e docs (power not published)',
  },
  {
    id: 'tpu-7x',
    name: 'Google TPU7x (Ironwood)',
    bf16: 2307 * T,
    fp8: 4614 * T,
    memoryBytes: 192 * GIB,
    bandwidth: 7380 * GB,
    year: 2025,
    source: 'Google Cloud TPU7x docs (power not published)',
  },
  {
    id: 'rtx4090',
    name: 'NVIDIA RTX 4090',
    bf16: 165.2 * T,
    fp8: 330.3 * T,
    memoryBytes: 24 * GB,
    bandwidth: 1008 * GB,
    tdp: 450,
    year: 2022,
    source: 'NVIDIA Ada whitepaper, App. A (BF16 and FP8 with FP32 accumulate)',
  },
];

export function getAccelerator(id: string): Accelerator {
  return ACCELERATORS.find((a) => a.id === id) ?? ACCELERATORS[2];
}

export function peakFor(acc: Accelerator, precision: 'bf16' | 'fp8'): number {
  return precision === 'fp8' ? (acc.fp8 ?? acc.bf16) : acc.bf16;
}
