import { PoolClient } from 'pg';
import { pool } from '../config/database';
import logger from './logger';

/**
 * Runs a transactional block of queries with PostgreSQL Row-Level Security (RLS) enabled.
 * Automatically scopes the session/transaction to the active creator's ID.
 */
export async function runInTenantContext<T>(
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Set dynamic tenant context for RLS policies
    await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Database transaction failed inside tenant context', { error, tenantId });
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Runs a generic database transaction.
 * Used for operations that do not require RLS (e.g. signup, checking credentials during login).
 */
export async function runTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Database transaction failed', { error });
    throw error;
  } finally {
    client.release();
  }
}
