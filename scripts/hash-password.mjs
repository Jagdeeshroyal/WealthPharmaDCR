// Usage: node scripts/hash-password.mjs <password>
// Prints a PBKDF2 hash in the format lib/password.ts expects.
import { pbkdf2Sync, randomBytes } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256');
  return `pbkdf2$100000$${salt.toString('hex')}$${hash.toString('hex')}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.argv[2]) {
    console.error('Usage: node scripts/hash-password.mjs <password>');
    process.exit(1);
  }
  console.log(hashPassword(process.argv[2]));
}
