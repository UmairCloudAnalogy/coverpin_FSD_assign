export const USER_ROLES = ['ADMIN', 'COMPLIANCE_OFFICER', 'OPERATIONS_MANAGER', 'VIEWER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  COMPLIANCE_OFFICER: 'Compliance Officer',
  OPERATIONS_MANAGER: 'Operations Manager',
  VIEWER: 'Viewer',
};

export const PERMISSIONS = [
  'project:create',
  'project:update',
  'project:delete',
  'permit:update-status',
  'rule:publish',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Role -> permission matrix. Single source of truth: the API enforces it with
 * a guard, the web app uses it to show/hide actions. Every authenticated user
 * can read (dashboard, projects, schedules, rules, evaluation).
 */
export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  COMPLIANCE_OFFICER: ['permit:update-status', 'rule:publish'],
  OPERATIONS_MANAGER: ['project:create', 'project:update', 'permit:update-status'],
  VIEWER: [],
};

export function hasPermission(role: UserRole | null | undefined, permission: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role].includes(permission);
}

export interface AuthUserDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

export interface LoginResponseDto {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: AuthUserDto;
}
