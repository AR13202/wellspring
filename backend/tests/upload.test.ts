import request from 'supertest';
import app from '../src/app';
import { clearDatabase, closePool } from './helper';
import crypto from 'crypto';

describe('Upload API (Presigned URLs & Mock S3 Uploads)', () => {
  let token: string;
  let tenantId: string;

  beforeAll(async () => {
    await clearDatabase();
    
    // Sign up a dummy creator to get auth token and tenant ID
    const res = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'uploader@wellspring.co',
        password: 'password123',
        brand_name: 'Upload Brand',
        creator_name: 'Upload Creator'
      });

    token = res.body.token;
    tenantId = res.body.creator.id;
  });

  afterAll(async () => {
    await closePool();
  });

  it('should generate a secure presigned URL with signature and expiration query parameters', async () => {
    const res = await request(app)
      .get('/api/uploads/presigned-url?filename=audio.mp3')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('uploadUrl');
    expect(res.body).toHaveProperty('mediaUrl');

    const uploadUrl = new URL(res.body.uploadUrl);
    expect(uploadUrl.searchParams.get('key')).toContain('audio.mp3');
    expect(uploadUrl.searchParams.get('tenantId')).toBe(tenantId);
    expect(uploadUrl.searchParams.get('expires')).not.toBeNull();
    expect(uploadUrl.searchParams.get('signature')).not.toBeNull();
  });

  it('should accept file upload with a valid signature and within expiration time', async () => {
    // 1. Get a valid presigned URL
    const presignedRes = await request(app)
      .get('/api/uploads/presigned-url?filename=valid.mp3')
      .set('Authorization', `Bearer ${token}`);

    const uploadUrl = new URL(presignedRes.body.uploadUrl);
    const key = uploadUrl.searchParams.get('key')!;
    const expires = uploadUrl.searchParams.get('expires')!;
    const sig = uploadUrl.searchParams.get('signature')!;

    // 2. Perform PUT request with raw mock file content
    const uploadRes = await request(app)
      .put(`/api/uploads/local?key=${encodeURIComponent(key)}&expires=${expires}&tenantId=${tenantId}&signature=${sig}`)
      .set('Content-Type', 'audio/mpeg')
      .send(Buffer.from('mock audio file contents'));

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.text).toBe('OK');
  });

  it('should reject file upload if security parameters are missing', async () => {
    const uploadRes = await request(app)
      .put('/api/uploads/local?key=test.mp3')
      .send(Buffer.from('mock content'));

    expect(uploadRes.status).toBe(400);
    expect(uploadRes.body.error).toContain('Missing security verification parameters');
  });

  it('should reject file upload if the signature is invalid', async () => {
    const presignedRes = await request(app)
      .get('/api/uploads/presigned-url?filename=invalid-sig.mp3')
      .set('Authorization', `Bearer ${token}`);

    const uploadUrl = new URL(presignedRes.body.uploadUrl);
    const key = uploadUrl.searchParams.get('key')!;
    const expires = uploadUrl.searchParams.get('expires')!;

    // Alter signature by changing one character
    const badSig = 'a' + uploadUrl.searchParams.get('signature')!.substring(1);

    const uploadRes = await request(app)
      .put(`/api/uploads/local?key=${encodeURIComponent(key)}&expires=${expires}&tenantId=${tenantId}&signature=${badSig}`)
      .send(Buffer.from('mock content'));

    expect(uploadRes.status).toBe(403);
    expect(uploadRes.body.error).toContain('Invalid presigned URL signature');
  });

  it('should reject file upload if the URL has expired', async () => {
    const presignedRes = await request(app)
      .get('/api/uploads/presigned-url?filename=expired.mp3')
      .set('Authorization', `Bearer ${token}`);

    const uploadUrl = new URL(presignedRes.body.uploadUrl);
    const key = uploadUrl.searchParams.get('key')!;
    const sig = uploadUrl.searchParams.get('signature')!;

    // Set expiration to a timestamp in the past
    const expiredTimestamp = Date.now() - 5000;

    // Use the old signature (which will be invalid since expires changed, but the check for expiration happens first)
    const uploadRes = await request(app)
      .put(`/api/uploads/local?key=${encodeURIComponent(key)}&expires=${expiredTimestamp}&tenantId=${tenantId}&signature=${sig}`)
      .send(Buffer.from('mock content'));

    expect(uploadRes.status).toBe(403);
    expect(uploadRes.body.error).toContain('Presigned URL has expired');
  });
});
