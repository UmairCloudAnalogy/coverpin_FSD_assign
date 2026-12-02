import type { PermitStatus } from '@coverpin/shared';
import { ScheduleCalculator, SchedulePermitInput } from './schedule-calculator';
import { DependencyCycleError } from '../../common/errors/domain.error';

const calc = new ScheduleCalculator();
const START = '2025-03-01';

function p(
  code: string,
  leadTimeDays: number,
  prerequisites: string[] = [],
  status: PermitStatus = 'NOT_STARTED',
  dates: { filedAt?: string; approvedAt?: string } = {},
): SchedulePermitInput {
  return {
    projectPermitId: `pp-${code}`,
    code,
    name: code,
    status,
    leadTimeDays,
    prerequisites,
    filedAt: dates.filedAt ?? null,
    approvedAt: dates.approvedAt ?? null,
  };
}

const run = (
  permits: SchedulePermitInput[],
  extra: { asOfDate?: string; plannedOpeningDate?: string } = {},
) =>
  calc.calculate({
    projectStartDate: START,
    asOfDate: extra.asOfDate ?? START,
    plannedOpeningDate: extra.plannedOpeningDate,
    permits,
  });
const byCode = (r: ReturnType<typeof run>, code: string) => r.permits.find((x) => x.code === code)!;

