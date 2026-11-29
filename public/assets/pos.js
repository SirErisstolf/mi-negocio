// Caja: fast selling screen. Works without the owner PIN.
// PC/tablet (≥768px): search + groups column | compact tiles | ticket. Full keyboard control.
// Phone: search, group pills, 2-column tiles, cart in a bottom sheet.
import { h, clear, mount, api, toast, errorBox, modal, fmtCLP, fmtQty, todayISO, parseQty } from './ui.js';
import { unlockForm } from './lock-ui.js';

const GROUP_COLORS = 8;
let activeKeyHandler = null; // only one Caja keyboard handler at a time
const DESKTOP = '(min-width: 768px)';

function normalize(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function hhmm(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export async function renderPos(root, { me, base, apiBase, openHelp, goAdmin }) {
  const cartKey = `mn.cart.${me.business.slug}`;
  let catalog = { groups: [], products: [] };
  let cart = new Map(); // productId -> quantity (insertion order = ticket order)
  let groupFilter = '';
  let search = '';
  let selected = 0; // highlighted tile (keyboard)
  let lastId = null; // last product added (for + / − keys)
  let usingArrows = false; // show the keyboard highlight only when it means something
  let todayInfo = { count: 0, total: 0, sales: [] };
  const isDesktop = () => window.matchMedia(DESKTOP).matches;

  // ---------- layout ----------
  const searchInput = h('input', {
    class: 'input pos-search', type: 'search', placeholder: 'Buscar producto…',
    'aria-label': 'Buscar producto', autocomplete: 'off', spellcheck: 'false',
  });
  const groupsEl = h('nav', { class: 'pos-groups', 'aria-label': 'Grupos de productos' });
  const titleEl = h('h2', { class: 'pos-title' }, 'Todos los productos');
  const tilesEl = h('div', { class: 'pos-tiles', role: 'list' });
  const ticketNoEl = h('span', { class: 'ticket-no' });
  const cartLinesEl = h('div', { class: 'cart-lines' });
  const cartTotalEl = h('span', { class: 'num' }, fmtCLP(0));
  const payBtn = h('button', { class: 'btn btn-primary btn-block pos-pay', type: 'button', onclick: checkout }, 'Cobrar');
  const clearBtn = h('button', { class: 'btn-link', type: 'button', onclick: emptyCart }, 'Vaciar');
  const cartEl = h('aside', { class: 'pos-cart', 'aria-label': 'Venta actual' },
    h('div', { class: 'ticket-head' },
      h('h2', null, 'Venta actual ', ticketNoEl),
      clearBtn,
      h('button', { class: 'btn btn-small cart-close', type: 'button', onclick: () => cartEl.classList.remove('open') }, 'Cerrar')),
    h('div', { class: 'ticket-cols', 'aria-hidden': 'true' }, h('span', null, 'Cant.'), h('span', null, 'Producto'), h('span', null, 'Subtotal'), h('span')),
    cartLinesEl,
    h('div', { class: 'cart-total' }, h('span', null, 'Total'), cartTotalEl),
    payBtn);
  const barCount = h('span');
  const barTotal = h('strong', { class: 'num' });
  const cartBar = h('button', { class: 'pos-cartbar', type: 'button', onclick: () => cartEl.classList.add('open') },
    barCount, barTotal);
  const todayBtn = h('button', { class: 'btn btn-small pos-today', type: 'button', onclick: showToday });

  let layoutEl;
  mount(clear(root),
    h('header', { class: 'topbar' },
      h('div', { class: 'topbar-left' },
        h('span', { class: 'brand' }, 'Caja'),
        h('span', { class: 'biz-name' }, me.business.name)),
      h('div', { class: 'topbar-right' },
        todayBtn,
        h('button', { class: 'btn btn-small', type: 'button', onclick: openHelp, 'aria-label': '¿Cómo funciona?' },
          h('span', { class: 'hide-mobile' }, '¿Cómo funciona?'), h('span', { class: 'show-mobile', 'aria-hidden': 'true' }, '?')),
        h('button', { class: 'btn btn-small', type: 'button', onclick: goAdmin, 'aria-label': 'Administración' },
          '🔒', h('span', { class: 'hide-mobile' }, ' Administración')))),
    layoutEl = h('div', { class: 'pos-layout' },
      h('div', { class: 'pos-side' },
        h('div', { class: 'pos-search-wrap' }, searchInput),
        groupsEl),
      h('main', { class: 'pos-main', id: 'main' },
        h('h1', { class: 'sr-only' }, 'Caja'),
        titleEl,
        tilesEl),
      cartEl),
    cartBar);

  // ---------- data ----------
  async function loadCatalog() {
    catalog = await api('GET', `${apiBase}/pos/catalog`);
    restoreCart();
    renderGroups();
    renderTiles();
    renderCart();
  }

  async function loadToday() {
    try {
      todayInfo = await api('GET', `${apiBase}/pos/today?date=${todayISO()}`);
    } catch {
      todayInfo = { count: 0, total: 0, sales: [] };
    }
    todayBtn.textContent = `Hoy: ${fmtCLP(todayInfo.total)}`;
    todayBtn.setAttribute('aria-label', `Ventas de hoy: ${todayInfo.count}, total ${fmtCLP(todayInfo.total)}`);
    todayBtn.title = `${todayInfo.count} ${todayInfo.count === 1 ? 'venta' : 'ventas'} hoy`;
    ticketNoEl.textContent = `· N° ${todayInfo.count + 1} de hoy`;
  }

  function saveCart() {
    try { localStorage.setItem(cartKey, JSON.stringify([...cart])); } catch { /* ignore */ }
  }

  function restoreCart() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(cartKey) || '[]'); } catch { saved = []; }
    const valid = new Set(catalog.products.map((p) => p.id));
    cart = new Map(Array.isArray(saved) ? saved.filter(([id, q]) => valid.has(id) && q > 0) : []);
  }

  const productById = (id) => catalog.products.find((p) => p.id === id);
  // Color by group id, so reordering groups doesn't repaint the tiles.
  const groupIndex = (groupId) => (catalog.groups.some((g) => g.id === groupId) ? (Number(groupId) - 1) % GROUP_COLORS : null);

  // ---------- catalog ----------
  function setGroup(id) {
    groupFilter = id;
    selected = 0;
    renderGroups();
    renderTiles();
    if (isDesktop()) searchInput.focus();
  }

  function renderGroups() {
    clear(groupsEl);
    if (catalog.groups.length === 0) return;
    const countIn = (id) => catalog.products.filter((p) => !id || p.groupId === id).length;
    const item = (id, label, color) => h('button', {
      class: `pos-group ${groupFilter === id ? 'active' : ''}`, type: 'button',
      'aria-pressed': String(groupFilter === id),
      onclick: () => setGroup(id),
    },
      color === null ? null : h('span', { class: `group-dot g${color}`, 'aria-hidden': 'true' }),
      h('span', { class: 'pos-group-name' }, label),
      h('span', { class: 'pos-group-count' }, String(countIn(id))));
    mount(groupsEl,
      item('', 'Todos', null),
      catalog.groups.map((g) => item(g.id, g.name, groupIndex(g.id))));
  }

  function visibleProducts() {
    const q = normalize(search.trim());
    return catalog.products.filter((p) =>
      (!groupFilter || p.groupId === groupFilter) && (!q || normalize(p.name).includes(q)));
  }

  function renderTiles() {
    clear(tilesEl);
    const group = catalog.groups.find((g) => g.id === groupFilter);
    titleEl.textContent = search.trim()
      ? `Resultados para "${search.trim()}"${group ? ` en ${group.name}` : ''}`
      : group ? group.name : 'Todos los productos';

    if (catalog.products.length === 0) {
      mount(tilesEl, h('div', { class: 'empty' },
        h('p', null, 'Aún no hay productos para vender.'),
        h('p', { class: 'example' }, 'El dueño debe agregarlos en Administración → Mis productos.'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: goAdmin }, 'Ir a Administración')));
      return;
    }
    const list = visibleProducts();
    if (list.length === 0) {
      mount(tilesEl, h('p', { class: 'muted' }, `No encontramos productos con "${search}".`));
      return;
    }
    if (selected >= list.length) selected = list.length - 1;
    list.forEach((p, index) => {
      const qty = cart.get(p.id) || 0;
      const color = groupIndex(p.groupId);
      mount(tilesEl, h('button', {
        class: `pos-tile ${color === null ? '' : `g${color}`} ${qty ? 'in-cart' : ''} ${index === selected && isDesktop() && (search.trim() || usingArrows) ? 'selected' : ''}`,
        type: 'button',
        role: 'listitem',
        'aria-label': `${p.name}, ${fmtCLP(p.price)}${qty ? `, ${fmtQty(qty)} en la venta` : ''}`,
        onclick: () => { selected = index; usingArrows = false; add(p.id, 1); },
      },
        h('span', { class: 'tile-name' }, p.name),
        h('span', { class: 'tile-price' }, fmtCLP(p.price)),
        qty ? h('span', { class: 'tile-qty', 'aria-hidden': 'true' }, fmtQty(qty)) : null));
    });
    const sel = tilesEl.querySelector('.pos-tile.selected');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function columns() {
    const cols = getComputedStyle(tilesEl).gridTemplateColumns.split(' ').filter(Boolean).length;
    return Math.max(1, cols);
  }

  function moveSelection(delta) {
    const count = visibleProducts().length;
    if (!count) return;
    usingArrows = true;
    selected = Math.min(count - 1, Math.max(0, selected + delta));
    renderTiles();
  }

  // ---------- cart ----------
  function add(id, delta) {
    const next = Math.round(((cart.get(id) || 0) + delta) * 100) / 100;
    if (next <= 0) cart.delete(id); else cart.set(id, next);
    lastId = cart.has(id) ? id : null;
    saveCart();
    renderTiles();
    renderCart();
  }

  function setQty(id, value) {
    if (value <= 0) cart.delete(id); else cart.set(id, value);
    if (!cart.has(lastId)) lastId = null;
    saveCart();
    renderTiles();
    renderCart();
  }

  function emptyCart() {
    cart.clear();
    lastId = null;
    saveCart();
    renderTiles();
    renderCart();
    if (isDesktop()) searchInput.focus();
  }

  function cartTotal() {
    let total = 0;
    for (const [id, q] of cart) {
      const p = productById(id);
      if (p) total += Math.round(p.price * q);
    }
    return total;
  }

  function renderCart() {
    clear(cartLinesEl);
    if (cart.size === 0) {
      mount(cartLinesEl, h('p', { class: 'muted cart-empty' }, 'Toca o elige un producto para agregarlo a la venta.'));
    }
    for (const [id, q] of cart) {
      const p = productById(id);
      if (!p) continue;
      const qtyInput = h('input', {
        class: 'input cart-qty', type: 'text', inputmode: 'decimal', value: fmtQty(q),
        'aria-label': `Cantidad de ${p.name}`,
      });
      qtyInput.addEventListener('change', () => {
        const v = parseQty(qtyInput.value);
        if (Number.isNaN(v)) { qtyInput.value = fmtQty(q); return; }
        setQty(id, v);
      });
      qtyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); qtyInput.blur(); searchInput.focus(); }
      });
      qtyInput.addEventListener('focus', () => qtyInput.select());
      mount(cartLinesEl, h('div', { class: `cart-line ${id === lastId ? 'last' : ''}` },
        h('div', { class: 'cart-stepper' },
          h('button', { class: 'step', type: 'button', 'aria-label': `Quitar uno de ${p.name}`, onclick: () => add(id, -1) }, '−'),
          qtyInput,
          h('button', { class: 'step', type: 'button', 'aria-label': `Agregar uno de ${p.name}`, onclick: () => add(id, 1) }, '+')),
        h('div', { class: 'cart-line-main' },
          h('div', { class: 'cart-name' }, p.name),
          h('div', { class: 'list-sub' }, `${fmtCLP(p.price)} c/u`)),
        h('div', { class: 'cart-line-sub num' }, fmtCLP(Math.round(p.price * q))),
        h('button', { class: 'cart-remove', type: 'button', 'aria-label': `Eliminar ${p.name}`, title: 'Eliminar', onclick: () => setQty(id, 0) }, '×')));
    }
    const lastLine = cartLinesEl.querySelector('.cart-line.last');
    if (lastLine) lastLine.scrollIntoView({ block: 'nearest' });
    const total = cartTotal();
    const units = [...cart.values()].reduce((s, q) => s + q, 0);
    cartTotalEl.textContent = fmtCLP(total);
    payBtn.textContent = cart.size ? `Cobrar ${fmtCLP(total)}` : 'Cobrar';
    payBtn.disabled = cart.size === 0;
    clearBtn.classList.toggle('hidden', cart.size === 0);
    barCount.textContent = cart.size ? `Ver venta (${fmtQty(units)})` : 'Venta vacía';
    barTotal.textContent = fmtCLP(total);
    cartBar.classList.toggle('has-items', cart.size > 0);
  }

  // ---------- checkout ----------
  let checkingOut = false;
  async function checkout() {
    if (cart.size === 0 || checkingOut) return;
    checkingOut = true;
    const items = [...cart].map(([productId, quantity]) => ({ productId, quantity }));
    const total = cartTotal();
    const done = await modal((close) => {
      const msg = h('div');
      const confirmBtn = h('button', { class: 'btn btn-primary btn-block pos-confirm', type: 'submit' }, 'Confirmar venta');
      const form = h('form', null,
        h('h2', null, 'Confirmar venta'),
        h('ul', { class: 'list' }, items.map((i) => {
          const p = productById(i.productId);
          return h('li', { class: 'list-item' },
            h('span', null, `${fmtQty(i.quantity)} × ${p.name}`),
            h('span', { class: 'num' }, fmtCLP(Math.round(p.price * i.quantity))));
        })),
        h('div', { class: 'cart-total big' }, h('span', null, 'Total a cobrar'), h('span', { class: 'num' }, fmtCLP(total))),
        msg,
        confirmBtn,
        h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Volver')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        clear(msg);
        confirmBtn.disabled = true;
        try {
          await api('POST', `${apiBase}/pos/sales`, { date: todayISO(), items });
          close(true);
        } catch (err) {
          msg.appendChild(errorBox(err.message));
          confirmBtn.disabled = false;
        }
      });
      setTimeout(() => confirmBtn.focus(), 0);
      return form;
    });
    checkingOut = false;
    if (done) {
      toast(`Venta registrada · ${fmtCLP(total)}`);
      cartEl.classList.remove('open');
      searchInput.value = '';
      search = '';
      selected = 0;
      emptyCart();
      loadToday();
    }
    if (isDesktop()) searchInput.focus();
  }

  // ---------- today ----------
  async function showToday() {
    await loadToday();
    await modal((close) => {
      const body = h('div');
      const render = () => {
        mount(clear(body),
          h('div', { class: 'card-head' },
            h('h2', null, 'Ventas de hoy'),
            h('button', { class: 'btn btn-small', type: 'button', onclick: () => close() }, 'Cerrar')),
          h('div', { class: 'cart-total' }, h('span', null, `${todayInfo.count} ${todayInfo.count === 1 ? 'venta' : 'ventas'}`), h('span', { class: 'num' }, fmtCLP(todayInfo.total))),
          todayInfo.sales.length === 0
            ? h('p', { class: 'muted' }, 'Aún no hay ventas hoy en la caja.')
            : h('ul', { class: 'list' }, todayInfo.sales.map((s) =>
                h('li', { class: 'list-item' },
                  h('div', { class: 'list-main' },
                    h('div', { class: 'list-title' }, `${hhmm(s.createdAt)} · ${fmtCLP(s.total)}`),
                    h('div', { class: 'list-sub' }, s.items.map((i) => `${fmtQty(i.quantity)} × ${i.productName}`).join(', '))),
                  h('button', { class: 'btn btn-small btn-danger', type: 'button', onclick: () => cancelSale(s, render) }, 'Anular')))));
      };
      render();
      return body;
    });
    if (isDesktop()) searchInput.focus();
  }

  // Cancelling needs the owner: ask for the PIN, delete, then lock again.
  async function cancelSale(sale, rerender) {
    const ok = await modal((close) => {
      const box = h('div');
      unlockForm(box, {
        apiBase,
        pinSet: me.pinSet,
        title: `Anular venta de ${fmtCLP(sale.total)}`,
        onUnlocked: () => close(true),
        onCancel: () => close(false),
        cancelText: 'No anular',
      });
      return box;
    });
    if (!ok) return;
    try {
      await api('DELETE', `${apiBase}/pos/sales/${sale.id}`);
      toast('Venta anulada');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      await api('POST', `${apiBase}/lock`).catch(() => {});
      me.pinSet = true;
    }
    await loadToday();
    rerender();
  }

  // ---------- keyboard ----------
  searchInput.addEventListener('input', () => {
    search = searchInput.value;
    selected = 0;
    renderTiles();
  });

  function onKey(e) {
    if (!layoutEl.isConnected) { document.removeEventListener('keydown', onKey); activeKeyHandler = null; return; }
    if (document.querySelector('dialog[open], .help-drawer')) return; // a modal handles its own keys
    const inSearch = e.target === searchInput;
    const inOtherField = !inSearch && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

    if (e.key === 'F2') { e.preventDefault(); searchInput.focus(); searchInput.select(); return; }
    if (e.key === 'F9') { e.preventDefault(); checkout(); return; }
    if (inOtherField) return;

    if (e.key === 'Escape') {
      if (search) { searchInput.value = ''; search = ''; selected = 0; renderTiles(); }
      else if (cartEl.classList.contains('open')) cartEl.classList.remove('open');
      searchInput.focus();
      return;
    }
    if (e.key === 'Enter' && (inSearch || e.target === document.body)) {
      e.preventDefault();
      const p = visibleProducts()[selected];
      if (p) {
        add(p.id, 1);
        if (search) { searchInput.value = ''; search = ''; selected = 0; renderTiles(); }
      }
      return;
    }
    const textEmpty = !inSearch || searchInput.value === '';
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(columns()); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-columns()); return; }
    if (e.key === 'ArrowRight' && textEmpty) { e.preventDefault(); moveSelection(1); return; }
    if (e.key === 'ArrowLeft' && textEmpty) { e.preventDefault(); moveSelection(-1); return; }
    if ((e.key === '+' || e.key === '-') && lastId && (!inSearch || searchInput.value === '')) {
      e.preventDefault();
      add(lastId, e.key === '+' ? 1 : -1);
    }
  }
  if (activeKeyHandler) document.removeEventListener('keydown', activeKeyHandler);
  activeKeyHandler = onKey;
  document.addEventListener('keydown', onKey);

  await Promise.all([loadCatalog(), loadToday()]);
  if (isDesktop()) searchInput.focus();
}
