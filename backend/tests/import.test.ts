import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app';
import { clearDatabase, closePool } from './helper';

describe('Bulk CSV Import & Idempotency API', () => {
  let token: string;
  let programId: string;

  beforeEach(async () => {
    await clearDatabase();

    // Setup creator
    const creatorRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'importer@wellspring.co',
        password: 'password123',
        brand_name: 'Import Wellness',
        creator_name: 'Alex Rivera'
      });
    token = creatorRes.body.token;

    // Create a program
    const progRes = await request(app)
      .post('/api/programs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'CSV Test Program',
        description: 'Testing bulk imports'
      });
    programId = progRes.body.id;
  });

  afterAll(async () => {
    await closePool();
  });

  it('should successfully import valid sessions from CSV', async () => {
    const csvContent = [
      'title,duration,instructor_name,tags,media_url',
      'Morning Flow,1800,Alex Rivera,"yoga,morning",https://example.com/video1.mp4',
      'Evening Nidra,2700,Alex Rivera,"sleep,nidra",https://example.com/video2.mp4'
    ].join('\n');

    const key = crypto.randomUUID();

    const res = await request(app)
      .post(`/api/programs/${programId}/sessions/import`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-idempotency-key', key)
      .set('Content-Type', 'text/csv')
      .send(csvContent);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ success: true, count: 2 });

    // Verify written rows in DB
    const listRes = await request(app)
      .get(`/api/programs/${programId}/sessions`)
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.body.length).toBe(2);
    expect(listRes.body[0].title).toBe('Morning Flow');
    expect(listRes.body[1].title).toBe('Evening Nidra');
  });

  it('should protect imports from double-write via idempotency key', async () => {
    const csvContent = [
      'title,duration,instructor_name,tags,media_url',
      'Session A,1200,Alex Rivera,"meditation",https://example.com/video.mp4'
    ].join('\n');

    const key = 'test-idempotency-key';

    // First attempt
    const res1 = await request(app)
      .post(`/api/programs/${programId}/sessions/import`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-idempotency-key', key)
      .set('Content-Type', 'text/csv')
      .send(csvContent);
    expect(res1.status).toBe(201);

    // Second attempt with same key
    const res2 = await request(app)
      .post(`/api/programs/${programId}/sessions/import`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-idempotency-key', key)
      .set('Content-Type', 'text/csv')
      .send(csvContent);

    expect(res2.status).toBe(201);
    expect(res2.body).toEqual(res1.body);

    // Verify only ONE session was actually created in database
    const listRes = await request(app)
      .get(`/api/programs/${programId}/sessions`)
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.body.length).toBe(1);
  });

  it('should fail and return row-level validation errors for malformed fields', async () => {
    const csvContent = [
      'title,duration,instructor_name,tags,media_url',
      'Invalid Duration,abc,Alex Rivera,"yoga",https://example.com/video.mp4',
      'Missing Title,,Alex Rivera,"yoga",https://example.com/video.mp4'
    ].join('\n');

    const key = crypto.randomUUID();

    const res = await request(app)
      .post(`/api/programs/${programId}/sessions/import`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-idempotency-key', key)
      .set('Content-Type', 'text/csv')
      .send(csvContent);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.length).toBe(2);

    expect(res.body.errors[0]).toEqual(expect.objectContaining({
      row: 2,
      field: 'duration',
      value: 'abc'
    }));

    expect(res.body.errors[1]).toEqual(expect.objectContaining({
      row: 3,
      field: 'duration'
    }));
  });

  it('should immediately reject CSV containing more than 1000 rows', async () => {
    const headers = 'title,duration,instructor_name,tags,media_url\n';
    const row = 'Flow,1800,Alex Rivera,"yoga",https://example.com/v.mp4\n';
    const csvContent = headers + row.repeat(1001); // 1001 rows

    const key = crypto.randomUUID();

    const res = await request(app)
      .post(`/api/programs/${programId}/sessions/import`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-idempotency-key', key)
      .set('Content-Type', 'text/csv')
      .send(csvContent);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('limit of 1000 rows');
  });
});
