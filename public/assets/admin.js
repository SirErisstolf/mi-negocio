import { api, setCsrf, errorBox, field, h, clear, mount, toast, modal, confirmDialog, busy } from './ui.js';

const root = document.getElementById('admin-root');
const actions = document.getElementById('admin-actions');

const STATUS = {
  pending: 'Pendiente',
  used: 'Usada',
  expired: 'Expirada',
  revoked: 'Anulada',
};

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
}

async function start() {
  const { isAdmin } = await api('GET', '/api/admin/me');
  if (isAdmin) renderDashboard();
  else renderLogin();
}

function renderLogin() {
  clear(actions);
  const msg = h('div');
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'username' });
  const password = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
  const button = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Ingresar');
  const form = h('form', null, field({ label: 'Correo', input: email }), field({ label: 'Contraseña', input: password }), button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(msg);
    try {
      const res = await busy(button, () => api('POST', '/api/admin/login', { email: email.value, password: password.value }));
      setCsrf(res.csrfToken);
      renderDashboard();
    } catch (err) {
      msg.appendChild(errorBox(err.message));
    }
  });
  mount(clear(root), h('div', { class: 'card auth-card' }, h('h1', null, 'Ingreso de administrador'), msg, form));
}

async function renderDashboard() {
  mount(clear(actions), 
    h('button', {
      class: 'btn btn-small',
      type: 'button',
      onclick: async () => {
        await api('POST', '/api/admin/logout');
        setCsrf(null);
        renderLogin();
      },
    }, 'Salir')
  );
  const invitesCard = h('div', { class: 'card' });
  const businessesCard = h('div', { class: 'card' });
  mount(clear(root), h('h1', null, 'Administración'), renderInviteForm(() => loadInvites(invitesCard)), invitesCard, businessesCard);
  await Promise.all([loadInvites(invitesCard), loadBusinesses(businessesCard)]);
}

