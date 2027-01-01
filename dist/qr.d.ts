/** Shared by the dashboard, link downloads and API. Square position markers stay distinct
 * beside text and graphics. Rounded modules join their neighbours at every scale. */
export declare const DEFAULT_LINK_QR: {
    readonly v: 1;
    readonly fg: '#000000';
    readonly bg: '#FFFFFF';
    readonly modules: 'rounded';
    readonly finders: 'square';
    readonly logo: null;
    readonly frame: null;
};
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
export declare const CENTER_TEXT_MAX = 12;
export declare const BACKDROP_MAX_CHARS = 600000;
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
    fills: {
        shape: QrShape;
        color: string;
        hole?: QrShape;
    }[];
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
    finders: {
        outer: QrShape;
        inner: QrShape;
        eye: QrShape;
    }[];
    logo: {
        src: string;
        x: number;
        y: number;
        size: number;
    } | null;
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
    backdrop: {
        src: string;
        x: number;
        y: number;
        size: number;
        veil: number;
    } | null;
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
export declare const LOGO_MAX_CHARS = 150000;
/** A logo we can embed safely (a small base64 PNG, JPEG or WebP). */
export declare function validLogoSrc(src: string): boolean;
/** The module matrix plus every shape to draw, so the SVG, PNG and PDF all show the same code. */
export declare function qrLayout(value: string, opts?: QrLayoutOptions): QrLayout;
/** CSS font stacks for the SVG; the PDF uses the matching base font. */
export declare const QR_FONT_FAMILY: Record<QrFont, string>;
/** The PDF base font for each typeface (no embedding needed). */
export declare const QR_PDF_FONT: Record<QrFont, string>;
/**
 * Width of `text` in em, in the bold face of `font` (Helvetica, Times or Courier); accented
 * letters measure as their base letter.
 */
export declare function textWidthEm(text: string, font?: QrFont): number;
/** Short decimal output: at most 3 places, no trailing zeros. */
export declare function num(v: number): string;
export declare function escapeXml(s: string): string;
/** Draws a {@link QrLayout} as SVG. `size` = pixel width (height follows the frame). */
export declare function layoutSvg(layout: QrLayout, size?: number): string;
/** White or near-black, whichever reads better on `color`. */
export declare function readableOn(color: string): string;
/**
 * An SVG string for a QR code that encodes `data`.
 * @example
 * const svg = qrSvg('https://cafeluna.zixip.app', { color: '#0E8B6C', frame: { style: 'banner', text: 'Scan me', color: '#0E8B6C' } });
 */
export declare function qrSvg(data: string, options?: QrSvgOptions): string;
export {};
