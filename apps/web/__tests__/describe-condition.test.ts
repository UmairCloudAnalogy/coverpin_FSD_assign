import { describeCondition } from '@/features/rules/describe-condition';

describe('describeCondition', () => {
  it('renders empty conditions as always required', () => {
    expect(describeCondition({})).toBe('Always required');
    expect(describeCondition(null)).toBe('Always required');
  });

  it('renders nested logical conditions readably', () => {
    expect(
      describeCondition({
        all: [
          { field: 'servesFood', operator: 'equals', value: true },
          {
            any: [
              { field: 'seatingCapacity', operator: 'greaterThanOrEqual', value: 50 },
              { field: 'city', operator: 'in', value: ['DELHI', 'MUMBAI'] },
            ],
          },
        ],
      }),
    ).toBe('serves food AND (seating ≥ 50 OR city in [DELHI, MUMBAI])');
  });
});
