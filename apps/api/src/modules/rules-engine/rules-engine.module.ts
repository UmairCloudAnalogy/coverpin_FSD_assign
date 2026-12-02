import { Module } from '@nestjs/common';
import { RulesEngine } from './rules-engine';

/** Exposes the pure RulesEngine through Nest DI. */
@Module({
  providers: [{ provide: RulesEngine, useValue: new RulesEngine() }],
  exports: [RulesEngine],
})
export class RulesEngineModule {}
