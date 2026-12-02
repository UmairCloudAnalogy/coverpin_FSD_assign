import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TrackingController } from './tracking.controller';
import { TrackingService } from './tracking.service';

@Module({
  imports: [SchedulerModule],
  controllers: [TrackingController],
  providers: [TrackingService],
})
export class TrackingModule {}