function renderInviteForm(onCreated) {
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'Ej: Pizzería Roma' });
  const note = h('input', { class: 'input', type: 'text', maxlength: '200', placeholder: 'Ej: Reunión del 28-11 con Juan' });
  const result = h('div');
  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Crear invitación');
  const form = h(
    'form',
    { class: 'card' },
    h('h2', null, 'Nueva invitación'),
    h('p', { class: 'muted small' }, 'Crea un enlace después de la reunión y envíalo al dueño del negocio. Sirve una sola vez y vence en 7 días.'),
    h('div', { class: 'row row-2' },
      field({ label: 'Nombre del negocio (opcional)', input: name }),
      field({ label: 'Nota interna (opcional)', input: note })),
    button,
    result
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(result);
    try {
      const inv = await busy(button, () => api('POST', '/api/admin/invites', { businessName: name.value, note: note.value }));
      const linkInput = h('input', { class: 'input', type: 'text', readonly: true, value: inv.link });
      const message = `Hola! Este es tu enlace para crear tu cuenta en mi-negocio: ${inv.link}`;
      mount(result, 
        h('div', { class: 'alert alert-info' },
          h('p', null, h('strong', null, 'Enlace creado. Cópialo ahora: por seguridad no se vuelve a mostrar.')),
          h('div', { class: 'copy-box' }, linkInput,
            h('button', {
              class: 'btn btn-small', type: 'button',
              onclick: async () => {
                try {
                  await navigator.clipboard.writeText(inv.link);
                  toast('Enlace copiado');
                } catch {
                  linkInput.select();
                }
              },
            }, 'Copiar')),
          h('p', { class: 'small' },
            h('a', { href: `https://wa.me/?text=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Enviar por WhatsApp')))
      );
      name.value = '';
      note.value = '';
      onCreated();
    } catch (err) {
      result.appendChild(errorBox(err.message));
    }
  });
  return form;
}

async function loadInvites(card) {
  const invites = await api('GET', '/api/admin/invites');
  mount(clear(card), h('h2', null, 'Invitaciones'));
  if (invites.length === 0) {
    mount(card, h('p', { class: 'muted' }, 'Aún no has creado invitaciones.'));
    return;
  }
  mount(card, 
    h('div', { class: 'table-wrap' },
      h('table', { class: 'table' },
        h('thead', null, h('tr', null, h('th', null, 'Negocio'), h('th', null, 'Nota'), h('th', null, 'Estado'), h('th', null, 'Creada'), h('th', null, 'Vence'), h('th', null, ''))),
        h('tbody', null, invites.map((i) =>
          h('tr', null,
            h('td', null, i.businessName || '—', i.usedBySlug ? h('div', { class: 'small muted' }, `/b/${i.usedBySlug}`) : null),
            h('td', null, i.note || '—'),
            h('td', null, h('span', { class: `badge status-${i.status}` }, STATUS[i.status])),
            h('td', null, fmtDateTime(i.createdAt)),
            h('td', null, fmtDateTime(i.expiresAt)),
            h('td', null, i.status === 'pending'
              ? h('button', {
                  class: 'btn btn-small btn-danger', type: 'button',
                  onclick: async () => {
                    const ok = await confirmDialog({ title: 'Anular invitación', message: 'El enlace dejará de funcionar.', confirmText: 'Sí, anular' });
                    if (!ok) return;
                    try {
                      await api('POST', `/api/admin/invites/${i.id}/revoke`);
                      toast('Invitación anulada');
                      loadInvites(card);
                    } catch (err) { toast(err.message, 'error'); }
                  },
                }, 'Anular')
              : null))))))
  );
}

async function loadBusinesses(card) {
  const list = await api('GET', '/api/admin/businesses');
  mount(clear(card), h('h2', null, 'Negocios'));
  if (list.length === 0) {
    mount(card, h('p', { class: 'muted' }, 'Aún no hay negocios registrados.'));
    return;
  }
  mount(card, 
    h('div', { class: 'table-wrap' },
      h('table', { class: 'table' },
        h('thead', null, h('tr', null, h('th', null, 'Negocio'), h('th', null, 'Correo'), h('th', null, 'Último ingreso'), h('th', null, 'Estado'), h('th', null, ''))),
        h('tbody', null, list.map((b) =>
          h('tr', null,
            h('td', null, b.name, h('div', { class: 'small muted' }, `/b/${b.slug}`)),
            h('td', null, b.email || '—'),
            h('td', null, fmtDateTime(b.lastLoginAt)),
            h('td', null, h('span', { class: `badge ${b.active ? 'status-used' : 'status-revoked'}` }, b.active ? 'Activo' : 'Desactivado')),
            h('td', null, h('div', { class: 'list-actions' },
              h('button', {
                class: 'btn btn-small', type: 'button',
                onclick: async () => {
                  if (b.active) {
                    const ok = await confirmDialog({
                      title: `¿Desactivar ${b.name}?`,
                      message:
                        'No podrá ingresar, se cerrará su sesión en todos sus equipos (también en la caja) ' +
                        'y su catálogo público dejará de verse. Sus datos no se borran: puedes activarlo de nuevo cuando quieras.',
                      confirmText: 'Sí, desactivar',
                    });
                    if (!ok) return;
                  }
                  try {
                    await api('POST', `/api/admin/businesses/${b.id}/active`, { active: !b.active });
                    toast(b.active ? 'Negocio desactivado' : 'Negocio activado');
                    loadBusinesses(card);
                  } catch (err) { toast(err.message, 'error'); }
                },
              }, b.active ? 'Desactivar' : 'Activar'),
              h('button', { class: 'btn btn-small', type: 'button', onclick: () => resetPassword(b) }, 'Cambiar contraseña'))))))))
  );
}

async function resetPassword(b) {
  await modal((close) => {
    const pass = h('input', { class: 'input', type: 'text', minlength: '8', autocomplete: 'off' });
    const msg = h('div');
    const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar');
    const form = h('form', null,
      h('h2', null, `Nueva contraseña para ${b.name}`),
      h('p', { class: 'muted small' }, 'Compártela con el dueño por un medio seguro y pídele que la cambie en "Mi cuenta".'),
      msg,
      field({ label: 'Nueva contraseña (mínimo 8 caracteres)', input: pass }),
      h('div', { class: 'actions' }, button, h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancelar')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      try {
        await busy(button, () => api('POST', `/api/admin/businesses/${b.id}/password`, { password: pass.value }));
        toast('Contraseña actualizada');
        close();
      } catch (err) {
        msg.appendChild(errorBox(err.message));
      }
    });
    return form;
  });
}

start().catch((err) => {
  mount(clear(root), errorBox(err.message));
});
