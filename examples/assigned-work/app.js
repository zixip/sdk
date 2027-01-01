// This file runs on a private Zixip site with record:read. The server scopes rows to the member.
const el = (id) => document.getElementById(id);
const es = navigator.language.toLowerCase().startsWith('es');
const collection = el('collection');
const work = el('work');
const message = el('message');
const refresh = el('refresh');
const more = el('more');
const schedule = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
let client;
let cursor;

if (es) {
  document.documentElement.lang = 'es';
  document.title = el('title').textContent = 'Mis trabajos';
  el('label').textContent = 'Colección';
  refresh.textContent = 'Actualizar';
  more.textContent = 'Mostrar más';
}

function render({ title, values }) {
  const item = document.createElement('li');
  const heading = document.createElement('div');
  const name = document.createElement('h2');
  name.textContent = title;
  heading.append(name);
  if (values.status) {
    const status = document.createElement('span');
    status.textContent = values.status;
    heading.append(status);
  }
  item.append(heading);
  const date = new Date(values.scheduled_at);
  if (values.scheduled_at && Number.isFinite(date.getTime())) {
    const time = document.createElement('time');
    time.dateTime = date.toISOString();
    time.textContent = schedule.format(date);
    item.append(time);
  }
  for (const value of [values.service, values.address, values.instructions]) {
    if (!value) continue;
    const detail = document.createElement('p');
    detail.textContent = value;
    item.append(detail);
  }
  work.append(item);
}

async function load(append = false) {
  if (work.getAttribute('aria-busy') === 'true') return;
  work.setAttribute('aria-busy', 'true');
  refresh.disabled = more.disabled = collection.disabled = true;
  message.textContent = es ? 'Cargando trabajos…' : 'Loading assignments…';
  if (!append) {
    cursor = null;
    work.replaceChildren();
  }
  try {
    if (!client) {
      const { forSite } = await import('/_zixip/sdk/tool.js');
      client = forSite();
    }
    if (!append) {
      const me = await client.me();
      el('workspace').textContent = me.workspace;
      const selected = collection.value;
      collection.replaceChildren();
      el('picker').hidden = true;
      if (!me.can.includes('record:read')) {
        message.textContent = es
          ? 'Pide acceso a tus trabajos al administrador.'
          : 'Ask your manager for access to assigned work.';
        return;
      }
      const { collections } = await client.records.collections();
      for (const { id, published } of collections) {
        if (published) collection.add(new Option(published.name, id, false, id === selected));
      }
      if (!collection.length) {
        message.textContent = es
          ? 'Aún no hay colecciones disponibles.'
          : 'No collections are available yet.';
        return;
      }
      el('picker').hidden = collection.length < 2;
    }
    const page = await client.records.list(collection.value, {
      limit: 20,
      cursor: cursor ?? undefined,
    });
    page.data.forEach(render);
    cursor = page.nextCursor;
    const count = work.childElementCount;
    message.textContent = count
      ? (es ? 'Trabajos visibles' : 'Assignments shown') + ' · ' + count
      : es
        ? 'Aún no tienes trabajos asignados aquí.'
        : 'Nothing assigned to you here yet.';
  } catch (error) {
    if (['forbidden', 'not_declared', 'unauthorized'].includes(error.code)) {
      cursor = null;
      work.replaceChildren();
    }
    message.textContent = es
      ? 'No se pudieron cargar tus trabajos. Pulsa Actualizar.'
      : 'Couldn’t load your assignments. Try Refresh.';
  } finally {
    work.setAttribute('aria-busy', 'false');
    refresh.disabled = more.disabled = collection.disabled = false;
    more.hidden = !cursor;
  }
}

refresh.addEventListener('click', () => load());
collection.addEventListener('change', () => load());
more.addEventListener('click', () => load(true));
await load();
