import type { ConditionNode, ConditionValue, FieldCondition, StoreProfile } from '@coverpin/shared';
import { InvalidConditionError } from '../../common/errors/domain.error';
import { getFieldDefinition } from './field-registry';
import { getOperator } from './operator-registry';

const MAX_DEPTH = 10;

export interface ConditionIssue {
  path: string;
  message: string;
}

type Json = unknown;

const isPlainObject = (v: Json): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** `null`, `undefined` and `{}` mean "no conditions" - the rule always applies. */
export function isEmptyCondition(node: Json): boolean {
  return (
    node === null || node === undefined || (isPlainObject(node) && Object.keys(node).length === 0)
  );
}

/**
 * Structural + semantic validation of a stored condition tree. Returns every
 * problem found (not just the first) so configuration errors are easy to fix.
 */
export function validateCondition(node: Json): ConditionIssue[] {
  if (isEmptyCondition(node)) return [];
  const issues: ConditionIssue[] = [];
  visit(node, '$', 0, issues);
  return issues;
}

function visit(node: Json, path: string, depth: number, issues: ConditionIssue[]): void {
  if (depth > MAX_DEPTH) {
    issues.push({ path, message: `nesting exceeds maximum depth of ${MAX_DEPTH}` });
    return;
  }
  if (!isPlainObject(node)) {
    issues.push({ path, message: 'condition must be an object' });
    return;
  }
  const keys = Object.keys(node);

  if ('all' in node || 'any' in node) {
    const key = 'all' in node ? 'all' : 'any';
    if (keys.length !== 1) {
      issues.push({
        path,
        message: `'${key}' node must not contain other keys (found ${keys.join(', ')})`,
      });
      return;
    }
    const children = node[key];
    if (!Array.isArray(children)) {
      issues.push({ path: `${path}.${key}`, message: 'must be an array of conditions' });
      return;
    }
    children.forEach((c, i) => visit(c, `${path}.${key}[${i}]`, depth + 1, issues));
    return;
  }

  if ('not' in node) {
    if (keys.length !== 1) {
      issues.push({ path, message: `'not' node must not contain other keys` });
      return;
    }
    visit(node.not, `${path}.not`, depth + 1, issues);
    return;
  }

  // Leaf: { field, operator, value }
  const allowed = ['field', 'operator', 'value'];
  const unknownKeys = keys.filter((k) => !allowed.includes(k));
  if (unknownKeys.length) {
    issues.push({ path, message: `unknown keys: ${unknownKeys.join(', ')}` });
    return;
  }
  const { field, operator } = node;
  if (typeof field !== 'string') {
    issues.push({ path, message: "leaf condition requires a string 'field'" });
    return;
  }
  const fieldDef = getFieldDefinition(field);
  if (!fieldDef) {
    issues.push({ path, message: `unsupported field '${field}'` });
    return;
  }
  if (typeof operator !== 'string') {
    issues.push({ path, message: "leaf condition requires a string 'operator'" });
    return;
  }
  const op = getOperator(operator);
  if (!op) {
    issues.push({ path, message: `unsupported operator '${operator}'` });
    return;
  }
  if (!op.appliesTo.includes(fieldDef.type)) {
    issues.push({
      path,
      message: `operator '${operator}' cannot be applied to ${fieldDef.type} field '${field}'`,
    });
    return;
  }
  if (!('value' in node)) {
    issues.push({ path, message: "leaf condition requires a 'value'" });
    return;
  }
  const valueError = op.validateValue(node.value as ConditionValue, fieldDef.type);
  if (valueError) issues.push({ path: `${path}.value`, message: valueError });
}

export function assertValidCondition(
  node: Json,
  context?: string,
): asserts node is ConditionNode | Record<string, never> | null {
  const issues = validateCondition(node);
  if (issues.length) {
    throw new InvalidConditionError(
      `Invalid rule condition${context ? ` (${context})` : ''}: ${issues
        .map((i) => `${i.path}: ${i.message}`)
        .join('; ')}`,
      { context, issues },
    );
  }
}

/**
 * Evaluates a (validated) condition tree against a store profile.
 *
 * Missing / null profile values: a leaf whose field is absent evaluates to
 * `false` (we never assume a store qualifies for - or is exempt from - a permit
 * based on unknown data). The API layer additionally rejects incomplete
 * profiles before they reach the engine.
 *
 * Semantics: `all: []` is true, `any: []` is false (standard identities).
 */
export function evaluateCondition(node: Json, profile: Partial<StoreProfile>): boolean {
  if (isEmptyCondition(node)) return true;
  assertValidCondition(node);
  return evaluateNode(node as ConditionNode, profile);
}

function evaluateNode(node: ConditionNode, profile: Partial<StoreProfile>): boolean {
  if ('all' in node) return node.all.every((c) => evaluateNode(c, profile));
  if ('any' in node) return node.any.some((c) => evaluateNode(c, profile));
  if ('not' in node) return !evaluateNode(node.not, profile);
  return evaluateLeaf(node, profile);
}

function evaluateLeaf(leaf: FieldCondition, profile: Partial<StoreProfile>): boolean {
  const fieldDef = getFieldDefinition(leaf.field)!;
  const op = getOperator(leaf.operator)!;
  const raw = (profile as Record<string, unknown>)[leaf.field];
  if (raw === null || raw === undefined) return false;
  if (typeof raw !== fieldDef.type) return false;

  const normalize = fieldDef.normalize ?? ((v: unknown) => v);
  const actual = normalize(raw) as string | number | boolean;
  const expected = Array.isArray(leaf.value)
    ? leaf.value.map((v) => normalize(v) as string | number | boolean)
    : (normalize(leaf.value) as ConditionValue);
  return op.evaluate(actual, expected);
}
