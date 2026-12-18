import bcrypt from 'bcrypt';

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error('Usage: npm run hash-password -- "AtLeast12CharPassword!"');
  process.exit(1);
}

const saltRounds = 12;
const hash = await bcrypt.hash(password, saltRounds);
console.log('\nCopy this value into ADMIN_PASSWORD_HASH in your .env file:\n');
console.log(hash);
