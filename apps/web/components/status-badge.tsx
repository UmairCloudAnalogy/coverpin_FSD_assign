import { AlertOctagon, CheckCircle2, Circle, Clock, Flame, Hourglass, Lock } from 'lucide-react';
import {
  PERMIT_STATUS_LABELS,
  type PermitScheduleState,
  type PermitStatus,
  type ProjectStatus,
  type ScheduleOutcome,
} from '@coverpin/shared';
import { Badge, type BadgeProps } from '@/components/ui/badge';

type Variant = NonNullable<BadgeProps['variant']>;

const PERMIT_STATUS: Record<PermitStatus, { variant: Variant; icon: typeof Circle }> = {
  NOT_STARTED: { variant: 'neutral', icon: Circle },
  FILED: { variant: 'info', icon: Clock },
  APPROVED: { variant: 'success', icon: CheckCircle2 },
  REJECTED: { variant: 'danger', icon: AlertOctagon },
};

export function PermitStatusBadge({ status }: { status: PermitStatus }) {
  const { variant, icon: Icon } = PERMIT_STATUS[status];
  return (
    <Badge variant={variant}>
      <Icon className="h-3 w-3" aria-hidden />
      {PERMIT_STATUS_LABELS[status]}
    </Badge>
  );
}

const PROJECT_STATUS: Record<ProjectStatus, { variant: Variant; label: string }> = {
  NOT_STARTED: { variant: 'neutral', label: 'Not started' },
  IN_PROGRESS: { variant: 'info', label: 'In progress' },
  BLOCKED: { variant: 'danger', label: 'Blocked' },
  READY_TO_OPEN: { variant: 'success', label: 'Ready to open' },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const { variant, label } = PROJECT_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const SCHEDULE_STATE: Record<
  PermitScheduleState,
  { variant: Variant; label: string; icon: typeof Circle }
> = {
  COMPLETED: { variant: 'success', label: 'Completed', icon: CheckCircle2 },
  IN_PROGRESS: { variant: 'info', label: 'In progress', icon: Hourglass },
  SCHEDULED: { variant: 'neutral', label: 'Scheduled', icon: Clock },
  OVERDUE: { variant: 'warning', label: 'Overdue', icon: Flame },
  BLOCKED: { variant: 'danger', label: 'Blocked', icon: Lock },
};

export function ScheduleStateBadge({ state }: { state: PermitScheduleState }) {
  const { variant, label, icon: Icon } = SCHEDULE_STATE[state];
  return (
    <Badge variant={variant}>
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </Badge>
  );
}

const OUTCOME: Record<ScheduleOutcome, { variant: Variant; label: string }> = {
  SCHEDULED: { variant: 'info', label: 'Scheduled' },
  COMPLETE: { variant: 'success', label: 'All permits approved' },
  BLOCKED: { variant: 'danger', label: 'Blocked' },
};

export function ScheduleOutcomeBadge({ outcome }: { outcome: ScheduleOutcome }) {
  const { variant, label } = OUTCOME[outcome];
  return <Badge variant={variant}>{label}</Badge>;
}
