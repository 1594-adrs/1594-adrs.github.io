import { CHAR_W, flagRows, placeLabels } from './labels';

const bounds = { x0: 0, x1: 300, y0: 0, y1: 200 };

describe('placeLabels', () => {
  it('keeps labels of neighbouring points apart and inside the plot', () => {
    const points = [
      { px: 140, py: 90, label: 'GPT-3 175B' },
      { px: 146, py: 100, label: 'Chinchilla 70B' },
      { px: 290, py: 80, label: 'Llama 3.1 405B' },
    ];
    const placed = placeLabels(points, bounds).map((p, i) => ({
      ...p,
      end: p.x + points[i].label.length * CHAR_W,
    }));
    for (const [i, a] of placed.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.end).toBeLessThanOrEqual(300);
      for (const b of placed.slice(i + 1))
        expect(a.end <= b.x || b.end <= a.x || Math.abs(a.y - b.y) >= 14).toBe(true);
    }
  });
});

describe('flagRows', () => {
  it('stacks crowded labels and keeps the last one inside the edge', () => {
    const flags = flagRows(
      [
        { px: 100, label: 'first' },
        { px: 110, label: 'second' },
        { px: 290, label: 'at the edge' },
      ],
      300,
    );
    expect(flags[0].row).toBeGreaterThan(flags[1].row);
    expect(flags[1].row).toBe(0);
    expect(flags[2].x).toBeCloseTo(300 - 11 * CHAR_W);
  });
});
