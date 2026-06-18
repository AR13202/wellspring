import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { requestContextStorage } from '../utils/context';

/**
 * Middleware that assigns a unique request ID to each request
 * and initiates the AsyncLocalStorage execution store.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  res.setHeader('x-request-id', requestId);

  // Execute subsequent handlers within the context storage run scope
  requestContextStorage.run({ requestId }, () => {
    next();
  });
}
