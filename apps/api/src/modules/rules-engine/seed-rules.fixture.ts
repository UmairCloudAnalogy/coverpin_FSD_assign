import type { StoreProfile } from '@coverpin/shared';
import { SEED_PERMITS, SEED_RULES } from '../../../prisma/seed-data';
import type { RuleDefinition } from './rules-engine';

/** Active seed rules mapped to engine input, exactly as RulesService would load them. */
export function seedRuleDefinitions(): RuleDefinition[] {
  return SEED_RULES.filter((r) => r.isActive).map((r, i) => {
    const permit = SEED_PERMITS.find((p) => p.code === r.permitCode)!;
    return {
      ruleId: `rule-${i}`,
      ruleVersion: r.ruleVersion,
      permitId: `permit-${permit.code}`,
      permitCode: permit.code,
      permitName: permit.name,
      category: permit.category,
      issuingAuthority: r.issuingAuthority ?? permit.issuingAuthority,
      cityCode: r.cityCode,
      conditions: r.conditions,
      leadTimeDays: r.leadTimeDays,
      prerequisites: r.prerequisites,
    };
  });
}

export const baseProfile = (overrides: Partial<StoreProfile> = {}): StoreProfile => ({
  city: 'DELHI',
  areaSqFt: 1200,
  seatingCapacity: 10,
  servesFood: false,
  servesAlcohol: false,
  hasSignage: false,
  ...overrides,
});
