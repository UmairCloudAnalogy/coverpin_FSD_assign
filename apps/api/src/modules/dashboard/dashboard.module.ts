import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [SchedulerModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
