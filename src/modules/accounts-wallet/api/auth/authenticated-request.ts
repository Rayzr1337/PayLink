import type { Request } from 'express';
import type { UserRecord } from '../../application/ports/user-repository.port';

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}
