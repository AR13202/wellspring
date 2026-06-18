import request from 'supertest';
import app from '../src/app';
import { clearDatabase, closePool } from './helper';

describe('Data Layer Tenant Isolation API', () => {
  let tokenA: string;
  let tokenB: string;
  let programIdA: string;
  let sessionIdA: string;

  beforeEach(async () => {
    await clearDatabase();

    // 1. Sign up Creator A (Alex)
    const creatorARes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'alex@wellspring.co',
        password: 'password123',
        brand_name: 'Alex Space',
        creator_name: 'Alex Rivera'
      });
    tokenA = creatorARes.body.token;

    // 2. Sign up Creator B (Sarah)
    const creatorBRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'sarah@wellspring.co',
        password: 'password123',
        brand_name: 'Sarah Space',
        creator_name: 'Sarah Chen'
      });
    tokenB = creatorBRes.body.token;

    // 3. Creator A creates a Program
    const progRes = await request(app)
      .post('/api/programs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Alex Yoga Basics',
        description: 'Serene yoga lessons'
      });
    programIdA = progRes.body.id;

    // 4. Creator A creates a Session
    const sessRes = await request(app)
      .post(`/api/programs/${programIdA}/sessions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Alex Intro Session',
        duration: 900,
        instructor_name: 'Alex Rivera',
        tags: ['basic']
      });
    sessionIdA = sessRes.body.id;
  });

  afterAll(async () => {
    await closePool();
  });

  it('rejects cross-tenant program access', async () => {
    // Creator B attempts to read Creator A's program details
    const getRes = await request(app)
      .get(`/api/programs/${programIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    
    // Expect 404 or DB error (our code returns 404 because RLS filters out rows)
    expect(getRes.status).toBe(404);
    expect(getRes.body.error).toContain('not found');

    // Creator B attempts to update Creator A's program details
    const putRes = await request(app)
      .put(`/api/programs/${programIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        name: 'Hijacked Name',
        description: 'Exploit attempt'
      });

    expect(putRes.status).toBe(404);
  });

  it('rejects cross-tenant session access', async () => {
    // Creator B attempts to query Creator A's sessions
    const getRes = await request(app)
      .get(`/api/programs/${programIdA}/sessions`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(getRes.status).toBe(404);

    // Creator B attempts to modify Creator A's session
    const putRes = await request(app)
      .put(`/api/sessions/${sessionIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Hijacked Session Title',
        duration: 1200,
        instructor_name: 'Hacker'
      });

    expect(putRes.status).toBe(404);

    // Creator B attempts to delete Creator A's session
    const deleteRes = await request(app)
      .delete(`/api/sessions/${sessionIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(deleteRes.status).toBe(404);
  });

  it('rejects cross-tenant audit log access', async () => {
    // Creator A creates a second program to generate audit log records
    await request(app)
      .post('/api/programs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Alex Advanced Flow',
        description: 'Advanced yoga sequences'
      });

    // Creator B makes a program to generate their own logs
    await request(app)
      .post('/api/programs')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        name: 'Sarah Meditation',
        description: 'Guided quietness'
      });

    // Creator B queries audit logs
    const res = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);

    // Verify Creator B's audit logs DO NOT contain Creator A's program details or IDs
    for (const log of res.body) {
      // Creator B should only see their own logs
      expect(log.target_id).not.toBe(programIdA);
      expect(log.target_id).not.toBe(sessionIdA);
    }
  });
});
