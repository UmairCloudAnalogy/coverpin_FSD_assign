/**
 * ILLUSTRATIVE seed configuration.
 *
 * These permits, authorities, lead times, conditions and dependencies are
 * realistic-looking SAMPLE DATA for demonstrating the rules engine. They are
 * NOT verified legal requirements for Delhi or Mumbai and must be reviewed by
 * a compliance / legal team before any operational use.
 *
 * Kept as a plain data module so it can be (a) loaded by the idempotent seed
 * script and (b) exercised directly by unit tests that check the seed is a
 * valid, cycle-free configuration for every plausible store profile.
 */
import type { ConditionNode } from '@coverpin/shared';

export type SeedCategory =
  | 'FOOD_SAFETY'
  | 'FIRE_SAFETY'
  | 'MUNICIPAL'
  | 'LABOUR'
  | 'BUILDING'
  | 'ADVERTISING'
  | 'TAXATION'
  | 'EXCISE'
  | 'HEALTH'
  | 'ENVIRONMENT';

export interface SeedCity {
  code: string;
  name: string;
  state: string;
}

export interface SeedPermit {
  code: string;
  name: string;
  description: string;
  issuingAuthority: string;
  category: SeedCategory;
}

export interface SeedRule {
  permitCode: string;
  /** null = shared rule (all cities) */
  cityCode: string | null;
  ruleVersion: number;
  isActive: boolean;
  leadTimeDays: number;
  conditions: ConditionNode | Record<string, never>;
  prerequisites: string[];
  issuingAuthority?: string;
  rationale: string;
}

export const SEED_CITIES: SeedCity[] = [
  { code: 'DELHI', name: 'Delhi', state: 'National Capital Territory of Delhi' },
  { code: 'MUMBAI', name: 'Mumbai', state: 'Maharashtra' },
];

export const SEED_PERMITS: SeedPermit[] = [
  {
    code: 'BUILDING_OCCUPANCY',
    name: 'Building / Occupancy Compliance',
    description:
      'Confirms the premises has an approved building plan and occupancy certificate for commercial use.',
    issuingAuthority: 'Municipal Building Department (sample)',
    category: 'BUILDING',
  },
  {
    code: 'SHOP_ESTABLISHMENT',
    name: 'Shops and Establishments Registration',
    description:
      'Registration of the commercial establishment under the state Shops & Establishments Act.',
    issuingAuthority: 'State Labour Department (sample)',
    category: 'LABOUR',
  },
  {
    code: 'GST_REGISTRATION',
    name: 'GST Registration (additional place of business)',
    description:
      'Business/tax registration rather than a local permit: adds the store as a place of business to the entity GSTIN. Tracked so the opening checklist is complete.',
    issuingAuthority: 'GST Network / State Tax Department (sample)',
    category: 'TAXATION',
  },
  {
    code: 'FSSAI_LICENSE',
    name: 'Food Safety License (FSSAI)',
    description: 'License to prepare and sell food on the premises.',
    issuingAuthority: 'Food Safety and Standards Authority of India (sample)',
    category: 'FOOD_SAFETY',
  },
  {
    code: 'TRADE_LICENSE',
    name: 'Municipal Trade License',
    description: 'Municipal license to carry on a trade at the premises.',
    issuingAuthority: 'Municipal Corporation (sample)',
    category: 'MUNICIPAL',
  },
  {
    code: 'FIRE_NOC',
    name: 'Fire Safety NOC',
    description: 'No-objection certificate from the fire department after a premises inspection.',
    issuingAuthority: 'City Fire Service (sample)',
    category: 'FIRE_SAFETY',
  },
  {
    code: 'SIGNAGE_PERMISSION',
    name: 'Signage / Advertisement Permission',
    description: 'Permission to display external or illuminated signage.',
    issuingAuthority: 'Municipal Advertisement Department (sample)',
    category: 'ADVERTISING',
  },
  {
    code: 'POLLUTION_CONSENT',
    name: 'Pollution Control Consent to Operate',
    description:
      'Consent to operate for larger commercial kitchens (exhaust, effluent and DG-set norms).',
    issuingAuthority: 'State Pollution Control Board (sample)',
    category: 'ENVIRONMENT',
  },
  {
    code: 'LIQUOR_LICENSE',
    name: 'Alcohol Excise License',
    description: 'License to serve alcoholic beverages on the premises.',
    issuingAuthority: 'State Excise Department (sample)',
    category: 'EXCISE',
  },
  {
    code: 'EATING_HOUSE_LICENSE',
    name: 'Eating House Registration',
    description:
      'Registration for eating houses with customer seating (illustrative Delhi-specific requirement).',
    issuingAuthority: 'Delhi Police Licensing Unit (sample)',
    category: 'MUNICIPAL',
  },
  {
    code: 'HEALTH_LICENSE',
    name: 'Health / Sanitation License',
    description:
      'Municipal health license for premises preparing food (illustrative Mumbai-specific requirement).',
    issuingAuthority: 'BMC Health Department (sample)',
    category: 'HEALTH',
  },
];

