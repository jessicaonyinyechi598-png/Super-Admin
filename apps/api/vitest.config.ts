import path from 'node:path';
import { defineWorkersConfig, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';

const migrationsDir = path.join(__dirname, 'migrations');
const migrations = await readD1Migrations(migrationsDir);

export default defineWorkersConfig({
  test: {
    setupFiles: ['./src/test-setup.ts'],
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
        },
      },
    },
  },
});
