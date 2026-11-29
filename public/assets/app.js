// Tenant app (one business). Small client-side router over /b/<slug>/<screen>.
import {
  h, clear, mount, icon, api, toast, errorBox, modal, confirmDialog, field, busy,
  fmtCLP, fmtQty, fmtDate, fmtMonth, todayISO, toISO, currentMonth, shiftMonth,
  parseAmount, parseQty, amountInput,
} from './ui.js';
import HELP from '/help/es.js';
import { renderPos } from './pos.js';
import { unlockForm } from './lock-ui.js';

const slug = location.pathname.split('/')[2];
const base = `/b/${slug}`;
const API = `${base}/api`;
const get = (path) => api('GET', API + path);
const post = (path, body) => api('POST', API + path, body);
const put = (path, body) => api('PUT', API + path, body);
const del = (path) => api('DELETE', API + path);

const NAV = [
  { path: 'inicio', label: 'Inicio', short: 'Inicio', icon: 'home' },
  { path: 'ventas', label: 'Lo que vendo', short: 'Vendo', icon: 'sales' },
  { path: 'gastos', label: 'Lo que gasto', short: 'Gasto', icon: 'expenses' },
  { path: 'productos', label: 'Mis productos', short: 'Productos', icon: 'products' },
  { path: 'balance', label: 'Mi balance', short: 'Balance', icon: 'balance' },
  { path: 'catalogo', label: 'Mi catálogo', short: 'Catálogo', icon: 'menu' },
  { path: 'configuracion', label: 'Configuración', short: 'Config.', icon: 'settings', sideOnly: true },
];

let me = null;
let mainEl;
let helpPanel;
let helpKey = 'inicio';
let shell = null; // 'admin' | 'pos' | 'lock'

// ---------- shell ----------
function navLink(item, cls) {
  return h('a', { href: `${base}/${item.path}`, 'data-nav': item.path, class: cls },
    icon(item.icon), h('span', null, cls === 'bottom' ? item.short : item.label));
}

// Leaving Administración locks it, so the next person at the caja can't get in.
async function goCaja() {
  try { await post('/lock'); } catch { /* ignore */ }
  me.adminUnlocked = false;
  navigate(`${base}/caja`);
}

function renderAdminShell() {
  shell = 'admin';
  const app = document.getElementById('app');
  mainEl = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  helpPanel = h('aside', { class: 'help-panel', 'aria-label': 'Ayuda' });
  mount(clear(app), 
    h('header', { class: 'topbar' },
      h('div', { class: 'topbar-left' },
        h('a', { class: 'brand', href: `${base}/inicio` }, 'mi-negocio'),
        h('span', { class: 'biz-name' }, me.business.name)),
      h('div', { class: 'topbar-right' },
        h('button', { class: 'btn btn-small btn-primary', type: 'button', onclick: goCaja }, 'Ir a la caja'),
        h('button', { class: 'btn btn-small help-toggle-mobile', type: 'button', onclick: openHelpDrawer }, '¿Cómo funciona?'),
        h('a', { class: 'btn btn-small', href: `${base}/configuracion`, 'aria-label': 'Configuración', title: 'Configuración' }, icon('settings'), h('span', { class: 'sr-only' }, 'Configuración')))),
    h('div', { class: 'layout' },
      h('nav', { class: 'sidenav', 'aria-label': 'Menú' }, NAV.map((n) => navLink(n, ''))),
      mainEl,
      helpPanel),
    h('nav', { class: 'bottomnav', 'aria-label': 'Menú' }, NAV.filter((n) => !n.sideOnly).map((n) => navLink(n, 'bottom')))
  );
}

function setupNavigation() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const url = new URL(a.href, location.href);
    if (url.origin === location.origin && url.pathname.startsWith(`${base}/`)) {
      e.preventDefault();
      navigate(url.pathname + url.search);
    }
  });
  window.addEventListener('popstate', route);
}

function isHelpCollapsed() {
  try { return localStorage.getItem('mn.helpCollapsed') === '1'; } catch { return false; }
}
function setHelpCollapsed(v) {
  try { localStorage.setItem('mn.helpCollapsed', v ? '1' : '0'); } catch { /* ignore */ }
}

function helpContent(key) {
  const help = HELP[key] || HELP.inicio;
  return h('div', { class: 'help-content' },
    h('p', null, help.intro),
    help.examples.length ? [h('h3', null, 'Ejemplos'), help.examples.map((ex) =>
      h('div', { class: 'help-example' }, h('strong', null, ex.business), ex.text))] : null,
    help.tips.length ? [h('h3', null, 'Consejos'), h('ul', null, help.tips.map((t) => h('li', null, t)))] : null,
    help.mistakes.length ? [h('h3', null, 'Ojo con esto'), h('ul', null, help.mistakes.map((t) => h('li', null, t)))] : null);
}

function renderHelp() {
  const help = HELP[helpKey] || HELP.inicio;
  const collapsed = isHelpCollapsed();
  helpPanel.classList.toggle('collapsed', collapsed);
  mount(clear(helpPanel), 
    h('div', { class: 'help-panel-head' },
      h('h2', { class: 'help-title' }, `¿Cómo funciona? · ${help.title}`),
      h('button', {
        class: 'btn btn-small', type: 'button',
        'aria-expanded': String(!collapsed),
        'aria-label': collapsed ? 'Mostrar ayuda' : 'Ocultar ayuda',
        title: collapsed ? 'Mostrar ayuda' : 'Ocultar ayuda',
        onclick: () => { setHelpCollapsed(!collapsed); renderHelp(); },
      }, collapsed ? '?' : '»')),
    helpContent(helpKey));
}

function openHelpDrawer() {
  const help = HELP[helpKey] || HELP.inicio;
  const close = () => drawer.remove();
  const drawer = h('div', { class: 'help-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Ayuda',
    onclick: (e) => { if (e.target === drawer) close(); } },
    h('div', { class: 'sheet' },
      h('div', { class: 'card-head' }, h('h2', null, help.title), h('button', { class: 'btn btn-small', type: 'button', onclick: close }, 'Cerrar')),
      helpContent(helpKey)));
  drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.body.appendChild(drawer);
  drawer.querySelector('button').focus();
}

// ---------- router ----------
function navigate(url) {
  history.pushState(null, '', url);
  route();
}

const ROUTES = [
  [/^caja$/, null, 'caja'],
  [/^inicio$/, viewHome, 'inicio'],
  [/^ventas$/, viewSales, 'ventas'],
  [/^ventas\/nueva$/, viewSaleForm, 'ventaNueva'],
  [/^ventas\/(\d+)$/, viewSaleForm, 'ventaNueva'],
  [/^gastos$/, viewExpenses, 'gastos'],
  [/^gastos\/categorias$/, viewCategories, 'categorias'],
  [/^productos$/, viewProducts, 'productos'],
  [/^balance$/, viewBalance, 'balance'],
  [/^(configuracion|cuenta)$/, viewAccount, 'configuracion'],
  [/^(catalogo|carta)$/, viewStorefront, 'catalogo'],
];

