import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ForbiddenError } from '../../../shared/errors';

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.headers['x-user-id'];
    const role = request.headers['x-user-role'];

    if (
      typeof userId !== 'string' ||
      userId.trim().length === 0 ||
      role !== 'ADMIN'
    ) {
      throw new ForbiddenError('Admin role required');
    }

    return true;
  }
}
