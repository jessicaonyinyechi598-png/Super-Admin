import { applyD1Migrations, env } from 'cloudflare:test';
import { getMigrations } from 'better-auth/db/migration';
import { createAuth } from './auth';
import type { Bindings } from './env';

declare module 'cloudflare:test' {
  interface ProvidedEnv extends Bindings {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }
}

const auth = createAuth({
  ...env,
  ENVIRONMENT: 'development',
  BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET || 'test-secret-key-with-at-least-32-characters-long',
} as Bindings);

const { runMigrations } = await getMigrations(auth.options);
await runMigrations();
await applyD1Migrations(env.DB!, env.TEST_MIGRATIONS);
