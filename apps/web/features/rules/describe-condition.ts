import type { ConditionNode } from '@coverpin/shared';

const FIELD: Record<string, string> = {
  city: 'city',
  areaSqFt: 'area (sq ft)',
  seatingCapacity: 'seating',
  servesFood: 'serves food',
  servesAlcohol: 'serves alcohol',
  hasSignage: 'has signage',
};

const OP: Record<string, string> = {
  equals: '=',
  notEquals: '≠',
  greaterThan: '>',
  lessThan: '<',
  greaterThanOrEqual: '≥',
  lessThanOrEqual: '≤',
  in: 'in',
};

/** Human-readable rendering of a stored condition tree (display only - evaluation happens on the server). */
export function describeCondition(
  node: ConditionNode | Record<string, never> | null | undefined,
): string {
  if (!node || Object.keys(node).length === 0) return 'Always required';
  return describe(node as ConditionNode, true);
}

function describe(node: ConditionNode, top = false): string {
  if ('all' in node) return group(node.all, ' AND ', top);
  if ('any' in node) return group(node.any, ' OR ', top);
  if ('not' in node) return `NOT (${describe(node.not, true)})`;
  const field = FIELD[node.field] ?? node.field;
  if (typeof node.value === 'boolean' && node.operator === 'equals')
    return node.value ? field : `not ${field}`;
  const value = Array.isArray(node.value) ? `[${node.value.join(', ')}]` : String(node.value);
  return `${field} ${OP[node.operator] ?? node.operator} ${value}`;
}

function group(children: ConditionNode[], joiner: string, top: boolean): string {
  if (children.length === 0) return joiner.trim() === 'AND' ? 'Always required' : 'Never';
  const text = children.map((c) => describe(c)).join(joiner);
  return top || children.length === 1 ? text : `(${text})`;
}
