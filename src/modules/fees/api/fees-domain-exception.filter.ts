import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { DomainError } from '../../../shared/errors';

@Catch(DomainError)
export class FeesDomainExceptionFilter implements ExceptionFilter {
  catch(_exception: DomainError, _host: ArgumentsHost): void {
    throw new Error('Not implemented');
  }
}
