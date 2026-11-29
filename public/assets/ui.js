// Shared UI helpers. All DOM is built with h() and text nodes, never innerHTML,
// so user data can't inject markup.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key.startsWith('on') && typeof value === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === 'value') el.value = value;
      else if (key === 'checked') el.checked = Boolean(value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else if (child instanceof Node) el.appendChild(child);
    else el.appendChild(document.createTextNode(String(child)));
  }
}

// Appends children to an existing element, skipping null/false and flattening arrays.
export function mount(el, ...children) {
  append(el, children);
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// ---------- icons (inline SVG) ----------
const ICONS = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  sales: 'M4 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.2a1 1 0 0 0 1-.8L20 8H7M10 19.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm8 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  expenses: 'M3 7h18v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 7l2-3h14l2 3M16 13h2',
  products: 'M12 3 3 7.5v9L12 21l9-4.5v-9zM3 7.5 12 12l9-4.5M12 12v9',
  balance: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  menu: 'M5 3h11a3 3 0 0 1 3 3v15H8a3 3 0 0 1-3-3zM5 18a3 3 0 0 1 3-3h11M9 7h6M9 10.5h6',
};

export function icon(name, cls = 'nav-icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] || '');
  svg.appendChild(path);
  return svg;
}

// ---------- formatting ----------
const clp = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });
export function fmtCLP(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-$' : '$') + clp.format(Math.abs(v));
}

export function fmtQty(n) {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(Number(n) || 0);
}

// 'yyyy-mm-dd' -> 'dd-mm-yyyy'
export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function fmtMonth(month, short = false) {
  const [y, m] = month.split('-').map(Number);
  const name = MONTHS[m - 1] || '';
  return short ? name.slice(0, 3) : `${name} ${y}`;
}

export function todayISO() {
  const d = new Date();
  return toISO(d);
}
export function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function currentMonth() {
  return todayISO().slice(0, 7);
}
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// "12.990", "$12.990", "12990" -> 12990 (or NaN)
export function parseAmount(text) {
  const s = String(text || '').trim().replace(/^\$\s*/, '').replace(/\./g, '').replace(/\s/g, '');
  return /^\d{1,12}$/.test(s) ? parseInt(s, 10) : NaN;
}

export function parseQty(text) {
  const s = String(text || '').trim().replace(',', '.');
  return /^\d{1,7}(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}

// Text input for money: accepts any of the formats, shows $12.990 after leaving the field.
export function amountInput(attrs = {}) {
  const input = h('input', {
    class: 'input',
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'off',
    placeholder: '$0',
    ...attrs,
  });
  input.addEventListener('blur', () => {
    const v = parseAmount(input.value);
    if (!Number.isNaN(v)) input.value = fmtCLP(v);
  });
  if (attrs.value !== undefined && attrs.value !== '') input.value = fmtCLP(attrs.value);
  return input;
}

// ---------- API ----------
let csrfToken = null;

async function getCsrf() {
  if (csrfToken) return csrfToken;
  const res = await fetch('/api/csrf', { credentials: 'same-origin' });
  csrfToken = (await res.json()).token;
  return csrfToken;
}

export function setCsrf(token) {
  csrfToken = token;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function api(method, url, body) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['X-CSRF-Token'] = await getCsrf();
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'No hay conexión. Revisa tu internet e inténtalo de nuevo.');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 403 && data && /sesión expiró/.test(data.error || '')) csrfToken = null;
    throw new ApiError(res.status, (data && data.error) || 'Ocurrió un error. Inténtalo de nuevo.');
  }
  return data;
}

// ---------- feedback ----------
function toastHost() {
  let host = document.querySelector('.toast-host');
  if (!host) {
    host = h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(host);
  }
  return host;
}

export function toast(message, type = 'ok') {
  const el = h('div', { class: `toast ${type === 'error' ? 'error' : ''}` }, message);
  toastHost().appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3000);
}

export function errorBox(message) {
  return h('div', { class: 'alert alert-error', role: 'alert' }, message);
}

// Opens a modal. build(close) returns the content; resolves with the value passed to close().
export function modal(build) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'modal' });
    const close = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(undefined);
    });
    dialog.appendChild(h('div', { class: 'modal-body' }, build(close)));
    document.body.appendChild(dialog);
    dialog.showModal();
    const first = dialog.querySelector('input, select, textarea');
    if (first) first.focus();
  });
}

export function confirmDialog({ title, message, confirmText = 'Sí, borrar', danger = true }) {
  return modal((close) => [
    h('h2', null, title),
    h('p', null, message),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: `btn ${danger ? 'btn-primary' : 'btn-primary'}`, type: 'button', onclick: () => close(true) }, confirmText),
      h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Cancelar')
    ),
  ]);
}

// A form field with label, optional "?" hint and help text.
export function field({ label, input, hint, help, id }) {
  const inputId = id || `f-${Math.random().toString(36).slice(2, 9)}`;
  input.id = inputId;
  const hintText = hint ? h('div', { class: 'hint-text hidden', id: `${inputId}-hint` }, hint) : null;
  const hintBtn = hint
    ? h(
        'button',
        {
          type: 'button',
          class: 'hint-btn',
          'aria-label': `Ayuda: ${label}`,
          'aria-expanded': 'false',
          'aria-controls': `${inputId}-hint`,
          onclick: (e) => {
            const open = hintText.classList.toggle('hidden') === false;
            e.currentTarget.setAttribute('aria-expanded', String(open));
          },
        },
        '?'
      )
    : null;
  return h(
    'div',
    { class: 'field' },
    h('label', { for: inputId }, label, hintBtn),
    hintText,
    input,
    help ? h('div', { class: 'field-help' }, help) : null
  );
}

// Disables a button while an async action runs.
export async function busy(button, fn) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Guardando…';
  try {
    return await fn();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}
