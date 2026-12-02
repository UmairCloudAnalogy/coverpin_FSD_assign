export interface AppConfig {
  port: number;
  corsOrigins: string[];
  businessTimeZone: string;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
}

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Validates environment variables at boot so misconfiguration fails fast. */
export function validateEnv(env: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];
  if (!env.DATABASE_URL || typeof env.DATABASE_URL !== 'string')
    errors.push('DATABASE_URL is required');
  const port = Number(env.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535)
    errors.push('API_PORT must be a valid port');
  const tz = String(env.BUSINESS_TIMEZONE ?? 'Asia/Kolkata');
  if (!isValidTimeZone(tz)) errors.push(`BUSINESS_TIMEZONE '${tz}' is not a valid IANA timezone`);
  const secret = env.JWT_SECRET;
  if (typeof secret !== 'string' || secret.length < 32) {
    errors.push(
      'JWT_SECRET is required and must be at least 32 characters (e.g. `openssl rand -hex 32`)',
    );
  }
  if (errors.length)
    throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);
  return env;
}

export const appConfig = (): { app: AppConfig } => ({
  app: {
    port: Number(process.env.API_PORT ?? 4000),
    corsOrigins: String(process.env.CORS_ORIGIN ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    businessTimeZone: process.env.BUSINESS_TIMEZONE ?? 'Asia/Kolkata',
    databaseUrl: process.env.DATABASE_URL ?? '',
    jwtSecret: process.env.JWT_SECRET ?? '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  },
});
