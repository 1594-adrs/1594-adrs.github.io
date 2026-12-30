import { describe, expect, it } from 'vitest';
import { ACCELERATORS } from './hardware';

describe('accelerators', () => {
  it('FP8 peak is at most twice BF16 under the same accumulate precision', () => {
    for (const a of ACCELERATORS) expect((a.fp8 ?? a.bf16) / a.bf16, a.id).toBeLessThan(2.001);
  });
});
