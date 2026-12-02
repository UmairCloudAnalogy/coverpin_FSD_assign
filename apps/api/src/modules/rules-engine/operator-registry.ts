import type { ConditionValue, RuleOperator } from '@coverpin/shared';
import type { FieldType } from './field-registry';

type Scalar = string | number | boolean;

export interface OperatorDefinition {
  /** Field types the operator can be applied to. */
  appliesTo: readonly FieldType[];
  /** Validates the rule's configured value for a field of `fieldType`. Returns an error or null. */
  validateValue(value: ConditionValue, fieldType: FieldType): string | null;
  /** Pure comparison. `actual` is never null/undefined (handled by the evaluator). */
  evaluate(actual: Scalar, expected: ConditionValue): boolean;
}

const scalarOfType = (value: ConditionValue, type: FieldType): string | null =>
  typeof value === type && !(typeof value === 'number' && !Number.isFinite(value))
    ? null
    : `expected a ${type} value but got ${JSON.stringify(value)}`;

const numeric = (cmp: (a: number, b: number) => boolean): OperatorDefinition => ({
  appliesTo: ['number'],
  validateValue: (value) => scalarOfType(value, 'number'),
  evaluate: (actual, expected) =>
    typeof actual === 'number' && typeof expected === 'number' && cmp(actual, expected),
});

/**
 * Operator registry. Adding an operator (e.g. `between`, `contains`) means adding
 * one entry here plus the name to RULE_OPERATORS in @coverpin/shared.
 */
export const OPERATORS: Readonly<Record<RuleOperator, OperatorDefinition>> = {
  equals: {
    appliesTo: ['string', 'number', 'boolean'],
    validateValue: scalarOfType,
    evaluate: (actual, expected) => actual === expected,
  },
  notEquals: {
    appliesTo: ['string', 'number', 'boolean'],
    validateValue: scalarOfType,
    evaluate: (actual, expected) => actual !== expected,
  },
  greaterThan: numeric((a, b) => a > b),
  lessThan: numeric((a, b) => a < b),
  greaterThanOrEqual: numeric((a, b) => a >= b),
  lessThanOrEqual: numeric((a, b) => a <= b),
  in: {
    appliesTo: ['string', 'number'],
    validateValue: (value, fieldType) => {
      if (!Array.isArray(value) || value.length === 0) return 'expected a non-empty array';
      const bad = value.find((v) => scalarOfType(v, fieldType) !== null);
      return bad === undefined ? null : `array items must be ${fieldType} values`;
    },
    evaluate: (actual, expected) =>
      Array.isArray(expected) && (expected as Scalar[]).includes(actual),
  },
};

export function getOperator(name: string): OperatorDefinition | undefined {
  return Object.prototype.hasOwnProperty.call(OPERATORS, name)
    ? OPERATORS[name as RuleOperator]
    : undefined;
}
