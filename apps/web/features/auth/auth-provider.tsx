'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { hasPermission, type AuthUserDto, type Permission } from '@coverpin/shared';
import { coverpinApi } from '@/services/coverpin.service';
import { SESSION_EXPIRED_EVENT, sessionStore } from '@/services/session-store';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUserDto | null;
  login: (email: string, password: string) => Promise<AuthUserDto>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUserDto | null>(null);

  const clear = useCallback(() => {
    sessionStore.clear();
    queryClient.clear(); // never show one user's cached data to the next
    setUser(null);
    setStatus('anonymous');
  }, [queryClient]);

  // Restore the session on load and re-validate it with the API (role may have changed).
  useEffect(() => {
    const stored = sessionStore.get();
    if (!stored) {
      setStatus('anonymous');
      return;
    }
    setUser(stored.user);
    coverpinApi
      .me()
      .then((fresh) => {
        sessionStore.set({ ...stored, user: fresh });
        setUser(fresh);
        setStatus('authenticated');
      })
      .catch(clear);
  }, [clear]);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, clear);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clear);
  }, [clear]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await coverpinApi.login(email, password);
      queryClient.clear();
      sessionStore.set({ accessToken: res.accessToken, user: res.user });
      setUser(res.user);
      setStatus('authenticated');
      return res.user;
    },
    [queryClient],
  );

  const value = useMemo(
    () => ({ status, user, login, logout: clear }),
    [status, user, login, clear],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** UI permission check using the same matrix the API enforces. */
export function useCan(permission: Permission): boolean {
  const { user } = useAuth();
  return hasPermission(user?.role, permission);
}
