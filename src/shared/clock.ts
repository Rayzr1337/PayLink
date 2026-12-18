import { Injectable } from '@nestjs/common';

export interface ClockPort {
  now(): Date;
}

@Injectable()
export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }
}
