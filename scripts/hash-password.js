// Usage: node scripts/hash-password.js "my-admin-password"
// Prints a bcrypt hash to put in ADMIN_PASSWORD_HASH.
const bcrypt = require('bcryptjs');

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Usage: node scripts/hash-password.js "<password of at least 10 characters>"');
  process.exit(1);
}
console.log(bcrypt.hashSync(password, 12));
