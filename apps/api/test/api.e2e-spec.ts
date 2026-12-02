import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type {
  CityDto,
  ProjectDetailDto,
  ProjectPermitDto,
  ScheduleResultDto,
} from '@coverpin/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { ClockService } from '../src/common/clock/clock.service';
import { PrismaService } from '../src/prisma/prisma.service';

/** Business "today" is pinned so dates in assertions are exact. */
const TODAY = '2025-06-02';
const NIL_UUID = '00000000-0000-4000-8000-000000000000';

describe('CoverPin API (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const tokens: Record<string, string> = {};
  /** Request helpers that attach a Bearer token (admin by default). */
  const as = (token?: string) => {
    const withAuth = (t: request.Test) => (token ? t.set('Authorization', `Bearer ${token}`) : t);
    return {
      get: (path: string) => withAuth(request(server).get(path)),
      post: (path: string) => withAuth(request(server).post(path)),
      put: (path: string) => withAuth(request(server).put(path)),
      patch: (path: string) => withAuth(request(server).patch(path)),
      delete: (path: string) => withAuth(request(server).delete(path)),
    };
  };
  const http = () => as(tokens.admin);
  const login = async (email: string, password: string) =>
    (await request(server).post('/api/v1/auth/login').send({ email, password }).expect(200)).body
      .data;
  let delhi: CityDto;
  let mumbai: CityDto;

  const baseProject = () => ({
    projectName: 'Test Store',
    cityId: delhi.id,
    areaSqFt: 1200,
    seatingCapacity: 10,
    servesFood: false,
    servesAlcohol: false,
    hasSignage: false,
    projectStartDate: TODAY,
  });

  const createProject = async (
    overrides: Record<string, unknown> = {},
  ): Promise<ProjectDetailDto> => {
    const res = await http()
      .post('/api/v1/projects')
      .send({ ...baseProject(), ...overrides })
      .expect(201);
    return res.body.data;
  };

  const setStatus = (project: ProjectDetailDto, code: string, body: Record<string, unknown>) => {
    const pp = project.permits.find((p) => p.code === code)!;
    return http().patch(`/api/v1/projects/${project.id}/permits/${pp.id}/status`).send(body);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ClockService)
      .useValue({ today: () => TODAY, timeZone: 'UTC' })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    prisma = app.get(PrismaService);
    server = app.getHttpServer();
    for (const [key, email, password] of [
      ['admin', 'admin@coverpin.local', 'Admin@123'],
      ['compliance', 'compliance@coverpin.local', 'Compliance@123'],
      ['operations', 'operations@coverpin.local', 'Operations@123'],
      ['viewer', 'viewer@coverpin.local', 'Viewer@123'],
    ]) {
      tokens[key] = (await login(email, password)).accessToken;
    }

    const cities: CityDto[] = (await http().get('/api/v1/cities').expect(200)).body.data;
    delhi = cities.find((c) => c.code === 'DELHI')!;
    mumbai = cities.find((c) => c.code === 'MUMBAI')!;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('authentication & role-based access', () => {
    it('signs in with seeded credentials and returns the user without the password hash', async () => {
      const res = await login('Operations@CoverPin.local', 'Operations@123'); // email is case-insensitive
      expect(res).toMatchObject({
        tokenType: 'Bearer',
        user: { email: 'operations@coverpin.local', role: 'OPERATIONS_MANAGER' },
      });
      expect(JSON.stringify(res)).not.toMatch(/passwordHash|scrypt/);
      const me = await as(res.accessToken).get('/api/v1/auth/me').expect(200);
      expect(me.body.data.fullName).toBe('Rohan Mehta');
    });

    it.each([
      ['wrong password', 'admin@coverpin.local', 'nope'],
      ['unknown user', 'ghost@coverpin.local', 'Admin@123'],
      ['inactive user', 'inactive@coverpin.local', 'Inactive@123'],
    ])('rejects login: %s (same generic message)', async (_l, email, password) => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(401);
      expect(res.body.error.message).toBe('Invalid email or password');
    });

    it('requires a valid token for API routes but not for health', async () => {
      await request(server).get('/api/v1/health').expect(200);
      const res = await request(server).get('/api/v1/projects').expect(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
      await as('not-a-jwt').get('/api/v1/projects').expect(401);
    });

    it('lets every role read', async () => {
      for (const role of ['admin', 'compliance', 'operations', 'viewer']) {
        await as(tokens[role]).get('/api/v1/dashboard/stats').expect(200);
      }
    });

    it('enforces the role permission matrix on writes', async () => {
      const body = { ...baseProject(), projectName: 'RBAC check' };
      // viewer: read-only
      const denied = await as(tokens.viewer).post('/api/v1/projects').send(body).expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');
      expect(denied.body.error.message).toMatch(/Viewer/);
      // compliance cannot create projects; operations can
      await as(tokens.compliance).post('/api/v1/projects').send(body).expect(403);
      const created = (await as(tokens.operations).post('/api/v1/projects').send(body).expect(201))
        .body.data;
      // only admin may delete
      await as(tokens.operations).delete(`/api/v1/projects/${created.id}`).expect(403);
      // rule publishing: compliance yes, operations no
      const rule = {
        permitCode: 'SHOP_ESTABLISHMENT',
        conditions: {},
        leadTimeDays: 10,
        prerequisites: [],
      };
      await as(tokens.operations).post('/api/v1/rules').send(rule).expect(403);
      await as(tokens.compliance).post('/api/v1/rules').send(rule).expect(201);
      // status updates: viewer no, compliance yes
      const gst = created.permits.find((p: { code: string }) => p.code === 'GST_REGISTRATION');
      const path = `/api/v1/projects/${created.id}/permits/${gst.id}/status`;
      await as(tokens.viewer).patch(path).send({ status: 'FILED' }).expect(403);
      await as(tokens.compliance).patch(path).send({ status: 'FILED' }).expect(200);
    });

    it('records who created projects and who changed each status', async () => {
      const project = (
        await as(tokens.operations)
          .post('/api/v1/projects')
          .send({ ...baseProject(), projectName: 'Audit' })
          .expect(201)
      ).body.data;
      const stored = await prisma.storeProject.findUniqueOrThrow({
        where: { id: project.id },
        include: { createdBy: true },
      });
      expect(stored.createdBy?.email).toBe('operations@coverpin.local');
      const gst = project.permits.find((p: { code: string }) => p.code === 'GST_REGISTRATION');
      await as(tokens.compliance)
        .patch(`/api/v1/projects/${project.id}/permits/${gst.id}/status`)
        .send({ status: 'FILED' })
        .expect(200);
      const history = (
        await http().get(`/api/v1/projects/${project.id}/permits/${gst.id}/history`).expect(200)
      ).body.data;
      expect(history[0]).toMatchObject({
        newStatus: 'FILED',
        changedBy: { fullName: 'Priya Nair' },
      });
      expect(history[1]).toMatchObject({ newStatus: 'NOT_STARTED', changedBy: null }); // system-generated
    });
  });

  describe('reference data', () => {
    it('lists the seeded cities and permits with a consistent envelope', async () => {
      expect([delhi.name, mumbai.name]).toEqual(['Delhi', 'Mumbai']);
      const res = await http().get('/api/v1/permits?pageSize=5').expect(200);
      expect(res.body).toMatchObject({
        success: true,
        meta: { page: 1, pageSize: 5, total: 11, totalPages: 3 },
      });
      expect(res.body.data).toHaveLength(5);
    });

    it('returns a permit with its active rules', async () => {
      const permits = (await http().get('/api/v1/permits?search=fire').expect(200)).body.data;
      const res = await http().get(`/api/v1/permits/${permits[0].id}`).expect(200);
      expect(
        res.body.data.rules.map((r: { city: { code: string } }) => r.city.code).sort(),
      ).toEqual(['DELHI', 'MUMBAI']);
    });

    it('returns 404 / 400 for unknown or malformed ids', async () => {
      const notFound = await http().get(`/api/v1/cities/${NIL_UUID}`).expect(404);
      expect(notFound.body).toMatchObject({
        success: false,
        error: { code: 'NOT_FOUND', statusCode: 404 },
      });
      await http().get('/api/v1/cities/not-a-uuid').expect(400);
    });
  });

  describe('POST /rules/evaluate', () => {
    const example = {
      city: 'DELHI',
      areaSqFt: 2500,
      seatingCapacity: 40,
      servesFood: true,
      servesAlcohol: false,
      hasSignage: true,
    };

    it('returns applicable permits with authority, lead time, prerequisites and rule info', async () => {
      const res = await http().post('/api/v1/rules/evaluate').send(example).expect(200);
      const data = res.body.data;
      expect(data.city).toBe('DELHI');
      expect(data.totalPermits).toBe(7);
      const trade = data.permits.find((p: { code: string }) => p.code === 'TRADE_LICENSE');
      expect(trade).toMatchObject({
        scope: 'CITY',
        leadTimeDays: 30,
        prerequisites: expect.arrayContaining(['BUILDING_OCCUPANCY', 'SHOP_ESTABLISHMENT']),
        authority: expect.stringContaining('Municipal Corporation of Delhi'),
      });
      expect(
        data.permits.find((p: { code: string }) => p.code === 'FSSAI_LICENSE').ruleVersion,
      ).toBe(2);
      expect(data.notApplicable.map((n: { code: string }) => n.code)).toContain('LIQUOR_LICENSE');
    });

    it('differs per city for the same profile', async () => {
      const mumbaiRes = await http()
        .post('/api/v1/rules/evaluate')
        .send({ ...example, city: 'mumbai' })
        .expect(200);
      const codes = mumbaiRes.body.data.permits.map((p: { code: string }) => p.code);
      expect(codes).toEqual(expect.arrayContaining(['HEALTH_LICENSE', 'FIRE_NOC']));
      expect(codes).not.toContain('EATING_HOUSE_LICENSE');
    });

    it('rejects invalid profiles and unsupported cities', async () => {
      const invalid = await http()
        .post('/api/v1/rules/evaluate')
        .send({ ...example, areaSqFt: -5, servesFood: 'yes', unexpected: 1 })
        .expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
      expect(invalid.body.error.details.join(' ')).toMatch(
        /areaSqFt.*servesFood|servesFood.*areaSqFt/s,
      );
      expect(invalid.body.error.details.join(' ')).toMatch(/unexpected should not exist/);

      const unknownCity = await http()
        .post('/api/v1/rules/evaluate')
        .send({ ...example, city: 'ATLANTIS' })
        .expect(400);
      expect(unknownCity.body.error.message).toMatch(/not a supported city/);
    });
  });

  describe('POST /projects', () => {
    it('creates a project and generates an ordered, snapshotted checklist', async () => {
      const project = await createProject({
        projectName: 'CP Flagship',
        servesFood: true,
        hasSignage: true,
        seatingCapacity: 40,
      });
      expect(project.status).toBe('NOT_STARTED');
      expect(project.city.code).toBe('DELHI');
      const codes = project.permits.map((p) => p.code);
      expect(codes.sort()).toEqual(
        [
          'BUILDING_OCCUPANCY',
          'EATING_HOUSE_LICENSE',
          'FSSAI_LICENSE',
          'GST_REGISTRATION',
          'SHOP_ESTABLISHMENT',
          'SIGNAGE_PERMISSION',
          'TRADE_LICENSE',
        ].sort(),
      );
      // Prerequisites always come before dependents in the returned checklist
      const order = project.permits.map((p) => p.code);
      for (const p of project.permits)
        for (const pre of p.prerequisites)
          expect(order.indexOf(pre)).toBeLessThan(order.indexOf(p.code));
      // Snapshot + persisted estimate
      const fssai = project.permits.find((p) => p.code === 'FSSAI_LICENSE')!;
      expect(fssai).toMatchObject({
        ruleVersion: 2,
        leadTimeDays: 30,
        status: 'NOT_STARTED',
        estimatedCompletionDate: '2025-07-02',
      });
      const stored = await prisma.projectPermit.findUniqueOrThrow({ where: { id: fssai.id } });
      expect(stored.estimatedCompletionDate?.toISOString().slice(0, 10)).toBe('2025-07-02');
      // Audit history records the generating rule
      const history = (
        await http().get(`/api/v1/projects/${project.id}/permits/${fssai.id}/history`).expect(200)
      ).body.data;
      expect(history[0]).toMatchObject({
        previousStatus: null,
        newStatus: 'NOT_STARTED',
        remarks: expect.stringContaining('v2'),
      });
    });

    it.each([
      ['missing fields', { projectName: 'x' }],
      ['bad calendar date', { projectStartDate: '2025-02-30' }],
      ['planned opening before start', { plannedOpeningDate: '2025-05-01' }],
      ['non-integer area', { areaSqFt: 100.5 }],
      ['unknown property', { isDriveThru: true }],
    ])('rejects an invalid store profile: %s', async (_label, overrides) => {
      const body = _label === 'missing fields' ? overrides : { ...baseProject(), ...overrides };
      const res = await http().post('/api/v1/projects').send(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for an unknown city and does not create anything', async () => {
      const before = await prisma.storeProject.count();
      await http()
        .post('/api/v1/projects')
        .send({ ...baseProject(), cityId: NIL_UUID })
        .expect(404);
      expect(await prisma.storeProject.count()).toBe(before);
    });
  });

  describe('scheduling', () => {
    it('calculates the opening date from the critical path, not the sum of lead times', async () => {
      // Delhi minimal: BUILDING 30 | SHOP 10 | GST 7 in parallel, then TRADE (Delhi) 30 after BUILDING & SHOP
      const project = await createProject({ projectName: 'Schedule Basic' });
      const res = await http().get(`/api/v1/projects/${project.id}/schedule`).expect(200);
      const schedule: ScheduleResultDto = res.body.data;
      expect(schedule).toMatchObject({
        outcome: 'SCHEDULED',
        estimatedOpeningDate: '2025-08-01',
        totalDurationDays: 60, // sum would be 77
        criticalPath: ['BUILDING_OCCUPANCY', 'TRADE_LICENSE'],
      });
      expect(schedule.permits.find((p) => p.code === 'TRADE_LICENSE')!.earliestStartDate).toBe(
        '2025-07-02',
      );
      expect(schedule.permits.find((p) => p.code === 'SHOP_ESTABLISHMENT')!.slackDays).toBe(20);
      expect(schedule.assumptions.length).toBeGreaterThan(0);
    });

    it('returns 404 for a non-existent project', async () => {
      const res = await http().get(`/api/v1/projects/${NIL_UUID}/schedule`).expect(404);
      expect(res.body.error.message).toMatch(/Store project/);
    });
  });

  describe('PATCH /projects/:id/permits/:projectPermitId/status', () => {
    let project: ProjectDetailDto;

    beforeAll(async () => {
      project = await createProject({
        projectName: 'Tracking Flow',
        projectStartDate: '2025-05-01',
      });
    });

    it('rejects transitions that skip the state machine', async () => {
      const res = await setStatus(project, 'BUILDING_OCCUPANCY', { status: 'APPROVED' }).expect(
        409,
      );
      expect(res.body.error).toMatchObject({
        code: 'INVALID_STATUS_TRANSITION',
        details: { allowed: ['FILED'] },
      });
    });

    it('refuses to file a permit before its prerequisites are approved', async () => {
      const res = await setStatus(project, 'TRADE_LICENSE', { status: 'FILED' }).expect(409);
      expect(res.body.error.code).toBe('PREREQUISITES_NOT_APPROVED');
      expect(res.body.error.details.pending.map((p: { code: string }) => p.code).sort()).toEqual([
        'BUILDING_OCCUPANCY',
        'SHOP_ESTABLISHMENT',
      ]);
    });

    it('rejects future-dated changes', async () => {
      await setStatus(project, 'BUILDING_OCCUPANCY', {
        status: 'FILED',
        effectiveDate: '2025-06-03',
      }).expect(400);
    });

    it('tracks filing and approval, and filed permits account for elapsed time', async () => {
      await setStatus(project, 'BUILDING_OCCUPANCY', {
        status: 'FILED',
        effectiveDate: '2025-05-01',
      }).expect(200);
      const shop = await setStatus(project, 'SHOP_ESTABLISHMENT', {
        status: 'FILED',
        effectiveDate: '2025-05-01',
      }).expect(200);
      expect((shop.body.data as ProjectPermitDto).filedAt).toBe('2025-05-01');
      await setStatus(project, 'SHOP_ESTABLISHMENT', {
        status: 'APPROVED',
        effectiveDate: '2025-05-09',
      }).expect(200);

      const schedule: ScheduleResultDto = (
        await http().get(`/api/v1/projects/${project.id}/schedule`).expect(200)
      ).body.data;
      const building = schedule.permits.find((p) => p.code === 'BUILDING_OCCUPANCY')!;
      // filed 05-01 + 30 days = 05-31, already passed on 06-02 -> overdue, expected no earlier than today
      expect(building).toMatchObject({ state: 'OVERDUE', estimatedCompletionDate: TODAY });
      expect(schedule.permits.find((p) => p.code === 'SHOP_ESTABLISHMENT')!.state).toBe(
        'COMPLETED',
      );
      expect(schedule.estimatedOpeningDate).toBe('2025-07-02'); // TRADE: today + 30
    });

    it('requires remarks to reject, then blocks dependents and withholds the opening date', async () => {
      await setStatus(project, 'BUILDING_OCCUPANCY', { status: 'REJECTED' }).expect(400);
      await setStatus(project, 'BUILDING_OCCUPANCY', {
        status: 'REJECTED',
        remarks: 'Fire exits non-compliant',
      }).expect(200);

      const schedule: ScheduleResultDto = (
        await http().get(`/api/v1/projects/${project.id}/schedule`).expect(200)
      ).body.data;
      expect(schedule.outcome).toBe('BLOCKED');
      expect(schedule.estimatedOpeningDate).toBeNull();
      expect(schedule.blockedPermits.map((b) => b.code)).toEqual([
        'BUILDING_OCCUPANCY',
        'TRADE_LICENSE',
      ]);
      expect(schedule.resubmissionProjection?.estimatedOpeningDate).toBe('2025-08-01');

      const detail: ProjectDetailDto = (
        await http().get(`/api/v1/projects/${project.id}`).expect(200)
      ).body.data;
      expect(detail.status).toBe('BLOCKED');
    });

    it('allows resubmission and records the full audit trail', async () => {
      await setStatus(project, 'BUILDING_OCCUPANCY', {
        status: 'FILED',
        remarks: 'Resubmitted',
      }).expect(200);
      const pp = project.permits.find((p) => p.code === 'BUILDING_OCCUPANCY')!;
      const history = (
        await http().get(`/api/v1/projects/${project.id}/permits/${pp.id}/history`).expect(200)
      ).body.data;
      expect(history.map((h: { newStatus: string }) => h.newStatus)).toEqual([
        'FILED',
        'REJECTED',
        'FILED',
        'NOT_STARTED',
      ]);
    });

    it('returns 404 for a permit that belongs to another project', async () => {
      const other = await createProject({ projectName: 'Other' });
      await http()
        .patch(`/api/v1/projects/${project.id}/permits/${other.permits[0].id}/status`)
        .send({ status: 'FILED' })
        .expect(404);
    });
  });

  describe('PUT /projects/:id', () => {
    it('re-evaluates the checklist when the profile changes', async () => {
      const project = await createProject({ projectName: 'Profile Change' });
      const res = await http()
        .put(`/api/v1/projects/${project.id}`)
        .send({
          ...baseProject(),
          projectName: 'Profile Change',
          servesFood: true,
          servesAlcohol: true,
        })
        .expect(200);
      const data: ProjectDetailDto = res.body.data;
      expect(data.checklistChanges?.added.sort()).toEqual([
        'FIRE_NOC',
        'FSSAI_LICENSE',
        'LIQUOR_LICENSE',
      ]);
      expect(data.permits.map((p) => p.code)).toContain('LIQUOR_LICENSE');
    });

    it('refuses to drop permits that already have progress', async () => {
      const project = await createProject({ projectName: 'Has Progress', servesFood: true });
      await setStatus(project, 'FSSAI_LICENSE', { status: 'FILED' }).expect(200);
      const res = await http()
        .put(`/api/v1/projects/${project.id}`)
        .send({ ...baseProject(), servesFood: false })
        .expect(409);
      expect(res.body.error.code).toBe('CHECKLIST_CONFLICT');
      // transaction rolled back: permit still there
      const permits = (await http().get(`/api/v1/projects/${project.id}/permits`).expect(200)).body
        .data;
      expect(permits.map((p: { code: string }) => p.code)).toContain('FSSAI_LICENSE');
    });
  });

  describe('rule versioning and configuration', () => {
    it('publishes a new rule version without changing existing projects', async () => {
      const before = await createProject({ projectName: 'Before GST change' });
      const res = await http()
        .post('/api/v1/rules')
        .send({
          permitCode: 'GST_REGISTRATION',
          conditions: {},
          leadTimeDays: 12,
          prerequisites: [],
        })
        .expect(201);
      expect(res.body.data).toMatchObject({ ruleVersion: 2, isActive: true, leadTimeDays: 12 });

      const after = await createProject({ projectName: 'After GST change' });
      const gst = (p: ProjectDetailDto) => p.permits.find((x) => x.code === 'GST_REGISTRATION')!;
      expect(gst(after)).toMatchObject({ leadTimeDays: 12, ruleVersion: 2 });
      const reloaded: ProjectDetailDto = (
        await http().get(`/api/v1/projects/${before.id}`).expect(200)
      ).body.data;
      expect(gst(reloaded)).toMatchObject({ leadTimeDays: 7, ruleVersion: 1 });
    });

    it('rejects a rule version that would introduce a dependency cycle (and rolls back)', async () => {
      const res = await http()
        .post('/api/v1/rules')
        .send({
          permitCode: 'BUILDING_OCCUPANCY',
          conditions: {},
          leadTimeDays: 30,
          prerequisites: ['TRADE_LICENSE'],
        })
        .expect(422);
      expect(res.body.error.code).toBe('DEPENDENCY_CYCLE');
      expect(res.body.error.details.cycle).toEqual(
        expect.arrayContaining(['BUILDING_OCCUPANCY', 'TRADE_LICENSE']),
      );
      const active = (await http().get('/api/v1/rules?permitCode=BUILDING_OCCUPANCY').expect(200))
        .body.data;
      expect(active).toHaveLength(1);
      expect(active[0]).toMatchObject({ ruleVersion: 1, prerequisites: [] });
    });

    it('rejects rules with unsupported operators', async () => {
      const res = await http()
        .post('/api/v1/rules')
        .send({
          permitCode: 'FIRE_NOC',
          cityCode: 'DELHI',
          conditions: { field: 'areaSqFt', operator: 'like', value: 1 },
          leadTimeDays: 5,
          prerequisites: [],
        })
        .expect(400);
      expect(res.body.error.details.issues[0].message).toMatch(/unsupported operator/);
    });

    it('supports a new city purely through data', async () => {
      const pune = await prisma.city.create({
        data: { code: 'PUNE', name: 'Pune', state: 'Maharashtra' },
      });
      const fire = await prisma.permit.findUniqueOrThrow({ where: { code: 'FIRE_NOC' } });
      const building = await prisma.permit.findUniqueOrThrow({
        where: { code: 'BUILDING_OCCUPANCY' },
      });
      await prisma.permitRule.create({
        data: {
          permitId: fire.id,
          cityId: pune.id,
          leadTimeDays: 40,
          conditions: { all: [{ field: 'areaSqFt', operator: 'greaterThan', value: 1000 }] },
          prerequisites: { create: [{ prerequisitePermitId: building.id }] },
        },
      });
      const project = await createProject({ projectName: 'Pune Pilot', cityId: pune.id });
      expect(project.permits.map((p) => p.code)).toContain('FIRE_NOC');
      expect(project.city.code).toBe('PUNE');
    });
  });

  describe('lists, dashboard and deletion', () => {
    it('paginates and searches projects', async () => {
      const res = await http().get('/api/v1/projects?page=1&pageSize=2&search=change').expect(200);
      expect(res.body.meta).toMatchObject({ page: 1, pageSize: 2 });
      expect(
        res.body.data.every((p: { projectName: string }) => /change/i.test(p.projectName)),
      ).toBe(true);
      await http().get('/api/v1/projects?pageSize=500').expect(400);
    });

    it('returns dashboard stats', async () => {
      const res = await http().get('/api/v1/dashboard/stats').expect(200);
      const d = res.body.data;
      expect(d.totalProjects).toBe(await prisma.storeProject.count());
      expect(d.projectsInProgress + d.projectsBlocked + d.projectsReadyToOpen).toBe(
        d.totalProjects,
      );
      expect(d.permits.approved).toBe(
        await prisma.projectPermit.count({ where: { status: 'APPROVED' } }),
      );
      expect(d.permits.pending).toBe(d.permits.notStarted + d.permits.filed);
      expect(d.recentProjects.length).toBeLessThanOrEqual(5);
      for (const u of d.upcomingOpenings) expect(u.estimatedOpeningDate >= TODAY).toBe(true);
    });

    it('deletes a project (cascade) and then returns 404', async () => {
      const project = await createProject({ projectName: 'To delete' });
      await http().delete(`/api/v1/projects/${project.id}`).expect(204);
      await http().get(`/api/v1/projects/${project.id}`).expect(404);
      await http().delete(`/api/v1/projects/${project.id}`).expect(404);
      expect(await prisma.projectPermit.count({ where: { projectId: project.id } })).toBe(0);
    });
  });
});