async function route() {
  const sub = location.pathname.slice(base.length + 1).replace(/\/+$/, '') || 'inicio';
  const query = new URLSearchParams(location.search);
  let match = null;
  for (const [re, view, key] of ROUTES) {
    const m = re.exec(sub);
    if (m) { match = { view, key, params: m.slice(1) }; break; }
  }
  if (!match) match = { view: viewNotFound, key: 'inicio', params: [] };
  helpKey = match.key;

  if (match.key === 'caja') {
    shell = 'pos';
    document.title = `Caja · ${me.business.name}`;
    try {
      await renderPos(document.getElementById('app'), {
        me, base, apiBase: API, openHelp: openHelpDrawer, goAdmin: () => navigate(`${base}/inicio`),
      });
    } catch (err) {
      if (err.status === 401) { location.href = '/ingresar'; return; }
      mount(clear(document.getElementById('app')), errorBox(err.message));
    }
    return;
  }

  if (!me.adminUnlocked) {
    renderLockScreen();
    return;
  }
  if (shell !== 'admin') renderAdminShell();

  const top = sub.split('/')[0];
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const active = a.getAttribute('data-nav') === top;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  renderHelp();
  mount(clear(mainEl), h('p', { class: 'muted', role: 'status' }, 'Cargando…'));
  window.scrollTo(0, 0);
  try {
    await match.view(mainEl, { params: match.params, query });
  } catch (err) {
    if (err.status === 401) { location.href = `/ingresar?next=${encodeURIComponent(location.pathname)}`; return; }
    if (err.status === 423) { me.adminUnlocked = false; renderLockScreen(); return; }
    mount(clear(mainEl), errorBox(err.message));
  }
  const heading = mainEl.querySelector('h1');
  document.title = `${heading ? heading.textContent : 'mi-negocio'} · ${me.business.name}`;
}

function renderLockScreen() {
  shell = 'lock';
  document.title = `Administración · ${me.business.name}`;
  const box = h('div', { class: 'card auth-card' });
  mount(clear(document.getElementById('app')),
    h('header', { class: 'topbar' },
      h('div', { class: 'topbar-left' }, h('span', { class: 'brand' }, 'mi-negocio'), h('span', { class: 'biz-name' }, me.business.name)),
      h('div', { class: 'topbar-right' }, h('a', { class: 'btn btn-small btn-primary', href: `${base}/caja` }, 'Volver a la caja'))),
    h('main', { class: 'auth-wrap lock-wrap', id: 'main' }, box));
  unlockForm(box, {
    apiBase: API,
    pinSet: me.pinSet,
    onUnlocked: async () => {
      me = await get('/me');
      route();
    },
    onCancel: () => navigate(`${base}/caja`),
  });
}

// ---------- shared pieces ----------
function monthNav(month, onChange) {
  return h('div', { class: 'month-nav' },
    h('button', { class: 'btn', type: 'button', 'aria-label': 'Mes anterior', onclick: () => onChange(shiftMonth(month, -1)) }, '‹'),
    h('span', { class: 'month-label', 'aria-live': 'polite' }, fmtMonth(month)),
    h('button', { class: 'btn', type: 'button', 'aria-label': 'Mes siguiente', onclick: () => onChange(shiftMonth(month, 1)) }, '›'));
}

function monthFrom(query) {
  const m = query.get('mes');
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '') ? m : currentMonth();
}

function setQuery(params) {
  const url = new URL(location.href);
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v); else url.searchParams.delete(k);
  }
  navigate(url.pathname + url.search);
}

function emptyState({ text, example, action }) {
  return h('div', { class: 'empty' },
    h('p', null, text),
    example ? h('p', { class: 'example' }, example) : null,
    action || null);
}

function linkBtn(href, text, primary = true) {
  return h('a', { class: `btn ${primary ? 'btn-primary' : ''}`, href: `${base}/${href}` }, text);
}

function kpiRow(b) {
  const pos = b.profit >= 0;
  return h('div', { class: 'kpis' },
    h('div', { class: 'kpi income' }, h('div', { class: 'kpi-label' }, 'Ingresos (lo que vendí)'), h('div', { class: 'kpi-value' }, fmtCLP(b.income)), h('div', { class: 'kpi-sub' }, `${b.salesCount} ${b.salesCount === 1 ? 'registro de venta' : 'registros de venta'}`)),
    h('div', { class: 'kpi expense' }, h('div', { class: 'kpi-label' }, 'Egresos (lo que gasté)'), h('div', { class: 'kpi-value' }, fmtCLP(b.expenses)), h('div', { class: 'kpi-sub' }, `${b.expensesCount} ${b.expensesCount === 1 ? 'gasto' : 'gastos'}`)),
    h('div', { class: `kpi profit ${pos ? 'pos' : 'neg'}` }, h('div', { class: 'kpi-label' }, pos ? 'Ganancia del mes' : 'Pérdida del mes'), h('div', { class: 'kpi-value' }, fmtCLP(b.profit)), h('div', { class: 'kpi-sub' }, 'Ingresos − Egresos')));
}

// ---------- Inicio ----------
async function viewHome(el) {
  const month = currentMonth();
  const [balance, fresh] = await Promise.all([get(`/balance?month=${month}`), get('/me')]);
  me = fresh;
  const o = me.onboarding;
  const steps = [
    { done: o.categories, text: 'Revisa tus categorías de gastos', href: 'gastos/categorias' },
    { done: o.products, text: 'Agrega tus productos', href: 'productos' },
    { done: o.expense, text: 'Registra tu primer gasto', href: 'gastos?nuevo=1' },
    { done: o.sale, text: 'Registra tu primera venta', href: 'ventas/nueva' },
    { done: o.balance, text: 'Mira tu balance del mes', href: 'balance' },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const progress = h('div');
  progress.style.width = `${(doneCount / steps.length) * 100}%`;

  mount(clear(el), 
    h('h1', null, `Hola, ${me.business.name}`),
    h('p', { class: 'muted' }, `Así va ${fmtMonth(month)}.`),
    o.complete ? null : h('section', { class: 'card', 'aria-labelledby': 'steps-title' },
      h('h2', { id: 'steps-title' }, 'Primeros pasos'),
      h('p', { class: 'muted small' }, `${doneCount} de ${steps.length} listos. Sigue estos pasos para dejar tu negocio funcionando.`),
      h('div', { class: 'progress', 'aria-hidden': 'true' }, progress),
      h('ol', { class: 'checklist' }, steps.map((s, i) =>
        h('li', { class: s.done ? 'done' : '' },
          h('span', { class: 'check', 'aria-hidden': 'true' }, s.done ? '✓' : String(i + 1)),
          h('span', { class: 'step-text' }, s.done ? h('span', null, s.text, h('span', { class: 'sr-only' }, ' (listo)')) : h('a', { href: `${base}/${s.href}` }, s.text)))))),
    kpiRow(balance),
    h('div', { class: 'actions no-print' },
      linkBtn('ventas/nueva', '+ Registrar venta'),
      linkBtn('gastos?nuevo=1', '+ Registrar gasto')),
    h('section', { class: 'card', 'aria-labelledby': 'top-title' },
      h('div', { class: 'card-head' }, h('h2', { id: 'top-title' }, 'Lo más vendido este mes'), h('a', { href: `${base}/balance` }, 'Ver balance')),
      balance.byProduct.length === 0
        ? h('p', { class: 'muted' }, 'Cuando registres ventas, aquí verás tus productos más vendidos.')
        : h('ul', { class: 'list' }, balance.byProduct.slice(0, 5).map((p) =>
          h('li', { class: 'list-item' },
            h('div', { class: 'list-main' }, h('div', { class: 'list-title' }, p.name), h('div', { class: 'list-sub' }, `${fmtQty(p.quantity)} vendidos`)),
            h('div', { class: 'list-amount' }, fmtCLP(p.amount)))))));
}

// ---------- Ventas ----------
function saleTitle(s) {
  if (s.mode === 'summary') {
    return s.periodStart === s.periodEnd
      ? `Resumen del ${fmtDate(s.periodEnd)}`
      : `Resumen del ${fmtDate(s.periodStart)} al ${fmtDate(s.periodEnd)}`;
  }
  return `Venta del ${fmtDate(s.date)}`;
}

function itemsSummary(items) {
  const text = items.map((i) => `${fmtQty(i.quantity)} × ${i.productName}`).join(', ');
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

async function viewSales(el, { query }) {
  const month = monthFrom(query);
  const sales = await get(`/sales?month=${month}`);
  const total = sales.reduce((s, x) => s + x.total, 0);

  mount(clear(el), 
    h('h1', null, 'Lo que vendo'),
    h('div', { class: 'toolbar' }, monthNav(month, (m) => setQuery({ mes: m })), linkBtn('ventas/nueva', '+ Registrar venta')),
    sales.length === 0
      ? emptyState({
          text: `No tienes ventas registradas en ${fmtMonth(month)}.`,
          example: 'Puedes anotar cada venta, o un resumen al final del día o de la semana.',
          action: linkBtn('ventas/nueva', '+ Registrar venta'),
        })
      : h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, `Total vendido: ${fmtCLP(total)}`)),
          h('ul', { class: 'list' }, sales.map((s) =>
            h('li', { class: 'list-item' },
              h('div', { class: 'list-main' },
                h('div', { class: 'list-title' }, saleTitle(s), ' ', h('span', { class: 'badge badge-primary' }, s.mode === 'summary' ? 'Resumen' : s.mode === 'pos' ? 'Caja' : 'Individual')),
                h('div', { class: 'list-sub' }, itemsSummary(s.items)),
                s.note ? h('div', { class: 'list-sub' }, `Nota: ${s.note}`) : null),
              h('div', { class: 'list-amount' }, fmtCLP(s.total)),
              h('div', { class: 'list-actions' },
                h('a', { class: 'btn btn-small', href: `${base}/ventas/${s.id}` }, 'Editar'),
                h('button', {
                  class: 'btn btn-small btn-danger', type: 'button',
                  onclick: async () => {
                    const ok = await confirmDialog({ title: '¿Borrar esta venta?', message: `${saleTitle(s)} por ${fmtCLP(s.total)}. Esto no se puede deshacer.` });
                    if (!ok) return;
                    try { await del(`/sales/${s.id}`); toast('Venta borrada'); route(); } catch (err) { toast(err.message, 'error'); }
                  },
                }, 'Borrar')))))));
}

