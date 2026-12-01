/** Small colour maths for the card palette: sRGB hex <-> OKLab/OKLCH, WCAG contrast, perceptual distance. */

export type Lch = { l: number; c: number; h: number };
type Lab = { l: number; a: number; b: number };

const toLinear = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const fromLinear = (u: number) => (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055);

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const rgbToHex = (rgb: [number, number, number]) => `#${rgb.map(u => Math.round(clamp01(u) * 255).toString(16).padStart(2, "0")).join("")}`;

function rgbToLab([r, g, b]: [number, number, number]): Lab {
  const [R, G, B] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s };
}
function labToRgbRaw({ l: L, a, b }: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(fromLinear) as [number, number, number];
}

export function hexToLch(hex: string): Lch {
  const { l, a, b } = rgbToLab(hexToRgb(hex));
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}
const lchToLab = ({ l, c, h }: Lch): Lab => ({ l, a: c * Math.cos((h * Math.PI) / 180), b: c * Math.sin((h * Math.PI) / 180) });
export const inGamut = (p: Lch) => labToRgbRaw(lchToLab(p)).every(u => u >= -0.0005 && u <= 1.0005);
/** OKLCH to hex, reducing chroma until the colour fits sRGB. */
export function lchToHex(p: Lch): string {
  let c = p.c;
  while (c > 0 && !inGamut({ ...p, c })) c -= 0.002;
  return rgbToHex(labToRgbRaw(lchToLab({ ...p, c: Math.max(0, c) })));
}

/** WCAG 2 relative luminance and contrast ratio. */
export function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Perceptual distance: Euclidean distance in OKLab, times 100 (about 2 is a just-noticeable difference). */
export function distance(a: string, b: string) {
  const p = rgbToLab(hexToRgb(a)), q = rgbToLab(hexToRgb(b));
  return 100 * Math.hypot(p.l - q.l, p.a - q.a, p.b - q.b);
}

/** The colour a fraction `t` of the way from `a` to `b`, mixed in OKLab (as the cards' gradients are drawn). */
export function mix(a: string, b: string, t: number): string {
  const p = rgbToLab(hexToRgb(a)), q = rgbToLab(hexToRgb(b));
  return rgbToHex(labToRgbRaw({ l: p.l + (q.l - p.l) * t, a: p.a + (q.a - p.a) * t, b: p.b + (q.b - p.b) * t }));
}
