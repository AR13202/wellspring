import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { runTransaction } from '../utils/db';
import logger from '../utils/logger';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkeywellspringcms2026';

/**
 * Handles creator sign up.
 * Hashes passwords and creates a new tenant space.
 */
export async function signup(req: Request, res: Response) {
  const { email, password, brand_name, creator_name, creator_profile_image } = req.body;

  if (!email || !password || !brand_name || !creator_name) {
    return res.status(400).json({ error: 'Missing required signup fields' });
  }

  try {
    const result = await runTransaction(async (client) => {
      // Check if email already exists in DB
      const existing = await client.query('SELECT id FROM creators WHERE email = $1', [email.toLowerCase()]);
      if (existing.rows.length > 0) {
        return { error: 'Email address already registered' };
      }

      // Hash password using bcrypt
      const passwordHash = await bcrypt.hash(password, 10);

      // Save creator details
      const insertRes = await client.query(`
        INSERT INTO creators (email, password_hash, brand_name, creator_name, creator_profile_image)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, email, brand_name, creator_name, creator_profile_image;
      `, [email.toLowerCase(), passwordHash, brand_name, creator_name, creator_profile_image || null]);

      const creator = insertRes.rows[0];

      // Sign JWT token
      const token = jwt.sign({
        id: creator.id,
        email: creator.email,
        brandName: creator.brand_name,
        creatorName: creator.creator_name,
        creatorProfileImage: creator.creator_profile_image
      }, JWT_SECRET, { expiresIn: '24h' });

      return { token, creator };
    });

    if ('error' in result) {
      return res.status(400).json({ error: result.error });
    }

    logger.info('Creator signed up successfully', { creatorId: result.creator.id });
    return res.status(201).json(result);
  } catch (error) {
    logger.error('Signup error', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Handles creator login.
 * Validates credentials and returns JWT token.
 */
export async function login(req: Request, res: Response) {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const result = await runTransaction(async (client) => {
      const dbRes = await client.query(`
        SELECT id, email, password_hash, brand_name, creator_name, creator_profile_image 
        FROM creators 
        WHERE email = $1
      `, [email.toLowerCase()]);

      if (dbRes.rows.length === 0) {
        return { error: 'Invalid email or password' };
      }

      const creator = dbRes.rows[0];
      const valid = await bcrypt.compare(password, creator.password_hash);
      if (!valid) {
        return { error: 'Invalid email or password' };
      }

      // Sign JWT token
      const token = jwt.sign({
        id: creator.id,
        email: creator.email,
        brandName: creator.brand_name,
        creatorName: creator.creator_name,
        creatorProfileImage: creator.creator_profile_image
      }, JWT_SECRET, { expiresIn: '24h' });

      return {
        token,
        creator: {
          id: creator.id,
          email: creator.email,
          brand_name: creator.brand_name,
          creator_name: creator.creator_name,
          creator_profile_image: creator.creator_profile_image
        }
      };
    });

    if ('error' in result) {
      return res.status(401).json({ error: result.error });
    }

    logger.info('Creator logged in successfully', { creatorId: result.creator.id });
    return res.status(200).json(result);
  } catch (error) {
    logger.error('Login error', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Mock password reset request API.
 */
export async function passwordReset(req: Request, res: Response) {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }
  logger.info('Password reset requested (mocked)', { email });
  return res.status(200).json({ message: 'Password reset instructions sent.' });
}
