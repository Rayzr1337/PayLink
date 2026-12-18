import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    throw new Error('Not implemented');
  }
}
