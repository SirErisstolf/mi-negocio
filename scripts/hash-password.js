// Prints a bcrypt hash for ADMIN_PASSWORD_HASH.
// Usage: node scripts/hash-password.js        (asks for the password without showing it)
const bcrypt = require('bcryptjs');

function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    // A paste arrives as one chunk (e.g. "secret\r"), so handle it character by character.
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          process.stdout.write('\n');
          process.exit(1);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

(async () => {
  let password = process.argv[2];
  if (!password) {
    if (!process.stdin.isTTY) {
      console.error('Run this in a terminal: node scripts/hash-password.js');
      process.exit(1);
    }
    password = await askHidden('Admin password (min 10 characters): ');
    const again = await askHidden('Repeat it: ');
    if (password !== again) {
      console.error('The passwords do not match.');
      process.exit(1);
    }
  }
  if (password.length < 10) {
    console.error('Use at least 10 characters.');
    process.exit(1);
  }
  // Printed hex-encoded: some hosts (LiteSpeed) alter the "$" signs of a raw bcrypt hash.
  const hex = Buffer.from(bcrypt.hashSync(password, 12), 'utf8').toString('hex');
  console.log('\nCopy this value into ADMIN_PASSWORD_HASH (only the part after the =):');
  console.log('ADMIN_PASSWORD_HASH=' + hex);
})();
