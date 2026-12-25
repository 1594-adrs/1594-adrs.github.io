import { parseLimitText } from '../engine/parse-limit';

/** `pi` → `180`, `90` → `pi/2`; text with no value (empty or invalid) is returned unchanged. */
export function convertAngleText(text: string, to: 'deg' | 'rad'): string {
  const v = parseLimitText(text).value;
  if (v === null) return text;
  if (to === 'deg') return String(Number(((v * 180) / Math.PI).toPrecision(12)));
  const turns = v / 180;
  for (let d = 1; d <= 12; d++) {
    const n = Math.round(turns * d);
    if (Math.abs(turns * d - n) > 1e-9) continue;
    if (n === 0) return '0';
    const coef = n === 1 ? '' : n === -1 ? '-' : `${n}*`;
    return d === 1 ? `${coef}pi` : `${coef}pi/${d}`;
  }
  return String(Number(((v * Math.PI) / 180).toPrecision(12)));
}
