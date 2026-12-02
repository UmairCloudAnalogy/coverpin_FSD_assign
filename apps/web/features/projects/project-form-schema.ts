import { z } from 'zod';

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (v: string) =>
  isoDate.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const int = (label: string, min: number, max: number) =>
  z
    .number({ invalid_type_error: `${label} is required`, required_error: `${label} is required` })
    .int(`${label} must be a whole number`)
    .min(min, `${label} must be at least ${min}`)
    .max(max, `${label} must be at most ${max.toLocaleString('en-IN')}`);

/** The fields evaluated by the rules engine (used for the live checklist preview). */
export const storeProfileFieldsSchema = z.object({
  cityId: z.string({ required_error: 'Select a city' }).uuid('Select a city'),
  areaSqFt: int('Store area', 50, 100000),
  seatingCapacity: int('Seating capacity', 0, 2000),
  servesFood: z.boolean(),
  servesAlcohol: z.boolean(),
  hasSignage: z.boolean(),
});

/** Client-side mirror of the API DTO validation (the API remains the source of truth). */
export const projectFormSchema = storeProfileFieldsSchema
  .extend({
    projectName: z
      .string()
      .trim()
      .min(3, 'Project name must be at least 3 characters')
      .max(120, 'Project name is too long'),
    projectStartDate: z.string().refine(isRealDate, 'Select a valid start date'),
    plannedOpeningDate: z
      .string()
      .optional()
      .refine((v) => !v || isRealDate(v), 'Select a valid date'),
  })
  .refine((v) => !v.plannedOpeningDate || v.plannedOpeningDate >= v.projectStartDate, {
    path: ['plannedOpeningDate'],
    message: 'Planned opening must be on or after the start date',
  });

export type ProjectFormValues = z.infer<typeof projectFormSchema>;
