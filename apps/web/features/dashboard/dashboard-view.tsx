'use client';
import Link from 'next/link';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  PlusCircle,
  Store,
} from 'lucide-react';
import { useDashboardStats } from '@/hooks/use-projects';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/states';
import { ProjectsTable } from '@/features/projects/projects-table';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useCan } from '@/features/auth/auth-provider';

function Kpi({
  label,
  value,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: number;
  icon: typeof Store;
  tone: string;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div
          className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', tone)}
        >
          <Icon className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-semibold tabular-nums leading-none">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{label}</p>
          {hint && <p className="text-[11px] text-muted-foreground/80">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export function DashboardView() {
  const { data, isLoading, error, refetch } = useDashboardStats();
  const canCreate = useCan('project:create');

  return (
    <>
      <PageHeader
        title="Portfolio overview"
        description="Licensing progress and estimated openings across all new store projects."
        actions={
          canCreate ? (
            <Button asChild>
              <Link href="/projects/new">
                <PlusCircle /> New store project
              </Link>
            </Button>
          ) : undefined
        }
      />

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} title="Could not load dashboard" />
      ) : isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[84px]" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <Kpi
              label="Store projects"
              value={data.totalProjects}
              icon={FolderKanban}
              tone="bg-accent text-brand-dark"
            />
            <Kpi
              label="Projects in progress"
              value={data.projectsInProgress}
              icon={Store}
              tone="bg-sky-100 text-sky-700"
              hint={`${data.projectsReadyToOpen} ready to open`}
            />
            <Kpi
              label="Blocked projects"
              value={data.projectsBlocked}
              icon={AlertOctagon}
              tone="bg-red-100 text-red-700"
            />
            <Kpi
              label="Approved permits"
              value={data.permits.approved}
              icon={CheckCircle2}
              tone="bg-emerald-100 text-emerald-700"
            />
            <Kpi
              label="Pending permits"
              value={data.permits.pending}
              icon={Clock}
              tone="bg-amber-100 text-amber-700"
              hint={`${data.permits.filed} filed · ${data.permits.notStarted} not started`}
            />
            <Kpi
              label="Rejected permits"
              value={data.permits.rejected}
              icon={AlertOctagon}
              tone="bg-red-100 text-red-700"
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="min-w-0 xl:col-span-2">
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Recent store projects</CardTitle>
                  <CardDescription>Latest five projects</CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/projects">View all</Link>
                </Button>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                {data.recentProjects.length === 0 ? (
                  <div className="px-5 pb-3">
                    <EmptyState
                      title="No store projects yet"
                      description="Create a project to generate its permit checklist."
                    />
                  </div>
                ) : (
                  <ProjectsTable projects={data.recentProjects} compact />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-primary" /> Upcoming estimated openings
                </CardTitle>
                <CardDescription>Based on the dependency-aware schedule</CardDescription>
              </CardHeader>
              <CardContent>
                {data.upcomingOpenings.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No upcoming openings. Blocked projects have no estimate until rejected permits
                    are resubmitted.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {data.upcomingOpenings.map((o) => (
                      <li
                        key={o.projectId}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/projects/${o.projectId}`}
                            className="block truncate text-sm font-medium hover:underline"
                          >
                            {o.projectName}
                          </Link>
                          <p className="text-xs text-muted-foreground">{o.city}</p>
                        </div>
                        <span className="shrink-0 rounded-md bg-accent px-2 py-1 text-xs font-medium text-brand-dark">
                          {formatDate(o.estimatedOpeningDate)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
