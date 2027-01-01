/**
 * QR codes as SVG strings, drawn like the Zixip dashboard draws them (same encoder, `uqr`, and the
 * same geometry: dot or rounded modules, rounded or circle finders, a logo, a framed call to
 * action). Pure string output: works in browsers, servers and at build time.
 *
 *   import { qrSvg } from '@zixip/sdk/qr';
 *   document.querySelector('#qr').innerHTML = qrSvg('https://cafeluna.zixip.app');
 *
 * The `<script>` build has it as `Zixip.qrSvg`. For a link's own code (its `/Q/` address and its
 * saved design) use `zixip.links.qrSvg(linkId)`.
 *
 * This is the one QR engine in the repo: the dashboard draws its codes, PNGs and PDFs with
 * {@link qrLayout} and {@link layoutSvg} from here, so the SDK and the app always draw the same code.
 * It depends only on `uqr`.
 */
import { QrCodeDataType, encode } from 'uqr';
import type { QrDesign } from './types.ts';

/** Shared by the dashboard, link downloads and API. Square position markers stay distinct
 * beside text and graphics. Rounded modules join their neighbours at every scale. */
export const DEFAULT_LINK_QR = {
  v: 1,
  fg: '#000000',
  bg: '#FFFFFF',
  modules: 'rounded',
  finders: 'square',
  logo: null,
  frame: null,
} as const satisfies QrDesign;

export type QrModuleStyle = 'square' | 'rounded' | 'dots';
export type QrFinderStyle = 'square' | 'rounded' | 'circle';
/** Error correction: L 7%, M 15%, Q 25%, H 30% of the code can be damaged and still scan. */
export type QrEcc = 'L' | 'M' | 'Q' | 'H';
/** Typefaces for the frame's call to action and center text: the PDF base fonts, so every file matches. */
export type QrFont = 'sans' | 'serif' | 'mono';

/** An image behind the code, under a veil of the background color so the modules keep contrast. */
export interface QrBackdrop {
  /** `data:image/(png|jpeg|webp);base64,…` up to {@link BACKDROP_MAX_CHARS}; anything else is ignored. */
  src: string;
  /** Opacity of the background-colored veil over the image, 0.5–1. */
  veil: number;
}

/** Text in the middle of the code instead of a logo (Bitly). */
export const CENTER_TEXT_MAX = 12;
export const BACKDROP_MAX_CHARS = 600_000;

/** A logo in the middle. `size` is its width as a fraction of the code (0.15–0.3). */
export interface QrLogo {
  /** `data:image/(png|jpeg|webp);base64,…` up to 150 000 characters; anything else is ignored. */
  src: string;
  size: number;
}

/** A call to action under the code: `box` = a border with the text below, `banner` = a bar. */
export interface QrFrame {
  style: 'box' | 'banner';
  /** Up to 30 characters, e.g. "Scan for the menu". */
  text: string;
  /** `#RRGGBB`. */
  color: string;
}

export interface QrSvgOptions {
  /** Color of the dark modules. Default `#000000`; `currentColor` inherits the text color. */
  color?: string;
  /** Background, quiet zone included. Default `#FFFFFF`; `null` for transparent. */
  background?: string | null;
  /** Quiet zone in modules (default 4, the spec; scanners need at least 2). */
  margin?: number;
  /** Width in pixels (height follows a frame). Unset, the SVG scales to its box. */
  size?: number;
  /** Data modules. Default `dots`. */
  modules?: QrModuleStyle;
  /** The three corner markers. Default `rounded`. */
  finders?: QrFinderStyle;
  /** Default `M`; a logo always uses `H`. */
  ecc?: QrEcc;
  logo?: QrLogo | null;
  frame?: QrFrame | null;
}

// ---------------------------------------------------------------------------------------------
// One geometry (module units), drawn as SVG here and as PDF by the dashboard.
// ---------------------------------------------------------------------------------------------

