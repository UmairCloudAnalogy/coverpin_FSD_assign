import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { todayIn } from '../utils/calendar-date';

/**
 * Single source of "today" for business logic, resolved in the configured
 * business timezone. Injected (rather than calling `new Date()` inline) so
 * tests can pin the date and results are deterministic.
 */
@Injectable()
export class ClockService {
  constructor(private readonly config: ConfigService) {}

  get timeZone(): string {
    return this.config.get<string>('app.businessTimeZone') ?? 'Asia/Kolkata';
  }

  today(): string {
    return todayIn(this.timeZone);
  }
}