describe('ScheduleCalculator', () => {
  it('runs independent permits in parallel (max, not sum, of lead times)', () => {
    const r = run([p('A', 10), p('B', 20), p('C', 5)]);
    expect(r.outcome).toBe('SCHEDULED');
    expect(r.estimatedOpeningDate).toBe('2025-03-21');
    expect(r.totalDurationDays).toBe(20); // not 35
    expect(r.permits.map((x) => x.earliestStartDate)).toEqual([START, START, START]);
    expect(r.criticalPath).toEqual(['B']);
  });

  it('starts a dependent permit only after its prerequisite completes', () => {
    const r = run([p('B', 10, ['A']), p('A', 5)]);
    expect(byCode(r, 'A').estimatedCompletionDate).toBe('2025-03-06');
    expect(byCode(r, 'B').earliestStartDate).toBe('2025-03-06');
    expect(byCode(r, 'B').estimatedCompletionDate).toBe('2025-03-16');
    expect(r.criticalPath).toEqual(['A', 'B']);
    expect(r.unresolvedDependencies).toEqual([{ code: 'B', waitingOn: ['A'] }]);
  });

  it('waits for the LATEST of multiple prerequisites', () => {
    const r = run([p('A', 10), p('B', 25), p('C', 7, ['A', 'B'])]);
    expect(byCode(r, 'C').earliestStartDate).toBe('2025-03-26');
    expect(byCode(r, 'C').estimatedCompletionDate).toBe('2025-04-02');
    expect(r.criticalPath).toEqual(['B', 'C']);
    expect(byCode(r, 'A').slackDays).toBe(15);
  });

  it('lets the critical path, not the number of permits, determine the opening date', () => {
    const r = run([p('A', 30), p('C', 10, ['A']), p('B', 5), p('D', 5, ['B']), p('E', 5, ['D'])]);
    expect(r.estimatedOpeningDate).toBe('2025-04-10'); // 30 + 10
    expect(r.criticalPath).toEqual(['A', 'C']);
    expect(r.permits.filter((x) => x.isCritical).map((x) => x.code)).toEqual(['A', 'C']);
    expect(byCode(r, 'E').slackDays).toBe(25);
  });

  it('treats approved permits as complete and adds no processing time', () => {
    const r = run([
      p('A', 30, [], 'APPROVED', { filedAt: '2025-01-10', approvedAt: '2025-02-15' }),
      p('B', 10, ['A']),
    ]);
    expect(byCode(r, 'A')).toMatchObject({
      state: 'COMPLETED',
      remainingDays: 0,
      isCritical: false,
      slackDays: null,
    });
    expect(byCode(r, 'B').earliestStartDate).toBe(START);
    expect(r.estimatedOpeningDate).toBe('2025-03-11');
    expect(r.unresolvedDependencies).toEqual([]);
  });

  it('accounts for elapsed time on filed permits', () => {
    const r = run([p('A', 30, [], 'FILED', { filedAt: '2025-02-20' }), p('B', 10, ['A'])]);
    expect(byCode(r, 'A')).toMatchObject({
      state: 'IN_PROGRESS',
      earliestStartDate: '2025-02-20',
      estimatedCompletionDate: '2025-03-22',
      remainingDays: 21,
    });
    expect(byCode(r, 'B').estimatedCompletionDate).toBe('2025-04-01');
    expect(r.criticalPath).toEqual(['A', 'B']);
  });

  it('flags overdue filed permits and never estimates completion in the past', () => {
    const r = run([p('A', 30, [], 'FILED', { filedAt: '2025-01-01' })], { asOfDate: '2025-03-10' });
    expect(byCode(r, 'A')).toMatchObject({
      state: 'OVERDUE',
      estimatedCompletionDate: '2025-03-10',
      remainingDays: 0,
    });
    expect(r.warnings.join(' ')).toMatch(/A was expected by 2025-01-31/);
  });

  it('blocks rejected permits and all of their (transitive) dependents', () => {
    const r = run([
      p('A', 10, [], 'REJECTED', { filedAt: '2025-02-01' }),
      p('B', 10, ['A']),
      p('C', 5, ['B']),
      p('D', 20),
    ]);
    expect(r.outcome).toBe('BLOCKED');
    expect(r.estimatedOpeningDate).toBeNull();
    expect(r.totalDurationDays).toBeNull();
    expect(byCode(r, 'A')).toMatchObject({ state: 'BLOCKED', estimatedCompletionDate: null });
    expect(byCode(r, 'B')).toMatchObject({ state: 'BLOCKED', blockedBy: ['A'] });
    expect(byCode(r, 'C')).toMatchObject({ state: 'BLOCKED', blockedBy: ['A'] });
    expect(byCode(r, 'D')).toMatchObject({
      state: 'SCHEDULED',
      estimatedCompletionDate: '2025-03-21',
    });
    expect(r.blockedPermits.map((b) => b.code)).toEqual(['A', 'B', 'C']);
    expect(r.warnings.join(' ')).toMatch(/A was rejected; B, C cannot proceed/);
  });

  it('provides a clearly-labelled resubmission projection when blocked', () => {
    const r = run([p('A', 10, [], 'REJECTED', { filedAt: '2025-02-01' }), p('B', 10, ['A'])], {
      asOfDate: '2025-03-05',
    });
    expect(r.resubmissionProjection).toEqual({
      estimatedOpeningDate: '2025-03-25',
      criticalPath: ['A', 'B'],
      assumption: expect.stringContaining('resubmitted on 2025-03-05'),
    });
  });

  it('handles an empty checklist', () => {
    const r = run([]);
    expect(r).toMatchObject({
      outcome: 'COMPLETE',
      estimatedOpeningDate: START,
      totalDurationDays: 0,
      criticalPath: [],
      permits: [],
      blockedPermits: [],
    });
  });

  it('reports COMPLETE when every permit is approved', () => {
    const r = run(
      [
        p('A', 10, [], 'APPROVED', { filedAt: '2025-03-01', approvedAt: '2025-03-08' }),
        p('B', 10, ['A'], 'APPROVED', { filedAt: '2025-03-08', approvedAt: '2025-03-15' }),
      ],
      { asOfDate: '2025-03-20' },
    );
    expect(r.outcome).toBe('COMPLETE');
    expect(r.estimatedOpeningDate).toBe('2025-03-15');
  });

  it('never schedules not-started work before today when the project start is in the past', () => {
    const r = run([p('A', 10)], { asOfDate: '2025-04-01' });
    expect(byCode(r, 'A').earliestStartDate).toBe('2025-04-01');
    expect(r.estimatedOpeningDate).toBe('2025-04-11');
    expect(r.warnings[0]).toMatch(/in the past/);
  });

  it('warns when the estimate is later than the planned opening date', () => {
    const r = run([p('A', 45)], { plannedOpeningDate: '2025-04-01' });
    expect(r.warnings.join(' ')).toMatch(/14 day\(s\) later than the planned opening 2025-04-01/);
  });

  it('crosses month and year boundaries without off-by-one errors', () => {
    const r = calc.calculate({
      projectStartDate: '2024-12-20',
      asOfDate: '2024-12-20',
      permits: [p('A', 12), p('B', 60, ['A'])],
    });
    expect(byCode(r, 'A').estimatedCompletionDate).toBe('2025-01-01');
    expect(r.estimatedOpeningDate).toBe('2025-03-02');
  });

  it('rejects cyclic dependencies instead of producing a date', () => {
    expect(() => run([p('A', 1, ['B']), p('B', 1, ['A'])])).toThrow(DependencyCycleError);
  });

  it('always returns the scheduling assumptions', () => {
    expect(run([p('A', 1)]).assumptions.length).toBeGreaterThan(5);
  });
});
