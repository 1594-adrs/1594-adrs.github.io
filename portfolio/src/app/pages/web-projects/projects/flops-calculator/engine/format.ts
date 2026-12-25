const SUPERSCRIPT: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

/** 3.8 × 10²⁵ with `digits` significant figures; plain notation between 0.01 and 10,000. */
export function sci(x: number, digits = 2): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const abs = Math.abs(x);
  if (abs >= 0.01 && abs < 1e4) return round(x, digits);
  const [m, e] = x.toExponential(digits - 1).split('e');
  const exp = String(Number(e)).replace(/./g, (c) => SUPERSCRIPT[c] ?? c);
  return `${trimZeros(m)} × 10${exp}`;
}

/** Significant figures without falling into exponent notation (toPrecision(2) of 320 is "3.2e+2"). */
function round(x: number, digits: number): string {
  return String(Number(x.toPrecision(digits)));
}

function trimZeros(s: string): string {
  return s.includes('.') && !s.includes('e') ? s.replace(/\.?0+$/, '') : s;
}

const SCALES: readonly [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

/** 405B, 15.6T: counts of parameters or tokens. */
export function count(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return '—';
  if (Math.abs(x) >= 1e15) return sci(x, digits);
  for (const [v, s] of SCALES) if (Math.abs(x) >= v) return `${round(x / v, digits)}${s}`;
  return round(x, digits);
}

export function bytes(x: number): string {
  if (!Number.isFinite(x)) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let v = x;
  let i = 0;
  while (Math.abs(v) >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${round(v, 3)} ${units[i]}`;
}

export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  const abs = Math.abs(seconds);
  if (abs < 1e-3) return `${round(seconds * 1e6, 2)} µs`;
  if (abs < 1) return `${round(seconds * 1e3, 2)} ms`;
  if (abs < 120) return `${round(seconds, 2)} s`;
  if (abs < 7200) return `${round(seconds / 60, 2)} min`;
  if (abs < 172800) return `${round(seconds / 3600, 2)} h`;
  if (abs < 3.156e7 * 2) return `${round(seconds / 86400, 2)} days`;
  return `${round(seconds / 3.156e7, 2)} years`;
}

export function money(x: number): string {
  if (!Number.isFinite(x)) return '—';
  if (Math.abs(x) >= 1e3) return `$${count(x, 2)}`;
  return `$${round(x, 2)}`;
}

export function percent(x: number, digits = 2): string {
  return Number.isFinite(x) ? `${round(x * 100, digits)}%` : '—';
}

/** Parses 3.8e25, 3.8E25, 405B, 15.6T, 1,000,000; null when not a positive finite number. A comma only groups thousands: 15,6T is rejected. */
export function parseQuantity(text: string): number | null {
  let t = text.trim().replace(/[_\s]/g, '');
  if (/^\d{1,3}(,\d{3})+(?![\d,])/.test(t)) t = t.replaceAll(',', '');
  const m = /^([0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?)([kKmMbBtT]?)$/.exec(t);
  if (!m) return null;
  const mult: Record<string, number> = { '': 1, k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  const v = Number(m[1]) * mult[m[2].toLowerCase()];
  return Number.isFinite(v) && v > 0 ? v : null;
}
