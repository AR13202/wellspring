import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware';
import { getPresignedUrl, handleLocalUpload } from '../controllers/upload.controller';

const router = Router();

// Retrieve pre-signed S3 mock URL (Authenticated)
router.get('/presigned-url', authenticate, getPresignedUrl);

// Mock S3 direct file receiver endpoint (Public, called by frontend using PUT method)
router.put('/local', handleLocalUpload);

export default router;
