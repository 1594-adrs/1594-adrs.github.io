/** Advance width of the mono font at the 12px used in every chart label. */
export const CHAR_W = 7.25;
const LINE_H = 14;

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface PlacedLabel {
  x: number;
  y: number;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Start-anchored label positions around each point, avoiding other labels, points and `taken` boxes. */
export function placeLabels(
  points: readonly { px: number; py: number; label: string }[],
  bounds: Box,
  taken: readonly Box[] = [],
): PlacedLabel[] {
  const used = [
    ...taken,
    ...points.map(({ px, py }) => ({ x0: px - 6, x1: px + 6, y0: py - 6, y1: py + 6 })),
  ];
  return points.map(({ px, py, label }) => {
    const w = label.length * CHAR_W;
    const boxes = [8, 22, 36].flatMap((dy) =>
      [px + 8, px - 8 - w, px - w / 2].flatMap((x) =>
        [py - dy, py + dy + 9].map((y) => ({ x0: x, x1: x + w, y0: y - LINE_H + 3, y1: y + 3 })),
      ),
    );
    const inside = boxes.filter(
      (b) => b.x0 >= bounds.x0 && b.x1 <= bounds.x1 && b.y0 >= bounds.y0 && b.y1 <= bounds.y1,
    );
    const box = inside.find((b) => !used.some((u) => overlaps(b, u))) ?? inside[0] ?? boxes[0];
    used.push(box);
    return { x: box.x0, y: box.y1 - 3 };
  });
}

/** Rows for labels that hang from points on one axis: row 0 is nearest the axis. Going right to left,
 *  each label sits above every flag that starts under it, so no leader crosses a label. */
export function flagRows(
  items: readonly { px: number; label: string }[],
  maxX: number,
): { x: number; row: number }[] {
  const placed: { left: number; row: number }[] = [];
  const out: { x: number; row: number }[] = [];
  items
    .map((item, i) => ({ ...item, i }))
    .sort((a, b) => b.px - a.px)
    .forEach(({ px, label, i }) => {
      const w = label.length * CHAR_W;
      const x = Math.min(px, maxX - w);
      const under = placed.filter((p) => p.left < x + w + CHAR_W).map((p) => p.row);
      const row = Math.max(-1, ...under) + 1;
      placed.push({ left: Math.min(x, px), row });
      out[i] = { x, row };
    });
  return out;
}
