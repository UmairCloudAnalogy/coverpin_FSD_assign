export const PERMIT_STATUSES = ['NOT_STARTED', 'FILED', 'APPROVED', 'REJECTED'] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  NOT_STARTED: 'Not Started',
  FILED: 'Filed',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

/**
 * Allowed permit status transitions (state machine).
 *
 *   NOT_STARTED -> FILED
 *   FILED       -> APPROVED | REJECTED | NOT_STARTED (withdrawn)
 *   REJECTED    -> FILED (resubmission) | NOT_STARTED (reset)
 *   APPROVED    -> FILED (approval revoked / re-filed; requires remarks)
 *
 * Shared between API (enforcement) and web (which actions to offer) so the
 * rule lives in exactly one place.
 */
export const PERMIT_STATUS_TRANSITIONS: Record<PermitStatus, readonly PermitStatus[]> = {
  NOT_STARTED: ['FILED'],
  FILED: ['APPROVED', 'REJECTED', 'NOT_STARTED'],
  REJECTED: ['FILED', 'NOT_STARTED'],
  APPROVED: ['FILED'],
};

/** Transitions that must carry an explanatory remark. */
export const TRANSITIONS_REQUIRING_REMARKS: ReadonlyArray<[PermitStatus, PermitStatus]> = [
  ['FILED', 'REJECTED'],
  ['APPROVED', 'FILED'],
];

export function isTransitionAllowed(from: PermitStatus, to: PermitStatus): boolean {
  return PERMIT_STATUS_TRANSITIONS[from].includes(to);
}

export function transitionRequiresRemarks(from: PermitStatus, to: PermitStatus): boolean {
  return TRANSITIONS_REQUIRING_REMARKS.some(([f, t]) => f === from && t === to);
}
