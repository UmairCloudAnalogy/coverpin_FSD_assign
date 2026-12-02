/**
 * Store profile evaluated by the rules engine. City is expressed by its code
 * (e.g. "DELHI") so rule conditions may also reference it.
 */
export interface StoreProfile {
  city: string;
  areaSqFt: number;
  seatingCapacity: number;
  servesFood: boolean;
  servesAlcohol: boolean;
  hasSignage: boolean;
}

export const RULE_OPERATORS = [
  'equals',
  'notEquals',
  'greaterThan',
  'lessThan',
  'greaterThanOrEqual',
  'lessThanOrEqual',
  'in',
] as const;
export type RuleOperator = (typeof RULE_OPERATORS)[number];

export type ConditionValue = string | number | boolean | null | Array<string | number | boolean>;

export interface FieldCondition {
  field: string;
  operator: RuleOperator;
  value: ConditionValue;
}

export interface AllCondition {
  all: ConditionNode[];
}

export interface AnyCondition {
  any: ConditionNode[];
}

export interface NotCondition {
  not: ConditionNode;
}

/** Condition tree stored as JSONB on PermitRule.conditions. `{}` / null = always applies. */
export type ConditionNode = FieldCondition | AllCondition | AnyCondition | NotCondition;
