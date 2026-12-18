import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../application/ports/user-repository.port';

export const ROLES_KEY = 'paylink_roles';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
