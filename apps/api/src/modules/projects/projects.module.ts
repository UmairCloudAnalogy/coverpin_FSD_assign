import { Module } from '@nestjs/common';
import { RulesModule } from '../rules/rules.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  imports: [RulesModule, SchedulerModule],
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
