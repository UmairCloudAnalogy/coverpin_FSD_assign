import { evaluateCondition, validateCondition } from './condition-evaluator';
import { InvalidConditionError } from '../../common/errors/domain.error';
import { baseProfile } from './seed-rules.fixture';

const leaf = (field: string, operator: string, value: unknown) => ({ field, operator, value });

describe('condition evaluator', () => {
  const profile = baseProfile({
    areaSqFt: 2500,
    seatingCapacity: 40,
    servesFood: true,
    hasSignage: true,
  });

  it.each([
    ['equals', 'servesFood', true, true],
    ['equals', 'servesAlcohol', true, false],
    ['notEquals', 'servesAlcohol', true, true],
    ['greaterThan', 'areaSqFt', 1000, true],
    ['greaterThan', 'areaSqFt', 2500, false],
    ['greaterThanOrEqual', 'areaSqFt', 2500, true],
    ['lessThan', 'seatingCapacity', 40, false],
    ['lessThanOrEqual', 'seatingCapacity', 40, true],
    ['in', 'city', ['MUMBAI', 'DELHI'], true],
    ['in', 'city', ['MUMBAI'], false],
    ['in', 'seatingCapacity', [10, 40], true],
  ])('%s on %s (%p) -> %p', (operator, field, value, expected) => {
    expect(evaluateCondition(leaf(field, operator, value), profile)).toBe(expected);
  });

  it('example from the specification: food AND area > 1000', () => {
    const rule = {
      all: [leaf('servesFood', 'equals', true), leaf('areaSqFt', 'greaterThan', 1000)],
    };
    expect(evaluateCondition(rule, profile)).toBe(true);
    expect(evaluateCondition(rule, { ...profile, areaSqFt: 800 })).toBe(false);
  });

  it('supports nested any / all / not', () => {
    const rule = {
      any: [
        {
          all: [
            leaf('servesFood', 'equals', true),
            leaf('seatingCapacity', 'greaterThanOrEqual', 50),
          ],
        },
        { not: leaf('areaSqFt', 'lessThan', 2000) },
      ],
    };
    expect(evaluateCondition(rule, profile)).toBe(true); // area 2500 -> not(<2000) is true
    expect(evaluateCondition(rule, { ...profile, areaSqFt: 1500 })).toBe(false);
    expect(evaluateCondition(rule, { ...profile, areaSqFt: 1500, seatingCapacity: 60 })).toBe(true);
  });

  it('treats empty / null conditions as "always applies" and uses identity semantics for empty groups', () => {
    expect(evaluateCondition({}, profile)).toBe(true);
    expect(evaluateCondition(null, profile)).toBe(true);
    expect(evaluateCondition({ all: [] }, profile)).toBe(true);
    expect(evaluateCondition({ any: [] }, profile)).toBe(false);
  });

  it('compares city codes case-insensitively', () => {
    expect(evaluateCondition(leaf('city', 'equals', 'delhi'), { ...profile, city: 'Delhi' })).toBe(
      true,
    );
  });

  it('handles missing and null profile values safely (never matches, never throws)', () => {
    const rule = leaf('seatingCapacity', 'greaterThan', 10);
    expect(evaluateCondition(rule, { city: 'DELHI' })).toBe(false);
    expect(
      evaluateCondition(rule, { ...profile, seatingCapacity: null as unknown as number }),
    ).toBe(false);
    expect(evaluateCondition(leaf('servesFood', 'notEquals', true), {})).toBe(false);
  });

  it('does not coerce mistyped profile values', () => {
    expect(
      evaluateCondition(leaf('areaSqFt', 'greaterThan', 1000), {
        ...profile,
        areaSqFt: '5000' as unknown as number,
      }),
    ).toBe(false);
  });

  describe('validation', () => {
    it('rejects unsupported operators', () => {
      const issues = validateCondition(leaf('areaSqFt', 'between', [1, 2]));
      expect(issues).toEqual([{ path: '$', message: "unsupported operator 'between'" }]);
      expect(() => evaluateCondition(leaf('areaSqFt', 'regex', '.*'), profile)).toThrow(
        InvalidConditionError,
      );
    });

    it('rejects unsupported fields (no arbitrary property access)', () => {
      expect(validateCondition(leaf('constructor', 'equals', 1))[0].message).toMatch(
        /unsupported field/,
      );
      expect(validateCondition(leaf('__proto__', 'equals', 1))[0].message).toMatch(
        /unsupported field/,
      );
    });

    it('rejects operator / field type mismatches and bad values', () => {
      expect(validateCondition(leaf('servesFood', 'greaterThan', 1))[0].message).toMatch(
        /cannot be applied/,
      );
      expect(validateCondition(leaf('areaSqFt', 'greaterThan', '1000'))[0].message).toMatch(
        /expected a number/,
      );
      expect(validateCondition(leaf('city', 'in', []))[0].message).toMatch(/non-empty array/);
      expect(validateCondition(leaf('city', 'in', ['DELHI', 3]))[0].message).toMatch(
        /string values/,
      );
    });

    it('rejects malformed nodes and reports every issue with its path', () => {
      const issues = validateCondition({
        all: [
          leaf('nope', 'equals', 1),
          { any: 'x' },
          { all: [], extra: 1 },
          { field: 'areaSqFt', operator: 'equals' },
        ],
      });
      expect(issues.map((i) => i.path)).toEqual([
        '$.all[0]',
        '$.all[1].any',
        '$.all[2]',
        '$.all[3]',
      ]);
    });

    it('limits nesting depth', () => {
      let node: unknown = leaf('servesFood', 'equals', true);
      for (let i = 0; i < 12; i++) node = { not: node };
      expect(validateCondition(node)[0].message).toMatch(/maximum depth/);
    });
  });
});
