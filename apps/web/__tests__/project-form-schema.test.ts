import { projectFormSchema } from '@/features/projects/project-form-schema';

const valid = {
  projectName: 'Bandra West',
  cityId: '3f1b6c1e-1f1a-4c5e-9b43-0c7d5f1d2a11',
  areaSqFt: 1500,
  seatingCapacity: 30,
  servesFood: true,
  servesAlcohol: false,
  hasSignage: true,
  projectStartDate: '2025-07-01',
  plannedOpeningDate: '',
};

const errorsFor = (v: object) => {
  const r = projectFormSchema.safeParse(v);
  return r.success ? {} : r.error.flatten().fieldErrors;
};

describe('projectFormSchema', () => {
  it('accepts a valid project', () => {
    expect(projectFormSchema.safeParse(valid).success).toBe(true);
  });

  it('requires a city and a meaningful name', () => {
    const e = errorsFor({ ...valid, cityId: '', projectName: ' a ' });
    expect(e.cityId).toEqual(['Select a city']);
    expect(e.projectName?.[0]).toMatch(/at least 3/);
  });

  it('validates numeric ranges and empty number inputs (NaN)', () => {
    expect(errorsFor({ ...valid, areaSqFt: 10 }).areaSqFt?.[0]).toMatch(/at least 50/);
    expect(errorsFor({ ...valid, seatingCapacity: Number.NaN }).seatingCapacity?.[0]).toMatch(
      /required/,
    );
    expect(errorsFor({ ...valid, seatingCapacity: 2.5 }).seatingCapacity?.[0]).toMatch(
      /whole number/,
    );
  });

  it('rejects impossible dates and a planned opening before the start', () => {
    expect(errorsFor({ ...valid, projectStartDate: '2025-02-30' }).projectStartDate).toBeDefined();
    expect(
      errorsFor({ ...valid, plannedOpeningDate: '2025-06-01' }).plannedOpeningDate?.[0],
    ).toMatch(/on or after/);
    expect(errorsFor({ ...valid, plannedOpeningDate: '2025-12-01' })).toEqual({});
  });
});
