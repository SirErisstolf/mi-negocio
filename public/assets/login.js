import { api, errorBox, h, clear } from './ui.js';

const form = document.getElementById('login-form');
const msg = document.getElementById('msg');
const params = new URLSearchParams(location.search);

if (params.get('desactivado')) {
  msg.appendChild(errorBox('Tu cuenta está desactivada. Contacta al administrador.'));
} else if (params.get('salir')) {
  msg.appendChild(h('div', { class: 'alert alert-info' }, 'Cerraste tu sesión. ¡Hasta pronto!'));
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clear(msg);
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const { redirect } = await api('POST', '/api/auth/login', {
      email: form.email.value,
      password: form.password.value,
      next: params.get('next') || '',
    });
    location.href = redirect;
  } catch (err) {
    msg.appendChild(errorBox(err.message));
    button.disabled = false;
  }
});
