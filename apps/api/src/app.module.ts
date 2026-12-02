import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { appConfig, validateEnv } from './config/app.config';
import { PrismaModule } from './prisma/prisma.module';
import { ClockModule } from './common/clock/clock.module';
import { RequestLoggingMiddleware } from './common/logging.middleware';
import { CitiesModule } from './modules/cities/cities.module';
import { PermitsModule } from './modules/permits/permits.module';
import { RulesModule } from './modules/rules/rules.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [appConfig], validate: validateEnv }),
    PrismaModule,
    ClockModule,
    AuthModule,
    CitiesModule,
    PermitsModule,
    RulesModule,
    ProjectsModule,
    TrackingModule,
    SchedulerModule,
    DashboardModule,
  ],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
