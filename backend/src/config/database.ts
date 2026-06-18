import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

export const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_APP_USER || 'wellspring_app',
  password: process.env.DB_APP_PASSWORD || 'wellspring_app_pass',
  database: process.env.DB_NAME || 'wellspring',
});