/** A rectangle with per-corner radii (top-left, top-right, bottom-right, bottom-left). */
interface QrRect {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  r: readonly [number, number, number, number];
}
interface QrCircle {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
}
export type QrShape = QrRect | QrCircle;

interface QrFrameLayout {
  style: QrFrame['style'];
  /**
   * Painted first, in order (frame color, then the background inside it). With `hole`, the shape
   * minus the hole (even-odd): a transparent code keeps its frame as a ring.
   */
  fills: { shape: QrShape; color: string; hole?: QrShape }[];
  text: string;
  textColor: string;
  /** Center of the text line and its baseline, in module units. */
  textX: number;
  textY: number;
  fontSize: number;
}

/** Everything a renderer needs to draw a designed code (all lengths in modules). */
export interface QrLayout {
  version: number;
  ecc: QrEcc;
  /** Modules per side of the symbol (without the quiet zone). */
  n: number;
  margin: number;
  /** The whole drawing: the code plus its quiet zone, plus the frame when there is one. */
  width: number;
  height: number;
  /** Top-left corner of the code's quiet zone inside the drawing. */
  codeX: number;
  codeY: number;
  /** The raw symbol, `matrix[y][x]` true = dark (before the logo area is cleared). */
  matrix: boolean[][];
  fg: string;
  /** Undefined = transparent. */
  bg: string | undefined;
  /** Data and timing modules (finders excluded, logo area cleared). */
  modules: QrShape[];
  /** The three position markers: a ring (outer minus inner, even-odd) and an eye. */
  finders: { outer: QrShape; inner: QrShape; eye: QrShape }[];
  logo: { src: string; x: number; y: number; size: number } | null;
  frame: QrFrameLayout | null;
  font: QrFont;
  /** Text in the middle, on the cleared area (`x`, `y`, `w`, `h` its box; `textY` the baseline). */
  center: {
    text: string;
    x: number;
    y: number;
    w: number;
    h: number;
    textX: number;
    textY: number;
    fontSize: number;
  } | null;
  /** An image over the quiet zone square (`size` wide), under a veil of `bg` at `veil` opacity. */
  backdrop: { src: string; x: number; y: number; size: number; veil: number } | null;
}

export interface QrLayoutOptions {
  margin?: number;
  fg?: string;
  bg?: string;
  modules?: QrModuleStyle;
  finders?: QrFinderStyle;
  logo?: QrLogo | null;
  frame?: QrFrame | null;
  ecc?: QrEcc;
  font?: QrFont;
  center?: string | null;
  backdrop?: QrBackdrop | null;
}

const LOGO_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
export const LOGO_MAX_CHARS = 150_000;

/** A logo we can embed safely (a small base64 PNG, JPEG or WebP). */
export function validLogoSrc(src: string): boolean {
  return src.length <= LOGO_MAX_CHARS && LOGO_SRC.test(src);
}

/** A background image we can embed: base64 PNG, JPEG or WebP, up to 600 000 characters. */
function validBackdropSrc(src: string): boolean {
  return src.length <= BACKDROP_MAX_CHARS && LOGO_SRC.test(src);
}

function clampLogoSize(size: number): number {
  return Number.isFinite(size) ? Math.min(0.3, Math.max(0.15, size)) : 0.2;
}

