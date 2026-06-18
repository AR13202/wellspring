import { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { AuthenticatedRequest } from '../types';
import logger from '../utils/logger';

// HMAC generation helper using JWT_SECRET
function generateHmacSignature(fileKey: string, expires: number, tenantId: string): string {
  const secret = process.env.JWT_SECRET || 'fallback_jwt_signing_secret_key';
  const message = `${fileKey}:${expires}:${tenantId}`;
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

/**
 * Generates a mock pre-signed PUT URL.
 * Maps upload actions to a local endpoint to write files directly.
 */
export async function getPresignedUrl(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { filename } = req.query;

  if (!filename) {
    return res.status(400).json({ error: 'filename query parameter is required' });
  }

  const uuid = crypto.randomUUID();
  const fileKey = `tenants/${tenantId}/sessions/${uuid}-${filename}`;

  // 15-minute expiration timestamp
  const expires = Date.now() + 15 * 60 * 1000;
  const signature = generateHmacSignature(fileKey, expires, tenantId);

  const protocol = req.protocol;
  const host = req.get('host');
  
  // Point target upload path to local Express binary upload endpoint with signature parameters
  const uploadUrl = `${protocol}://${host}/api/uploads/local?key=${encodeURIComponent(fileKey)}&expires=${expires}&tenantId=${tenantId}&signature=${signature}`;
  
  // Expose file key under statically served folder
  const publicUrl = `${protocol}://${host}/uploads/${fileKey}`;

  logger.info('Generated secure mock presigned URL', { fileKey, expires });
  return res.status(200).json({
    uploadUrl,
    mediaUrl: publicUrl
  });
}

/**
 * Acts as a mock S3 receiver. Reads the raw binary upload stream
 * and saves it into the local uploads directory after validating the signature and expiration.
 */
export async function handleLocalUpload(req: Request, res: Response) {
  const fileKey = req.query.key as string;
  const expiresStr = req.query.expires as string;
  const tenantId = req.query.tenantId as string;
  const signature = req.query.signature as string;

  if (!fileKey || !expiresStr || !tenantId || !signature) {
    logger.warn('Blocked upload attempt: Missing signature query parameters');
    return res.status(400).json({ error: 'Missing security verification parameters' });
  }

  // Path traversal guard
  if (fileKey.includes('..')) {
    return res.status(400).json({ error: 'Invalid file key path' });
  }

  // 1. Verify URL expiration
  const expires = Number(expiresStr);
  if (isNaN(expires) || Date.now() > expires) {
    logger.warn('Blocked upload attempt: Presigned URL expired', { fileKey, expires });
    return res.status(403).json({ error: 'Presigned URL has expired' });
  }

  // 2. Verify signature validity
  const expectedSignature = generateHmacSignature(fileKey, expires, tenantId);
  if (signature !== expectedSignature) {
    logger.warn('Blocked upload attempt: Invalid signature token', { fileKey });
    return res.status(403).json({ error: 'Invalid presigned URL signature' });
  }

  try {
    const uploadDir = path.join(__dirname, '../../../uploads');
    const targetPath = path.join(uploadDir, fileKey);

    // Ensure directory tree exists
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });

    const fileStream = fs.createWriteStream(targetPath);
    req.pipe(fileStream);

    req.on('end', () => {
      logger.info('Secure mock S3 file upload written successfully', { fileKey });
      return res.status(200).send('OK');
    });

    req.on('error', (err) => {
      logger.error('Failed to write mock S3 file stream', { error: err });
      return res.status(500).json({ error: 'File stream write failed' });
    });
  } catch (error) {
    logger.error('Mock S3 upload exception occurred', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
