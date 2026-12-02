'use client';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Beer,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Info,
  LayoutGrid,
  ListChecks,
  Signpost,
  Users,
  Utensils,
} from 'lucide-react';
import type { ProjectDetailDto, ScheduleResultDto } from '@coverpin/shared';
import { useProject, useProjectSchedule } from '@/hooks/use-projects';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/states';
import { ScheduleOutcomeBadge } from '@/components/status-badge';
import { ScheduleTimeline } from '@/features/schedule/schedule-timeline';
import { daysBetween, formatDate, formatNumber } from '@/lib/format';
import { ProjectHeader } from './project-header';

function Stat({
  label,
  children,
  sub,
}: {
  label: string;
  children: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <div className="mt-2 text-xl font-semibold text-brand-dark">{children}</div>
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function OpeningStat({
  project,
  schedule,
}: {
  project: ProjectDetailDto;
  schedule: ScheduleResultDto;
}) {
  if (schedule.outcome === 'BLOCKED') {
    return (
      <Stat
        label="Estimated opening"
        sub={
          schedule.resubmissionProjection
            ? `If rejected permits are resubmitted today: ${formatDate(schedule.resubmissionProjection.estimatedOpeningDate)}`
            : undefined
        }
      >
        <span className="text-red-700">Blocked</span>
      </Stat>
    );
  }
  const late =
    project.plannedOpeningDate && schedule.estimatedOpeningDate
      ? daysBetween(project.plannedOpeningDate, schedule.estimatedOpeningDate)
      : null;
  return (
    <Stat
      label={schedule.outcome === 'COMPLETE' ? 'All permits approved on' : 'Estimated opening'}
      sub={
        late === null ? (
          `${schedule.totalDurationDays} days from project start`
        ) : late > 0 ? (
          <span className="text-amber-700">
            {late} days after target ({formatDate(project.plannedOpeningDate)})
          </span>
        ) : (
          <span className="text-emerald-700">
            On track for target ({formatDate(project.plannedOpeningDate)})
          </span>
        )
      }
    >
      {formatDate(schedule.estimatedOpeningDate)}
    </Stat>
  );
}

export function ProjectDetailView({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const schedule = useProjectSchedule(projectId);

  const error = project.error ?? schedule.error;
  if (error)
    return (
      <ErrorState
        error={error}
        onRetry={() => (project.refetch(), schedule.refetch())}
        title="Could not load project"
      />
    );
  if (!project.data || !schedule.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  const p = project.data;
  const s = schedule.data;
  const nameOf = (code: string) => p.permits.find((x) => x.code === code)?.name ?? code;
  const profile = [
    { icon: LayoutGrid, label: 'Area', value: `${formatNumber(p.profile.areaSqFt)} sq ft` },
    { icon: Users, label: 'Seating', value: `${p.profile.seatingCapacity} seats` },
    { icon: Utensils, label: 'Serves food', value: p.profile.servesFood ? 'Yes' : 'No' },
    { icon: Beer, label: 'Serves alcohol', value: p.profile.servesAlcohol ? 'Yes' : 'No' },
    { icon: Signpost, label: 'Signage', value: p.profile.hasSignage ? 'Yes' : 'No' },
    { icon: CalendarClock, label: 'Project start', value: formatDate(p.projectStartDate) },
  ];
  const otherWarnings = s.warnings.filter((w) => !w.includes('was rejected'));

  return (
    <>
      <ProjectHeader project={p} />

      <div className="space-y-4">
        {s.outcome === 'BLOCKED' && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>No reliable opening date while permits are rejected</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-0.5 pl-4">
                {s.blockedPermits.map((b) => (
                  <li key={b.code}>
                    <strong>{nameOf(b.code)}</strong>: {b.reason}
                  </li>
                ))}
              </ul>
              {s.resubmissionProjection && (
                <p className="mt-2 text-xs">{s.resubmissionProjection.assumption}</p>
              )}
            </AlertDescription>
          </Alert>
        )}
        {otherWarnings.length > 0 && (
          <Alert variant="warning">
            <Info className="h-4 w-4" />
            <AlertTitle>Schedule warnings</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-0.5 pl-4">
                {otherWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <OpeningStat project={p} schedule={s} />
          <Stat
            label="Permit progress"
            sub={`${p.progress.filed} filed · ${p.progress.notStarted} not started · ${p.progress.rejected} rejected`}
          >
            <div className="flex items-center gap-3">
              <span>
                {p.progress.approved}/{p.progress.total}
              </span>
              <Progress
                value={p.progress.percentComplete}
                className="h-2 flex-1"
                aria-label="Permits approved"
              />
            </div>
          </Stat>
          <Stat label="Applicable permits" sub={`Generated by the rules engine for ${p.city.name}`}>
            {p.progress.total}
          </Stat>
          <Stat label="Schedule status" sub={`As of ${formatDate(s.asOfDate)}`}>
            <ScheduleOutcomeBadge outcome={s.outcome} />
          </Stat>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="min-w-0 xl:col-span-2">
            <CardHeader className="flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>Permit timeline</CardTitle>
                <CardDescription>
                  Independent permits run in parallel; dependents start when their last prerequisite
                  is approved.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/projects/${p.id}/checklist`}>
                  <ListChecks /> Update statuses
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              <ScheduleTimeline schedule={s} />
            </CardContent>
          </Card>

          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Store profile</CardTitle>
                <CardDescription>
                  {p.city.name}, {p.city.state}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-3">
                  {profile.map(({ icon: Icon, label, value }) => (
                    <div key={label} className="flex items-start gap-2">
                      <Icon className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden />
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                          {label}
                        </dt>
                        <dd className="text-sm font-medium">{value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarCheck2 className="h-4 w-4 text-primary" /> Critical path
                </CardTitle>
                <CardDescription>
                  {s.outcome === 'BLOCKED'
                    ? 'Shown for the resubmission scenario.'
                    : 'The dependency chain that determines the opening date. Any delay here delays opening.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {(() => {
                  const path =
                    s.outcome === 'BLOCKED'
                      ? (s.resubmissionProjection?.criticalPath ?? [])
                      : s.criticalPath;
                  if (path.length === 0)
                    return (
                      <p className="flex items-center gap-2 text-sm text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> All permits approved.
                      </p>
                    );
                  return (
                    <ol className="flex flex-wrap items-center gap-1.5">
                      {path.map((code, i) => (
                        <li key={code} className="flex items-center gap-1.5">
                          <span className="rounded-md border border-primary/30 bg-accent px-2 py-1 text-xs font-medium text-brand-dark">
                            {nameOf(code)}
                          </span>
                          {i < path.length - 1 && (
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                          )}
                        </li>
                      ))}
                    </ol>
                  );
                })()}
              </CardContent>
            </Card>

            {s.unresolvedDependencies.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Waiting on prerequisites</CardTitle>
                  <CardDescription>Permits that cannot be filed yet.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm">
                    {s.unresolvedDependencies.map((u) => (
                      <li key={u.code}>
                        <span className="font-medium">{nameOf(u.code)}</span>
                        <span className="text-muted-foreground">
                          {' '}
                          waits on {u.waitingOn.map(nameOf).join(', ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        <details className="rounded-lg border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-medium">Scheduling assumptions</summary>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
            {s.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
            <li>
              Permit requirements, authorities and lead times are illustrative sample data, not
              verified legal requirements.
            </li>
          </ul>
        </details>
      </div>
    </>
  );
}
