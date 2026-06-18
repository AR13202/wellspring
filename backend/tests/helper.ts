import { pool } from '../src/config/database';

/**
 * Truncates all tables in the database to ensure a clean state for every test case.
 */
export async function clearDatabase() {
  const client = await pool.connect();
  try {
    await client.query('TRUNCATE creators, programs, sessions, audit_logs, idempotency_keys CASCADE;');
  } finally {
    client.release();
  }
}

/**
 * Gracefully shuts down the database connection pool.
 */
export async function closePool() {
  await pool.end();
}