const eq = (field: string, value: boolean | string | number) => ({
  field,
  operator: 'equals' as const,
  value,
});
const gte = (field: string, value: number) => ({
  field,
  operator: 'greaterThanOrEqual' as const,
  value,
});

export const SEED_RULES: SeedRule[] = [
  // ------------------------------------------------------------------ shared
  {
    permitCode: 'BUILDING_OCCUPANCY',
    cityCode: null,
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 30,
    conditions: {},
    prerequisites: [],
    rationale:
      'Every commercial premises needs building/occupancy compliance (root of the dependency graph).',
  },
  {
    permitCode: 'SHOP_ESTABLISHMENT',
    cityCode: null,
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 10,
    conditions: {},
    prerequisites: [],
    rationale: 'Every store with employees must register as an establishment.',
  },
  {
    permitCode: 'GST_REGISTRATION',
    cityCode: null,
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 7,
    conditions: {},
    prerequisites: [],
    rationale: 'Business registration - the new store is added as a place of business.',
  },
  {
    // Historical version kept to demonstrate rule versioning: superseded by v2.
    permitCode: 'FSSAI_LICENSE',
    cityCode: null,
    ruleVersion: 1,
    isActive: false,
    leadTimeDays: 45,
    conditions: { all: [eq('servesFood', true)] },
    prerequisites: [],
    rationale:
      'Superseded: lead time reduced after the online application process was introduced (sample).',
  },
  {
    permitCode: 'FSSAI_LICENSE',
    cityCode: null,
    ruleVersion: 2,
    isActive: true,
    leadTimeDays: 30,
    conditions: { all: [eq('servesFood', true)] },
    prerequisites: [],
    rationale: 'Required when the store prepares or serves food.',
  },
  {
    permitCode: 'TRADE_LICENSE',
    cityCode: null,
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 21,
    conditions: {},
    prerequisites: ['BUILDING_OCCUPANCY', 'SHOP_ESTABLISHMENT'],
    rationale:
      'Municipal trade license; needs occupancy compliance and establishment registration first.',
  },
  {
    permitCode: 'SIGNAGE_PERMISSION',
    cityCode: null,
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 15,
    conditions: { all: [eq('hasSignage', true)] },
    prerequisites: ['TRADE_LICENSE'],
    rationale: 'Required when the store displays external signage.',
  },
  {
    permitCode: 'POLLUTION_CONSENT',
    cityCode: null,
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 45,
    conditions: { all: [eq('servesFood', true), gte('areaSqFt', 3000)] },
    prerequisites: ['BUILDING_OCCUPANCY'],
    rationale:
      'Large food-service premises (>= 3,000 sq ft) need a consent to operate (sample threshold).',
  },

  // ------------------------------------------------------------------- Delhi
  {
    // City override of the shared TRADE_LICENSE rule (different lead time + authority)
    permitCode: 'TRADE_LICENSE',
    cityCode: 'DELHI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 30,
    conditions: {},
    prerequisites: ['BUILDING_OCCUPANCY', 'SHOP_ESTABLISHMENT'],
    issuingAuthority: 'Municipal Corporation of Delhi - Public Health Department (sample)',
    rationale: 'Delhi health trade license; overrides the shared trade license rule.',
  },
  {
    permitCode: 'FIRE_NOC',
    cityCode: 'DELHI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 45,
    conditions: {
      any: [gte('seatingCapacity', 50), gte('areaSqFt', 3000), eq('servesAlcohol', true)],
    },
    prerequisites: ['BUILDING_OCCUPANCY'],
    issuingAuthority: 'Delhi Fire Service (sample)',
    rationale: 'Sample Delhi threshold: 50+ seats, 3,000+ sq ft, or alcohol service.',
  },
  {
    permitCode: 'EATING_HOUSE_LICENSE',
    cityCode: 'DELHI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 45,
    conditions: { all: [eq('servesFood', true), gte('seatingCapacity', 20)] },
    prerequisites: ['FSSAI_LICENSE', 'TRADE_LICENSE'],
    rationale: 'Sample Delhi requirement for food outlets with 20+ seats.',
  },
  {
    permitCode: 'LIQUOR_LICENSE',
    cityCode: 'DELHI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 90,
    conditions: { all: [eq('servesAlcohol', true)] },
    prerequisites: ['FIRE_NOC', 'TRADE_LICENSE'],
    issuingAuthority: 'Delhi Excise Department (sample)',
    rationale: 'Required only when alcohol is served.',
  },

  // ------------------------------------------------------------------ Mumbai
  {
    permitCode: 'FIRE_NOC',
    cityCode: 'MUMBAI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 60,
    conditions: {
      any: [gte('seatingCapacity', 30), gte('areaSqFt', 1500), eq('servesAlcohol', true)],
    },
    prerequisites: ['BUILDING_OCCUPANCY'],
    issuingAuthority: 'Mumbai Fire Brigade (sample)',
    rationale: 'Sample Mumbai threshold: 30+ seats, 1,500+ sq ft, or alcohol service.',
  },
  {
    permitCode: 'HEALTH_LICENSE',
    cityCode: 'MUMBAI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 30,
    conditions: { all: [eq('servesFood', true)] },
    prerequisites: ['FSSAI_LICENSE', 'SHOP_ESTABLISHMENT'],
    rationale: 'Sample Mumbai municipal health license for food premises.',
  },
  {
    permitCode: 'SIGNAGE_PERMISSION',
    cityCode: 'MUMBAI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 21,
    conditions: { all: [eq('hasSignage', true)] },
    prerequisites: ['TRADE_LICENSE'],
    issuingAuthority: 'BMC Licence Department - Sky Sign section (sample)',
    rationale: 'Mumbai override: longer sample lead time for sky-sign permission.',
  },
  {
    permitCode: 'LIQUOR_LICENSE',
    cityCode: 'MUMBAI',
    ruleVersion: 1,
    isActive: true,
    leadTimeDays: 75,
    conditions: { all: [eq('servesAlcohol', true)] },
    prerequisites: ['FIRE_NOC', 'TRADE_LICENSE'],
    issuingAuthority: 'Maharashtra State Excise Department (sample)',
    rationale: 'Required only when alcohol is served.',
  },
];

