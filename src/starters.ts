/** Standalone files for a hosted site or a private team tool. No build or embedded key. */
import type { SiteVisibility } from './resources/sites.ts';

interface StarterFile {
  path: string;
  content: string;
}

const INDEX = `<!doctype html>
<html lang="{{lang}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{Tool name}}</title>
<link rel="stylesheet" href="/app.css">
<link rel="modulepreload" href="/_zixip/sdk/tool.js">
<script src="/app.js" defer></script>
</head>
<body>
<header class="bar">
  <strong>{{Tool name}}</strong>
  <span class="muted" id="who"></span>
</header>
<main>
  <section class="card">
    <div class="head">
      <div>
        <h1>{{Customers}}</h1>
        <p class="muted">{{What this list is for, in one line}}</p>
      </div>
      <form id="filters" class="filters" role="search">
        <input name="q" type="search" placeholder="{{Search contacts}}" aria-label="{{Search name, email or company}}">
        <select name="stage" aria-label="{{Stage}}">
          <option value="">{{All stages}}</option>
          <option value="new">{{New}}</option>
          <option value="contacted">{{Contacted}}</option>
          <option value="qualified">{{Qualified}}</option>
          <option value="won">{{Won}}</option>
          <option value="lost">{{Lost}}</option>
        </select>
      </form>
    </div>
    <div class="scroll" tabindex="0" role="region" aria-label="{{Customers}}">
      <table aria-label="{{Customers}}">
        <thead><tr><th scope="col">{{Name}}</th><th scope="col">{{Email}}</th><th scope="col">{{Phone}}</th><th scope="col">{{Next follow-up}}</th></tr></thead>
        <tbody id="contacts" data-zixip-list="contacts">
          <template><tr>
            <td data-zixip-field="name"></td>
            <td data-label="{{Email}}"><a data-zixip-field="email"></a></td>
            <td data-label="{{Phone}}"><a data-zixip-field="phone"></a></td>
            <td data-label="{{Next follow-up}}" data-zixip-field="nextFollowUpAt" data-zixip-format="date"></td>
          </tr></template>
        </tbody>
      </table>
    </div>
    <p class="muted" data-zixip-loading="contacts">{{Loading…}}</p>
    <p class="muted" data-zixip-empty="contacts" hidden>{{No customers match.}}</p>
    <p class="error" role="alert" data-zixip-error="contacts" hidden></p>
    <button type="button" class="secondary" data-zixip-more="contacts" hidden>{{Load more}}</button>
  </section>
  <section class="card" id="follow-ups">
    <h2>{{My open follow-ups}}</h2>
    <ul class="rows" id="tasks" data-zixip-list="tasks" data-view="open" data-assignee="me">
      <template><li>
        <span><strong data-zixip-field="title"></strong> <span class="muted" data-zixip-field="contact"></span></span>
        <span class="muted" data-zixip-field="dueAt" data-zixip-format="date"></span>
        <button type="button" class="secondary" data-action="done">{{Done}}</button>
      </li></template>
    </ul>
    <p class="muted" data-zixip-empty="tasks" hidden>{{No open follow-ups.}}</p>
    <p class="error" role="alert" data-zixip-error="tasks" hidden></p>
    <p class="error" id="action-error" role="alert" hidden></p>
    <p class="muted" id="confirm" hidden>{{This site made many changes this hour.}} <a id="confirm-link" target="_blank" rel="noopener">{{Open Zixip to confirm}}</a></p>
  </section>
</main>
</body>
</html>
`;

