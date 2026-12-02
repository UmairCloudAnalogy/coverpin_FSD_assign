'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, LogIn, ShieldCheck } from 'lucide-react';
import { USER_ROLE_LABELS, ROLE_PERMISSIONS, type UserRole } from '@coverpin/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ApiError } from '@/services/api-client';
import { useAuth } from './auth-provider';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
type LoginValues = z.infer<typeof loginSchema>;

/** Seeded local/demo accounts (see apps/api/prisma/seed-data.ts). Hidden when NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS=false. */
const DEMO_ACCOUNTS: Array<{ email: string; password: string; role: UserRole; summary: string }> = [
  {
    email: 'admin@coverpin.local',
    password: 'Admin@123',
    role: 'ADMIN',
    summary: 'Full access incl. delete & rules',
  },
  {
    email: 'operations@coverpin.local',
    password: 'Operations@123',
    role: 'OPERATIONS_MANAGER',
    summary: 'Create/edit projects, update permits',
  },
  {
    email: 'compliance@coverpin.local',
    password: 'Compliance@123',
    role: 'COMPLIANCE_OFFICER',
    summary: 'Update permits, publish rules',
  },
  { email: 'viewer@coverpin.local', password: 'Viewer@123', role: 'VIEWER', summary: 'Read-only' },
];
const SHOW_DEMO = process.env.NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS !== 'false';

function safeNext(next: string | null): string {
  // Only allow in-app relative paths (prevents open redirects).
  return next && next.startsWith('/') && !next.startsWith('//') && next !== '/login' ? next : '/';
}

export function LoginView() {
  const { login, status } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const next = safeNext(params.get('next'));

  // Already signed in (or just signed in): continue to the requested page.
  useEffect(() => {
    if (status === 'authenticated') router.replace(next);
  }, [status, next, router]);

  const submit = form.handleSubmit(async ({ email, password }) => {
    setError(null);
    try {
      await login(email, password);
      router.replace(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sign-in failed. Please try again.');
    }
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-dark px-4 py-10">
      <div className="grid w-full max-w-4xl gap-6 md:grid-cols-2">
        <Card className="self-start">
          <CardHeader className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold leading-tight">CoverPin</p>
                <p className="text-xs text-muted-foreground">License Management</p>
              </div>
            </div>
            <CardTitle className="text-xl">Sign in</CardTitle>
            <CardDescription>Use your operations portal account.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} noValidate className="space-y-4" aria-label="Sign in form">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  aria-invalid={!!errors.email}
                  aria-describedby="email-error"
                  {...form.register('email')}
                />
                {errors.email && (
                  <p id="email-error" className="text-xs text-destructive">
                    {errors.email.message}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={!!errors.password}
                  aria-describedby="password-error"
                  {...form.register('password')}
                />
                {errors.password && (
                  <p id="password-error" className="text-xs text-destructive">
                    {errors.password.message}
                  </p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="animate-spin" /> : <LogIn />} Sign in
              </Button>
            </form>
          </CardContent>
        </Card>

        {SHOW_DEMO && (
          <Card className="self-start">
            <CardHeader>
              <CardTitle className="text-base">Demo accounts</CardTitle>
              <CardDescription>
                Seeded by <code className="text-xs">pnpm db:seed</code> for local use. Click one to
                fill the form.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  onClick={() => {
                    form.setValue('email', a.email, { shouldValidate: true });
                    form.setValue('password', a.password, { shouldValidate: true });
                    setError(null);
                  }}
                  className="w-full rounded-md border p-3 text-left transition-colors hover:bg-accent/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{USER_ROLE_LABELS[a.role]}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {ROLE_PERMISSIONS[a.role].length === 0
                        ? 'read-only'
                        : `${ROLE_PERMISSIONS[a.role].length} permissions`}
                    </Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {a.email} · {a.password}
                  </p>
                  <p className="text-xs text-muted-foreground">{a.summary}</p>
                </button>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
