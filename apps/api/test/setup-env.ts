import { testDatabaseUrl } from './test-env';

process.env.DATABASE_URL = testDatabaseUrl();