async function viewSaleForm(el, { params, query }) {
  const editId = params[0] || null;
  const [products, existing] = await Promise.all([get('/products'), editId ? get(`/sales/${editId}`) : null]);
  const inSale = new Set(existing ? existing.items.map((i) => i.productId) : []);
  const usable = products.filter((p) => p.active || inSale.has(p.id));

  if (usable.length === 0) {
    mount(clear(el), 
      h('h1', null, 'Registrar venta'),
      emptyState({
        text: 'Antes de registrar ventas, agrega los productos que vendes.',
        example: 'Por ejemplo: "Pizza familiar" a $12.990.',
        action: linkBtn('productos?nuevo=1', '+ Agregar mis productos'),
      }));
    return;
  }

  const mode = existing ? (existing.mode === 'summary' ? 'summary' : 'single') : query.get('modo');
  if (mode !== 'single' && mode !== 'summary') {
    mount(clear(el), 
      h('h1', null, 'Registrar venta'),
      h('p', null, '¿Cómo quieres anotar tu venta?'),
      h('div', { class: 'choices' },
        h('button', { class: 'choice', type: 'button', onclick: () => setQuery({ modo: 'single' }) },
          h('h3', null, 'Venta individual'),
          h('p', null, 'Anota lo que compró un cliente, en el momento.'),
          h('p', { class: 'small' }, 'Ej: 1 pizza familiar y 2 bebidas.')),
        h('button', { class: 'choice', type: 'button', onclick: () => setQuery({ modo: 'summary' }) },
          h('h3', null, 'Resumen del día o semana'),
          h('p', null, 'Anota de una vez cuánto vendiste de cada producto.'),
          h('p', { class: 'small' }, 'Ej: hoy vendí 25 pizzas y 40 bebidas.'))),
      h('div', { class: 'actions' }, linkBtn('ventas', 'Volver', false)));
    return;
  }

  if (mode === 'single') renderSingleForm(el, usable, existing);
  else renderSummaryForm(el, usable, existing);
}

function saveSale(existing, body, button, msg) {
  return busy(button, async () => {
    clear(msg);
    try {
      if (existing) await put(`/sales/${existing.id}`, body);
      else await post('/sales', body);
      toast(existing ? 'Venta actualizada' : 'Venta guardada');
      navigate(`${base}/ventas?mes=${body.mode === 'summary' ? body.periodEnd.slice(0, 7) : body.date.slice(0, 7)}`);
    } catch (err) {
      msg.appendChild(errorBox(err.message));
      msg.scrollIntoView({ block: 'center' });
    }
  });
}

function renderSingleForm(el, products, existing) {
  const msg = h('div');
  const date = h('input', { class: 'input', type: 'date', value: existing ? existing.date : todayISO(), required: true });
  const note = h('input', { class: 'input', type: 'text', maxlength: '200', value: existing ? existing.note : '', placeholder: 'Ej: pedido para llevar' });
  const linesEl = h('div', { class: 'line-items' });
  const totalEl = h('span', { class: 'num' }, fmtCLP(0));
  const lines = [];
  const byId = new Map(products.map((p) => [p.id, p]));

  function recalc() {
    let total = 0;
    for (const line of lines) {
      const q = parseQty(line.qty.value);
      const p = parseAmount(line.price.value);
      const sub = Number.isNaN(q) || Number.isNaN(p) ? 0 : Math.round(q * p);
      line.sub.textContent = fmtCLP(sub);
      total += sub;
    }
    totalEl.textContent = fmtCLP(total);
  }

  function addLine(item) {
    const select = h('select', { class: 'input' },
      h('option', { value: '' }, 'Elige un producto…'),
      products.map((p) => h('option', { value: p.id }, `${p.name}${p.active ? '' : ' (desactivado)'}`)));
    if (item) select.value = item.productId;
    const qty = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: item ? String(item.quantity).replace('.', ',') : '1' });
    const price = amountInput({ value: item ? item.unitPrice : '' });
    const sub = h('strong', { class: 'num' }, fmtCLP(0));
    const line = { select, qty, price, sub };
    const remove = h('button', {
      class: 'btn-link btn-danger', type: 'button',
      onclick: () => {
        if (lines.length === 1) { toast('La venta necesita al menos un producto', 'error'); return; }
        lines.splice(lines.indexOf(line), 1);
        row.remove();
        recalc();
      },
    }, 'Quitar');
    select.addEventListener('change', () => {
      const p = byId.get(select.value);
      if (p) price.value = fmtCLP(p.price);
      recalc();
    });
    qty.addEventListener('input', recalc);
    price.addEventListener('input', recalc);
    const row = h('div', { class: 'line' },
      h('div', { class: 'line-product' }, field({ label: 'Producto', input: select })),
      field({ label: 'Cantidad', input: qty }),
      field({ label: 'Precio unitario', input: price, hint: 'Viene del producto. Cámbialo si hiciste un descuento o un precio especial.' }),
      h('div', { class: 'line-foot' }, h('span', null, 'Subtotal: ', sub), remove));
    lines.push(line);
    linesEl.appendChild(row);
    recalc();
  }

  if (existing) existing.items.forEach(addLine); else addLine(null);

  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, existing ? 'Guardar cambios' : 'Guardar venta');
  const form = h('form', { novalidate: true },
    msg,
    h('div', { class: 'card' },
      field({ label: 'Fecha de la venta', input: date }),
      h('h2', null, 'Productos vendidos'),
      linesEl,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => addLine(null) }, '+ Agregar otro producto')),
      field({ label: 'Nota (opcional)', input: note })),
    h('div', { class: 'total-bar' }, h('span', null, 'Total'), totalEl),
    h('div', { class: 'actions' }, button, linkBtn('ventas', 'Cancelar', false)));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clear(msg);
    const items = [];
    for (const line of lines) {
      if (!line.select.value) { msg.appendChild(errorBox('Elige el producto en cada línea, o quita las líneas vacías.')); return; }
      const q = parseQty(line.qty.value);
      if (Number.isNaN(q) || q <= 0) { msg.appendChild(errorBox('Revisa las cantidades: deben ser números mayores que 0.')); return; }
      const p = parseAmount(line.price.value);
      if (Number.isNaN(p)) { msg.appendChild(errorBox('Revisa los precios: escríbelos solo con números, por ejemplo 12990.')); return; }
      items.push({ productId: line.select.value, quantity: q, unitPrice: p });
    }
    saveSale(existing, { mode: existing ? existing.mode : 'single', date: date.value, note: note.value, items }, button, msg);
  });

  mount(clear(el), h('h1', null, existing ? 'Editar venta individual' : 'Venta individual'), form);
}

