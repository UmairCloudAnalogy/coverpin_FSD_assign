import type { StoreProfile } from '@coverpin/shared';

export type FieldType = 'string' | 'number' | 'boolean';

export interface FieldDefinition {
  type: FieldType;
  description: string;
  /** Normalises values before comparison (e.g. city codes are case-insensitive). */
  normalize?: (value: unknown) => unknown;
}

const upper = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

/**
 * Whitelist of store-profile fields a rule may reference. Conditions that use
 * any other field are rejected at validation time. To expose a new attribute
 * (e.g. `isDriveThru`) add it to StoreProfile and register it here - the engine
 * itself does not change.
 */
export const PROFILE_FIELDS: Readonly<Record<keyof StoreProfile, FieldDefinition>> = {
  city: { type: 'string', description: 'City code, e.g. DELHI', normalize: upper },
  areaSqFt: { type: 'number', description: 'Store carpet area in square feet' },
  seatingCapacity: { type: 'number', description: 'Number of customer seats' },
  servesFood: { type: 'boolean', description: 'Prepares or serves food on premises' },
  servesAlcohol: { type: 'boolean', description: 'Serves alcoholic beverages' },
  hasSignage: { type: 'boolean', description: 'Has external / illuminated signage' },
};

export function getFieldDefinition(field: string): FieldDefinition | undefined {
  return Object.prototype.hasOwnProperty.call(PROFILE_FIELDS, field)
    ? PROFILE_FIELDS[field as keyof StoreProfile]
    : undefined;
}