const CSS = `:root {
  color-scheme: light dark;
  --bg: #fafafa;
  --surface: #ffffff;
  --ink: #0a0a0a;
  --muted: #626262;
  --line: #e5e5e5;
  --accent: #0a0a0a;
  --accent-ink: #fafafa;
  --danger: #b91c1c;
  color-scheme: light dark;
  --radius: 10px;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #0a0a0a; --surface: #171717; --ink: #fafafa; --muted: #a3a3a3; --line: #262626; --accent: #fafafa; --accent-ink: #0a0a0a; --danger: #fca5a5; }
}
* { box-sizing: border-box; }
body { margin: 0; overflow-wrap: anywhere; background: var(--bg); color: var(--ink); font-size: 14px; line-height: 1.5; }
.bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 20px; border-bottom: 1px solid var(--line); background: var(--surface); }
:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
main { grid-template-columns: minmax(0, 1fr); max-width: 1100px; margin: 0 auto; padding: 24px 16px; display: grid; gap: 16px; }
.card { grid-template-columns: minmax(0, 1fr); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 16px; display: grid; gap: 12px; }
.head { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px; }
h1, h2 { font-size: 18px; font-weight: 600; margin: 0; }
.muted { color: var(--muted); margin: 0; }
.error { color: var(--danger); margin: 0; }
.filters { min-width: 0; display: flex; flex-wrap: wrap; gap: 8px; }
input, select { min-width: 0; max-width: 100%; flex: 1 1 auto; font: inherit; color: inherit; background: var(--surface); border: 1px solid var(--muted); border-radius: 8px; padding: 6px 10px; min-height: 36px; }
button { font: inherit; border-radius: 8px; padding: 6px 14px; min-height: 36px; cursor: pointer; border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); }
button.secondary { background: transparent; color: var(--ink); border-color: var(--line); justify-self: start; }
button:disabled { opacity: .5; cursor: default; }
.scroll { overflow-x: auto; }
table { width: 100%; table-layout: fixed; border-collapse: collapse; }
th:nth-child(2) { width: 34%; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: normal; }
th { font-weight: 500; color: var(--muted); background: var(--bg); }
td:first-child { font-weight: 600; }
tbody tr:hover { background: var(--bg); }
td a { text-underline-offset: .2em; }
a { color: inherit; }
.rows { list-style: none; margin: 0; padding: 0; }
.rows li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.rows li > span:first-child { flex: 1 1 15rem; min-width: 0; }
@media (max-width: 700px) {
  main { padding: 14px 10px; gap: 12px; }
  .bar { padding: 12px 16px; }
  .head, .filters { width: 100%; }
  input, select, button { min-height: 44px; font-size: 16px; }
  input[type=search] { flex-basis: 100%; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  tbody, tr { display: block; width: 100%; }
  tr { padding-block: 12px; border-top: 1px solid var(--line); }
  td { display: block; white-space: normal; border: 0; padding: 4px 0; }
  td:first-child { font-size: 16px; }
  td[data-label] { display: grid; grid-template-columns: minmax(0, 34%) minmax(0, 1fr); gap: 12px; align-items: baseline; }
  td[data-label]::before { content: attr(data-label); color: var(--muted); font-size: 13px; }
  td > a { min-width: 0; }
  td:has(a[data-zixip-field="email"]) { grid-template-columns: minmax(0,1fr); gap: 0; }
  .rows li > span:first-child { flex-basis: 100%; }
}
[hidden] { display: none !important; }
`;

const JS = `// Runs as the member who opened the site (Zixip.forSite()), with their own role. Records are
// filled as text by Zixip.attachData(): never put them in innerHTML. Act only when the member
// clicks, never on the page's URL or hash.
async function start() {
  const who = document.getElementById('who');
  let Zixip, zixip, me;
  try {
    Zixip = await import('/_zixip/sdk/tool.js');
    zixip = Zixip.forSite();
    me = await zixip.me();
    who.textContent = me.name || me.workspace;
    if (!me.can.includes('lead:read')) {
      for (const section of document.querySelectorAll('section')) section.hidden = true;
      who.textContent += ' · {{Your role can’t see contacts}}';
      return;
    }
  } catch (error) {
    for (const section of document.querySelectorAll('section')) section.hidden = true;
    who.textContent = error.message;
    return;
  }
  if (!me.can.includes('lead:write')) {
    // The buttons live inside a template until attachData clones the rows.
    document.querySelector('#tasks template').content.querySelector('[data-action]').remove();
  }
  const data = await Zixip.attachData({ client: zixip });
  // A change: only from a click. Past 25 changes in an hour the member confirms in Zixip (a
  // new tab opens; if a popup blocker stopped it, the link below does the same).
  document.getElementById('tasks').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action="done"]');
    if (!button || !me.can.includes('lead:write')) return;
    const id = button.closest('[data-zixip-item]').dataset.zixipItem;
    const error = document.getElementById('action-error');
    button.disabled = true;
    error.hidden = true;
    try {
      await zixip.tasks.complete(id);
      document.getElementById('confirm').hidden = true;
      data.reload('tasks');
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
      button.disabled = false;
    }
  });
  window.addEventListener('zixip:confirm', (event) => {
    document.getElementById('confirm-link').href = event.detail.confirmUrl;
    document.getElementById('confirm').hidden = false;
  });
  // Filters are the list's data-* attributes: change them, then reload.
  const list = document.getElementById('contacts');
  const form = document.getElementById('filters');
  let timer;
  form.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const [key, value] of new FormData(form)) {
        if (value) list.dataset[key] = String(value);
        else delete list.dataset[key];
      }
      data.reload('contacts');
    }, 250);
  });
  form.addEventListener('submit', (event) => event.preventDefault());
}

start();
`;

