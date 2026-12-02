import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

/** Resolves TEST_DATABASE_URL from the environment or apps/api/.env. */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const envFile = join(__dirname, '..', '.env');
  if (existsSync(envFile)) {
    const match = /^TEST_DATABASE_URL\s*=\s*"?([^"\n]+)"?/m.exec(readFileSync(envFile, 'utf8'));
    if (match) return match[1];
  }
  throw new Error(
    'TEST_DATABASE_URL is not set (see .env.example). It must point to a disposable database.',
  );
}
