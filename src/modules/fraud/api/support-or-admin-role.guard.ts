import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ForbiddenError } from '../../../shared/errors';

const ALLOWED_ROLES: ReadonlySet<string> = new Set(['SUPPORT', 'ADMIN']);

@Injectable()
export class SupportOrAdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.headers['x-user-id'];
    const role = request.headers['x-user-role'];

    if (
      typeof userId !== 'string' ||
      userId.trim().length === 0 ||
      typeof role !== 'string' ||
      !ALLOWED_ROLES.has(role)
    ) {
      throw new ForbiddenError('SUPPORT or ADMIN role required');
    }

    return true;
  }
}
