// Caja: fast selling screen. Tiles → cart → Cobrar. Works without the owner PIN.
import { h, clear, mount, api, toast, errorBox, modal, fmtCLP, fmtQty, todayISO, parseQty } from './ui.js';
import { unlockForm } from './lock-ui.js';

const GROUP_COLORS = 8;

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
  let cart = new Map(); // productId -> quantity
  let groupFilter = '';
  let search = '';
  let todayInfo = { count: 0, total: 0, sales: [] };

  // ---------- layout ----------
  const searchInput = h('input', {
    class: 'input pos-search', type: 'search', placeholder: 'Buscar producto… (Enter agrega el primero)',
    'aria-label': 'Buscar producto', autocomplete: 'off',
  });
  const tabsEl = h('div', { class: 'pos-tabs', role: 'tablist', 'aria-label': 'Grupos de productos' });
  const tilesEl = h('div', { class: 'pos-tiles' });
  const cartLinesEl = h('div', { class: 'cart-lines' });
  const cartTotalEl = h('span', { class: 'num' }, fmtCLP(0));
  const payBtn = h('button', { class: 'btn btn-primary btn-block pos-pay', type: 'button', onclick: checkout }, 'Cobrar');
  const clearBtn = h('button', { class: 'btn-link', type: 'button', onclick: emptyCart }, 'Vaciar');
  const cartEl = h('aside', { class: 'pos-cart', 'aria-label': 'Venta actual' },
    h('div', { class: 'card-head' },
      h('h2', null, 'Venta actual'),
      clearBtn,
      h('button', { class: 'btn btn-small cart-close', type: 'button', onclick: () => cartEl.classList.remove('open') }, 'Cerrar')),
    cartLinesEl,
    h('div', { class: 'cart-total' }, h('span', null, 'Total'), cartTotalEl),
    payBtn);
  const barCount = h('span');
  const barTotal = h('strong', { class: 'num' });
  const cartBar = h('button', { class: 'pos-cartbar', type: 'button', onclick: () => cartEl.classList.add('open') },
    barCount, barTotal);
  const todayBtn = h('button', { class: 'btn btn-small pos-today', type: 'button', onclick: showToday });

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
    h('div', { class: 'pos-layout' },
      h('main', { class: 'pos-main', id: 'main' },
        h('h1', { class: 'sr-only' }, 'Caja'),
        searchInput, tabsEl, tilesEl),
      cartEl),
    cartBar);

  // ---------- data ----------
  async function loadCatalog() {
    catalog = await api('GET', `${apiBase}/pos/catalog`);
    restoreCart();
    renderTabs();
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
  const groupIndex = (groupId) => {
    const i = catalog.groups.findIndex((g) => g.id === groupId);
    return i === -1 ? null : i % GROUP_COLORS;
  };

  // ---------- catalog ----------
  function renderTabs() {
    clear(tabsEl);
    if (catalog.groups.length === 0) return;
    const tab = (id, label) => h('button', {
      class: `pos-tab ${groupFilter === id ? 'active' : ''}`, type: 'button', role: 'tab',
      'aria-selected': String(groupFilter === id),
      onclick: () => { groupFilter = id; renderTabs(); renderTiles(); searchInput.focus(); },
    }, label);
    mount(tabsEl, tab('', 'Todos'), catalog.groups.map((g) => tab(g.id, g.name)));
  }

  function visibleProducts() {
    const q = normalize(search.trim());
    return catalog.products.filter((p) =>
      (!groupFilter || p.groupId === groupFilter) && (!q || normalize(p.name).includes(q)));
  }

  function renderTiles() {
    clear(tilesEl);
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
    for (const p of list) {
      const qty = cart.get(p.id) || 0;
      const color = groupIndex(p.groupId);
      mount(tilesEl, h('button', {
        class: `pos-tile ${color === null ? '' : `g${color}`} ${qty ? 'in-cart' : ''}`,
        type: 'button',
        'aria-label': `${p.name}, ${fmtCLP(p.price)}${qty ? `, ${fmtQty(qty)} en la venta` : ''}`,
        onclick: () => add(p.id, 1),
      },
        h('span', { class: 'tile-name' }, p.name),
        h('span', { class: 'tile-price' }, fmtCLP(p.price)),
        qty ? h('span', { class: 'tile-qty', 'aria-hidden': 'true' }, fmtQty(qty)) : null));
    }
  }

  // ---------- cart ----------
  function add(id, delta) {
    const next = Math.round(((cart.get(id) || 0) + delta) * 100) / 100;
    if (next <= 0) cart.delete(id); else cart.set(id, next);
    saveCart();
    renderTiles();
    renderCart();
  }

  function setQty(id, value) {
    if (value <= 0) cart.delete(id); else cart.set(id, value);
    saveCart();
    renderTiles();
    renderCart();
  }

  function emptyCart() {
    cart.clear();
    saveCart();
    renderTiles();
    renderCart();
    searchInput.focus();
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
      mount(cartLinesEl, h('p', { class: 'muted cart-empty' }, 'Toca un producto para agregarlo a la venta.'));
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
      qtyInput.addEventListener('focus', () => qtyInput.select());
      mount(cartLinesEl, h('div', { class: 'cart-line' },
        h('div', { class: 'cart-line-main' },
          h('div', { class: 'list-title' }, p.name),
          h('div', { class: 'list-sub' }, `${fmtCLP(p.price)} c/u`)),
        h('div', { class: 'cart-stepper' },
          h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Quitar uno de ${p.name}`, onclick: () => add(id, -1) }, '−'),
          qtyInput,
          h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Agregar uno de ${p.name}`, onclick: () => add(id, 1) }, '+')),
        h('div', { class: 'cart-line-sub num' }, fmtCLP(Math.round(p.price * q))),
        h('button', { class: 'btn-link btn-danger cart-remove', type: 'button', 'aria-label': `Eliminar ${p.name}`, onclick: () => setQty(id, 0) }, '×')));
    }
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
  async function checkout() {
    if (cart.size === 0) return;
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
    if (done) {
      toast(`Venta registrada · ${fmtCLP(total)}`);
      cartEl.classList.remove('open');
      emptyCart();
      loadToday();
    }
    searchInput.focus();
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
    searchInput.focus();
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
  searchInput.addEventListener('input', () => { search = searchInput.value; renderTiles(); });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = visibleProducts()[0];
      if (first && search.trim()) {
        add(first.id, 1);
        searchInput.value = '';
        search = '';
        renderTiles();
      }
    } else if (e.key === 'Escape') {
      searchInput.value = '';
      search = '';
      renderTiles();
    }
  });

  await Promise.all([loadCatalog(), loadToday()]);
  if (window.matchMedia('(min-width: 900px)').matches) searchInput.focus();
}
