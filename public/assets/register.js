import { api, errorBox, field, h, clear, mount } from './ui.js';

const card = document.getElementById('register-card');
const token = new URLSearchParams(location.search).get('token') || '';

async function start() {
  let invite;
  try {
    invite = await api('GET', `/api/registration/invite?token=${encodeURIComponent(token)}`);
  } catch (err) {
    mount(clear(card), 
      h('h1', null, 'No pudimos abrir tu invitación'),
      errorBox(err.message),
      h('a', { class: 'btn', href: '/ingresar' }, 'Ir a ingresar')
    );
    return;
  }
  renderForm(invite.businessName);
}

function renderForm(businessName) {
  const msg = h('div');
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', value: businessName, required: true });
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const password = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', minlength: '8', required: true });
  const confirm = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', minlength: '8', required: true });
  const pinAttrs = { class: 'input pin-input', type: 'password', inputmode: 'numeric', maxlength: '4', autocomplete: 'off', required: true };
  const pin = h('input', pinAttrs);
  const pinConfirm = h('input', pinAttrs);
  const button = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Crear mi cuenta');

  const form = h(
    'form',
    { novalidate: true },
    field({
      label: 'Nombre de tu negocio',
      input: name,
      help: 'Así aparecerá en la aplicación. Por ejemplo: Pizzería Roma.',
    }),
    field({
      label: 'Tu correo',
      input: email,
      hint: 'Lo usarás para entrar a la aplicación. No lo compartimos con nadie.',
    }),
    field({ label: 'Crea una contraseña', input: password, help: 'Mínimo 8 caracteres.' }),
    field({ label: 'Repite la contraseña', input: confirm }),
    field({
      label: 'Crea un PIN de 4 números',
      input: pin,
      hint: 'La caja queda abierta para vender. Para entrar a Administración (gastos, precios y balance) se pide este PIN. Así tus vendedores no ven tus números.',
    }),
    field({ label: 'Repite el PIN', input: pinConfirm }),
    button
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clear(msg);
    if (password.value.length < 8) return msg.appendChild(errorBox('La contraseña debe tener al menos 8 caracteres.'));
    if (password.value !== confirm.value) return msg.appendChild(errorBox('Las contraseñas no coinciden.'));
    if (!/^\d{4}$/.test(pin.value)) return msg.appendChild(errorBox('El PIN debe tener exactamente 4 números.'));
    if (pin.value !== pinConfirm.value) return msg.appendChild(errorBox('Los PIN no coinciden.'));
    button.disabled = true;
    try {
      const { redirect } = await api('POST', '/api/registration', {
        token,
        businessName: name.value,
        email: email.value,
        password: password.value,
        passwordConfirm: confirm.value,
        pin: pin.value,
        pinConfirm: pinConfirm.value,
      });
      location.href = redirect;
    } catch (err) {
      msg.appendChild(errorBox(err.message));
      button.disabled = false;
    }
  });

  mount(clear(card), 
    h('h1', null, 'Crea tu cuenta'),
    h('p', { class: 'muted' }, 'Te invitaron a usar mi-negocio. Completa estos datos y en un minuto estarás dentro.'),
    msg,
    form
  );
}

start();