function weekStart(d) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - day);
  return x;
}

function renderSummaryForm(el, products, existing) {
  const msg = h('div');
  const today = new Date();
  const start = h('input', { class: 'input', type: 'date', value: existing ? existing.periodStart : toISO(today), required: true });
  const end = h('input', { class: 'input', type: 'date', value: existing ? existing.periodEnd : toISO(today), required: true });
  const note = h('input', { class: 'input', type: 'text', maxlength: '200', value: existing ? existing.note : '', placeholder: 'Ej: feria del domingo' });
  const totalEl = h('span', { class: 'num' }, fmtCLP(0));
  const prev = new Map(existing ? existing.items.map((i) => [i.productId, i]) : []);

  const presets = [
    ['Hoy', () => [today, today]],
    ['Ayer', () => { const y = new Date(today); y.setDate(y.getDate() - 1); return [y, y]; }],
    ['Esta semana', () => [weekStart(today), today]],
    ['Semana pasada', () => { const s = weekStart(today); s.setDate(s.getDate() - 7); const e = new Date(s); e.setDate(e.getDate() + 6); return [s, e]; }],
  ];
  const presetBtns = presets.map(([label, fn]) => h('button', {
    class: 'btn btn-small', type: 'button',
    onclick: (e) => {
      const [s, en] = fn();
      start.value = toISO(s);
      end.value = toISO(en);
      presetBtns.forEach((b) => b.classList.remove('active'));
      e.currentTarget.classList.add('active');
    },
  }, label));

  const rows = products.map((p) => {
    const prior = prev.get(p.id);
    const qty = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: prior ? String(prior.quantity).replace('.', ',') : '0', 'aria-label': `Cantidad de ${p.name}` });
    const price = prior ? prior.unitPrice : p.price;
    const sub = h('div', { class: 'sg-sub' });
    qty.addEventListener('focus', () => { if (qty.value === '0') qty.value = ''; });
    qty.addEventListener('blur', () => { if (qty.value.trim() === '') qty.value = '0'; });
    qty.addEventListener('input', recalc);
    return { p, qty, price, sub };
  });

  function recalc() {
    let total = 0;
    for (const r of rows) {
      const q = parseQty(r.qty.value);
      const s = Number.isNaN(q) ? 0 : Math.round(q * r.price);
      r.sub.textContent = `${fmtCLP(r.price)} c/u${s ? ` · ${fmtCLP(s)}` : ''}`;
      total += s;
    }
    totalEl.textContent = fmtCLP(total);
  }
  recalc();

  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, existing ? 'Guardar cambios' : 'Guardar resumen');
  const form = h('form', { novalidate: true },
    msg,
    h('div', { class: 'card' },
      h('h2', null, '¿Qué período vas a anotar?'),
      h('div', { class: 'quick-periods' }, presetBtns),
      h('div', { class: 'row row-2' },
        field({ label: 'Desde', input: start }),
        field({ label: 'Hasta', input: end, hint: 'El resumen se cuenta en el mes de este día. Si la semana cruza dos meses, considera anotar cada parte por separado.' }))),
    h('div', { class: 'card summary-grid' },
      h('h2', null, '¿Cuánto vendiste de cada producto?'),
      h('p', { class: 'muted small' }, 'Deja en 0 lo que no vendiste.'),
      rows.map((r) => h('div', { class: 'sg-row' },
        h('div', null, h('div', { class: 'list-title' }, r.p.name), r.sub),
        r.qty))),
    h('div', { class: 'card' }, field({ label: 'Nota (opcional)', input: note })),
    h('div', { class: 'total-bar' }, h('span', null, 'Total del período'), totalEl),
    h('div', { class: 'actions' }, button, linkBtn('ventas', 'Cancelar', false)));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clear(msg);
    const items = [];
    for (const r of rows) {
      const q = parseQty(r.qty.value);
      if (Number.isNaN(q)) { msg.appendChild(errorBox(`Revisa la cantidad de "${r.p.name}": debe ser un número.`)); return; }
      if (q > 0) items.push({ productId: r.p.id, quantity: q, unitPrice: r.price });
    }
    if (items.length === 0) { msg.appendChild(errorBox('Escribe la cantidad vendida de al menos un producto.')); return; }
    saveSale(existing, { mode: 'summary', periodStart: start.value, periodEnd: end.value, note: note.value, items }, button, msg);
  });

  mount(clear(el), h('h1', null, existing ? 'Editar resumen de ventas' : 'Resumen del día o semana'), form);
}

// ---------- Gastos ----------
async function viewExpenses(el, { query }) {
  const month = monthFrom(query);
  const categoryId = query.get('categoria') || '';
  const [expenses, categories] = await Promise.all([
    get(`/expenses?month=${month}${categoryId ? `&categoryId=${encodeURIComponent(categoryId)}` : ''}`),
    get('/categories'),
  ]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const total = expenses.reduce((s, e) => s + e.amount, 0);

  const filter = h('select', { class: 'input', 'aria-label': 'Filtrar por categoría' },
    h('option', { value: '' }, 'Todas las categorías'),
    categories.map((c) => h('option', { value: c.id }, c.name)));
  filter.value = categoryId;
  filter.addEventListener('change', () => setQuery({ categoria: filter.value }));

  const addBtn = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => expenseForm(categories, null) }, '+ Registrar gasto');

  mount(clear(el), 
    h('h1', null, 'Lo que gasto'),
    h('div', { class: 'toolbar' }, monthNav(month, (m) => setQuery({ mes: m })), addBtn),
    h('div', { class: 'toolbar' }, h('div', null, filter), h('a', { href: `${base}/gastos/categorias` }, 'Administrar categorías')),
    expenses.length === 0
      ? emptyState({
          text: categoryId ? 'No hay gastos de esta categoría en este mes.' : `No tienes gastos registrados en ${fmtMonth(month)}.`,
          example: 'Un gasto es todo lo que pagas para tu negocio: insumos, arriendo, luz, gas, sueldos…',
          action: h('button', { class: 'btn btn-primary', type: 'button', onclick: () => expenseForm(categories, null) }, '+ Registrar gasto'),
        })
      : h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, `Total gastado: ${fmtCLP(total)}`)),
          h('ul', { class: 'list' }, expenses.map((x) =>
            h('li', { class: 'list-item' },
              h('div', { class: 'list-main' },
                h('div', { class: 'list-title' }, x.description || catName.get(x.categoryId) || 'Gasto'),
                h('div', { class: 'list-sub' }, `${fmtDate(x.date)} · ${catName.get(x.categoryId) || 'Sin categoría'}`)),
              h('div', { class: 'list-amount' }, fmtCLP(x.amount)),
              h('div', { class: 'list-actions' },
                h('button', { class: 'btn btn-small', type: 'button', onclick: () => expenseForm(categories, x) }, 'Editar'),
                h('button', {
                  class: 'btn btn-small btn-danger', type: 'button',
                  onclick: async () => {
                    const ok = await confirmDialog({ title: '¿Borrar este gasto?', message: `${x.description || catName.get(x.categoryId)} por ${fmtCLP(x.amount)}. Esto no se puede deshacer.` });
                    if (!ok) return;
                    try { await del(`/expenses/${x.id}`); toast('Gasto borrado'); route(); } catch (err) { toast(err.message, 'error'); }
                  },
                }, 'Borrar')))))));

  if (query.get('nuevo')) {
    history.replaceState(null, '', `${base}/gastos${month !== currentMonth() ? `?mes=${month}` : ''}`);
    expenseForm(categories, null);
  }
}

