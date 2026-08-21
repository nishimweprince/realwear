import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

interface Session {
  accessToken: string;
  refreshCookie: string;
}

describe('Phase 1 control plane (e2e)', () => {
  let app: INestApplication;
  let northstar: Session;
  let summit: Session;

  const admin = {
    adminFirstName: 'Test',
    adminLastName: 'Admin',
    adminPassword: 'TestPassword123!',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app, { swagger: false });
    await app.init();
    const database = app.get(DataSource);
    await database.dropDatabase();
    await database.runMigrations();

    await onboard('Northstar Test', 'northstar-test', 'admin@northstar.test');
    await onboard('Summit Test', 'summit-test', 'admin@summit.test');
    northstar = await login(
      'northstar-test',
      'admin@northstar.test',
      admin.adminPassword,
    );
    summit = await login(
      'summit-test',
      'admin@summit.test',
      admin.adminPassword,
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('rotates refresh sessions and rejects replay of an old token', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', northstar.refreshCookie)
      .expect(200);
    expect(first.body.accessToken).toEqual(expect.any(String));

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', northstar.refreshCookie)
      .expect(401);
  });

  it('completes a tenant-scoped contact CRUD flow', async () => {
    const created = await authenticated(northstar)
      .post('/api/v1/contacts')
      .send({
        displayName: 'Morgan Field',
        email: 'morgan.field@example.test',
        phone: '+1 312 555 0199',
      })
      .expect(201);

    const listed = await authenticated(northstar)
      .get('/api/v1/contacts?page=1&pageSize=10&search=Morgan')
      .expect(200);
    expect(listed.body.data).toEqual([
      expect.objectContaining({
        id: created.body.id,
        displayName: 'Morgan Field',
      }),
    ]);

    await authenticated(northstar)
      .patch('/api/v1/contacts/' + created.body.id)
      .send({ displayName: 'Morgan Field Ops' })
      .expect(200)
      .expect((response) => {
        expect(response.body.displayName).toBe('Morgan Field Ops');
      });

    await authenticated(northstar)
      .delete('/api/v1/contacts/' + created.body.id)
      .expect(204);
  });

  it('returns not found for cross-tenant reads, updates, and deletes', async () => {
    const created = await authenticated(northstar)
      .post('/api/v1/contacts')
      .send({ displayName: 'Tenant Boundary Contact' })
      .expect(201);
    const path = '/api/v1/contacts/' + created.body.id;

    await authenticated(summit).get(path).expect(404);
    await authenticated(summit)
      .patch(path)
      .send({ displayName: 'Cross-tenant write' })
      .expect(404);
    await authenticated(summit).delete(path).expect(404);
  });

  it('enforces backend permissions even when a client calls an action directly', async () => {
    const createdUser = await authenticated(northstar)
      .post('/api/v1/users')
      .send({
        firstName: 'View',
        lastName: 'Only',
        email: 'viewer@northstar.test',
        status: 'active',
        temporaryPassword: 'ViewerPassword123!',
      })
      .expect(201);
    const roles = await authenticated(northstar)
      .get('/api/v1/roles')
      .expect(200);
    const viewerRole = roles.body.find(
      (role: { name: string }) => role.name === 'Viewer',
    );
    await authenticated(northstar)
      .put('/api/v1/users/' + createdUser.body.id + '/roles')
      .send({ roleIds: [viewerRole.id] })
      .expect(200);
    const viewer = await login(
      'northstar-test',
      'viewer@northstar.test',
      'ViewerPassword123!',
    );

    await authenticated(viewer)
      .post('/api/v1/contacts')
      .send({ displayName: 'Forbidden contact' })
      .expect(403);
  });

  function authenticated(session: Session) {
    const token = 'Bearer ' + session.accessToken;
    return {
      get: (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', token),
      post: (path: string) =>
        request(app.getHttpServer()).post(path).set('Authorization', token),
      put: (path: string) =>
        request(app.getHttpServer()).put(path).set('Authorization', token),
      patch: (path: string) =>
        request(app.getHttpServer()).patch(path).set('Authorization', token),
      delete: (path: string) =>
        request(app.getHttpServer()).delete(path).set('Authorization', token),
    };
  }

  async function onboard(name: string, slug: string, adminEmail: string) {
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .send({ name, slug, adminEmail, ...admin })
      .expect(201);
  }

  async function login(
    organizationSlug: string,
    email: string,
    password: string,
  ): Promise<Session> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ organizationSlug, email, password })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    return {
      accessToken: response.body.accessToken as string,
      refreshCookie: cookies[0].split(';')[0],
    };
  }
});