/** The module matrix plus every shape to draw, so the SVG, PNG and PDF all show the same code. */
export function qrLayout(value: string, opts: QrLayoutOptions = {}): QrLayout {
  const margin = opts.margin ?? 4;
  const moduleStyle = opts.modules ?? 'dots';
  const finderStyle = opts.finders ?? 'rounded';
  const logoIn = opts.logo && validLogoSrc(opts.logo.src) ? opts.logo : null;
  const font = opts.font ?? 'sans';
  // Center text stands in for a logo; with both, the logo wins.
  const centerIn = logoIn ? '' : (opts.center?.trim().slice(0, CENTER_TEXT_MAX) ?? '');
  const clears = Boolean(logoIn) || centerIn !== '';
  const ecc: QrEcc = clears ? 'H' : (opts.ecc ?? 'M');
  // With a logo, a slightly bigger symbol keeps the cleared area away from the timing patterns.
  const qr = encode(value, { ecc, border: 0, ...(clears ? { minVersion: 4 } : {}) });
  const n = qr.size;
  const full = n + margin * 2;
  const fg = opts.fg ?? 'currentColor';
  const bg = opts.bg;

  // Frame first: it decides where the code sits.
  let codeX = 0;
  let codeY = 0;
  let width = full;
  let height = full;
  let frame: QrFrameLayout | null = null;
  const frameIn = opts.frame && opts.frame.text.trim() ? opts.frame : null;
  if (frameIn) {
    const text = frameIn.text.trim().slice(0, 30);
    const bandH = full * 0.2;
    if (frameIn.style === 'box') {
      const t = Math.max(1, full * 0.035);
      codeX = t;
      codeY = t;
      width = full + 2 * t;
      height = full + bandH + 2 * t;
      const radius = t * 2.5;
      const fontSize = fitFont(text, full - 2 * t, bandH * 0.5, font);
      const inner = rect(t, t, full, full + bandH, Math.max(radius - t, 0));
      frame = {
        style: 'box',
        // Transparent: the frame is a ring and the inside stays see-through.
        fills: bg
          ? [
              { shape: rect(0, 0, width, height, radius), color: frameIn.color },
              { shape: inner, color: bg },
            ]
          : [{ shape: rect(0, 0, width, height, radius), color: frameIn.color, hole: inner }],
        text,
        textColor: frameIn.color,
        textX: width / 2,
        textY: t + full + bandH * 0.45 + fontSize * 0.35,
        fontSize,
      };
    } else {
      const inset = Math.min(margin, 2);
      const barW = full - inset * 2;
      const gap = margin >= 2 ? 0 : 1;
      const bottom = Math.max(margin * 0.5, 1);
      width = full;
      height = full + gap + bandH + bottom;
      const fontSize = fitFont(text, barW - bandH * 0.5, bandH * 0.5, font);
      const barY = full + gap;
      frame = {
        style: 'banner',
        fills: [{ shape: rect(inset, barY, barW, bandH, bandH * 0.22), color: frameIn.color }],
        text,
        textColor: readableOn(frameIn.color),
        textX: width / 2,
        textY: barY + bandH / 2 + fontSize * 0.35,
        fontSize,
      };
    }
  }

  const ox = codeX + margin;
  const oy = codeY + margin;
  const finderOrigins = [
    [0, 0],
    [n - 7, 0],
    [0, n - 7],
  ] as const;
  const inFinder = (x: number, y: number) =>
    finderOrigins.some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);

  // The logo clears data modules only (never finders, timing, alignment or format info).
  let logo: QrLayout['logo'] = null;
  let cleared: ((x: number, y: number) => boolean) | null = null;
  if (logoIn) {
    const size = clampLogoSize(logoIn.size) * n;
    const half = size / 2 + 0.75;
    const c = n / 2;
    cleared = (x, y) =>
      qr.types[y]?.[x] === QrCodeDataType.Data &&
      Math.abs(x + 0.5 - c) < half &&
      Math.abs(y + 0.5 - c) < half;
    logo = { src: logoIn.src, x: ox + c - size / 2, y: oy + c - size / 2, size };
  }
  let center: QrLayout['center'] = null;
  if (centerIn) {
    // Up to about a third of the symbol wide and an eighth tall, padded like a label.
    const fontSize = fitFont(centerIn, n * 0.3, n * 0.12, font);
    const w = textWidthEm(centerIn, font) * fontSize + fontSize * 0.9;
    const h = fontSize * 1.5;
    const c = n / 2;
    cleared = (x, y) =>
      qr.types[y]?.[x] === QrCodeDataType.Data &&
      Math.abs(x + 0.5 - c) < w / 2 + 0.5 &&
      Math.abs(y + 0.5 - c) < h / 2 + 0.5;
    center = {
      text: centerIn,
      x: ox + c - w / 2,
      y: oy + c - h / 2,
      w,
      h,
      textX: ox + c,
      textY: oy + c + fontSize * 0.35,
      fontSize,
    };
  }
  const backdropIn =
    opts.backdrop && bg && validBackdropSrc(opts.backdrop.src) ? opts.backdrop : null;
  const backdrop: QrLayout['backdrop'] = backdropIn
    ? {
        src: backdropIn.src,
        x: codeX,
        y: codeY,
        size: full,
        veil: Math.min(1, Math.max(0.5, backdropIn.veil)),
      }
    : null;
  const dark = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < n &&
    y < n &&
    Boolean(qr.data[y]?.[x]) &&
    !inFinder(x, y) &&
    !cleared?.(x, y);

  const modules: QrShape[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!dark(x, y)) continue;
      if (moduleStyle === 'dots') {
        modules.push({ kind: 'circle', cx: ox + x + 0.5, cy: oy + y + 0.5, r: 0.45 });
      } else if (moduleStyle === 'rounded') {
        // Round a corner only where the module is exposed on both sides of it, so runs and blocks
        // stay joined and only their outer corners soften.
        const up = dark(x, y - 1);
        const down = dark(x, y + 1);
        const left = dark(x - 1, y);
        const right = dark(x + 1, y);
        const r = 0.5;
        modules.push(
          rect(ox + x, oy + y, 1, 1, [
            !up && !left ? r : 0,
            !up && !right ? r : 0,
            !down && !right ? r : 0,
            !down && !left ? r : 0,
          ]),
        );
      } else {
        let run = 1;
        while (dark(x + run, y)) run++;
        modules.push(rect(ox + x, oy + y, run, 1, 0));
        x += run - 1;
      }
    }
  }

  const finders = finderOrigins.map(([fx, fy]) => {
    const x = ox + fx;
    const y = oy + fy;
    if (finderStyle === 'circle') {
      return {
        outer: circle(x + 3.5, y + 3.5, 3.5),
        inner: circle(x + 3.5, y + 3.5, 2.5),
        eye: circle(x + 3.5, y + 3.5, 1.5),
      };
    }
    const outer = finderStyle === 'rounded' ? 2.2 : 0;
    return {
      outer: rect(x, y, 7, 7, outer),
      inner: rect(x + 1, y + 1, 5, 5, Math.max(outer - 1, 0)),
      eye: rect(x + 2, y + 2, 3, 3, finderStyle === 'rounded' ? 1 : 0),
    };
  });

  return {
    version: qr.version,
    ecc,
    n,
    margin,
    width,
    height,
    codeX,
    codeY,
    matrix: qr.data,
    fg,
    bg,
    modules,
    finders,
    logo,
    frame,
    font,
    center,
    backdrop,
  };
}

