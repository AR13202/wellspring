import { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { AuthenticatedRequest } from '../types';
import logger from '../utils/logger';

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

  const protocol = req.protocol;
  const host = req.get('host');
  
  // Point target upload path to local Express binary upload endpoint
  const uploadUrl = `${protocol}://${host}/api/uploads/local?key=${encodeURIComponent(fileKey)}`;
  
  // Expose file key under statically served folder
  const publicUrl = `${protocol}://${host}/uploads/${fileKey}`;

  logger.info('Generated mock presigned URL', { fileKey });
  return res.status(200).json({
    uploadUrl,
    mediaUrl: publicUrl
  });
}

/**
 * Acts as a mock S3 receiver. Reads the raw binary upload stream
 * and saves it into the local uploads directory.
 */
export async function handleLocalUpload(req: Request, res: Response) {
  const fileKey = req.query.key as string;

  if (!fileKey) {
    return res.status(400).json({ error: 'key query parameter is required' });
  }

  // Path traversal guard
  if (fileKey.includes('..')) {
    return res.status(400).json({ error: 'Invalid file key path' });
  }

  try {
    const uploadDir = path.join(__dirname, '../../../uploads');
    const targetPath = path.join(uploadDir, fileKey);

    // Ensure directory tree exists
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });

    const fileStream = fs.createWriteStream(targetPath);
    req.pipe(fileStream);

    req.on('end', () => {
      logger.info('Mock S3 file upload written successfully', { fileKey });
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
