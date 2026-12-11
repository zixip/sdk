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
/** Text in the middle of the code instead of a logo (Bitly). */
export const CENTER_TEXT_MAX = 12;
export const BACKDROP_MAX_CHARS = 600_000;
const LOGO_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
export const LOGO_MAX_CHARS = 150_000;
/** A logo we can embed safely (a small base64 PNG, JPEG or WebP). */
export function validLogoSrc(src) {
    return src.length <= LOGO_MAX_CHARS && LOGO_SRC.test(src);
}
/** A background image we can embed: base64 PNG, JPEG or WebP, up to 600 000 characters. */
function validBackdropSrc(src) {
    return src.length <= BACKDROP_MAX_CHARS && LOGO_SRC.test(src);
}
function clampLogoSize(size) {
    return Number.isFinite(size) ? Math.min(0.3, Math.max(0.15, size)) : 0.2;
}
/** The module matrix plus every shape to draw, so the SVG, PNG and PDF all show the same code. */
export function qrLayout(value, opts = {}) {
    const margin = opts.margin ?? 4;
    const moduleStyle = opts.modules ?? 'dots';
    const finderStyle = opts.finders ?? 'rounded';
    const logoIn = opts.logo && validLogoSrc(opts.logo.src) ? opts.logo : null;
    const font = opts.font ?? 'sans';
    // Center text stands in for a logo; with both, the logo wins.
    const centerIn = logoIn ? '' : (opts.center?.trim().slice(0, CENTER_TEXT_MAX) ?? '');
    const clears = Boolean(logoIn) || centerIn !== '';
    const ecc = clears ? 'H' : (opts.ecc ?? 'M');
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
    let frame = null;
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
        }
        else {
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
    ];
    const inFinder = (x, y) => finderOrigins.some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
    // The logo clears data modules only (never finders, timing, alignment or format info).
    let logo = null;
    let cleared = null;
    if (logoIn) {
        const size = clampLogoSize(logoIn.size) * n;
        const half = size / 2 + 0.75;
        const c = n / 2;
        cleared = (x, y) => qr.types[y]?.[x] === QrCodeDataType.Data &&
            Math.abs(x + 0.5 - c) < half &&
            Math.abs(y + 0.5 - c) < half;
        logo = { src: logoIn.src, x: ox + c - size / 2, y: oy + c - size / 2, size };
    }
    let center = null;
    if (centerIn) {
        // Up to about a third of the symbol wide and an eighth tall, padded like a label.
        const fontSize = fitFont(centerIn, n * 0.3, n * 0.12, font);
        const w = textWidthEm(centerIn, font) * fontSize + fontSize * 0.9;
        const h = fontSize * 1.5;
        const c = n / 2;
        cleared = (x, y) => qr.types[y]?.[x] === QrCodeDataType.Data &&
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
    const backdropIn = opts.backdrop && bg && validBackdropSrc(opts.backdrop.src) ? opts.backdrop : null;
    const backdrop = backdropIn
        ? {
            src: backdropIn.src,
            x: codeX,
            y: codeY,
            size: full,
            veil: Math.min(1, Math.max(0.5, backdropIn.veil)),
        }
        : null;
    const dark = (x, y) => x >= 0 &&
        y >= 0 &&
        x < n &&
        y < n &&
        Boolean(qr.data[y]?.[x]) &&
        !inFinder(x, y) &&
        !cleared?.(x, y);
    const modules = [];
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            if (!dark(x, y))
                continue;
            if (moduleStyle === 'dots') {
                modules.push({ kind: 'circle', cx: ox + x + 0.5, cy: oy + y + 0.5, r: 0.45 });
            }
            else if (moduleStyle === 'rounded') {
                // Round a corner only where the module is exposed on both sides of it, so runs and blocks
                // stay joined and only their outer corners soften.
                const up = dark(x, y - 1);
                const down = dark(x, y + 1);
                const left = dark(x - 1, y);
                const right = dark(x + 1, y);
                const r = 0.5;
                modules.push(rect(ox + x, oy + y, 1, 1, [
                    !up && !left ? r : 0,
                    !up && !right ? r : 0,
                    !down && !right ? r : 0,
                    !down && !left ? r : 0,
                ]));
            }
            else {
                let run = 1;
                while (dark(x + run, y))
                    run++;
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
function rect(x, y, w, h, r) {
    return { kind: 'rect', x, y, w, h, r: typeof r === 'number' ? [r, r, r, r] : r };
}
function circle(cx, cy, r) {
    return { kind: 'circle', cx, cy, r };
}
/** Largest font size (≤ max) at which `text` fits `width`, in the font's bold metrics. */
function fitFont(text, width, max, font = 'sans') {
    const em = textWidthEm(text, font);
    return em > 0 ? Math.min(max, width / em) : max;
}
/** CSS font stacks for the SVG; the PDF uses the matching base font. */
export const QR_FONT_FAMILY = {
    sans: 'Helvetica, Arial, sans-serif',
    serif: "'Times New Roman', Times, serif",
    mono: "'Courier New', Courier, monospace",
};
/** The PDF base font for each typeface (no embedding needed). */
export const QR_PDF_FONT = {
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
export function textWidthEm(text, font = 'sans') {
    let total = 0;
    for (const ch of text) {
        if (font === 'mono') {
            total += 600;
            continue;
        }
        let code = ch.charCodeAt(0);
        if (code > 126) {
            if (ch === '¡')
                code = 33;
            else if (ch === '¿')
                code = 63;
            else
                code = ch.normalize('NFD').charCodeAt(0);
        }
        total += (font === 'serif' ? TIMES_BOLD : HELVETICA_BOLD)[code - 32] ?? 556;
    }
    return total / 1000;
}
/** Path data (SVG syntax) for a shape. */
function shapePath(s) {
    if (s.kind === 'circle') {
        const { cx, cy, r } = s;
        return `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(2 * r)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-2 * r)} 0z`;
    }
    const { x, y, w, h, r } = s;
    const [tl, tr, br, bl] = r;
    if (!tl && !tr && !br && !bl)
        return `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}z`;
    let d = `M${num(x + tl)} ${num(y)}H${num(x + w - tr)}`;
    if (tr)
        d += `A${num(tr)} ${num(tr)} 0 0 1 ${num(x + w)} ${num(y + tr)}`;
    d += `V${num(y + h - br)}`;
    if (br)
        d += `A${num(br)} ${num(br)} 0 0 1 ${num(x + w - br)} ${num(y + h)}`;
    d += `H${num(x + bl)}`;
    if (bl)
        d += `A${num(bl)} ${num(bl)} 0 0 1 ${num(x)} ${num(y + h - bl)}`;
    d += `V${num(y + tl)}`;
    if (tl)
        d += `A${num(tl)} ${num(tl)} 0 0 1 ${num(x + tl)} ${num(y)}`;
    return `${d}z`;
}
/** Short decimal output: at most 3 places, no trailing zeros. */
export function num(v) {
    const s = (Math.round(v * 1000) / 1000).toString();
    return s === '-0' ? '0' : s;
}
export function escapeXml(s) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
/** Draws a {@link QrLayout} as SVG. `size` = pixel width (height follows the frame). */
export function layoutSvg(layout, size) {
    const { width: w, height: h, fg, bg, frame, logo, center, backdrop } = layout;
    const color = escapeXml(fg);
    const family = escapeXml(QR_FONT_FAMILY[layout.font ?? 'sans']);
    let body = '';
    if (bg)
        body += `<rect width="${num(w)}" height="${num(h)}" fill="${escapeXml(bg)}"/>`;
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
export function readableOn(color) {
    return contrast(color, '#FFFFFF') >= contrast(color, '#111111') ? '#FFFFFF' : '#111111';
}
/** WCAG relative luminance of `#RGB` / `#RRGGBB`; 0 for anything else. */
function luminance(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
    if (!m?.[1])
        return 0;
    const h = m[1].length === 3 ? m[1].replaceAll(/./g, (c) => c + c) : m[1];
    const linear = (i) => {
        const c = Number.parseInt(h.slice(i, i + 2), 16) / 255;
        return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(0) + 0.7152 * linear(2) + 0.0722 * linear(4);
}
function contrast(a, b) {
    const [la, lb] = [luminance(a), luminance(b)];
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/**
 * An SVG string for a QR code that encodes `data`.
 * @example
 * const svg = qrSvg('https://cafeluna.zixip.app', { color: '#0E8B6C', frame: { style: 'banner', text: 'Scan me', color: '#0E8B6C' } });
 */
export function qrSvg(data, options = {}) {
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
//# sourceMappingURL=qr.js.map