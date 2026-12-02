'use client';
import type { ScheduleResultDto } from '@coverpin/shared';
import { daysBetween, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const BAR_TONE: Record<string, string> = {
  COMPLETED: 'bg-emerald-500',
  IN_PROGRESS: 'bg-sky-500',
  SCHEDULED: 'bg-slate-400',
  OVERDUE: 'bg-amber-500',
};

/** Gantt-style view of per-permit start/finish dates as calculated by the scheduler. */
export function ScheduleTimeline({ schedule }: { schedule: ScheduleResultDto }) {
  const dated = schedule.permits.filter((p) => p.earliestStartDate && p.estimatedCompletionDate);
  if (schedule.permits.length === 0)
    return <p className="text-sm text-muted-foreground">No permits to schedule.</p>;

  const dates = [
    schedule.projectStartDate,
    schedule.asOfDate,
    ...dated.flatMap((p) => [p.earliestStartDate!, p.estimatedCompletionDate!]),
  ].sort();
  const min = dates[0];
  const max = dates[dates.length - 1];
  const span = Math.max(1, daysBetween(min, max));
  const pct = (iso: string) => (daysBetween(min, iso) / span) * 100;
  const todayPct = pct(schedule.asOfDate);
  const nameOf = (code: string) => schedule.permits.find((p) => p.code === code)?.name ?? code;

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[640px]">
        <div className="mb-2 flex justify-between pl-[30%] text-[11px] text-muted-foreground">
          <span>{formatDate(min)}</span>
          <span>{formatDate(max)}</span>
        </div>
        <ul className="space-y-1.5">
          {schedule.permits.map((p) => {
            const hasDates = p.earliestStartDate && p.estimatedCompletionDate;
            const left = hasDates ? pct(p.earliestStartDate!) : 0;
            const width = hasDates ? Math.max(1, pct(p.estimatedCompletionDate!) - left) : 0;
            return (
              <li key={p.code} className="flex items-center gap-3">
                <div className="w-[30%] min-w-0 shrink-0">
                  <p
                    className={cn('truncate text-xs', p.isCritical && 'font-semibold text-primary')}
                  >
                    {p.name}
                  </p>
                </div>
                <div className="relative h-6 flex-1 rounded bg-muted/60">
                  <div
                    className="absolute inset-y-0 w-px bg-red-500/70"
                    style={{ left: `${todayPct}%` }}
                    aria-hidden
                  />
                  {hasDates ? (
                    <div
                      className={cn(
                        'absolute inset-y-1 rounded-sm',
                        BAR_TONE[p.state] ?? 'bg-slate-400',
                        p.isCritical && 'ring-2 ring-primary ring-offset-1',
                      )}
                      style={{ left: `${left}%`, width: `${width}%` }}
                      title={`${p.name}: ${formatDate(p.earliestStartDate)} → ${formatDate(p.estimatedCompletionDate)} (${p.state.toLowerCase().replace('_', ' ')})`}
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center rounded bg-[repeating-linear-gradient(45deg,#fee2e2,#fee2e2_6px,#fecaca_6px,#fecaca_12px)] px-2 text-[11px] font-medium text-red-800">
                      <span className="truncate">
                        Blocked
                        {p.blockedBy.length
                          ? ` by ${p.blockedBy.map(nameOf).join(', ')}`
                          : ' (rejected)'}
                      </span>
                    </div>
                  )}
                </div>
                <span className="w-24 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                  {formatDate(p.estimatedCompletionDate, '—')}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
          {[
            ['bg-emerald-500', 'Approved'],
            ['bg-sky-500', 'Filed / in progress'],
            ['bg-amber-500', 'Overdue'],
            ['bg-slate-400', 'Scheduled'],
          ].map(([c, l]) => (
            <span key={l} className="flex items-center gap-1">
              <span className={cn('h-2 w-3 rounded-sm', c)} /> {l}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm ring-2 ring-primary" /> Critical path
          </span>
          <span className="flex items-center gap-1">
            <span className="h-3 w-px bg-red-500" /> Today
          </span>
        </div>
      </div>
    </div>
  );
}