async function expenseForm(categories, existing) {
  const usable = categories.filter((c) => c.active || (existing && c.id === existing.categoryId));
  const saved = await modal((close) => {
    const msg = h('div');
    const date = h('input', { class: 'input', type: 'date', value: existing ? existing.date : todayISO() });
    const category = h('select', { class: 'input' },
      h('option', { value: '' }, 'Elige una categoría…'),
      usable.map((c) => h('option', { value: c.id }, c.name)));
    if (existing) category.value = existing.categoryId;
    const amount = amountInput({ value: existing ? existing.amount : '' });
    const description = h('input', { class: 'input', type: 'text', maxlength: '200', value: existing ? existing.description : '', placeholder: 'Ej: 10 kg de harina' });
    const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar');
    const form = h('form', { novalidate: true },
      h('h2', null, existing ? 'Editar gasto' : 'Registrar gasto'),
      msg,
      field({ label: 'Monto', input: amount, help: 'Escríbelo solo con números, por ejemplo 85000 o 85.000.' }),
      field({ label: 'Categoría', input: category, hint: 'Sirve para saber en qué se va tu plata. Si compraste ingredientes o materiales, usa "Insumos / Materias primas".' }),
      field({ label: 'Fecha', input: date }),
      field({ label: 'Descripción (opcional)', input: description }),
      h('div', { class: 'actions' }, button, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Cancelar')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      const value = parseAmount(amount.value);
      if (Number.isNaN(value)) return msg.appendChild(errorBox('Escribe el monto solo con números, por ejemplo 85000.'));
      if (!category.value) return msg.appendChild(errorBox('Elige una categoría.'));
      const body = { date: date.value, categoryId: category.value, amount: value, description: description.value };
      try {
        await busy(button, () => (existing ? put(`/expenses/${existing.id}`, body) : post('/expenses', body)));
        close(body.date.slice(0, 7));
      } catch (err) {
        msg.appendChild(errorBox(err.message));
      }
    });
    return form;
  });
  if (saved) {
    toast(existing ? 'Gasto actualizado' : 'Gasto guardado');
    setQuery({ mes: saved === currentMonth() ? '' : saved });
  }
}

async function viewCategories(el) {
  const categories = await get('/categories');
  post('/onboarding', { step: 'categories' }).catch(() => {});

  const name = h('input', { class: 'input', type: 'text', maxlength: '60', placeholder: 'Ej: Delivery' });
  const addButton = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Agregar');
  const msg = h('div');
  const addForm = h('form', { class: 'card', novalidate: true },
    h('h2', null, 'Agregar categoría'),
    msg,
    field({ label: 'Nombre', input: name }),
    addButton);
  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(msg);
    try {
      await busy(addButton, () => post('/categories', { name: name.value }));
      toast('Categoría agregada');
      route();
    } catch (err) { msg.appendChild(errorBox(err.message)); }
  });

  mount(clear(el), 
    h('h1', null, 'Categorías de gastos'),
    h('p', { class: 'muted' }, 'Ordena tus gastos en grupos. Puedes cambiarles el nombre o desactivar las que no uses.'),
    h('section', { class: 'card' },
      h('ul', { class: 'list' }, categories.map((c) =>
        h('li', { class: `list-item ${c.active ? '' : 'inactive'}` },
          h('div', { class: 'list-main' }, h('div', { class: 'list-title' }, c.name, c.active ? null : [' ', h('span', { class: 'badge' }, 'Desactivada')])),
          h('div', { class: 'list-actions' },
            h('button', { class: 'btn btn-small', type: 'button', onclick: () => renameCategory(c) }, 'Cambiar nombre'),
            h('button', {
              class: 'btn btn-small', type: 'button',
              onclick: async () => {
                try { await put(`/categories/${c.id}`, { active: !c.active }); toast(c.active ? 'Categoría desactivada' : 'Categoría activada'); route(); } catch (err) { toast(err.message, 'error'); }
              },
            }, c.active ? 'Desactivar' : 'Activar')))))),
    addForm,
    h('div', { class: 'actions' }, linkBtn('gastos', 'Volver a mis gastos', false)));
}

async function renameCategory(c) {
  const done = await modal((close) => {
    const msg = h('div');
    const name = h('input', { class: 'input', type: 'text', maxlength: '60', value: c.name });
    const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar');
    const form = h('form', { novalidate: true }, h('h2', null, 'Cambiar nombre'), msg, field({ label: 'Nombre', input: name }),
      h('div', { class: 'actions' }, button, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Cancelar')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      try { await busy(button, () => put(`/categories/${c.id}`, { name: name.value })); close(true); } catch (err) { msg.appendChild(errorBox(err.message)); }
    });
    return form;
  });
  if (done) { toast('Nombre actualizado'); route(); }
}

// ---------- Productos ----------
async function viewProducts(el, { query }) {
  const [products, groups] = await Promise.all([get('/products'), get('/product-groups')]);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const active = products.filter((p) => p.active);
  const inactive = products.filter((p) => !p.active);
  const addBtn = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => productForm(null, groups) }, '+ Agregar producto');

  const listOf = (items) => h('ul', { class: 'list' }, items.map((p) =>
    h('li', { class: `list-item ${p.active ? '' : 'inactive'}` },
      h('div', { class: 'list-main' },
        h('div', { class: 'list-title' }, p.name),
        h('div', { class: 'list-sub' }, p.groupId && groupName.has(p.groupId) ? `Grupo: ${groupName.get(p.groupId)}` : 'Sin grupo'),
        p.active ? null : h('div', { class: 'list-sub' }, 'Desactivado: no aparece en la caja'),
        p.active && !p.showInCatalog ? h('div', { class: 'list-sub' }, 'Oculto en la carta') : null),
      h('div', { class: 'list-amount' }, fmtCLP(p.price)),
      h('div', { class: 'list-actions' },
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => productForm(p, groups) }, 'Editar'),
        h('button', {
          class: 'btn btn-small', type: 'button',
          onclick: async () => {
            try { await put(`/products/${p.id}`, { active: !p.active }); toast(p.active ? 'Producto desactivado' : 'Producto activado'); route(); } catch (err) { toast(err.message, 'error'); }
          },
        }, p.active ? 'Desactivar' : 'Activar')))));

  mount(clear(el),
    h('h1', null, 'Mis productos'),
    h('div', { class: 'toolbar' }, h('p', { class: 'muted' }, 'Lo que vendes, con su precio final. Esto es lo que aparece en la caja.'), addBtn),
    products.length === 0
      ? emptyState({
          text: 'Aún no tienes productos. Un producto es lo que vendes.',
          example: 'Por ejemplo: "Pizza familiar" a $12.990, "Polerón" a $19.990 o "Aros de cobre" a $8.000.',
          action: h('button', { class: 'btn btn-primary', type: 'button', onclick: () => productForm(null, groups) }, '+ Agregar producto'),
        })
      : [
          h('section', { class: 'card' }, h('h2', null, `Activos (${active.length})`), active.length ? listOf(active) : h('p', { class: 'muted' }, 'No tienes productos activos.')),
          inactive.length ? h('section', { class: 'card' }, h('h2', null, `Desactivados (${inactive.length})`), listOf(inactive)) : null,
        ],
    groupsCard(groups));

  if (query.get('nuevo')) {
    history.replaceState(null, '', `${base}/productos`);
    productForm(null, groups);
  }
}

