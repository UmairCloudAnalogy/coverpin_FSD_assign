'use client';
import { ListChecks, Loader2 } from 'lucide-react';
import type { StoreProfile } from '@coverpin/shared';
import { useEvaluation } from '@/hooks/use-reference-data';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/services/api-client';

/** Live preview of the permits the backend rules engine will generate for the current profile. */
export function ChecklistPreview({ profile }: { profile: StoreProfile | null }) {
  const { data, isLoading, isFetching, error } = useEvaluation(profile);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-primary" /> Permit checklist preview
          {isFetching && (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-muted-foreground"
              aria-label="Updating"
            />
          )}
        </CardTitle>
        <CardDescription>
          Evaluated live by the rules engine. Dates are calculated after the project is created.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!profile ? (
          <p className="text-sm text-muted-foreground">
            Select a city and enter the store profile to preview required permits.
          </p>
        ) : error ? (
          <p className="text-sm text-destructive">
            {error instanceof ApiError ? error.message : 'Preview unavailable'}
          </p>
        ) : isLoading || !data ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">
              <span className="text-2xl font-semibold text-brand-dark">{data.totalPermits}</span>{' '}
              <span className="text-muted-foreground">permits required in {data.city}</span>
            </p>
            {data.parallelLevels.map((level, i) => (
              <div key={i}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Stage {i + 1} {i === 0 ? '· can start immediately' : '· after prerequisites'}
                </p>
                <ul className="space-y-1.5">
                  {level.map((code) => {
                    const p = data.permits.find((x) => x.code === code)!;
                    return (
                      <li key={code} className="rounded-md border px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{p.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {p.leadTimeDays} days
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={p.scope === 'CITY' ? 'secondary' : 'outline'}
                            className="text-[10px]"
                          >
                            {p.scope === 'CITY' ? 'City rule' : 'Shared rule'}
                          </Badge>
                          {p.prerequisites.length > 0 && (
                            <span className="text-[11px] text-muted-foreground">
                              needs {p.prerequisites.join(', ')}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {data.notApplicable.filter((n) => n.reason.startsWith('Rule conditions')).length >
              0 && (
              <p className="text-xs text-muted-foreground">
                Not required for this profile:{' '}
                {data.notApplicable
                  .filter((n) => n.reason.startsWith('Rule conditions'))
                  .map((n) => n.name)
                  .join(', ')}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
