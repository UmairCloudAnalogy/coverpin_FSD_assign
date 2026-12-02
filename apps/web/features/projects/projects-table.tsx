'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ProjectSummaryDto } from '@coverpin/shared';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { ProjectStatusBadge } from '@/components/status-badge';
import { formatDate } from '@/lib/format';

export function ProjectsTable({
  projects,
  compact = false,
}: {
  projects: ProjectSummaryDto[];
  compact?: boolean;
}) {
  const router = useRouter();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Project</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="min-w-[140px]">Permits approved</TableHead>
          <TableHead>Est. opening</TableHead>
          {!compact && <TableHead>Planned opening</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {projects.map((p) => (
          <TableRow
            key={p.id}
            className="cursor-pointer"
            onClick={() => router.push(`/projects/${p.id}`)}
          >
            <TableCell>
              <Link
                href={`/projects/${p.id}`}
                className="font-medium hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {p.projectName}
              </Link>
              <p className="text-xs text-muted-foreground">
                {p.city.name}
                {!compact && <> · started {formatDate(p.projectStartDate)}</>}
              </p>
            </TableCell>
            <TableCell>
              <ProjectStatusBadge status={p.status} />
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <Progress
                  value={p.progress.percentComplete}
                  className="h-1.5 w-20"
                  aria-label={`${p.progress.percentComplete}% approved`}
                />
                <span className="text-xs tabular-nums text-muted-foreground">
                  {p.progress.approved}/{p.progress.total}
                </span>
              </div>
            </TableCell>
            <TableCell className="whitespace-nowrap text-sm">
              {p.estimatedOpeningDate ? (
                formatDate(p.estimatedOpeningDate)
              ) : (
                <span className="text-red-700">Blocked</span>
              )}
            </TableCell>
            {!compact && (
              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {formatDate(p.plannedOpeningDate)}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
