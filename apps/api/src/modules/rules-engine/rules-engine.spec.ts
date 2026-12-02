import { RulesEngine, RuleDefinition } from './rules-engine';
import { baseProfile, seedRuleDefinitions } from './seed-rules.fixture';
import {
  DependencyCycleError,
  InvalidConditionError,
  MissingPrerequisiteError,
  RuleConfigurationError,
} from '../../common/errors/domain.error';

const engine = new RulesEngine();
const rules = seedRuleDefinitions();
const codes = (profile: Parameters<RulesEngine['evaluate']>[0], r: RuleDefinition[] = rules) =>
  engine.evaluate(profile, r).applicable.map((a) => a.permitCode);

const SHARED_ALWAYS = [
  'BUILDING_OCCUPANCY',
  'SHOP_ESTABLISHMENT',
  'GST_REGISTRATION',
  'TRADE_LICENSE',
];

describe('RulesEngine (against the illustrative seed configuration)', () => {
  it('returns shared permits for both cities', () => {
    for (const city of ['DELHI', 'MUMBAI']) {
      expect(codes(baseProfile({ city }))).toEqual(expect.arrayContaining(SHARED_ALWAYS));
    }
  });

  it('returns Delhi-specific rules only for Delhi', () => {
    const profile = { servesFood: true, seatingCapacity: 60, servesAlcohol: true };
    const delhi = codes(baseProfile({ city: 'DELHI', ...profile }));
    const mumbai = codes(baseProfile({ city: 'MUMBAI', ...profile }));
    expect(delhi).toContain('EATING_HOUSE_LICENSE');
    expect(mumbai).not.toContain('EATING_HOUSE_LICENSE');
  });

  it('returns Mumbai-specific rules only for Mumbai', () => {
    const delhi = codes(baseProfile({ city: 'DELHI', servesFood: true }));
    const mumbai = codes(baseProfile({ city: 'MUMBAI', servesFood: true }));
    expect(mumbai).toContain('HEALTH_LICENSE');
    expect(delhi).not.toContain('HEALTH_LICENSE');
  });

  it('applies city-specific overrides of shared rules (lead time, authority, scope)', () => {
    const delhi = engine.evaluate(baseProfile({ city: 'DELHI' }), rules);
    const mumbai = engine.evaluate(baseProfile({ city: 'MUMBAI' }), rules);
    const dTrade = delhi.applicable.find((a) => a.permitCode === 'TRADE_LICENSE')!;
    const mTrade = mumbai.applicable.find((a) => a.permitCode === 'TRADE_LICENSE')!;
    expect(dTrade).toMatchObject({ scope: 'CITY', leadTimeDays: 30 });
    expect(dTrade.issuingAuthority).toMatch(/Municipal Corporation of Delhi/);
    expect(mTrade).toMatchObject({ scope: 'SHARED', leadTimeDays: 21 });
    expect(delhi.excluded).toContainEqual(
      expect.objectContaining({ permitCode: 'TRADE_LICENSE', reason: 'OVERRIDDEN_BY_CITY_RULE' }),
    );
  });

  it('returns food permits only when servesFood is true', () => {
    expect(codes(baseProfile({ servesFood: true }))).toContain('FSSAI_LICENSE');
    expect(codes(baseProfile({ servesFood: false }))).not.toContain('FSSAI_LICENSE');
  });

  it('returns the alcohol license only when alcohol is served (and pulls in its prerequisites)', () => {
    for (const city of ['DELHI', 'MUMBAI']) {
      const without = codes(baseProfile({ city, servesAlcohol: false }));
      const withAlcohol = codes(baseProfile({ city, servesAlcohol: true }));
      expect(without).not.toContain('LIQUOR_LICENSE');
      expect(withAlcohol).toContain('LIQUOR_LICENSE');
      expect(withAlcohol).toContain('FIRE_NOC'); // FIRE_NOC condition includes alcohol service
    }
  });

  it('evaluates area-based conditions at the threshold boundary', () => {
    const food = { servesFood: true };
    expect(codes(baseProfile({ ...food, areaSqFt: 2999 }))).not.toContain('POLLUTION_CONSENT');
    expect(codes(baseProfile({ ...food, areaSqFt: 3000 }))).toContain('POLLUTION_CONSENT');
    // Mumbai fire NOC: area >= 1500
    expect(codes(baseProfile({ city: 'MUMBAI', areaSqFt: 1499 }))).not.toContain('FIRE_NOC');
    expect(codes(baseProfile({ city: 'MUMBAI', areaSqFt: 1500 }))).toContain('FIRE_NOC');
  });

  it('evaluates seating-capacity conditions per city', () => {
    expect(codes(baseProfile({ city: 'DELHI', seatingCapacity: 49 }))).not.toContain('FIRE_NOC');
    expect(codes(baseProfile({ city: 'DELHI', seatingCapacity: 50 }))).toContain('FIRE_NOC');
    expect(codes(baseProfile({ city: 'MUMBAI', seatingCapacity: 30 }))).toContain('FIRE_NOC');
    expect(
      codes(baseProfile({ city: 'DELHI', servesFood: true, seatingCapacity: 19 })),
    ).not.toContain('EATING_HOUSE_LICENSE');
    expect(codes(baseProfile({ city: 'DELHI', servesFood: true, seatingCapacity: 20 }))).toContain(
      'EATING_HOUSE_LICENSE',
    );
  });

  it('returns signage permission only for stores with signage', () => {
    expect(codes(baseProfile({ hasSignage: true }))).toContain('SIGNAGE_PERMISSION');
    expect(codes(baseProfile({ hasSignage: false }))).not.toContain('SIGNAGE_PERMISSION');
  });

  it('matches the specification example profile', () => {
    const result = engine.evaluate(
      {
        city: 'DELHI',
        areaSqFt: 2500,
        seatingCapacity: 40,
        servesFood: true,
        servesAlcohol: false,
        hasSignage: true,
      },
      rules,
    );
    expect(result.applicable.map((a) => a.permitCode).sort()).toEqual(
      [...SHARED_ALWAYS, 'FSSAI_LICENSE', 'SIGNAGE_PERMISSION', 'EATING_HOUSE_LICENSE'].sort(),
    );
    // prerequisites always precede dependents
    const order = result.processingOrder;
    for (const rule of result.applicable) {
      for (const pre of rule.prerequisites)
        expect(order.indexOf(pre)).toBeLessThan(order.indexOf(rule.permitCode));
    }
  });

  it('returns nothing city-specific for an unknown city (data-driven, no code change needed)', () => {
    expect(codes(baseProfile({ city: 'PUNE' })).sort()).toEqual([...SHARED_ALWAYS].sort());
  });

  it('supports a new city purely through configuration', () => {
    const extra: RuleDefinition = {
      ...rules.find((r) => r.permitCode === 'FIRE_NOC')!,
      ruleId: 'blr-fire',
      cityCode: 'BENGALURU',
      conditions: { all: [{ field: 'areaSqFt', operator: 'greaterThan', value: 500 }] },
    };
    expect(codes(baseProfile({ city: 'BENGALURU', areaSqFt: 800 }), [...rules, extra])).toContain(
      'FIRE_NOC',
    );
  });

  it('is a valid, cycle-free configuration for every profile combination in both cities', () => {
    for (const city of ['DELHI', 'MUMBAI'])
      for (const areaSqFt of [200, 1499, 1500, 2999, 3000, 10000])
        for (const seatingCapacity of [0, 19, 20, 29, 30, 49, 50, 200])
          for (const servesFood of [true, false])
            for (const servesAlcohol of [true, false])
              for (const hasSignage of [true, false]) {
                const r = engine.evaluate(
                  { city, areaSqFt, seatingCapacity, servesFood, servesAlcohol, hasSignage },
                  rules,
                );
                expect(r.applicable.length).toBeGreaterThanOrEqual(4);
              }
  });

  describe('configuration errors', () => {
    const rule = (
      code: string,
      prerequisites: string[] = [],
      extra: Partial<RuleDefinition> = {},
    ): RuleDefinition => ({
      ruleId: code,
      ruleVersion: 1,
      permitId: code,
      permitCode: code,
      permitName: code,
      category: 'MUNICIPAL',
      issuingAuthority: 'x',
      cityCode: null,
      conditions: {},
      leadTimeDays: 10,
      prerequisites,
      ...extra,
    });

    it('rejects unsupported operators stored in the database', () => {
      const bad = rule('A', [], {
        conditions: { field: 'areaSqFt', operator: 'approximately', value: 10 },
      });
      expect(() => engine.evaluate(baseProfile(), [bad])).toThrow(InvalidConditionError);
      expect(() => engine.evaluate(baseProfile(), [bad])).toThrow(
        /unsupported operator 'approximately'/,
      );
    });

    it('rejects cyclic rule configuration', () => {
      expect(() => engine.evaluate(baseProfile(), [rule('A', ['B']), rule('B', ['A'])])).toThrow(
        DependencyCycleError,
      );
    });

    it('rejects prerequisites that are not applicable for the profile', () => {
      const conditional = rule('B', [], {
        conditions: { field: 'servesFood', operator: 'equals', value: true },
      });
      expect(() =>
        engine.evaluate(baseProfile({ servesFood: false }), [rule('A', ['B']), conditional]),
      ).toThrow(MissingPrerequisiteError);
    });

    it('rejects duplicate active rules in the same scope', () => {
      expect(() =>
        engine.evaluate(baseProfile(), [rule('A'), { ...rule('A'), ruleId: 'A2' }]),
      ).toThrow(RuleConfigurationError);
    });

    it('rejects non-positive lead times', () => {
      expect(() => engine.evaluate(baseProfile(), [rule('A', [], { leadTimeDays: 0 })])).toThrow(
        /invalid lead time/,
      );
    });

    it('handles a profile with missing fields without throwing', () => {
      const r = rule('A', [], {
        conditions: { field: 'seatingCapacity', operator: 'greaterThan', value: 5 },
      });
      const partial = { city: 'DELHI' } as Parameters<RulesEngine['evaluate']>[0];
      expect(engine.evaluate(partial, [r]).applicable).toEqual([]);
    });
  });
});
