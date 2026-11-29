// Public "Carta / Catálogo" page. No login; shows only what the business published.
import { h, clear, mount, fmtCLP } from './ui.js';

const root = document.getElementById('catalog');
const base = location.pathname.replace(/\/+$/, '');

function slugId(name, i) {
  return `s${i}-${name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

async function start() {
  let data;
  try {
    const res = await fetch(`${base}/data`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error();
    data = await res.json();
  } catch {
    mount(clear(root), h('h1', null, 'Esta página no está disponible'), h('p', { class: 'muted' }, 'Puede que el negocio la haya desactivado.'));
    return;
  }
  document.title = `${data.title} · ${data.business}`;

  const contact = [];
  if (data.address) contact.push(h('li', null, h('span', { 'aria-hidden': 'true' }, '📍 '), data.address));
  if (data.hours) contact.push(h('li', null, h('span', { 'aria-hidden': 'true' }, '🕑 '), data.hours));
  if (data.instagram) {
    contact.push(h('li', null, h('span', { 'aria-hidden': 'true' }, '📷 '),
      h('a', { href: `https://instagram.com/${data.instagram}`, target: '_blank', rel: 'noopener noreferrer' }, `@${data.instagram}`)));
  }

  const sections = data.sections;
  mount(clear(root),
    h('header', { class: 'catalog-head' },
      h('p', { class: 'catalog-kicker' }, data.title),
      h('h1', null, data.business),
      data.description ? h('p', { class: 'catalog-desc' }, data.description) : null,
      contact.length ? h('ul', { class: 'catalog-contact' }, contact) : null,
      data.whatsapp ? h('a', {
        class: 'btn btn-primary catalog-wa no-print',
        href: `https://wa.me/${data.whatsapp}?text=${encodeURIComponent(`Hola ${data.business}, vi su ${data.title.toLowerCase()} y quiero consultar:`)}`,
        target: '_blank', rel: 'noopener noreferrer',
      }, 'Escríbenos por WhatsApp') : null),
    sections.length > 1 ? h('nav', { class: 'catalog-nav no-print', 'aria-label': 'Secciones' },
      sections.map((s, i) => h('a', { href: `#${slugId(s.name, i)}` }, s.name))) : null,
    sections.length === 0
      ? h('p', { class: 'muted catalog-empty' }, 'Pronto publicaremos nuestros productos.')
      : sections.map((s, i) => h('section', { class: 'catalog-section', id: slugId(s.name, i), 'aria-labelledby': `${slugId(s.name, i)}-t` },
          h('h2', { id: `${slugId(s.name, i)}-t` }, s.name),
          h('ul', { class: 'catalog-items' }, s.products.map((p) =>
            h('li', { class: 'catalog-item' },
              h('div', { class: 'catalog-line' },
                h('span', { class: 'catalog-name' }, p.name),
                h('span', { class: 'catalog-dots', 'aria-hidden': 'true' }),
                h('span', { class: 'catalog-price num' }, fmtCLP(p.price))),
              p.description ? h('p', { class: 'catalog-item-desc' }, p.description) : null))))),
    h('footer', { class: 'catalog-foot' }, 'Precios en pesos chilenos, IVA incluido. Hecho con mi-negocio.'));
}

start();
