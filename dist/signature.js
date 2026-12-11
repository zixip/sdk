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
const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
const W = 600;
const H = 200;
/** Under the API's 20,000 characters, with room for the last point. */
const MAX = 19_900;
function pad(input) {
    if (input.dataset.zixipPad)
        return;
    input.dataset.zixipPad = '1';
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:grid;gap:6px;justify-items:end;margin:4px 0';
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', input.getAttribute('aria-label') ?? 'Signature pad');
    canvas.style.cssText =
        'display:block;width:100%;height:auto;aspect-ratio:3/1;border:1px dashed currentColor;border-radius:8px;touch-action:none;cursor:crosshair;background:transparent';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = input.dataset.zixipClear ?? 'Clear';
    wrap.append(canvas, clear);
    input.before(wrap);
    const ctx = canvas.getContext('2d');
    if (!ctx)
        return;
    const required = input.required;
    let parts = [];
    let size = 0;
    let points = 0;
    let last = null;
    let down = false;
    const at = (e) => {
        const r = canvas.getBoundingClientRect();
        return [
            clamp(((e.clientX - r.left) * W) / r.width, W),
            clamp(((e.clientY - r.top) * H) / r.height, H),
        ];
    };
    const add = (part) => {
        parts.push(part);
        size += part.length + 1;
    };
    const save = () => {
        if (points >= 2)
            input.dataset.zixipStrokes = parts.join(' ');
        else
            delete input.dataset.zixipStrokes;
        input.required = required && points < 2;
    };
    const reset = () => {
        parts = [];
        size = 0;
        points = 0;
        ctx.clearRect(0, 0, W, H);
        save();
    };
    canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        canvas.setPointerCapture?.(e.pointerId);
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = getComputedStyle(input).color;
        const p = at(e);
        if (size > MAX)
            return;
        down = true;
        last = p;
        add(`M${p[0]} ${p[1]}`);
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
    });
    canvas.addEventListener('pointermove', (e) => {
        if (!down || !last)
            return;
        const p = at(e);
        if ((p[0] === last[0] && p[1] === last[1]) || size > MAX)
            return;
        add(`L${p[0]} ${p[1]}`);
        points++;
        ctx.lineTo(p[0], p[1]);
        ctx.stroke();
        last = p;
    });
    const up = () => {
        if (!down)
            return;
        down = false;
        points++;
        save();
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    clear.addEventListener('click', reset);
    input.form?.addEventListener('reset', reset);
}
/**
 * Adds a pad before every `input[data-zixip-signature]` (now, or once the page has loaded).
 * Runs by itself on pages that have one.
 */
export function attachSignatures(selector = 'input[data-zixip-signature]') {
    if (typeof document === 'undefined')
        return;
    const run = () => {
        for (const input of document.querySelectorAll(selector))
            pad(input);
    };
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', run);
    else
        run();
}
//# sourceMappingURL=signature.js.map