function rect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | readonly [number, number, number, number],
): QrRect {
  return { kind: 'rect', x, y, w, h, r: typeof r === 'number' ? [r, r, r, r] : r };
}

function circle(cx: number, cy: number, r: number): QrCircle {
  return { kind: 'circle', cx, cy, r };
}

/** Largest font size (≤ max) at which `text` fits `width`, in the font's bold metrics. */
function fitFont(text: string, width: number, max: number, font: QrFont = 'sans'): number {
  const em = textWidthEm(text, font);
  return em > 0 ? Math.min(max, width / em) : max;
}

/** CSS font stacks for the SVG; the PDF uses the matching base font. */
export const QR_FONT_FAMILY: Record<QrFont, string> = {
  sans: 'Helvetica, Arial, sans-serif',
  serif: "'Times New Roman', Times, serif",
  mono: "'Courier New', Courier, monospace",
};

/** The PDF base font for each typeface (no embedding needed). */
export const QR_PDF_FONT: Record<QrFont, string> = {
  sans: 'Helvetica-Bold',
  serif: 'Times-Bold',
  mono: 'Courier-Bold',
};

// Helvetica-Bold advance widths (1/1000 em) for ASCII 32–126, from the standard AFM.
const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

// Times-Bold advance widths (1/1000 em) for ASCII 32–126 in WinAnsi, from the standard AFM.
const TIMES_BOLD = [
  250, 333, 555, 500, 500, 1000, 833, 278, 333, 333, 500, 570, 250, 333, 250, 278, 500, 500, 500,
  500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570, 570, 500, 930, 722, 667, 722, 722, 667,
  611, 778, 778, 389, 500, 778, 667, 944, 722, 778, 611, 778, 722, 556, 667, 722, 722, 1000, 722,
  722, 667, 333, 278, 333, 581, 500, 333, 500, 556, 444, 556, 444, 333, 500, 556, 278, 333, 556,
  278, 833, 556, 500, 556, 556, 444, 389, 333, 556, 500, 722, 500, 500, 444, 394, 220, 394, 520,
];

