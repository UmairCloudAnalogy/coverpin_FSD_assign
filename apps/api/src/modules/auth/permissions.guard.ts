import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, USER_ROLE_LABELS, type Permission } from '@coverpin/shared';
import { PERMISSIONS_KEY, type AuthenticatedUser } from './auth.decorators';

/** Global guard enforcing @RequirePermissions using the shared ROLE_PERMISSIONS matrix. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!required?.length) return true;
    const user: AuthenticatedUser | undefined = ctx.switchToHttp().getRequest().user;
    const missing = required.filter((p) => !hasPermission(user?.role, p));
    if (missing.length) {
      throw new ForbiddenException(
        `Your role (${user ? USER_ROLE_LABELS[user.role] : 'anonymous'}) is not allowed to perform this action (${missing.join(', ')})`,
      );
    }
    return true;
  }
}
