import { hasPermission, ROLE_PERMISSIONS } from '@coverpin/shared';

describe('role permission matrix (shared with the API)', () => {
  it('gives admin everything and viewer nothing', () => {
    expect(ROLE_PERMISSIONS.ADMIN).toHaveLength(5);
    expect(ROLE_PERMISSIONS.VIEWER).toEqual([]);
  });

  it.each([
    ['OPERATIONS_MANAGER', 'project:create', true],
    ['OPERATIONS_MANAGER', 'project:delete', false],
    ['OPERATIONS_MANAGER', 'rule:publish', false],
    ['COMPLIANCE_OFFICER', 'rule:publish', true],
    ['COMPLIANCE_OFFICER', 'project:create', false],
    ['COMPLIANCE_OFFICER', 'permit:update-status', true],
    ['VIEWER', 'permit:update-status', false],
  ] as const)('%s / %s -> %s', (role, perm, expected) => {
    expect(hasPermission(role, perm)).toBe(expected);
  });

  it('denies when there is no user', () => {
    expect(hasPermission(null, 'project:create')).toBe(false);
  });
});