/** The files of an internal tool, to deploy as they are (filling `{{…}}`) and build on. */
export const INTERNAL_TOOL_FILES: readonly StarterFile[] = [
  { path: 'index.html', content: INDEX },
  { path: 'app.css', content: CSS },
  { path: 'app.js', content: JS },
];

const CONTACT_FILES: StarterFile[] = [
  {
    path: 'index.html',
    content: `<!doctype html>
<html lang="{{lang}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{Contact}} · {{Tool name}}</title>
<link rel="stylesheet" href="/app.css">
<link rel="modulepreload" href="/_zixip/sdk/contact.js">
<script src="/app.js" defer></script>
</head>
<body>
<main>
  <header>
    <strong>{{Tool name}}</strong>
    <div>
      <h1>{{Let’s talk.}}</h1>
      <p>{{Tell us what you have in mind. We’ll reply to the email you share here.}}</p>
    </div>
  </header>
  <form method="post" data-zixip-form data-zixip-name="{{Website}}">
    <fieldset disabled>
      <legend>{{Get in touch}}</legend>
      <label>{{Name}}<input name="name" autocomplete="name" maxlength="100" required></label>
      <label>{{Email}}<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <label>{{Message}}<textarea name="message" rows="4" maxlength="2000" required></textarea></label>
      <button>{{Send message}} <span aria-hidden="true">→</span></button>
    </fieldset>
    <p role="status" data-zixip-status>{{Loading…}}</p>
    <noscript>{{Turn on JavaScript to use this form.}}</noscript>
  </form>
</main>
</body>
</html>
`,
  },
  {
    path: 'app.css',
    content: `:root { font: 100%/1.5 system-ui, sans-serif; color: #15312e; background: #f3f4ed; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100svh; display: grid; place-items: center; padding: clamp(1rem,5vw,4rem); }
main { width: min(100%,60rem); display: grid; grid-template-columns: 1fr 1.2fr;
  background: white; border-radius: 1.5rem; overflow: hidden; box-shadow: 0 16px 60px #163b3212; }
header, form { min-width: 0; padding: clamp(1.5rem,5vw,3.5rem); }
header { display: flex; flex-direction: column; justify-content: space-between; gap: 3rem;
  color: white; background: radial-gradient(circle at 100% 0,#246454,transparent 70%), #103d39; }
strong { overflow-wrap: anywhere; font-size: 1.125rem; }
strong::before { content: ''; display: inline-block; background: #cdf28b; border-radius: 50% 50% 0; width: 1rem; height: 1rem; margin-right: .6rem; }
h1 { font-size: clamp(2.25rem,5vw,3.75rem); line-height: 1.05; margin: 0; }
p { margin: 1rem 0 0; }
p:empty { display: none; }
header p { color: #d9ebe3; max-width: 30ch; }
fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
legend { padding: 0; font-size: 1.375rem; font-weight: 650; }
label { display: block; margin-top: 1rem; font-size: .9rem; font-weight: 600; }
input, textarea, button { display: block; width: 100%; padding: .75rem 1rem; border: 1px solid #8faaa2;
  margin-top: .35rem; font: 400 1rem/1.5 system-ui, sans-serif; color: inherit; border-radius: .625rem; resize: vertical; }
button { display: flex; justify-content: space-between; margin-top: 1.5rem; border: 0;
  background: #145346; color: white; font-weight: 600; cursor: pointer; }
button:hover { background: #103d39; }
button:disabled { opacity: .65; cursor: wait; }
:focus-visible { outline: 3px solid #29755b; outline-offset: 3px; }
@media (max-width: 44rem) {
  body { padding: 0; background: white; align-items: start; }
  main { grid-template-columns: 100%; border-radius: 0; box-shadow: none; }
  header { gap: 1.5rem; }
  header p { max-width: none; }
}
`,
  },
  {
    path: 'app.js',
    content: `// The hosted site identifies the workspace. Never add a secret key here.
const statusLine = document.querySelector('[data-zixip-status]');
async function connect() {
  try {
    const { attachForms } = await import('/_zixip/sdk/contact.js');
    attachForms();
    document.querySelector('fieldset').disabled = false;
    statusLine.textContent = '';
  } catch {
    statusLine.textContent = '{{The form could not load. Refresh this page to try again.}}';
  }
}
connect();
`,
  },
];

