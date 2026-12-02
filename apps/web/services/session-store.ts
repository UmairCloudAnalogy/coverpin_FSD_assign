import type { AuthUserDto } from '@coverpin/shared';

/**
 * Client-side session storage for the access token.
 *
 * Trade-off (documented in README): the token lives in localStorage so the
 * SPA can send it as a Bearer header to a different origin (API on :4000).
 * In production the recommended setup is a same-origin deployment with an
 * httpOnly, Secure, SameSite cookie so scripts cannot read the token.
 */
const KEY = 'coverpin.session';
export const SESSION_EXPIRED_EVENT = 'coverpin:session-expired';

export interface StoredSession {
  accessToken: string;
  user: AuthUserDto;
}

export const sessionStore = {
  get(): StoredSession | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as StoredSession) : null;
    } catch {
      return null;
    }
  },
  set(session: StoredSession): void {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(session));
    } catch {
      /* storage unavailable (private mode) - session lasts for this page only */
    }
  },
  clear(): void {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
  token(): string | null {
    return this.get()?.accessToken ?? null;
  },
};
