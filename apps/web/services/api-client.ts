import type { ApiErrorBody, PaginationMeta } from '@coverpin/shared';
import { SESSION_EXPIRED_EVENT, sessionStore } from './session-store';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

/** Error thrown for any non-2xx API response, carrying the server's error code and details. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Flattened, user-presentable messages (validation errors carry one per field). */
  get messages(): string[] {
    if (Array.isArray(this.details) && this.details.every((d) => typeof d === 'string'))
      return this.details as string[];
    return [this.message];
  }
}

export interface ApiResult<T> {
  data: T;
  meta?: PaginationMeta;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const token = sessionStore.token();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      `Cannot reach the API at ${API_URL}. Is the backend running?`,
    );
  }

  if (res.status === 204) return { data: undefined as T };

  const body = (await res.json().catch(() => null)) as
    { success: true; data: T; meta?: PaginationMeta } | ApiErrorBody | null;

  // Expired / revoked session: drop it and let the AuthProvider send the user to /login.
  if (res.status === 401 && token && !path.startsWith('/auth/login')) {
    sessionStore.clear();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  if (!res.ok || !body || body.success === false) {
    const err = body && body.success === false ? body.error : undefined;
    throw new ApiError(
      res.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `Request failed with status ${res.status}`,
      err?.details,
    );
  }
  return { data: body.data, meta: body.meta };
}

export const toQueryString = (
  params: Record<string, string | number | boolean | undefined | null>,
): string => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `?${s}` : '';
};
