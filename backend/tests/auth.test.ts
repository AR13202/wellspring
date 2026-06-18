import request from 'supertest';
import app from '../src/app';
import { clearDatabase, closePool } from './helper';

describe('Authentication API', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  afterAll(async () => {
    await closePool();
  });

  it('should successfully sign up a new creator', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'test@wellspring.co',
        password: 'password123',
        brand_name: 'Test Brand',
        creator_name: 'Test Creator',
        creator_profile_image: 'https://example.com/logo.png'
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body.creator).toHaveProperty('id');
    expect(res.body.creator.email).toBe('test@wellspring.co');
  });

  it('should fail to sign up with an existing email', async () => {
    const payload = {
      email: 'test@wellspring.co',
      password: 'password123',
      brand_name: 'Test Brand',
      creator_name: 'Test Creator'
    };

    await request(app).post('/api/auth/signup').send(payload);
    const res = await request(app).post('/api/auth/signup').send(payload);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('already registered');
  });

  it('should log in a creator and return a JWT', async () => {
    const payload = {
      email: 'test@wellspring.co',
      password: 'password123',
      brand_name: 'Test Brand',
      creator_name: 'Test Creator'
    };

    await request(app).post('/api/auth/signup').send(payload);

    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'test@wellspring.co',
        password: 'password123'
      });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body.creator.email).toBe('test@wellspring.co');
  });
});
