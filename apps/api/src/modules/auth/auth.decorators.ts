import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUserDto, Permission } from '@coverpin/shared';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const PERMISSIONS_KEY = 'auth:permissions';

/** Opt a route out of authentication (login, health). Everything else requires a valid token. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Requires the current user's role to grant ALL listed permissions (see ROLE_PERMISSIONS). */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export type AuthenticatedUser = AuthUserDto;

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser =>
    ctx.switchToHttp().getRequest().user,
);
