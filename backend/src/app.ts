import express from 'express';
import cors from 'cors';
import path from 'path';
import { requestIdMiddleware } from './middlewares/requestId.middleware';
import authRoutes from './routes/auth.routes';
import programRoutes from './routes/program.routes';
import sessionRoutes from './routes/session.routes';
import uploadRoutes from './routes/upload.routes';
import auditRoutes from './routes/audit.routes';
import analyticsRoutes from './routes/analytics.routes';
import logger from './utils/logger';

const app = express();

// Enable Cross-Origin Resource Sharing
app.use(cors());

// Parse incoming request JSON payloads
app.use(express.json());

// Assign Request correlation IDs and AsyncLocalStorage store
app.use(requestIdMiddleware);

// Expose S3 mock folder statically to play audio/video files directly
app.use('/uploads', express.static(path.join(__dirname, '../../uploads')));

// Routes mounting
app.use('/api/auth', authRoutes);
app.use('/api/programs', programRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api', sessionRoutes);

// Global unhandled error handler middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Unhandled request error occurred', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal Server Error' });
});

// Fallback 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

export default app;
