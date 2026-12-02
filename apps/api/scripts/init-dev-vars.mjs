// Creates apps/api/.dev.vars with random secrets for local development. Safe to re-run:
// it never overwrites an existing file.
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (existsSync('.dev.vars')) {
  console.log('.dev.vars already exists – leaving it unchanged.');
  process.exit(0);
}
const secret = () => randomBytes(32).toString('base64url');
writeFileSync(
  '.dev.vars',
  `ENVIRONMENT=development\nBETTER_AUTH_SECRET=${secret()}\nSETUP_TOKEN=${secret()}\n`,
  { mode: 0o600 },
);
console.log('Created apps/api/.dev.vars with fresh random secrets (git-ignored).');
console.log('If dev:api is already running, stop it and start it again so it picks them up.');
