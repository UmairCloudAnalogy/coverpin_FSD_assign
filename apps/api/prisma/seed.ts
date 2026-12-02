/**
 * Idempotent seed: safe to run any number of times.
 *
 *  1. Reference data (cities, permits, versioned rules, dependencies) is
 *     upserted by business key (city code, permit code, permit+city+version).
 *  2. Demo store projects (optional, SEED_DEMO_PROJECTS != "false") are created
 *     through the real ProjectsService / TrackingService so they pass exactly
 *     the same validation as user input. Existing projects (matched by name)
 *     are skipped.
 *
 * ALL DATA IS ILLUSTRATIVE - see prisma/seed-data.ts and README "Assumptions".
 */
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient, type PermitCategory, type PermitStatus, type Prisma } from '@prisma/client';
import { SEED_CITIES, SEED_PERMITS, SEED_RULES, SEED_USERS, type SeedRule } from './seed-data';
import { PasswordService } from '../src/modules/auth/password.service';

const prisma = new PrismaClient();
const log = new Logger('Seed');

async function seedReferenceData(): Promise<void> {
  for (const c of SEED_CITIES) {
    await prisma.city.upsert({
      where: { code: c.code },
      create: { ...c, isActive: true },
      update: { name: c.name, state: c.state },
    });
  }

  for (const p of SEED_PERMITS) {
    const data = { ...p, category: p.category as PermitCategory };
    await prisma.permit.upsert({ where: { code: p.code }, create: data, update: data });
  }

  const permits = new Map((await prisma.permit.findMany()).map((p) => [p.code, p.id]));
  const cities = new Map((await prisma.city.findMany()).map((c) => [c.code, c.id]));

  // Deactivate before activating so the "one active rule per scope" index is never violated.
  const ordered = [...SEED_RULES].sort((a, b) => Number(a.isActive) - Number(b.isActive));
  for (const rule of ordered) await upsertRule(rule, permits, cities);

  log.log(
    `Reference data: ${SEED_CITIES.length} cities, ${SEED_PERMITS.length} permits, ${SEED_RULES.length} rule versions`,
  );
}

async function upsertRule(
  rule: SeedRule,
  permits: Map<string, string>,
  cities: Map<string, string>,
): Promise<void> {
  const permitId = permits.get(rule.permitCode)!;
  const cityId = rule.cityCode ? cities.get(rule.cityCode)! : null;
  const data = {
    conditions: rule.conditions as Prisma.InputJsonValue,
    leadTimeDays: rule.leadTimeDays,
    isActive: rule.isActive,
    issuingAuthority: rule.issuingAuthority ?? null,
    rationale: rule.rationale,
  };

  await prisma.$transaction(async (tx) => {
    const existing = await tx.permitRule.findFirst({
      where: { permitId, cityId, ruleVersion: rule.ruleVersion },
    });
    if (rule.isActive) {
      // Any other active version of this scope (e.g. one published via the API) is superseded.
      await tx.permitRule.updateMany({
        where: {
          permitId,
          cityId,
          isActive: true,
          NOT: existing ? { id: existing.id } : undefined,
        },
        data: { isActive: false },
      });
    }
    const saved = existing
      ? await tx.permitRule.update({ where: { id: existing.id }, data })
      : await tx.permitRule.create({
          data: { ...data, permitId, cityId, ruleVersion: rule.ruleVersion },
        });

    const wanted = rule.prerequisites.map((code) => permits.get(code)!);
    await tx.permitDependency.deleteMany({
      where: { permitRuleId: saved.id, prerequisitePermitId: { notIn: wanted } },
    });
    await tx.permitDependency.createMany({
      data: wanted.map((prerequisitePermitId) => ({
        permitRuleId: saved.id,
        prerequisitePermitId,
      })),
      skipDuplicates: true,
    });
  });
}

// ---------------------------------------------------------------------------
// Demo login accounts
// ---------------------------------------------------------------------------
async function seedUsers(): Promise<void> {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO_USERS !== 'true') {
    log.warn('NODE_ENV=production: demo users skipped (set SEED_DEMO_USERS=true to override)');
    return;
  }
  if (process.env.SEED_DEMO_USERS === 'false') return;
  const passwords = new PasswordService();
  for (const u of SEED_USERS) {
    const email = u.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Keep the current password; only refresh profile fields.
      await prisma.user.update({
        where: { email },
        data: { fullName: u.fullName, role: u.role, isActive: u.isActive },
      });
    } else {
      await prisma.user.create({
        data: {
          email,
          fullName: u.fullName,
          role: u.role,
          isActive: u.isActive,
          passwordHash: await passwords.hash(u.password),
        },
      });
    }
  }
  log.log(
    `Demo users: ${SEED_USERS.map((u) => `${u.email} (${u.role}${u.isActive ? '' : ', inactive'})`).join(', ')}`,
  );
}

// ---------------------------------------------------------------------------
// Demo projects
// ---------------------------------------------------------------------------
type Step = [code: string, status: PermitStatus, dayOffset: number, remarks?: string];

interface DemoProject {
  projectName: string;
  cityCode: string;
  startOffset: number;
  plannedOpeningOffset?: number;
  profile: {
    areaSqFt: number;
    seatingCapacity: number;
    servesFood: boolean;
    servesAlcohol: boolean;
    hasSignage: boolean;
  };
  /** Status changes applied in order; dayOffset is relative to the project start date. */
  steps: Step[];
}

