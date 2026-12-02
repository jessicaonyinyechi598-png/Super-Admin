// One-time setup: applies the database migrations and creates the first Super Admin.
// Run `npm run init` once, start `npm run dev:api`, then run `npm run setup`.
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import readline from 'node:readline';

const API = (process.env.API_URL || 'http://localhost:8787').replace(/\/$/, '');
const remote = API.startsWith('https://');

function readVar(name) {
  if (process.env[name]) return process.env[name];
  if (existsSync('.dev.vars')) {
    for (const line of readFileSync('.dev.vars', 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && m[1] === name) return m[2].replace(/^["']|["']$/g, '');
    }
  }
  return '';
}

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.startsWith(question) || s === '\r\n' || s === '\n') process.stdout.write(s);
      };
    }
    rl.question(question, (a) => {
      rl.close();
      resolve(a.trim());
    });
  });
}

async function call(path, body, token) {
  let res;
  try {
    res = await fetch(API + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-setup-token': token },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    console.error(`\nCould not reach ${API}. Is "npm run dev:api" running in another terminal?`);
    process.exit(1);
  }
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

const token = readVar('SETUP_TOKEN');
if (!token) {
  console.error('SETUP_TOKEN not found. Run "npm run init" first (local), or set SETUP_TOKEN in the environment.');
  process.exit(1);
}

if (!remote) {
  console.log('Step 1/3: applying database migrations (local)…');
  const r = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
} else {
  console.log('Step 1/3: remote database – run "npm run db:migrate:remote" yourself first if you have not.');
}

console.log('Step 2/3: creating authentication tables…');
const m = await call('/api/setup/migrate', null, token);
if (m.status !== 200) {
  console.error('Failed:', m.status, m.json);
  process.exit(1);
}
console.log('  ok', JSON.stringify(m.json));

console.log('Step 3/3: create the first Super Admin');
const email = process.env.ADMIN_EMAIL || (await ask('  Email: '));
const name = process.env.ADMIN_NAME || (await ask('  Name: '));
const password = process.env.ADMIN_PASSWORD || (await ask('  Password (12+ characters, hidden): ', true));
const c = await call('/api/setup/create-admin', { email, name, password }, token);
if (c.status === 201) {
  console.log(`\nCreated Super Admin ${email}. Open the app and sign in – you will be asked to set up 2FA.`);
  if (remote) console.log('Now remove the setup token: npx wrangler secret delete SETUP_TOKEN');
} else if (c.status === 409) {
  console.log('\nAn admin already exists, so nothing was created. (This is expected on a second run.)');
} else {
  console.error('\nFailed:', c.status, c.json);
  process.exit(1);
}
