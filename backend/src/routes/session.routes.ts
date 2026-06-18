import { Router } from 'express';
import express from 'express';
import { authenticate } from '../middlewares/auth.middleware';
import {
  getSessions,
  createSession,
  updateSession,
  deleteSession,
  reorderSessions,
  importSessions,
  getSession
} from '../controllers/session.controller';

const router = Router();

router.use(authenticate);

// Scoped Program Nested Routes
router.get('/programs/:programId/sessions', getSessions);
router.post('/programs/:programId/sessions', createSession);
router.put('/programs/:programId/sessions/reorder', reorderSessions);

// Raw body text parser middleware specifically for bulk CSV import files
router.post(
  '/programs/:programId/sessions/import',
  express.text({ type: 'text/csv', limit: '5mb' }),
  express.text({ type: 'text/plain', limit: '5mb' }),
  importSessions
);

// Scoped Session CRUD Routes
router.get('/sessions/:id', getSession);
router.put('/sessions/:id', updateSession);
router.delete('/sessions/:id', deleteSession);

export default router;
