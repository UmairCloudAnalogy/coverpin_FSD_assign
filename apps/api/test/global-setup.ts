import { execSync } from 'child_process';
import { join } from 'path';
import { testDatabaseUrl } from './test-env';

/** Resets the disposable test database and loads reference data (no demo projects). */
export default function globalSetup(): void {
  const url = testDatabaseUrl();
  if (!/test/i.test(url))
    throw new Error(`Refusing to reset a database whose URL does not contain "test": ${url}`);
  const env = { ...process.env, DATABASE_URL: url, SEED_DEMO_PROJECTS: 'false' };
  const cwd = join(__dirname, '..');
  execSync('npx prisma migrate reset --force --skip-generate', { cwd, env, stdio: 'pipe' });
}
