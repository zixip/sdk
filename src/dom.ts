/** Zero-specificity defaults for widgets. A host page can override them with its own styles. */
export function controlStyles(root: string): string {
  return `:where(${root}){--zx-line:color-mix(in srgb,currentColor 48%,transparent);--zx-accent:var(--zixip-accent,currentColor);--zx-tint:color-mix(in srgb,var(--zx-accent) 9%,transparent);font:inherit;color:inherit;overflow-wrap:anywhere}
:where(${root} *){box-sizing:border-box;min-width:0}
:where(${root},${root} form,${root} fieldset,${root} label){display:grid;gap:1rem;grid-template-columns:minmax(0,1fr)}
:where(${root} fieldset){border:0;padding:0;margin:0;gap:.625rem}
:where(${root} legend){padding:0;margin-bottom:.625rem;font-weight:650}
:where(${root} label){gap:.375rem}
:where(${root} :is(input:not([type=radio],[type=checkbox]),select,textarea,button)){padding:.625rem .75rem;min-height:2.75rem;font:inherit;border:1px solid var(--zx-line);border-radius:.75rem;background:transparent;color:inherit}
:where(${root} button){cursor:pointer;font-weight:600}
:where(${root} button:disabled){opacity:.5;cursor:default}
:where(${root} :is(button:enabled:hover,label:has(input:checked))){background:var(--zx-tint)}
:where(${root} :is(button[type=submit],button[aria-pressed=true])){background:var(--zx-tint);border-color:var(--zx-accent);box-shadow:inset 0 0 0 1px var(--zx-accent);font-weight:650}
:where(${root} input:is([type=radio],[type=checkbox])){accent-color:var(--zx-accent);margin:0;width:1.125rem;height:1.125rem;flex:none}
:where(${root} [hidden]){display:none}`.replaceAll('\n', '');
}

/** Building plain HTML in the browser modules (booking, cart): one element with its attributes. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> = {},
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
}

export function formText(form: HTMLFormElement) {
  const data = new FormData(form);
  return (key: string) => {
    const value = data.get(key);
    return typeof value === 'string' ? value : '';
  };
}

export const saveLabel = (lang: 'en' | 'es') =>
  lang === 'es' ? 'Guardar en mi cuenta' : 'Save to my account';

/** One-record invitation only. Verification happens on the app, never inside site HTML. */
export function saveToAccount(href: string, lang: 'en' | 'es') {
  return el('a', { href, target: '_blank', rel: 'noreferrer' }, saveLabel(lang));
}
