/**
 * Signatures on any website's form (ADR-0023): a pad to draw on, added before each
 * `<input data-zixip-signature>` inside a `<form data-zixip-form>`.
 *
 *   <label for="sig">Sign to accept the terms</label>
 *   <input id="sig" name="signature" data-zixip-signature required placeholder="Your full name">
 *   <p data-zixip-agreement>I accept the terms of service…</p>
 *
 * The input stays the accessible way to sign (type your full name), and what signs without
 * script. Drawing records the strokes on the input (`data-zixip-strokes`, `M x y L x y …` in a
 * 600×200 box) and makes typing optional; Clear, or the form's reset, starts over. The forms
 * module sends both with the text agreed to (`data-zixip-agreement` on the input, or the form's
 * `[data-zixip-agreement]` element); Zixip draws the SVG and keeps when and from where it was
 * signed. Loaded by itself when a page has `[data-zixip-signature]` (the `signature` browser
 * module); no copy of its own beyond the Clear button (`data-zixip-clear` changes it).
 */
/**
 * Adds a pad before every `input[data-zixip-signature]` (now, or once the page has loaded).
 * Runs by itself on pages that have one.
 */
export declare function attachSignatures(selector?: string): void;