// Product groups (Pizzas, Bebidas…) become the tabs and tile colors in the caja.
function groupsCard(groups) {
  const name = h('input', { class: 'input', type: 'text', maxlength: '40', placeholder: 'Ej: Bebidas' });
  const msg = h('div');
  const addButton = h('button', { class: 'btn', type: 'submit' }, 'Agregar grupo');
  const form = h('form', { novalidate: true, class: 'inline-form' }, field({ label: 'Nuevo grupo', input: name }), addButton);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(msg);
    try {
      await busy(addButton, () => post('/product-groups', { name: name.value }));
      toast('Grupo agregado');
      route();
    } catch (err) { msg.appendChild(errorBox(err.message)); }
  });
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Grupos de productos')),
    h('p', { class: 'muted small' }, 'Los grupos ordenan la caja en pestañas de colores y las secciones de tu carta. Usa ↑ ↓ para cambiar el orden. Son opcionales.'),
    groups.length === 0 ? h('p', { class: 'muted' }, 'Aún no tienes grupos. Por ejemplo: Pizzas, Bebidas, Postres.') :
      h('ul', { class: 'list' }, groups.map((g, i) =>
        h('li', { class: `list-item ${g.active ? '' : 'inactive'}` },
          h('div', { class: 'order-btns' },
            h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Subir ${g.name}`, disabled: i === 0, onclick: () => moveGroup(g, 'up') }, '↑'),
            h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Bajar ${g.name}`, disabled: i === groups.length - 1, onclick: () => moveGroup(g, 'down') }, '↓')),
          h('div', { class: 'list-main' }, h('span', { class: `group-dot g${(Number(g.id) - 1) % 8}`, 'aria-hidden': 'true' }), h('span', { class: 'list-title' }, g.name), g.active ? null : [' ', h('span', { class: 'badge' }, 'Oculto en la caja')]),
          h('div', { class: 'list-actions' },
            h('button', { class: 'btn btn-small', type: 'button', onclick: () => renameGroup(g) }, 'Cambiar nombre'),
            h('button', {
              class: 'btn btn-small', type: 'button',
              onclick: async () => {
                try { await put(`/product-groups/${g.id}`, { active: !g.active }); route(); } catch (err) { toast(err.message, 'error'); }
              },
            }, g.active ? 'Ocultar' : 'Mostrar'),
            h('button', {
              class: 'btn btn-small btn-danger', type: 'button',
              onclick: async () => {
                const ok = await confirmDialog({ title: `¿Borrar el grupo "${g.name}"?`, message: 'Los productos del grupo no se borran: quedan "sin grupo".' });
                if (!ok) return;
                try { await del(`/product-groups/${g.id}`); toast('Grupo borrado'); route(); } catch (err) { toast(err.message, 'error'); }
              },
            }, 'Borrar'))))),
    msg,
    form);
}

async function moveGroup(g, direction) {
  try { await post(`/product-groups/${g.id}/move`, { direction }); route(); } catch (err) { toast(err.message, 'error'); }
}

async function renameGroup(g) {
  const done = await modal((close) => {
    const msg = h('div');
    const name = h('input', { class: 'input', type: 'text', maxlength: '40', value: g.name });
    const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar');
    const form = h('form', { novalidate: true }, h('h2', null, 'Cambiar nombre del grupo'), msg, field({ label: 'Nombre', input: name }),
      h('div', { class: 'actions' }, button, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Cancelar')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      try { await busy(button, () => put(`/product-groups/${g.id}`, { name: name.value })); close(true); } catch (err) { msg.appendChild(errorBox(err.message)); }
    });
    return form;
  });
  if (done) { toast('Nombre actualizado'); route(); }
}

