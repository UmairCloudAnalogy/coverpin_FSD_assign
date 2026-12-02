import { Module } from '@nestjs/common';
import { RulesEngineModule } from '../rules-engine/rules-engine.module';
import { RulesController } from './rules.controller';
import { RulesService } from './rules.service';

@Module({
  imports: [RulesEngineModule],
  controllers: [RulesController],
  providers: [RulesService],
  exports: [RulesService],
})
export class RulesModule {}
