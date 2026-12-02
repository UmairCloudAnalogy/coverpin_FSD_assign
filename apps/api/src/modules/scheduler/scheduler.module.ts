import { Module } from '@nestjs/common';
import { ScheduleCalculator } from './schedule-calculator';
import { ProjectScheduleService } from './project-schedule.service';
import { SchedulerController } from './scheduler.controller';

@Module({
  controllers: [SchedulerController],
  providers: [
    { provide: ScheduleCalculator, useValue: new ScheduleCalculator() },
    ProjectScheduleService,
  ],
  exports: [ScheduleCalculator, ProjectScheduleService],
})
export class SchedulerModule {}