async function productForm(existing, groups) {
  const saved = await modal((close) => {
    const msg = h('div');
    const name = h('input', { class: 'input', type: 'text', maxlength: '80', value: existing ? existing.name : '', placeholder: 'Ej: Pizza familiar' });
    const price = amountInput({ value: existing ? existing.price : '' });
    const group = h('select', { class: 'input' },
      h('option', { value: '' }, 'Sin grupo'),
      groups.filter((g) => g.active || (existing && existing.groupId === g.id)).map((g) => h('option', { value: g.id }, g.name)));
    group.value = existing ? existing.groupId : '';
    const description = h('input', { class: 'input', type: 'text', maxlength: '200', value: existing ? existing.description : '', placeholder: 'Ej: Mozzarella, tomate y orégano' });
    const showInCatalog = h('input', { type: 'checkbox', checked: existing ? existing.showInCatalog : true });
    const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar');
    const another = existing ? null : h('button', { class: 'btn', type: 'button' }, 'Guardar y agregar otro');
    const form = h('form', { novalidate: true },
      h('h2', null, existing ? 'Editar producto' : 'Agregar producto'),
      msg,
      field({ label: 'Nombre', input: name }),
      field({ label: 'Precio de venta', input: price, hint: 'El precio final que paga el cliente. Si cambias el precio, tus ventas antiguas mantienen el precio con que se vendieron.' }),
      groups.length ? field({ label: 'Grupo (opcional)', input: group, hint: 'Ordena la caja en pestañas. Puedes crear grupos más abajo en esta misma página.' }) : null,
      field({ label: 'Descripción (opcional)', input: description, help: 'Se muestra en tu carta pública, debajo del nombre.' }),
      h('label', { class: 'check-row' }, showInCatalog, ' Mostrar en mi carta pública'),
      h('div', { class: 'actions' }, button, another, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Cancelar')));

    async function submit(keepOpen) {
      clear(msg);
      const value = parseAmount(price.value);
      if (!name.value.trim()) return msg.appendChild(errorBox('Escribe el nombre del producto.'));
      if (Number.isNaN(value)) return msg.appendChild(errorBox('Escribe el precio solo con números, por ejemplo 12990.'));
      const body = { name: name.value, price: value, groupId: group.value, description: description.value, showInCatalog: showInCatalog.checked };
      try {
        await busy(keepOpen ? another : button, () => (existing ? put(`/products/${existing.id}`, body) : post('/products', body)));
        if (keepOpen) {
          toast(`"${name.value.trim()}" agregado`);
          name.value = '';
          price.value = '';
          description.value = '';
          name.focus();
        } else close(true);
      } catch (err) { msg.appendChild(errorBox(err.message)); }
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
    if (another) another.addEventListener('click', () => submit(true));
    return form;
  });
  if (saved) toast(existing ? 'Producto actualizado' : 'Producto guardado');
  route();
}

// ---------- Mi catálogo (public product list) ----------
async function viewStorefront(el) {
  const [data, settings, products, groups] = await Promise.all([
    get('/storefront'), get('/settings'), get('/products'), get('/product-groups'),
  ]);
  const url = `${location.origin}${data.path}`;

  // Publish switch: saves immediately.
  const enabled = h('input', { type: 'checkbox', checked: data.enabled });
  enabled.addEventListener('change', async () => {
    try {
      await put('/storefront', { enabled: enabled.checked });
      toast(enabled.checked ? 'Catálogo publicado' : 'Catálogo despublicado');
      route();
    } catch (err) { enabled.checked = !enabled.checked; toast(err.message, 'error'); }
  });

  let qrImg = null;
  if (window.qrcode) {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    qrImg = h('img', { class: 'qr', src: qr.createDataURL(8, 2), alt: `Código QR para ${url}`, width: '200', height: '200' });
  }
  const shareCard = h('section', { class: 'card' },
    h('label', { class: 'check-row big' }, enabled, ` Publicar mi ${settings.catalogTitle.toLowerCase()} (cualquiera con el enlace podrá verlo)`),
    data.enabled
      ? h('p', { class: 'muted small' }, 'Comparte el enlace por WhatsApp o redes sociales, o imprime el código QR para tus mesas o vitrina.')
      : h('div', { class: 'alert alert-info' }, 'Aún no está publicado: el enlace mostrará "no encontrado" hasta que lo actives.'),
    h('div', { class: 'copy-box' },
      h('input', { class: 'input', type: 'text', readonly: true, value: url, 'aria-label': 'Enlace de tu catálogo' }),
      h('button', {
        class: 'btn btn-small', type: 'button',
        onclick: async () => {
          try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); } catch { toast('No se pudo copiar', 'error'); }
        },
      }, 'Copiar')),
    h('div', { class: 'share-row' },
      qrImg,
      h('div', { class: 'actions' },
        data.enabled ? h('a', { class: 'btn btn-primary', href: url, target: '_blank', rel: 'noopener' }, 'Ver mi catálogo') : null,
        qrImg ? h('a', { class: 'btn', href: qrImg.src, download: `qr-${me.business.slug}.gif` }, 'Descargar QR') : null,
        data.enabled ? h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener', title: 'Ábrelo y usa Imprimir del navegador' }, 'Imprimir') : null)));

  // What the page header shows, taken from Configuración.
  const row = (label, value) => h('div', { class: 'info-row' }, h('span', { class: 'muted' }, label), h('span', null, value || '—'));
  const infoCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'Datos del encabezado'), h('a', { href: `${base}/configuracion` }, 'Cambiar en Configuración')),
    row('Nombre del negocio', settings.businessName),
    row('Nombre del catálogo', settings.catalogTitle),
    row('Dirección', settings.address),
    row('WhatsApp', settings.whatsapp ? `+${settings.whatsapp}` : ''),
    row('Horario', settings.hours),
    row('Instagram', settings.instagram ? `@${settings.instagram}` : ''));

  // Same order as the public page: by group (owner's order, "sin grupo" last), then name.
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const groupPos = new Map(groups.map((g, i) => [g.id, i]));
  const active = products.filter((p) => p.active).sort((a, b) =>
    (groupPos.has(a.groupId) ? groupPos.get(a.groupId) : 999) - (groupPos.has(b.groupId) ? groupPos.get(b.groupId) : 999)
    || a.name.localeCompare(b.name, 'es'));
  const contents = h('section', { class: 'card' },
    h('h2', null, 'Qué se muestra'),
    h('p', { class: 'muted small' }, 'Solo se publican productos activos, con su nombre, descripción y precio. Desmarca los que no quieras mostrar. El orden de las secciones se cambia en Mis productos → Grupos.'),
    active.length === 0
      ? emptyState({ text: 'Aún no tienes productos.', action: linkBtn('productos?nuevo=1', '+ Agregar producto') })
      : h('ul', { class: 'list' }, active.map((p) => {
          const box = h('input', { type: 'checkbox', checked: p.showInCatalog, 'aria-label': `Mostrar ${p.name} en el catálogo` });
          box.addEventListener('change', async () => {
            try {
              await put(`/products/${p.id}`, { showInCatalog: box.checked });
              toast(box.checked ? `"${p.name}" visible` : `"${p.name}" oculto`);
            } catch (err) { box.checked = !box.checked; toast(err.message, 'error'); }
          });
          return h('li', { class: 'list-item' },
            h('label', { class: 'check-row' }, box,
              h('span', { class: 'list-main' },
                h('span', { class: 'list-title' }, p.name),
                h('span', { class: 'list-sub' }, ` · ${groupName.get(p.groupId) || 'Sin grupo'}`))),
            h('div', { class: 'list-amount' }, fmtCLP(p.price)));
        })));

  mount(clear(el), h('h1', null, 'Mi catálogo'),
    h('p', { class: 'muted' }, 'Una página pública con tus productos y precios, para compartir con tus clientes.'),
    shareCard, infoCard, contents);
}

// ---------- Balance ----------
async function viewBalance(el, { query }) {
  const month = monthFrom(query);
  const [b, history] = await Promise.all([get(`/balance?month=${month}`), get(`/balance/history?month=${month}&count=6`)]);
  post('/onboarding', { step: 'balance' }).catch(() => {});

  const max = Math.max(1, ...history.map((m) => Math.max(m.income, m.expenses)));
  const bars = h('div', { class: 'bars', role: 'img', 'aria-label': 'Ingresos y egresos de los últimos 6 meses' },
    history.map((m) => {
      const inc = h('div', { class: 'bar income', title: `Ingresos ${fmtCLP(m.income)}` });
      const exp = h('div', { class: 'bar expense', title: `Egresos ${fmtCLP(m.expenses)}` });
      inc.style.height = `${(m.income / max) * 100}%`;
      exp.style.height = `${(m.expenses / max) * 100}%`;
      return h('div', { class: 'bar-group' }, h('div', { class: 'bar-pair' }, inc, exp), h('div', { class: 'bar-label' }, fmtMonth(m.month, true)));
    }));

  mount(clear(el), 
    h('h1', null, 'Mi balance'),
    h('p', { class: 'print-only' }, `${me.business.name} · ${fmtMonth(month)}`),
    h('div', { class: 'toolbar no-print' }, monthNav(month, (m) => setQuery({ mes: m })),
      h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, 'Imprimir')),
    kpiRow(b),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Ingresos por producto'), h('strong', { class: 'num' }, fmtCLP(b.income))),
      b.byProduct.length === 0
        ? h('p', { class: 'muted' }, 'No hay ventas registradas en este mes.')
        : h('table', { class: 'table' },
            h('thead', null, h('tr', null, h('th', null, 'Producto'), h('th', { class: 'num' }, 'Cantidad'), h('th', { class: 'num' }, 'Monto'))),
            h('tbody', null, b.byProduct.map((p) => h('tr', null, h('td', null, p.name), h('td', { class: 'num' }, fmtQty(p.quantity)), h('td', { class: 'num' }, fmtCLP(p.amount))))))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Egresos por categoría'), h('strong', { class: 'num' }, fmtCLP(b.expenses))),
      b.byCategory.length === 0
        ? h('p', { class: 'muted' }, 'No hay gastos registrados en este mes.')
        : h('table', { class: 'table' },
            h('thead', null, h('tr', null, h('th', null, 'Categoría'), h('th', { class: 'num' }, 'Gastos'), h('th', { class: 'num' }, 'Monto'))),
            h('tbody', null, b.byCategory.map((c) => h('tr', null, h('td', null, c.name), h('td', { class: 'num' }, String(c.count)), h('td', { class: 'num' }, fmtCLP(c.amount))))))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Últimos 6 meses'), h('div', { class: 'legend' }, h('span', { class: 'l-income' }, 'Ingresos'), h('span', { class: 'l-expense' }, 'Egresos'))),
      bars,
      h('table', { class: 'table small' },
        h('thead', null, h('tr', null, h('th', null, 'Mes'), h('th', { class: 'num' }, 'Ingresos'), h('th', { class: 'num' }, 'Egresos'), h('th', { class: 'num' }, 'Ganancia'))),
        h('tbody', null, history.map((m) => h('tr', null,
          h('td', null, fmtMonth(m.month)), h('td', { class: 'num' }, fmtCLP(m.income)), h('td', { class: 'num' }, fmtCLP(m.expenses)), h('td', { class: 'num' }, fmtCLP(m.profit))))))));
}