/**
 * Width of `text` in em, in the bold face of `font` (Helvetica, Times or Courier); accented
 * letters measure as their base letter.
 */
export function textWidthEm(text: string, font: QrFont = 'sans'): number {
  let total = 0;
  for (const ch of text) {
    if (font === 'mono') {
      total += 600;
      continue;
    }
    let code = ch.charCodeAt(0);
    if (code > 126) {
      if (ch === '¡') code = 33;
      else if (ch === '¿') code = 63;
      else code = ch.normalize('NFD').charCodeAt(0);
    }
    total += (font === 'serif' ? TIMES_BOLD : HELVETICA_BOLD)[code - 32] ?? 556;
  }
  return total / 1000;
}

/** Path data (SVG syntax) for a shape. */
function shapePath(s: QrShape): string {
  if (s.kind === 'circle') {
    const { cx, cy, r } = s;
    return `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(2 * r)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-2 * r)} 0z`;
  }
  const { x, y, w, h, r } = s;
  const [tl, tr, br, bl] = r;
  if (!tl && !tr && !br && !bl) return `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}z`;
  let d = `M${num(x + tl)} ${num(y)}H${num(x + w - tr)}`;
  if (tr) d += `A${num(tr)} ${num(tr)} 0 0 1 ${num(x + w)} ${num(y + tr)}`;
  d += `V${num(y + h - br)}`;
  if (br) d += `A${num(br)} ${num(br)} 0 0 1 ${num(x + w - br)} ${num(y + h)}`;
  d += `H${num(x + bl)}`;
  if (bl) d += `A${num(bl)} ${num(bl)} 0 0 1 ${num(x)} ${num(y + h - bl)}`;
  d += `V${num(y + tl)}`;
  if (tl) d += `A${num(tl)} ${num(tl)} 0 0 1 ${num(x + tl)} ${num(y)}`;
  return `${d}z`;
}