const DEMO_PROJECTS: DemoProject[] = [
  {
    projectName: 'Connaught Place Reserve',
    cityCode: 'DELHI',
    startOffset: -45,
    plannedOpeningOffset: 75,
    profile: {
      areaSqFt: 3200,
      seatingCapacity: 60,
      servesFood: true,
      servesAlcohol: false,
      hasSignage: true,
    },
    steps: [
      ['BUILDING_OCCUPANCY', 'FILED', 0],
      ['SHOP_ESTABLISHMENT', 'FILED', 0],
      ['GST_REGISTRATION', 'FILED', 0],
      ['FSSAI_LICENSE', 'FILED', 1],
      ['GST_REGISTRATION', 'APPROVED', 6],
      ['SHOP_ESTABLISHMENT', 'APPROVED', 9],
      ['BUILDING_OCCUPANCY', 'APPROVED', 28],
      ['FIRE_NOC', 'FILED', 29],
      ['TRADE_LICENSE', 'FILED', 30],
      ['POLLUTION_CONSENT', 'FILED', 31],
    ],
  },
  {
    projectName: 'Bandra Linking Road',
    cityCode: 'MUMBAI',
    startOffset: -30,
    plannedOpeningOffset: 60,
    profile: {
      areaSqFt: 1800,
      seatingCapacity: 35,
      servesFood: true,
      servesAlcohol: true,
      hasSignage: true,
    },
    steps: [
      ['BUILDING_OCCUPANCY', 'FILED', 0],
      ['SHOP_ESTABLISHMENT', 'FILED', 0],
      ['FSSAI_LICENSE', 'FILED', 0],
      ['GST_REGISTRATION', 'FILED', 0],
      ['GST_REGISTRATION', 'APPROVED', 5],
      ['SHOP_ESTABLISHMENT', 'APPROVED', 10],
      [
        'FSSAI_LICENSE',
        'REJECTED',
        20,
        'Kitchen layout drawing missing; resubmit with revised plan (sample).',
      ],
    ],
  },
  {
    projectName: 'Saket Select',
    cityCode: 'DELHI',
    startOffset: -120,
    profile: {
      areaSqFt: 1100,
      seatingCapacity: 18,
      servesFood: true,
      servesAlcohol: false,
      hasSignage: false,
    },
    steps: [
      ['BUILDING_OCCUPANCY', 'FILED', 0],
      ['SHOP_ESTABLISHMENT', 'FILED', 0],
      ['GST_REGISTRATION', 'FILED', 0],
      ['FSSAI_LICENSE', 'FILED', 0],
      ['GST_REGISTRATION', 'APPROVED', 7],
      ['SHOP_ESTABLISHMENT', 'APPROVED', 10],
      ['FSSAI_LICENSE', 'APPROVED', 28],
      ['BUILDING_OCCUPANCY', 'APPROVED', 30],
      ['TRADE_LICENSE', 'FILED', 31],
      ['TRADE_LICENSE', 'APPROVED', 60],
    ],
  },
  {
    projectName: 'Lower Parel Express',
    cityCode: 'MUMBAI',
    startOffset: 14,
    plannedOpeningOffset: 70,
    profile: {
      areaSqFt: 900,
      seatingCapacity: 12,
      servesFood: true,
      servesAlcohol: false,
      hasSignage: false,
    },
    steps: [],
  },
];

async function seedDemoProjects(): Promise<void> {
  // Imported lazily so reference seeding works even if the app cannot boot.
  const { AppModule } = await import('../src/app.module');
  const { ProjectsService } = await import('../src/modules/projects/projects.service');
  const { TrackingService } = await import('../src/modules/tracking/tracking.service');
  const { ClockService } = await import('../src/common/clock/clock.service');
  const { addDays } = await import('../src/common/utils/calendar-date');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const projects = app.get(ProjectsService);
    const tracking = app.get(TrackingService);
    const today = app.get(ClockService).today();
    // Attribute demo activity to the seeded users when they exist.
    const opsUser = await prisma.user.findUnique({ where: { email: 'operations@coverpin.local' } });
    const complianceUser = await prisma.user.findUnique({
      where: { email: 'compliance@coverpin.local' },
    });

    for (const demo of DEMO_PROJECTS) {
      if (await prisma.storeProject.findFirst({ where: { projectName: demo.projectName } })) {
        log.log(`Demo project '${demo.projectName}' exists - skipped`);
        continue;
      }
      const city = await prisma.city.findUniqueOrThrow({ where: { code: demo.cityCode } });
      const start = addDays(today, demo.startOffset);
      const created = await projects.create(
        {
          projectName: demo.projectName,
          cityId: city.id,
          projectStartDate: start,
          plannedOpeningDate:
            demo.plannedOpeningOffset !== undefined
              ? addDays(start, demo.plannedOpeningOffset)
              : null,
          ...demo.profile,
        },
        opsUser?.id ?? null,
      );
      const idByCode = new Map(created.permits.map((p) => [p.code, p.id]));
      for (const [code, status, offset, remarks] of demo.steps) {
        const ppId = idByCode.get(code);
        if (!ppId)
          throw new Error(
            `Demo '${demo.projectName}': permit ${code} is not in the generated checklist`,
          );
        const actor = status === 'REJECTED' || status === 'APPROVED' ? complianceUser : opsUser;
        await tracking.updateStatus(
          created.id,
          ppId,
          { status, effectiveDate: addDays(start, offset), remarks },
          actor?.id ?? null,
        );
      }
      log.log(`Demo project '${demo.projectName}' created with ${created.permits.length} permits`);
    }
  } finally {
    await app.close();
  }
}

async function main(): Promise<void> {
  await seedReferenceData();
  await seedUsers();
  if (process.env.SEED_DEMO_PROJECTS !== 'false') await seedDemoProjects();
}

main()
  .catch((err) => {
    log.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
