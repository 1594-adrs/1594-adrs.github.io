import { getPreset } from '../engine/architecture';
import { CalculatorState } from './flops-state.model';

export interface Example {
  id: string;
  label: string;
  summary: string;
  patch: () => Partial<CalculatorState>;
}

const arch = (id: string) => ({ presetId: id, arch: { ...getPreset(id)!.arch } });

/** Each example loads a published run: sizes, tokens and, where reported, the hardware. */
export const EXAMPLES: readonly Example[] = [
  {
    id: 'gpt3',
    label: 'GPT-3 175B',
    summary:
      '175B parameters, 300B tokens, 10,000 V100 at the 21.3% MFU reported by PaLM (Table 3).',
    patch: () => ({
      mode: 'manual',
      params: 1.75e11,
      tokens: 3e11,
      ...arch('gpt3-175b'),
      acceleratorId: 'v100',
      devices: 10000,
      mfu: 0.213,
      trainPrecision: 'bf16',
      runSource: 'plan',
      schedule: 'cosine',
      peakLr: 6e-5,
      warmupSteps: 117,
      floor: 0.1,
      batchTokens: 3.2e6,
    }),
  },
  {
    id: 'chinchilla',
    label: 'Chinchilla 70B',
    summary: '70B parameters, 1.4T tokens: Gopher’s budget spent on a model four times smaller.',
    patch: () => ({
      mode: 'manual',
      params: 7e10,
      tokens: 1.4e12,
      ...arch('chinchilla-70b'),
      acceleratorId: 'tpu-v5p',
      runSource: 'plan',
      schedule: 'cosine',
      peakLr: 1e-4,
      warmupSteps: 1500,
      floor: 0.1,
      batchTokens: 3e6,
    }),
  },
  {
    id: 'llama3',
    label: 'Llama 3.1 405B',
    summary: '405B parameters, 15.6T tokens, 16,384 H100 at about 40% MFU (Table 4).',
    patch: () => ({
      mode: 'manual',
      params: 4.05e11,
      tokens: 1.56e13,
      ...arch('llama31-405b'),
      acceleratorId: 'h100',
      devices: 16384,
      mfu: 0.4,
      trainPrecision: 'bf16',
      runSource: 'plan',
      schedule: 'cosine',
      peakLr: 8e-5,
      warmupSteps: 8000,
      floor: 0.01,
      batchTokens: 1.6e7,
    }),
  },
  {
    id: 'deepseek-v3',
    label: 'DeepSeek-V3',
    summary:
      '671B total but 37B active parameters, 14.8T tokens, 2,048 H800 at the 17.3% MFU implied by the reported 2.664M pre-training GPU-hours, $2 per GPU-hour as assumed in the report.',
    patch: () => ({
      mode: 'manual',
      params: 3.7e10,
      tokens: 1.48e13,
      ...arch('deepseek-v3'),
      acceleratorId: 'h100',
      devices: 2048,
      mfu: 0.173,
      trainPrecision: 'fp8',
      price: 2,
      runSource: 'plan',
      schedule: 'wsd',
      peakLr: 2.2e-4,
      warmupSteps: 2000,
      floor: 0.1,
      decayFraction: 0.3,
      batchTokens: 6.3e7,
    }),
  },
];
