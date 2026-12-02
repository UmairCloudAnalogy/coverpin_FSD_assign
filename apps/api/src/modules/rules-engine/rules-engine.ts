import type { StoreProfile } from '@coverpin/shared';
import { RuleConfigurationError } from '../../common/errors/domain.error';
import { assertValidCondition, evaluateCondition } from './condition-evaluator';
import { DependencyGraph } from './dependency-graph';

/** A rule as loaded from storage, flattened with its permit master data. */
export interface RuleDefinition {
  ruleId: string;
  ruleVersion: number;
  permitId: string;
  permitCode: string;
  permitName: string;
  category: string;
  issuingAuthority: string;
  /** null = shared rule */
  cityCode: string | null;
  conditions: unknown;
  leadTimeDays: number;
  prerequisites: string[];
}

export interface ApplicableRule extends RuleDefinition {
  scope: 'SHARED' | 'CITY';
}

export interface ExcludedRule {
  permitCode: string;
  permitName: string;
  ruleId: string;
  reason: 'CONDITIONS_NOT_MET' | 'OVERRIDDEN_BY_CITY_RULE';
}

export interface RulesEvaluation {
  city: string;
  /** Applicable rules ordered so that prerequisites come first. */
  applicable: ApplicableRule[];
  excluded: ExcludedRule[];
  processingOrder: string[];
  parallelLevels: string[][];
}

/**
 * Pure, storage-agnostic rules engine.
 *
 *  1. Select candidate rules: shared rules + rules for the profile's city.
 *  2. Precedence: a city-specific rule for a permit overrides the shared rule.
 *  3. Validate every candidate's condition tree (fail loudly - silently skipping
 *     a misconfigured rule could hide a mandatory permit).
 *  4. Evaluate conditions against the profile.
 *  5. Validate the dependency DAG of the resulting checklist (missing
 *     prerequisites, cycles) and order it topologically.
 *
 * Adding a city requires only data (a City row + rules); nothing here is
 * city-aware beyond comparing codes.
 */
export class RulesEngine {
  evaluate(profile: StoreProfile, rules: readonly RuleDefinition[]): RulesEvaluation {
    const city = profile.city.trim().toUpperCase();
    const excluded: ExcludedRule[] = [];

    const byPermit = new Map<string, { shared: RuleDefinition[]; city: RuleDefinition[] }>();
    for (const rule of rules) {
      const ruleCity = rule.cityCode?.toUpperCase() ?? null;
      if (ruleCity !== null && ruleCity !== city) continue;
      const bucket = byPermit.get(rule.permitCode) ?? { shared: [], city: [] };
      (ruleCity === null ? bucket.shared : bucket.city).push(rule);
      byPermit.set(rule.permitCode, bucket);
    }

    const selected: ApplicableRule[] = [];
    for (const [permitCode, bucket] of byPermit) {
      for (const [scope, list] of [
        ['shared', bucket.shared],
        ['city', bucket.city],
      ] as const) {
        if (list.length > 1) {
          throw new RuleConfigurationError(
            `Permit '${permitCode}' has ${list.length} active ${scope} rules for city '${city}'; expected at most one`,
            { permitCode, city, ruleIds: list.map((r) => r.ruleId) },
          );
        }
      }
      const cityRule = bucket.city[0];
      const sharedRule = bucket.shared[0];
      if (cityRule && sharedRule) {
        excluded.push({
          permitCode,
          permitName: sharedRule.permitName,
          ruleId: sharedRule.ruleId,
          reason: 'OVERRIDDEN_BY_CITY_RULE',
        });
      }
      const chosen = cityRule ?? sharedRule;
      assertValidCondition(chosen.conditions, `${permitCode} rule v${chosen.ruleVersion}`);
      if (!Number.isInteger(chosen.leadTimeDays) || chosen.leadTimeDays <= 0) {
        throw new RuleConfigurationError(
          `Permit '${permitCode}' rule v${chosen.ruleVersion} has invalid lead time ${chosen.leadTimeDays}`,
        );
      }
      if (evaluateCondition(chosen.conditions, { ...profile, city })) {
        selected.push({ ...chosen, scope: cityRule ? 'CITY' : 'SHARED' });
      } else {
        excluded.push({
          permitCode,
          permitName: chosen.permitName,
          ruleId: chosen.ruleId,
          reason: 'CONDITIONS_NOT_MET',
        });
      }
    }

    const graph = DependencyGraph.validated(
      selected.map((r) => ({ code: r.permitCode, prerequisites: r.prerequisites })),
    );
    const processingOrder = graph.topologicalOrder();
    const index = new Map(processingOrder.map((c, i) => [c, i]));
    selected.sort((a, b) => index.get(a.permitCode)! - index.get(b.permitCode)!);

    return {
      city,
      applicable: selected,
      excluded,
      processingOrder,
      parallelLevels: graph.parallelLevels(),
    };
  }
}
