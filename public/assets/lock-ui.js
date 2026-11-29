// PIN form used to unlock Administración (full screen) and to confirm owner actions
// from the Caja (inside a modal).
import { h, clear, mount, api, errorBox, field, busy } from './ui.js';

function pinInput(attrs = {}) {
  return h('input', {
    class: 'input pin-input',
    type: 'password',
    inputmode: 'numeric',
    autocomplete: 'off',
    maxlength: '4',
    pattern: '[0-9]*',
    ...attrs,
  });
}

// Renders into `container`. Calls onUnlocked() when the session is unlocked.
// me.pinSet decides between "enter PIN" and "create PIN".
export function unlockForm(container, { apiBase, pinSet, onUnlocked, onCancel, cancelText = 'Volver a la caja', title }) {
  const msg = h('div');

  function renderPin() {
    const pin = pinInput({ 'aria-label': 'PIN' });
    const button = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Entrar');
    const form = h('form', { novalidate: true },
      h('h2', null, title || 'Administración protegida'),
      h('p', { class: 'muted' }, 'Ingresa tu PIN de 4 números.'),
      msg,
      field({ label: 'PIN', input: pin }),
      button,
      h('div', { class: 'actions' },
        h('button', { class: 'btn-link', type: 'button', onclick: renderPassword }, '¿Olvidaste tu PIN? Usa tu contraseña'),
        onCancel ? h('button', { class: 'btn-link', type: 'button', onclick: onCancel }, cancelText) : null));
    pin.addEventListener('input', () => {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 4);
      if (pin.value.length === 4) form.requestSubmit();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      try {
        await busy(button, () => api('POST', `${apiBase}/unlock`, { pin: pin.value }));
        onUnlocked();
      } catch (err) {
        msg.appendChild(errorBox(err.message));
        pin.value = '';
        pin.focus();
      }
    });
    mount(clear(container), form);
    pin.focus();
  }

  function renderPassword() {
    clear(msg);
    const password = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
    const button = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Entrar con mi contraseña');
    const form = h('form', { novalidate: true },
      h('h2', null, 'Entrar con tu contraseña'),
      h('p', { class: 'muted' }, 'Usa la contraseña con la que ingresas a mi-negocio. Después puedes cambiar tu PIN en "Mi cuenta".'),
      msg,
      field({ label: 'Contraseña', input: password }),
      button,
      h('div', { class: 'actions' }, h('button', { class: 'btn-link', type: 'button', onclick: renderPin }, 'Volver al PIN')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      try {
        await busy(button, () => api('POST', `${apiBase}/unlock`, { password: password.value }));
        onUnlocked();
      } catch (err) { msg.appendChild(errorBox(err.message)); }
    });
    mount(clear(container), form);
    password.focus();
  }

  function renderCreate() {
    const password = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
    const pin = pinInput();
    const confirm = pinInput();
    const button = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Crear PIN y entrar');
    const form = h('form', { novalidate: true },
      h('h2', null, 'Crea tu PIN de administración'),
      h('p', { class: 'muted' }, 'Con este código de 4 números entras a Administración. Así quien atiende la caja puede vender sin ver tus números ni cambiar precios.'),
      msg,
      field({ label: 'Tu contraseña', input: password }),
      field({ label: 'Nuevo PIN (4 números)', input: pin }),
      field({ label: 'Repite el PIN', input: confirm }),
      button,
      onCancel ? h('div', { class: 'actions' }, h('button', { class: 'btn-link', type: 'button', onclick: onCancel }, cancelText)) : null);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clear(msg);
      try {
        await busy(button, () => api('POST', `${apiBase}/pin`, { password: password.value, pin: pin.value, pinConfirm: confirm.value }));
        onUnlocked();
      } catch (err) { msg.appendChild(errorBox(err.message)); }
    });
    mount(clear(container), form);
    password.focus();
  }

  if (pinSet) renderPin(); else renderCreate();
}
