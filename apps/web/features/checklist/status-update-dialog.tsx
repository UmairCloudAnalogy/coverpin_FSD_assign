'use client';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import {
  PERMIT_STATUS_LABELS,
  PERMIT_STATUS_TRANSITIONS,
  transitionRequiresRemarks,
  type PermitStatus,
  type ProjectPermitDto,
} from '@coverpin/shared';
import { usePermitHistory, useUpdatePermitStatus } from '@/hooks/use-projects';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PermitStatusBadge } from '@/components/status-badge';
import { ApiError } from '@/services/api-client';
import { formatDateTime, localToday } from '@/lib/format';
import { cn } from '@/lib/utils';

const ACTION_LABEL: Record<PermitStatus, (from: PermitStatus) => string> = {
  FILED: (from) =>
    from === 'REJECTED'
      ? 'Resubmit (filed)'
      : from === 'APPROVED'
        ? 'Revoke approval (re-filed)'
        : 'Mark as filed',
  APPROVED: () => 'Mark as approved',
  REJECTED: () => 'Mark as rejected',
  NOT_STARTED: () => 'Reset to not started',
};

export function buildStatusSchema(current: PermitStatus, today: string) {
  return z
    .object({
      status: z.enum(['NOT_STARTED', 'FILED', 'APPROVED', 'REJECTED']),
      effectiveDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date')
        .refine((d) => d <= today, 'Date cannot be in the future'),
      remarks: z.string().max(1000).optional(),
      notes: z.string().max(2000).optional(),
    })
    .refine((v) => PERMIT_STATUS_TRANSITIONS[current].includes(v.status), {
      path: ['status'],
      message: 'Choose a new status',
    })
    .refine((v) => !transitionRequiresRemarks(current, v.status) || !!v.remarks?.trim(), {
      path: ['remarks'],
      message: 'Remarks are required for this change',
    });
}

type FormValues = z.infer<ReturnType<typeof buildStatusSchema>>;

export function StatusUpdateDialog({
  projectId,
  permit,
  pendingPrerequisites,
  onOpenChange,
}: {
  projectId: string;
  permit: ProjectPermitDto | null;
  /** Prerequisite codes that are not yet approved (filing is disabled while non-empty). */
  pendingPrerequisites: string[];
  onOpenChange: (open: boolean) => void;
}) {
  const today = localToday();
  const current = permit?.status ?? 'NOT_STARTED';
  const allowed = PERMIT_STATUS_TRANSITIONS[current];
  const mutation = useUpdatePermitStatus(projectId);
  const history = usePermitHistory(projectId, permit?.id ?? null);

  const form = useForm<FormValues>({
    resolver: zodResolver(buildStatusSchema(current, today)),
    values: { status: allowed[0], effectiveDate: today, remarks: '', notes: permit?.notes ?? '' },
  });
  const selected = useWatch({ control: form.control, name: 'status' });
  const errors = form.formState.errors;

  useEffect(() => {
    if (!permit) mutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permit]);

  if (!permit) return null;
  const fileBlocked = (s: PermitStatus) => s === 'FILED' && pendingPrerequisites.length > 0;
  const remarksRequired = transitionRequiresRemarks(current, selected);

  const submit = form.handleSubmit((v) =>
    mutation.mutate(
      {
        projectPermitId: permit.id,
        input: {
          status: v.status,
          effectiveDate: v.effectiveDate,
          remarks: v.remarks?.trim() || undefined,
          notes: v.notes !== (permit.notes ?? '') ? v.notes : undefined,
        },
      },
      {
        onSuccess: (updated) => {
          toast.success(`${updated.name}: ${PERMIT_STATUS_LABELS[updated.status]}`);
          onOpenChange(false);
        },
      },
    ),
  );

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{permit.name}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            Current status <PermitStatusBadge status={current} />
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">New status</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {allowed.map((s) => {
                const disabled = fileBlocked(s);
                return (
                  <label
                    key={s}
                    className={cn(
                      'flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm transition-colors',
                      selected === s ? 'border-primary bg-accent/40' : 'hover:bg-muted/40',
                      disabled && 'cursor-not-allowed opacity-60',
                    )}
                  >
                    <input
                      type="radio"
                      value={s}
                      disabled={disabled}
                      className="mt-0.5 accent-[#00704A]"
                      {...form.register('status')}
                    />
                    <span>
                      <span className="block font-medium">{ACTION_LABEL[s](current)}</span>
                      {disabled && (
                        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <Lock className="h-3 w-3" /> Waiting on {pendingPrerequisites.join(', ')}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.status && <p className="text-xs text-destructive">{errors.status.message}</p>}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="effectiveDate">Effective date</Label>
              <Input
                id="effectiveDate"
                type="date"
                max={today}
                aria-invalid={!!errors.effectiveDate}
                {...form.register('effectiveDate')}
              />
              {errors.effectiveDate && (
                <p className="text-xs text-destructive">{errors.effectiveDate.message}</p>
              )}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="remarks">
              Remarks{' '}
              {remarksRequired ? (
                <span className="text-destructive">*</span>
              ) : (
                <span className="font-normal text-muted-foreground">(optional)</span>
              )}
            </Label>
            <Textarea
              id="remarks"
              placeholder={
                remarksRequired
                  ? 'Reason for this change (recorded in the audit trail)'
                  : 'Recorded in the audit trail'
              }
              aria-invalid={!!errors.remarks}
              {...form.register('remarks')}
            />
            {errors.remarks && <p className="text-xs text-destructive">{errors.remarks.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="notes">Working notes</Label>
            <Textarea
              id="notes"
              placeholder="Application number, contact person, documents pending…"
              {...form.register('notes')}
            />
          </div>

          {mutation.error && (
            <Alert variant="destructive">
              <AlertDescription>
                {mutation.error instanceof ApiError
                  ? mutation.error.messages.join(' ')
                  : mutation.error.message}
              </AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />} Save status
            </Button>
          </DialogFooter>
        </form>

        <div className="border-t pt-4">
          <p className="mb-2 text-sm font-medium">History</p>
          {history.isLoading ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : (
            <ol className="max-h-40 space-y-2 overflow-y-auto">
              {history.data?.map((h) => (
                <li key={h.id} className="text-xs">
                  <span className="font-medium">
                    {h.previousStatus ? `${PERMIT_STATUS_LABELS[h.previousStatus]} → ` : ''}
                    {PERMIT_STATUS_LABELS[h.newStatus]}
                  </span>
                  <span className="text-muted-foreground">
                    {' '}
                    · {formatDateTime(h.changedAt)}
                    {h.changedBy ? ` · ${h.changedBy.fullName}` : ' · system'}
                  </span>
                  {h.remarks && <p className="text-muted-foreground">{h.remarks}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
