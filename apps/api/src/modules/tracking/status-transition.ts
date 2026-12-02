import {
  PERMIT_STATUS_TRANSITIONS,
  isTransitionAllowed,
  transitionRequiresRemarks,
  type PermitStatus,
} from '@coverpin/shared';
import {
  BusinessRuleViolationError,
  DomainValidationError,
} from '../../common/errors/domain.error';
import { isoToDay } from '../../common/utils/calendar-date';

export interface StatusChangeRequest {
  code: string;
  current: { status: PermitStatus; filedAt: string | null; approvedAt: string | null };
  target: PermitStatus;
  /** Date the change happened (defaults to today). */
  effectiveDate: string;
  today: string;
  remarks?: string | null;
  prerequisites: Array<{ code: string; status: PermitStatus; approvedAt: string | null }>;
}

export interface StatusChangeResult {
  status: PermitStatus;
  filedAt: string | null;
  approvedAt: string | null;
}

/**
 * Pure validation of a permit status change. Enforces:
 *  - the shared state machine (PERMIT_STATUS_TRANSITIONS);
 *  - remarks on rejection / approval revocation;
 *  - no future-dated changes;
 *  - a permit can only be filed once ALL prerequisites are approved, and not
 *    before the last prerequisite approval date;
 *  - approval / rejection cannot pre-date the filing.
 */
export function applyStatusChange(req: StatusChangeRequest): StatusChangeResult {
  const { current, target, effectiveDate, today } = req;

  if (current.status === target) {
    throw new BusinessRuleViolationError(
      'INVALID_STATUS_TRANSITION',
      `${req.code} is already ${target}`,
    );
  }
  if (!isTransitionAllowed(current.status, target)) {
    throw new BusinessRuleViolationError(
      'INVALID_STATUS_TRANSITION',
      `Cannot move ${req.code} from ${current.status} to ${target}. Allowed: ${PERMIT_STATUS_TRANSITIONS[current.status].join(', ') || 'none'}`,
      { from: current.status, to: target, allowed: PERMIT_STATUS_TRANSITIONS[current.status] },
    );
  }
  if (transitionRequiresRemarks(current.status, target) && !req.remarks?.trim()) {
    throw new DomainValidationError(
      `Remarks are required when moving ${req.code} from ${current.status} to ${target}`,
    );
  }
  if (isoToDay(effectiveDate) > isoToDay(today)) {
    throw new DomainValidationError(
      `effectiveDate ${effectiveDate} cannot be in the future (today is ${today})`,
    );
  }

  switch (target) {
    case 'FILED': {
      const pending = req.prerequisites.filter((p) => p.status !== 'APPROVED');
      if (pending.length) {
        throw new BusinessRuleViolationError(
          'PREREQUISITES_NOT_APPROVED',
          `${req.code} cannot be filed until its prerequisites are approved: ${pending.map((p) => `${p.code} (${p.status})`).join(', ')}`,
          { pending: pending.map((p) => ({ code: p.code, status: p.status })) },
        );
      }
      const lastApproval = req.prerequisites.reduce<string | null>(
        (max, p) => (p.approvedAt && (!max || p.approvedAt > max) ? p.approvedAt : max),
        null,
      );
      if (lastApproval && isoToDay(effectiveDate) < isoToDay(lastApproval)) {
        throw new DomainValidationError(
          `${req.code} cannot be filed on ${effectiveDate}, before its last prerequisite was approved (${lastApproval})`,
        );
      }
      return { status: 'FILED', filedAt: effectiveDate, approvedAt: null };
    }
    case 'APPROVED':
    case 'REJECTED': {
      if (current.filedAt && isoToDay(effectiveDate) < isoToDay(current.filedAt)) {
        throw new DomainValidationError(
          `${req.code} cannot be ${target.toLowerCase()} on ${effectiveDate}, before it was filed (${current.filedAt})`,
        );
      }
      return {
        status: target,
        filedAt: current.filedAt,
        approvedAt: target === 'APPROVED' ? effectiveDate : null,
      };
    }
    case 'NOT_STARTED':
      return { status: 'NOT_STARTED', filedAt: null, approvedAt: null };
  }
}
