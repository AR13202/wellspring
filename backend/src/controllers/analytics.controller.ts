import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { runInTenantContext } from '../utils/db';
import logger from '../utils/logger';

/**
 * Calculates and returns dynamic dashboard metrics.
 * Uses optimized SQL queries inside the tenant RLS context.
 */
export async function getAnalytics(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;

  try {
    const metrics = await runInTenantContext(tenantId, async (client) => {
      const dbRes = await client.query(`
        SELECT 
          (SELECT COUNT(*)::int FROM programs) AS programs_count,
          (SELECT COUNT(*)::int FROM sessions) AS sessions_count,
          (SELECT COUNT(*)::int FROM audit_logs) AS logs_count
      `);
      return dbRes.rows[0];
    });

    return res.status(200).json(metrics);
  } catch (error) {
    logger.error('Failed to get dashboard metrics', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
