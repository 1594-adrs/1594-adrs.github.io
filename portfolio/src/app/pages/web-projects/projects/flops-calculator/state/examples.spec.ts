import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './examples';
import { FlopsState } from './flops-state';

describe('examples', () => {
  it('DeepSeek-V3 reproduces the reported pre-training: 2.664M GPU-hours, $5.328M', () => {
    const fs = new FlopsState();
    fs.patch(EXAMPLES.find((e) => e.id === 'deepseek-v3')!.patch());
    expect(fs.run().deviceHours / 2.664e6).toBeCloseTo(1, 2);
    expect(fs.run().cost / 5.328e6).toBeCloseTo(1, 2);
  });
});
