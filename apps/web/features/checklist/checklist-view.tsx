'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, Flag, PencilLine } from 'lucide-react';
import type { PermitScheduleDto, ProjectPermitDto } from '@coverpin/shared';
import { useProject, useProjectSchedule } from '@/hooks/use-projects';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { EmptyState, ErrorState } from '@/components/states';
import { PermitStatusBadge, ScheduleStateBadge } from '@/components/status-badge';
import { ProjectHeader } from '@/features/projects/project-header';
import { formatDate, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { StatusUpdateDialog } from './status-update-dialog';
import { useCan } from '@/features/auth/auth-provider';

const PREREQ_TONE: Record<string, string> = {
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  FILED: 'border-sky-200 bg-sky-50 text-sky-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-700',
  NOT_STARTED: 'border-slate-200 bg-slate-50 text-slate-700',
};

export function ChecklistView({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const schedule = useProjectSchedule(projectId);
  const [editing, setEditing] = useState<ProjectPermitDto | null>(null);
  const canUpdate = useCan('permit:update-status');

  const byCode = useMemo(
    () => new Map(project.data?.permits.map((p) => [p.code, p]) ?? []),
    [project.data],
  );
  const scheduleByCode = useMemo(
    () => new Map<string, PermitScheduleDto>(schedule.data?.permits.map((p) => [p.code, p]) ?? []),
    [schedule.data],
  );

  if (project.error)
    return (
      <ErrorState
        error={project.error}
        onRetry={() => project.refetch()}
        title="Could not load project"
      />
    );
  if (project.isLoading || !project.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const p = project.data;
  const pendingOf = (permit: ProjectPermitDto) =>
    permit.prerequisites.filter((c) => byCode.get(c)?.status !== 'APPROVED');
  const rejected = p.permits.filter((x) => x.status === 'REJECTED');

  return (
    <>
      <ProjectHeader project={p} />

      {rejected.length > 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Rejected permits are blocking this project</AlertTitle>
          <AlertDescription>
            {rejected.map((r) => r.name).join(', ')} must be resubmitted and approved before
            dependent permits can proceed.
          </AlertDescription>
        </Alert>
      )}

      {p.permits.length === 0 ? (
        <EmptyState
          title="No permits required"
          description="No active rules apply to this store profile."
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[220px]">Permit</TableHead>
                <TableHead className="min-w-[180px]">Issuing authority</TableHead>
                <TableHead>Lead time</TableHead>
                <TableHead className="min-w-[160px]">Prerequisites</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="min-w-[150px]">Est. completion</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.permits.map((permit) => {
                const sched = scheduleByCode.get(permit.code);
                return (
                  <TableRow
                    key={permit.id}
                    className={cn(permit.status === 'REJECTED' && 'bg-red-50/40')}
                  >
                    <TableCell>
                      <div className="flex items-center gap-1.5 font-medium">
                        {permit.name}
                        {sched?.isCritical && (
                          <span title="On the critical path" className="text-primary">
                            <Flag className="h-3.5 w-3.5" aria-label="Critical path" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {humanize(permit.category)} · rule v{permit.ruleVersion}
                      </p>
                      {permit.notes && (
                        <p className="mt-1 line-clamp-2 text-xs italic text-muted-foreground">
                          {permit.notes}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {permit.issuingAuthority}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {permit.leadTimeDays} days
                    </TableCell>
                    <TableCell>
                      {permit.prerequisites.length === 0 ? (
                        <span className="text-xs text-muted-foreground">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {permit.prerequisites.map((code) => {
                            const pre = byCode.get(code);
                            return (
                              <span
                                key={code}
                                title={pre ? `${pre.name}: ${pre.status}` : code}
                                className={cn(
                                  'rounded border px-1.5 py-0.5 text-[11px]',
                                  PREREQ_TONE[pre?.status ?? 'NOT_STARTED'],
                                )}
                              >
                                {pre?.name ?? code}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <PermitStatusBadge status={permit.status} />
                        {permit.filedAt && permit.status !== 'NOT_STARTED' && (
                          <span className="text-[11px] text-muted-foreground">
                            Filed {formatDate(permit.filedAt)}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {permit.status === 'APPROVED' ? (
                        <span className="text-sm">Approved {formatDate(permit.approvedAt)}</span>
                      ) : sched?.state === 'BLOCKED' ? (
                        <ScheduleStateBadge state="BLOCKED" />
                      ) : (
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-sm">
                            {formatDate(permit.estimatedCompletionDate)}
                          </span>
                          {sched?.state === 'OVERDUE' && <ScheduleStateBadge state="OVERDUE" />}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {canUpdate ? (
                        <Button variant="outline" size="sm" onClick={() => setEditing(permit)}>
                          <PencilLine /> Update
                        </Button>
                      ) : (
                        <span
                          className="text-xs text-muted-foreground"
                          title="Your role has read-only access"
                        >
                          View only
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Flag className="h-3 w-3 text-primary" /> marks permits on the critical path. Permits are
        listed in dependency order.
      </p>

      <StatusUpdateDialog
        projectId={projectId}
        permit={editing}
        pendingPrerequisites={editing ? pendingOf(editing) : []}
        onOpenChange={(open) => !open && setEditing(null)}
      />
    </>
  );
}