/** Short decimal output: at most 3 places, no trailing zeros. */
export function num(v: number): string {
  const s = (Math.round(v * 1000) / 1000).toString();
  return s === '-0' ? '0' : s;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Draws a {@link QrLayout} as SVG. `size` = pixel width (height follows the frame). */
export function layoutSvg(layout: QrLayout, size?: number): string {
  const { width: w, height: h, fg, bg, frame, logo, center, backdrop } = layout;
  const color = escapeXml(fg);
  const family = escapeXml(QR_FONT_FAMILY[layout.font ?? 'sans']);
  let body = '';
  if (bg) body += `<rect width="${num(w)}" height="${num(h)}" fill="${escapeXml(bg)}"/>`;
  if (frame) {
    for (const f of frame.fills) {
      body += f.hole
        ? `<path fill="${escapeXml(f.color)}" fill-rule="evenodd" d="${shapePath(f.shape)}${shapePath(f.hole)}"/>`
        : `<path fill="${escapeXml(f.color)}" d="${shapePath(f.shape)}"/>`;
    }
  }
  if (backdrop && bg) {
    const { x, y, size: s } = backdrop;
    body += `<image x="${num(x)}" y="${num(y)}" width="${num(s)}" height="${num(s)}" preserveAspectRatio="xMidYMid slice" xlink:href="${escapeXml(backdrop.src)}"/>`;
    body += `<rect x="${num(x)}" y="${num(y)}" width="${num(s)}" height="${num(s)}" fill="${escapeXml(bg)}" fill-opacity="${num(backdrop.veil)}"/>`;
  }
  body += `<path fill="${color}" d="${layout.modules.map(shapePath).join('')}"/>`;
  body += `<path fill="${color}" fill-rule="evenodd" d="${layout.finders
    .map((f) => shapePath(f.outer) + shapePath(f.inner))
    .join('')}"/>`;
  body += `<path fill="${color}" d="${layout.finders.map((f) => shapePath(f.eye)).join('')}"/>`;
  if (logo) {
    body += `<image x="${num(logo.x)}" y="${num(logo.y)}" width="${num(logo.size)}" height="${num(logo.size)}" preserveAspectRatio="xMidYMid meet" xlink:href="${escapeXml(logo.src)}"/>`;
  }
  if (center) {
    body += `<text x="${num(center.textX)}" y="${num(center.textY)}" font-family="${family}" font-weight="700" font-size="${num(center.fontSize)}" text-anchor="middle" fill="${color}">${escapeXml(center.text)}</text>`;
  }
  if (frame) {
    body += `<text x="${num(frame.textX)}" y="${num(frame.textY)}" font-family="${family}" font-weight="700" font-size="${num(frame.fontSize)}" text-anchor="middle" fill="${escapeXml(frame.textColor)}">${escapeXml(frame.text)}</text>`;
  }
  const dimensions = size ? ` width="${size}" height="${Math.round((size * h) / w)}"` : '';
  // The xlink namespace only when an <image> uses it.
  const xlink = logo || (backdrop && bg) ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg"${xlink} viewBox="0 0 ${num(w)} ${num(h)}"${dimensions} shape-rendering="geometricPrecision" role="img" aria-label="QR code">${body}</svg>`;
}

/** White or near-black, whichever reads better on `color`. */
export function readableOn(color: string): string {
  return contrast(color, '#FFFFFF') >= contrast(color, '#111111') ? '#FFFFFF' : '#111111';
}

/** WCAG relative luminance of `#RGB` / `#RRGGBB`; 0 for anything else. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return 0;
  const h = m[1].length === 3 ? m[1].replaceAll(/./g, (c) => c + c) : m[1];
  const linear = (i: number) => {
    const c = Number.parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(0) + 0.7152 * linear(2) + 0.0722 * linear(4);
}

function contrast(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * An SVG string for a QR code that encodes `data`.
 * @example
 * const svg = qrSvg('https://cafeluna.zixip.app', { color: '#0E8B6C', frame: { style: 'banner', text: 'Scan me', color: '#0E8B6C' } });
 */
export function qrSvg(data: string, options: QrSvgOptions = {}): string {
  const layout = qrLayout(data, {
    margin: Math.max(0, options.margin ?? 4),
    fg: options.color ?? '#000000',
    ...(options.background === null ? {} : { bg: options.background ?? '#FFFFFF' }),
    modules: options.modules ?? 'dots',
    finders: options.finders ?? 'rounded',
    logo: options.logo ?? null,
    frame: options.frame ?? null,
    ...(options.ecc ? { ecc: options.ecc } : {}),
  });
  return layoutSvg(layout, options.size);
}