// ---------------------------------------------------------------------------
// Demo login accounts - LOCAL DEVELOPMENT / DEMO ONLY.
// Passwords are hashed (scrypt) before storage. The seed sets the password only
// when it creates the user, so a changed password is never overwritten.
// Skipped when NODE_ENV=production unless SEED_DEMO_USERS=true.
// ---------------------------------------------------------------------------
export type SeedRole = 'ADMIN' | 'COMPLIANCE_OFFICER' | 'OPERATIONS_MANAGER' | 'VIEWER';

export interface SeedUser {
  email: string;
  fullName: string;
  role: SeedRole;
  password: string;
  isActive: boolean;
}

export const SEED_USERS: SeedUser[] = [
  {
    email: 'admin@coverpin.local',
    fullName: 'Aarav Sharma',
    role: 'ADMIN',
    password: 'Admin@123',
    isActive: true,
  },
  {
    email: 'compliance@coverpin.local',
    fullName: 'Priya Nair',
    role: 'COMPLIANCE_OFFICER',
    password: 'Compliance@123',
    isActive: true,
  },
  {
    email: 'operations@coverpin.local',
    fullName: 'Rohan Mehta',
    role: 'OPERATIONS_MANAGER',
    password: 'Operations@123',
    isActive: true,
  },
  {
    email: 'viewer@coverpin.local',
    fullName: 'Neha Kapoor',
    role: 'VIEWER',
    password: 'Viewer@123',
    isActive: true,
  },
  // Deactivated account: demonstrates that inactive users cannot sign in.
  {
    email: 'inactive@coverpin.local',
    fullName: 'Former Employee',
    role: 'VIEWER',
    password: 'Inactive@123',
    isActive: false,
  },
];
