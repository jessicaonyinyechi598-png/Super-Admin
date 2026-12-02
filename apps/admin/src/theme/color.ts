// Colour helpers for the accent system. All maths follows WCAG 2.x relative luminance.

export type Rgb = [number, number, number];

/** Accepts "267A68", "#267a68" or "#2a6"; returns "#267A68" or null if invalid. */
export function normalizeHex(input: string): string | null {
  let v = input.trim();
  if (!v.startsWith('#')) v = '#' + v;
  if (/^#[0-9a-fA-F]{3}$/.test(v)) {
    v = '#' + v.slice(1).split('').map((c) => c + c).join('');
  }
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
}

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const h = (x: number) => Math.round(x).toString(16).padStart(2, '0');
  return ('#' + h(r) + h(g) + h(b)).toUpperCase();
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Blend `from` towards `to`; t=0 gives `from`, t=1 gives `to`. */
export function mix(from: string, to: string, t: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]);
}

/** Text colour (near-white or near-black) that is most readable on a filled accent. */
export function readableOn(fill: string): string {
  return contrast(fill, '#FFFFFF') >= contrast(fill, '#111111') ? '#FFFFFF' : '#111111';
}

/**
 * The accent used as *text* (links, small icons) on a given background.
 * If the chosen accent is too faint against that background, it is nudged
 * towards black (light mode) or white (dark mode) until it reaches `min`.
 */
export function accessibleTextShade(
  accent: string,
  background: string,
  min = 4.5,
): { hex: string; adjusted: boolean } {
  if (contrast(accent, background) >= min) return { hex: accent, adjusted: false };
  const target = luminance(background) > 0.5 ? '#000000' : '#FFFFFF';
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const candidate = mix(accent, target, t);
    if (contrast(candidate, background) >= min) return { hex: candidate, adjusted: true };
  }
  return { hex: target, adjusted: true };
}
