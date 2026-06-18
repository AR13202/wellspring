import { Response } from 'express';
import { PoolClient } from 'pg';
import { AuthenticatedRequest } from '../types';
import { runInTenantContext } from '../utils/db';
import logger from '../utils/logger';

/**
 * Utility function to write transaction-safe audit logs.
 */
export async function logAction(
  client: PoolClient,
  tenantId: string,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, any>
) {
  await client.query(`
    INSERT INTO audit_logs (tenant_id, actor_id, action, target_type, target_id, details)
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [tenantId, actorId, action, targetType, targetId, JSON.stringify(details)]);
}

/**
 * Returns all programs for the authenticated creator.
 */
export async function getPrograms(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  try {
    const programs = await runInTenantContext(tenantId, async (client) => {
      const dbRes = await client.query(`
        SELECT p.id, p.name, p.description, p.cover_img, p.created_at, p.updated_at,
               (SELECT COUNT(*)::int FROM sessions s WHERE s.program_id = p.id) AS session_count
        FROM programs p
        ORDER BY p.name ASC
      `);
      return dbRes.rows;
    });
    return res.status(200).json(programs);
  } catch (error) {
    logger.error('Failed to get programs', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Retrieves a single program by ID.
 */
export async function getProgramById(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { id } = req.params;
  try {
    const program = await runInTenantContext(tenantId, async (client) => {
      const dbRes = await client.query(`
        SELECT id, name, description, cover_img, created_at, updated_at
        FROM programs 
        WHERE id = $1
      `, [id]);
      return dbRes.rows[0];
    });

    if (!program) {
      return res.status(404).json({ error: 'Program not found' });
    }
    return res.status(200).json(program);
  } catch (error) {
    logger.error('Failed to get program by ID', { error, id });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Creates a new program.
 */
export async function createProgram(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { name, description, cover_img } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Program name is required' });
  }

  try {
    const program = await runInTenantContext(tenantId, async (client) => {
      const dbRes = await client.query(`
        INSERT INTO programs (tenant_id, name, description, cover_img)
        VALUES ($1, $2, $3, $4)
        RETURNING id, name, description, cover_img, created_at, updated_at
      `, [tenantId, name, description || null, cover_img || null]);

      const newProg = dbRes.rows[0];

      // Write audit log
      await logAction(client, tenantId, tenantId, 'CREATE_PROGRAM', 'PROGRAM', newProg.id, { name: newProg.name });

      return newProg;
    });

    logger.info('Program created successfully', { programId: program.id });
    return res.status(201).json(program);
  } catch (error) {
    logger.error('Failed to create program', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Updates an existing program.
 */
export async function updateProgram(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { id } = req.params;
  const { name, description, cover_img } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Program name is required' });
  }

  try {
    const program = await runInTenantContext(tenantId, async (client) => {
      // First verify existence (RLS will filter out other tenants' programs)
      const checkRes = await client.query('SELECT id, name FROM programs WHERE id = $1', [id]);
      if (checkRes.rows.length === 0) {
        return null;
      }

      const dbRes = await client.query(`
        UPDATE programs 
        SET name = $1, description = $2, cover_img = $3, updated_at = NOW()
        WHERE id = $4
        RETURNING id, name, description, cover_img, created_at, updated_at
      `, [name, description || null, cover_img || null, id]);

      const updatedProg = dbRes.rows[0];

      // Write audit log
      await logAction(client, tenantId, tenantId, 'UPDATE_PROGRAM', 'PROGRAM', updatedProg.id, { name: updatedProg.name });

      return updatedProg;
    });

    if (!program) {
      return res.status(404).json({ error: 'Program not found' });
    }

    logger.info('Program updated successfully', { programId: program.id });
    return res.status(200).json(program);
  } catch (error) {
    logger.error('Failed to update program', { error, id });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Deletes a program and its cascaded sessions.
 */
export async function deleteProgram(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { id } = req.params;

  try {
    const deleted = await runInTenantContext(tenantId, async (client) => {
      // Verify program exists
      const checkRes = await client.query('SELECT id, name FROM programs WHERE id = $1', [id]);
      if (checkRes.rows.length === 0) {
        return null;
      }

      const programName = checkRes.rows[0].name;

      // Delete program (cascades sessions in database)
      await client.query('DELETE FROM programs WHERE id = $1', [id]);

      // Write audit log
      await logAction(client, tenantId, tenantId, 'DELETE_PROGRAM', 'PROGRAM', id, { name: programName });

      return { id, name: programName };
    });

    if (!deleted) {
      return res.status(404).json({ error: 'Program not found' });
    }

    logger.info('Program deleted successfully', { programId: id });
    return res.status(200).json({ message: 'Program deleted successfully', program: deleted });
  } catch (error) {
    logger.error('Failed to delete program', { error, id });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
