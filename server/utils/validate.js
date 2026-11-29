// Input parsing and validation. Error messages are user-facing, so they are in Spanish.

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (message) => new HttpError(400, message);

// Accepts 12990, "12990", "12.990", "$12.990", "$ 12.990". Returns a non-negative integer (CLP).
function parseAmount(value, label = 'El monto') {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
      throw bad(`${label} debe ser un número entero mayor o igual a 0.`);
    }
    if (value > 999999999999) throw bad(`${label} es demasiado grande.`);
    return value;
  }
  const s = String(value === undefined || value === null ? '' : value)
    .trim()
    .replace(/^\$\s*/, '')
    .replace(/\./g, '')
    .replace(/\s/g, '');
  if (!/^\d{1,12}$/.test(s)) {
    throw bad(`${label} no es válido. Escríbelo solo con números, por ejemplo 12990 o 12.990.`);
  }
  return parseInt(s, 10);
}

// Quantities: positive number, up to 2 decimals, comma or dot as decimal separator.
function parseQuantity(value, { allowZero = false } = {}) {
  const s = String(value === undefined || value === null ? '' : value).trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) {
    throw bad('La cantidad no es válida. Usa un número, por ejemplo 3 o 1,5.');
  }
  const n = Number(s);
  if (n < 0 || (!allowZero && n === 0)) throw bad('La cantidad debe ser mayor que 0.');
  return n;
}

function parseDate(value, label = 'La fecha') {
  const s = String(value || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw bad(`${label} no es válida.`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
    throw bad(`${label} no es válida.`);
  }
  if (+m[1] < 2000 || +m[1] > 2100) throw bad(`${label} está fuera de rango.`);
  return s;
}

function parseMonth(value) {
  const s = String(value || '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw bad('El mes no es válido.');
  return s;
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Trims, collapses control characters, enforces a max length.
function cleanText(value, { label = 'El texto', max = 200, required = false } = {}) {
  const s = String(value === undefined || value === null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim();
  if (required && !s) throw bad(`${label} es obligatorio.`);
  if (s.length > max) throw bad(`${label} no puede tener más de ${max} caracteres.`);
  return s;
}

function parseEmail(value) {
  const s = String(value || '').trim().toLowerCase();
  if (s.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    throw bad('El correo no es válido.');
  }
  return s;
}

function parsePassword(value) {
  const s = String(value || '');
  if (s.length < 8) throw bad('La contraseña debe tener al menos 8 caracteres.');
  if (s.length > 200) throw bad('La contraseña es demasiado larga.');
  return s;
}

function parseId(value) {
  const s = String(value || '');
  if (!/^[1-9][0-9]{0,9}$/.test(s)) throw new HttpError(404, 'No encontrado.');
  return s;
}

module.exports = {
  HttpError,
  parseAmount,
  parseQuantity,
  parseDate,
  parseMonth,
  currentMonth,
  cleanText,
  parseEmail,
  parsePassword,
  parseId,
};
