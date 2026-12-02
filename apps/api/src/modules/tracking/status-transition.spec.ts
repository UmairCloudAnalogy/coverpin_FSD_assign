import { applyStatusChange, StatusChangeRequest } from './status-transition';
import {
  BusinessRuleViolationError,
  DomainValidationError,
} from '../../common/errors/domain.error';

const base = (over: Partial<StatusChangeRequest> = {}): StatusChangeRequest => ({
  code: 'FIRE_NOC',
  current: { status: 'NOT_STARTED', filedAt: null, approvedAt: null },
  target: 'FILED',
  effectiveDate: '2025-03-10',
  today: '2025-03-10',
  prerequisites: [],
  ...over,
});

describe('applyStatusChange', () => {
  it('files a permit whose prerequisites are approved', () => {
    expect(
      applyStatusChange(
        base({
          prerequisites: [{ code: 'BUILDING', status: 'APPROVED', approvedAt: '2025-03-01' }],
        }),
      ),
    ).toEqual({ status: 'FILED', filedAt: '2025-03-10', approvedAt: null });
  });

  it('refuses to file while prerequisites are pending', () => {
    expect(() =>
      applyStatusChange(
        base({ prerequisites: [{ code: 'BUILDING', status: 'FILED', approvedAt: null }] }),
      ),
    ).toThrow(/cannot be filed until its prerequisites are approved: BUILDING \(FILED\)/);
  });

  it('refuses to back-date filing before the last prerequisite approval', () => {
    expect(() =>
      applyStatusChange(
        base({
          effectiveDate: '2025-02-01',
          prerequisites: [{ code: 'B', status: 'APPROVED', approvedAt: '2025-03-01' }],
        }),
      ),
    ).toThrow(DomainValidationError);
  });

  it('approves a filed permit and keeps the filing date', () => {
    expect(
      applyStatusChange(
        base({
          current: { status: 'FILED', filedAt: '2025-03-01', approvedAt: null },
          target: 'APPROVED',
        }),
      ),
    ).toEqual({ status: 'APPROVED', filedAt: '2025-03-01', approvedAt: '2025-03-10' });
  });

  it.each([
    ['NOT_STARTED', 'APPROVED'],
    ['NOT_STARTED', 'REJECTED'],
    ['APPROVED', 'REJECTED'],
    ['APPROVED', 'NOT_STARTED'],
    ['REJECTED', 'APPROVED'],
  ] as const)('rejects invalid transition %s -> %s', (from, to) => {
    expect(() =>
      applyStatusChange(
        base({
          current: { status: from, filedAt: '2025-03-01', approvedAt: null },
          target: to,
          remarks: 'x',
        }),
      ),
    ).toThrow(BusinessRuleViolationError);
  });

  it('rejects a no-op transition', () => {
    expect(() => applyStatusChange(base({ target: 'NOT_STARTED' }))).toThrow(/already NOT_STARTED/);
  });

  it('requires remarks for rejection', () => {
    const req = base({
      current: { status: 'FILED', filedAt: '2025-03-01', approvedAt: null },
      target: 'REJECTED',
    });
    expect(() => applyStatusChange(req)).toThrow(/Remarks are required/);
    expect(applyStatusChange({ ...req, remarks: 'Incomplete drawings' }).status).toBe('REJECTED');
  });

  it('rejects future-dated changes and approvals before filing', () => {
    expect(() => applyStatusChange(base({ effectiveDate: '2025-03-11' }))).toThrow(/future/);
    expect(() =>
      applyStatusChange(
        base({
          current: { status: 'FILED', filedAt: '2025-03-05', approvedAt: null },
          target: 'APPROVED',
          effectiveDate: '2025-03-04',
        }),
      ),
    ).toThrow(/before it was filed/);
  });

  it('resubmits a rejected permit with a new filing date', () => {
    expect(
      applyStatusChange(
        base({
          current: { status: 'REJECTED', filedAt: '2025-01-01', approvedAt: null },
          target: 'FILED',
        }),
      ),
    ).toEqual({ status: 'FILED', filedAt: '2025-03-10', approvedAt: null });
  });

  it('resets dates when moving back to NOT_STARTED', () => {
    expect(
      applyStatusChange(
        base({
          current: { status: 'REJECTED', filedAt: '2025-01-01', approvedAt: null },
          target: 'NOT_STARTED',
        }),
      ),
    ).toEqual({ status: 'NOT_STARTED', filedAt: null, approvedAt: null });
  });
});