const ES: Record<string, string> = {
  'Get in touch': 'Contáctanos',
  Contact: 'Contacto',
  'Let’s talk.': 'Hablemos.',
  'Tell us what you have in mind. We’ll reply to the email you share here.':
    'Cuéntanos qué necesitas. Te responderemos al correo que dejes aquí.',
  Message: 'Mensaje',
  Website: 'Sitio web',
  'Send message': 'Enviar mensaje',
  'Turn on JavaScript to use this form.': 'Activa JavaScript para usar este formulario.',
  'The form could not load. Refresh this page to try again.':
    'No se pudo cargar el formulario. Vuelve a cargar la página.',
  Customers: 'Clientes',
  Name: 'Nombre',
  Phone: 'Teléfono',
  Email: 'Correo',
  Stage: 'Etapa',
  'All stages': 'Todas las etapas',
  New: 'Nuevo',
  Contacted: 'Contactado',
  Qualified: 'Calificado',
  Won: 'Ganado',
  Lost: 'Perdido',
  Done: 'Hecho',
  'Search contacts': 'Buscar contactos',
  'Search name, email or company': 'Buscar por nombre, correo o empresa',
  'Next follow-up': 'Próximo seguimiento',
  'My open follow-ups': 'Mis seguimientos pendientes',
  'No customers match.': 'No se encontraron clientes.',
  'No open follow-ups.': 'No hay seguimientos pendientes.',
  'Loading…': 'Cargando…',
  'Load more': 'Ver más',
  'Your role can’t see contacts': 'Tu rol no permite ver los contactos',
  'This site made many changes this hour.': 'Este sitio hizo muchos cambios esta hora.',
  'Open Zixip to confirm': 'Abre Zixip para confirmar',
};

export interface StarterOptions {
  kind: 'site' | 'tool';
  /** The business or tool name displayed on the page. */
  name?: string;
  lang?: 'en' | 'es';
  /** Explicitly request CRM changes for a private team tool. Read-only by default. */
  editable?: boolean;
}

/** Ready to pass to `sites.publish` with a name and slug, or save each file to a new folder. */
export function siteStarter({ kind, name, lang = 'en', editable = false }: StarterOptions): {
  files: StarterFile[];
  visibility: SiteVisibility;
  access: ('lead:read' | 'lead:write')[];
  createOnly: true;
} {
  if (kind !== 'tool' && kind !== 'site') throw new TypeError('Choose a site or tool starter.');
  if (lang !== 'en' && lang !== 'es') throw new TypeError('Choose en or es for the starter.');
  const tool = kind === 'tool';
  if (typeof editable !== 'boolean' || (editable && !tool))
    throw new TypeError('Only a private tool can request editing.');
  const es = lang === 'es';
  const title = name?.trim() || (tool ? (es ? 'Equipo' : 'Team') : es ? 'Contacto' : 'Contact');
  const labels: Record<string, string> = {
    ...(es ? ES : {}),
    lang: es ? 'es' : 'en',
    'Tool name': title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    'What this list is for, in one line': es
      ? 'Busca contactos y revisa tus seguimientos.'
      : 'Find a contact and check your follow-ups.',
  };
  const files = (tool ? INTERNAL_TOOL_FILES : CONTACT_FILES).map(({ path, content }) => ({
    path,
    content: content.replace(/{{([^}]+)}}/g, (_, key: string) => labels[key] ?? key),
  }));
  return {
    files,
    visibility: tool ? 'private' : 'public',
    access: tool ? (editable ? ['lead:read', 'lead:write'] : ['lead:read']) : [],
    createOnly: true,
  };
}
