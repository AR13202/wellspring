import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticatedRequest } from '../types';
import { requestContextStorage } from '../utils/context';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkeywellspringcms2026';

/**
 * Middleware to authenticate requests via JWT Bearer Token.
 * Also binds the creator's ID (tenant_id) to the active thread-local storage context.
 */
export function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      id: string;
      email: string;
      brandName: string;
      creatorName: string;
      creatorProfileImage?: string;
    };

    req.creator = {
      id: decoded.id,
      email: decoded.email,
      brandName: decoded.brandName,
      creatorName: decoded.creatorName,
      creatorProfileImage: decoded.creatorProfileImage,
    };

    // Update current store with active tenant ID
    const currentStore = requestContextStorage.getStore();
    if (currentStore) {
      currentStore.tenantId = decoded.id;
    }

    next();
  } catch (error) {
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
}
