import fs from 'fs';
import path from 'path';
import { Client } from 'pg';
import { pool } from '../config/database';
import logger from '../utils/logger';

async function ensureDatabaseExists() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: 'postgres' // Connect to default pg admin database
  });

  try {
    await client.connect();
    const dbName = process.env.DB_NAME || 'wellspring';
    const appUser = process.env.DB_APP_USER || 'wellspring_app';
    const appPassword = process.env.DB_APP_PASSWORD || 'wellspring_app_pass';

    // Ensure the non-superuser application role exists
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${appUser}') THEN
          CREATE ROLE ${appUser} WITH LOGIN PASSWORD '${appPassword}';
        END IF;
      END
      $$;
    `);
    logger.info(`Ensured application role "${appUser}" exists.`);

    // Check if the database exists
    const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (res.rows.length === 0) {
      logger.info(`Database "${dbName}" does not exist. Creating...`);
      // CREATE DATABASE cannot be executed inside a transaction block
      await client.query(`CREATE DATABASE "${dbName}" OWNER ${appUser}`);
      logger.info(`Database "${dbName}" created successfully with owner ${appUser}.`);
    } else {
      logger.info(`Database "${dbName}" already exists. Ensuring owner is ${appUser}.`);
      await client.query(`ALTER DATABASE "${dbName}" OWNER TO ${appUser}`);
    }
  } catch (error) {
    logger.error('Failed to verify or create database', { error });
    throw error;
  } finally {
    await client.end();
  }
}

async function runMigrations() {
  try {
    // Ensure target database exists first
    await ensureDatabaseExists();

    const client = await pool.connect();
    try {
      // Create migrations tracker table if it doesn't exist
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version VARCHAR(255) PRIMARY KEY,
          run_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
      `);

      // Get previously run migrations
      const { rows } = await client.query('SELECT version FROM schema_migrations');
      const applied = new Set(rows.map((r: { version: string }) => r.version));

      // Resolve migrations folder path
      const migrationsDir = path.join(__dirname, '../../migrations');
      const files = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort();

      for (const file of files) {
        if (applied.has(file)) {
          logger.info(`Migration already applied: ${file}`);
          continue;
        }

        logger.info(`Applying migration: ${file}`);
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

        // Run migration SQL file inside a transaction
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
          await client.query('COMMIT');
          logger.info(`Migration applied successfully: ${file}`);
        } catch (err) {
          await client.query('ROLLBACK');
          logger.error(`Migration failed: ${file}`, { error: err });
          throw err;
        }
      }
      logger.info('All migrations checked and executed.');
    } finally {
      client.release();
    }
  } catch (err) {
    logger.error('Failed to run migrations', { error: err });
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigrations();
