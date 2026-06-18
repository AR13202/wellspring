import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { runInTenantContext } from '../utils/db';
import logger from '../utils/logger';

/**
 * Returns filtered audit logs for the authenticated tenant.
 */
export async function getAuditLogs(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { startDate, endDate, action } = req.query;

  const paginate = req.query.paginate === 'true';
  const page = parseInt(req.query.page as string, 10) || 1;
  const limit = parseInt(req.query.limit as string, 10) || 20;
  const offset = (page - 1) * limit;

  try {
    const result = await runInTenantContext(tenantId, async (client) => {
      let filterQuery = '';
      const params: any[] = [];

      if (startDate) {
        params.push(startDate);
        filterQuery += ` AND timestamp >= $${params.length}`;
      }

      if (endDate) {
        params.push(endDate);
        filterQuery += ` AND timestamp <= $${params.length}`;
      }

      if (action) {
        params.push(action);
        filterQuery += ` AND action = $${params.length}`;
      }

      if (paginate) {
        const countRes = await client.query(`
          SELECT COUNT(*) FROM audit_logs WHERE 1=1 ${filterQuery}
        `, params);
        const total = parseInt(countRes.rows[0].count, 10);

        const paginatedParams = [...params, limit, offset];
        const dbRes = await client.query(`
          SELECT id, action, target_type, target_id, details, timestamp 
          FROM audit_logs 
          WHERE 1=1 ${filterQuery}
          ORDER BY timestamp DESC
          LIMIT $${paginatedParams.length - 1} OFFSET $${paginatedParams.length}
        `, paginatedParams);

        return {
          logs: dbRes.rows,
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        };
      } else {
        const queryParams = [...params];
        let queryStr = `
          SELECT id, action, target_type, target_id, details, timestamp 
          FROM audit_logs 
          WHERE 1=1 ${filterQuery}
          ORDER BY timestamp DESC
        `;
        if (req.query.limit) {
          queryParams.push(parseInt(req.query.limit as string, 10));
          queryStr += ` LIMIT $${queryParams.length}`;
        }
        if (req.query.offset) {
          queryParams.push(parseInt(req.query.offset as string, 10));
          queryStr += ` OFFSET $${queryParams.length}`;
        }
        const dbRes = await client.query(queryStr, queryParams);
        return dbRes.rows;
      }
    });

    return res.status(200).json(result);
  } catch (error) {
    logger.error('Failed to get audit logs', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
