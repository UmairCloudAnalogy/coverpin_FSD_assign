import { computeProgress, deriveProjectStatus } from './project.mapper';

const permits = (...statuses: string[]) => statuses.map((status) => ({ status }));

describe('project status derivation', () => {
  it('computes progress counts and percentage', () => {
    expect(computeProgress(permits('APPROVED', 'FILED', 'NOT_STARTED', 'APPROVED'))).toEqual({
      total: 4,
      notStarted: 1,
      filed: 1,
      approved: 2,
      rejected: 0,
      percentComplete: 50,
    });
  });

  it.each([
    [['NOT_STARTED', 'NOT_STARTED'], 'NOT_STARTED'],
    [['FILED', 'NOT_STARTED'], 'IN_PROGRESS'],
    [['APPROVED', 'NOT_STARTED'], 'IN_PROGRESS'],
    [['APPROVED', 'REJECTED'], 'BLOCKED'],
    [['APPROVED', 'APPROVED'], 'READY_TO_OPEN'],
    [[], 'READY_TO_OPEN'],
  ])('%j -> %s', (statuses, expected) => {
    expect(deriveProjectStatus(computeProgress(permits(...statuses)))).toBe(expected);
  });

  it('treats an empty checklist as 100% complete', () => {
    expect(computeProgress([]).percentComplete).toBe(100);
  });
});
