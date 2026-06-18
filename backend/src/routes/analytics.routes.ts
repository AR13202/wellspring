import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware';
import { getAnalytics } from '../controllers/analytics.controller';

const router = Router();

router.get('/', authenticate, getAnalytics);

export default router;