// ---------- Configuración ----------
const CATALOG_NAMES = ['Catálogo', 'Carta', 'Menú', 'Listado', 'Lista de precios', 'Productos'];

function businessForm(settings) {
  const msg = h('div');
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', value: settings.businessName });
  const catalogTitle = h('input', { class: 'input', type: 'text', maxlength: '40', value: settings.catalogTitle, placeholder: 'Ej: Carta, Menú, Listado' });
  const chips = h('div', { class: 'chips' }, CATALOG_NAMES.map((t) => h('button', {
    class: `chip ${settings.catalogTitle === t ? 'active' : ''}`, type: 'button',
    onclick: (e) => {
      catalogTitle.value = t;
      chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === e.currentTarget));
    },
  }, t)));
  catalogTitle.addEventListener('input', () => chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.textContent === catalogTitle.value)));
  const address = h('input', { class: 'input', type: 'text', maxlength: '150', value: settings.address, placeholder: 'Ej: Av. Irarrázaval 1234, Ñuñoa' });
  const whatsapp = h('input', { class: 'input', type: 'tel', value: settings.whatsapp ? `+${settings.whatsapp}` : '', placeholder: '+56 9 1234 5678' });
  const description = h('textarea', { class: 'input', maxlength: '300', placeholder: 'Ej: Pizzas a la piedra hechas en el día.' });
  description.value = settings.description;
  const hours = h('input', { class: 'input', type: 'text', maxlength: '150', value: settings.hours, placeholder: 'Ej: Mar a Dom, 12:00 a 23:00' });
  const instagram = h('input', { class: 'input', type: 'text', maxlength: '80', value: settings.instagram ? `@${settings.instagram}` : '', placeholder: '@tunegocio' });
  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar datos del negocio');

  const form = h('form', { class: 'card', novalidate: true },
    h('h2', null, 'Datos del negocio'),
    h('p', { class: 'muted small' }, 'Estos datos aparecen en tu catálogo público. Solo el nombre es obligatorio.'),
    msg,
    field({ label: 'Nombre del negocio', input: name, help: 'Si lo cambias, el enlace de tu catálogo y tus códigos QR siguen funcionando.' }),
    mount(field({ label: 'Nombre del catálogo', input: catalogTitle, help: 'Cómo llamas a tu lista de productos. Elige uno o escribe el tuyo.' }), chips),
    h('div', { class: 'row row-2' },
      field({ label: 'Dirección', input: address }),
      field({ label: 'WhatsApp', input: whatsapp, hint: 'En tu catálogo aparece un botón para que tus clientes te escriban por WhatsApp.' })),
    field({ label: 'Descripción (opcional)', input: description }),
    h('div', { class: 'row row-2' },
      field({ label: 'Horario (opcional)', input: hours }),
      field({ label: 'Instagram (opcional)', input: instagram })),
    button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(msg);
    try {
      await busy(button, () => put('/settings', {
        businessName: name.value, catalogTitle: catalogTitle.value, address: address.value,
        whatsapp: whatsapp.value, description: description.value, hours: hours.value, instagram: instagram.value,
      }));
      toast('Datos guardados');
      me = await get('/me');
      renderAdminShell(); // the business name is shown in the top bar
      route();
    } catch (err) { msg.appendChild(errorBox(err.message)); }
  });
  return form;
}

async function viewAccount(el) {
  const settings = await get('/settings');
  const msg = h('div');
  const current = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
  const next = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const confirm = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Cambiar contraseña');
  const form = h('form', { class: 'card', novalidate: true },
    h('h2', null, 'Cambiar contraseña'),
    msg,
    field({ label: 'Contraseña actual', input: current }),
    field({ label: 'Nueva contraseña', input: next, help: 'Mínimo 8 caracteres.' }),
    field({ label: 'Repite la nueva contraseña', input: confirm }),
    button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(msg);
    try {
      await busy(button, () => post('/account/password', { currentPassword: current.value, newPassword: next.value, newPasswordConfirm: confirm.value }));
      form.reset();
      toast('Contraseña actualizada');
    } catch (err) { msg.appendChild(errorBox(err.message)); }
  });

  const pinMsg = h('div');
  const pin = h('input', { class: 'input pin-input', type: 'password', inputmode: 'numeric', maxlength: '4', autocomplete: 'off' });
  const pinConfirm = h('input', { class: 'input pin-input', type: 'password', inputmode: 'numeric', maxlength: '4', autocomplete: 'off' });
  const pinButton = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Cambiar PIN');
  const pinForm = h('form', { class: 'card', novalidate: true },
    h('h2', null, 'Cambiar PIN de administración'),
    h('p', { class: 'muted small' }, 'El PIN protege Administración: quien atiende la caja puede vender, pero no ver tus números ni cambiar precios.'),
    pinMsg,
    h('div', { class: 'row row-2' }, field({ label: 'Nuevo PIN (4 números)', input: pin }), field({ label: 'Repite el PIN', input: pinConfirm })),
    pinButton);
  pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(pinMsg);
    try {
      await busy(pinButton, () => post('/pin', { pin: pin.value, pinConfirm: pinConfirm.value }));
      pinForm.reset();
      toast('PIN actualizado');
    } catch (err) { pinMsg.appendChild(errorBox(err.message)); }
  });

  const logout = h('button', {
    class: 'btn', type: 'button',
    onclick: async () => {
      try { await api('POST', '/api/auth/logout'); } finally { location.href = '/ingresar?salir=1'; }
    },
  }, 'Cerrar sesión');

  mount(clear(el),
    h('h1', null, 'Configuración'),
    businessForm(settings),
    h('section', { class: 'card' },
      h('h2', null, 'Tu cuenta'),
      h('div', { class: 'info-row' }, h('span', { class: 'muted' }, 'Correo para ingresar'), h('span', null, me.user.email)),
      h('div', { class: 'info-row' }, h('span', { class: 'muted' }, 'Dirección de tu caja'), h('span', { class: 'small' }, `${location.origin}${base}/caja`))),
    pinForm,
    form,
    h('div', { class: 'actions' }, logout));
}

function viewNotFound(el) {
  mount(clear(el), h('h1', null, 'No encontramos esta página'), h('div', { class: 'actions' }, linkBtn('inicio', 'Ir al inicio')));
}

// ---------- start ----------
(async () => {
  try {
    me = await get('/me');
  } catch (err) {
    if (err.status === 401) { location.href = `/ingresar?next=${encodeURIComponent(location.pathname)}`; return; }
    document.getElementById('app').replaceChildren(errorBox(err.message));
    return;
  }
  setupNavigation();
  route();
})();
