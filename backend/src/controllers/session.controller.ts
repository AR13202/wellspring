import { Request, Response } from 'express';
import { PoolClient } from 'pg';
import { AuthenticatedRequest } from '../types';
import { runInTenantContext } from '../utils/db';
import { logAction } from './program.controller';
import { parseCSV, CSVRow } from '../utils/csv-parser';
import logger from '../utils/logger';

/**
 * Validates if a string is a correctly formatted URL.
 */
function isValidUrl(str: string): boolean {
  try {
    new URL(str);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Retrieves all sessions of a specific program sorted by their position.
 */
export async function getSessions(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { programId } = req.params;

  // Parse pagination params
  const paginate = req.query.paginate === 'true';
  const page = parseInt(req.query.page as string, 10) || 1;
  const limit = parseInt(req.query.limit as string, 10) || 10;
  const offset = (page - 1) * limit;

  try {
    const result = await runInTenantContext(tenantId, async (client) => {
      // Verify program belongs to tenant (implicit check via RLS)
      const progCheck = await client.query('SELECT id FROM programs WHERE id = $1', [programId]);
      if (progCheck.rows.length === 0) {
        return null;
      }

      if (paginate) {
        const countRes = await client.query('SELECT COUNT(*) FROM sessions WHERE program_id = $1', [programId]);
        const total = parseInt(countRes.rows[0].count, 10);

        const dbRes = await client.query(`
          SELECT id, program_id, title, duration, position, instructor_name, tags, media_url, description, created_at, updated_at
          FROM sessions
          WHERE program_id = $1
          ORDER BY position ASC
          LIMIT $2 OFFSET $3
        `, [programId, limit, offset]);

        return {
          sessions: dbRes.rows,
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        };
      } else {
        let queryStr = `
          SELECT id, program_id, title, duration, position, instructor_name, tags, media_url, description, created_at, updated_at
          FROM sessions
          WHERE program_id = $1
          ORDER BY position ASC
        `;
        const queryParams: any[] = [programId];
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

    if (result === null) {
      return res.status(404).json({ error: 'Program not found' });
    }

    return res.status(200).json(result);
  } catch (error) {
    logger.error('Failed to get sessions', { error, programId });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Creates a session at the end of the program's index list.
 */
export async function createSession(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { programId } = req.params;
  const { title, duration, instructor_name, tags, media_url, description } = req.body;

  if (!title || !duration || !instructor_name) {
    return res.status(400).json({ error: 'Missing required session fields' });
  }

  const durationSec = parseInt(duration, 10);
  if (isNaN(durationSec) || durationSec <= 0) {
    return res.status(400).json({ error: 'Duration must be a positive integer' });
  }

  if (media_url && !isValidUrl(media_url)) {
    return res.status(400).json({ error: 'Media URL must be a valid URL format' });
  }

  try {
    const session = await runInTenantContext(tenantId, async (client) => {
      // Verify program exists
      const progCheck = await client.query('SELECT id FROM programs WHERE id = $1', [programId]);
      if (progCheck.rows.length === 0) {
        return null;
      }

      // Check title uniqueness within the program (case-insensitive)
      const dupCheck = await client.query(
        'SELECT id FROM sessions WHERE program_id = $1 AND LOWER(title) = LOWER($2)',
        [programId, title.trim()]
      );
      if (dupCheck.rows.length > 0) {
        return { duplicate: true };
      }

      // Find max position
      const posRes = await client.query(`
        SELECT COALESCE(MAX(position), 0) AS max_pos 
        FROM sessions 
        WHERE program_id = $1
      `, [programId]);
      const nextPosition = parseInt(posRes.rows[0].max_pos, 10) + 1;

      // Insert session
      const insertRes = await client.query(`
        INSERT INTO sessions (tenant_id, program_id, title, duration, position, instructor_name, tags, media_url, description)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, program_id, title, duration, position, instructor_name, tags, media_url, description, created_at, updated_at
      `, [
        tenantId,
        programId,
        title.trim(),
        durationSec,
        nextPosition,
        instructor_name,
        tags || [],
        media_url || null,
        description || null
      ]);

      const newSession = insertRes.rows[0];

      // Audit Log
      await logAction(client, tenantId, tenantId, 'CREATE_SESSION', 'SESSION', newSession.id, {
        title: newSession.title,
        program_id: programId
      });

      return newSession;
    });

    if (session === null) {
      return res.status(404).json({ error: 'Program not found' });
    }

    if ('duplicate' in session) {
      return res.status(400).json({ error: 'A session with this title already exists in the program' });
    }

    logger.info('Session created successfully', { sessionId: session.id });
    return res.status(201).json(session);
  } catch (error) {
    logger.error('Failed to create session', { error });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Updates a session details.
 */
export async function updateSession(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { id } = req.params;
  const { title, duration, instructor_name, tags, media_url, description } = req.body;

  if (!title || !duration || !instructor_name) {
    return res.status(400).json({ error: 'Missing required session fields' });
  }

  const durationSec = parseInt(duration, 10);
  if (isNaN(durationSec) || durationSec <= 0) {
    return res.status(400).json({ error: 'Duration must be a positive integer' });
  }

  if (media_url && !isValidUrl(media_url)) {
    return res.status(400).json({ error: 'Media URL must be a valid URL format' });
  }

  try {
    const session = await runInTenantContext(tenantId, async (client) => {
      // Verify existence
      const checkRes = await client.query('SELECT id, program_id FROM sessions WHERE id = $1', [id]);
      if (checkRes.rows.length === 0) {
        return null;
      }
      const programId = checkRes.rows[0].program_id;

      // Check title uniqueness within the program (excluding this session)
      const dupCheck = await client.query(
        'SELECT id FROM sessions WHERE program_id = $1 AND LOWER(title) = LOWER($2) AND id != $3',
        [programId, title.trim(), id]
      );
      if (dupCheck.rows.length > 0) {
        return { duplicate: true };
      }

      const dbRes = await client.query(`
        UPDATE sessions
        SET title = $1, duration = $2, instructor_name = $3, tags = $4, media_url = $5, description = $6, updated_at = NOW()
        WHERE id = $7
        RETURNING id, program_id, title, duration, position, instructor_name, tags, media_url, description, created_at, updated_at
      `, [title.trim(), durationSec, instructor_name, tags || [], media_url || null, description || null, id]);

      const updatedSession = dbRes.rows[0];

      // Audit Log
      await logAction(client, tenantId, tenantId, 'UPDATE_SESSION', 'SESSION', updatedSession.id, {
        title: updatedSession.title,
        program_id: updatedSession.program_id
      });

      return updatedSession;
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    if ('duplicate' in session) {
      return res.status(400).json({ error: 'A session with this title already exists in the program' });
    }

    logger.info('Session updated successfully', { sessionId: id });
    return res.status(200).json(session);
  } catch (error) {
    logger.error('Failed to update session', { error, id });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Deletes a session and shifts subsequent items' positions down.
 */
export async function deleteSession(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { id } = req.params;

  try {
    const deleted = await runInTenantContext(tenantId, async (client) => {
      // Find session to get position and programId
      const checkRes = await client.query('SELECT program_id, position, title FROM sessions WHERE id = $1', [id]);
      if (checkRes.rows.length === 0) {
        return null;
      }

      const { program_id, position, title } = checkRes.rows[0];

      // Delete session
      await client.query('DELETE FROM sessions WHERE id = $1', [id]);

      // Reorder later positions down by 1
      await client.query(`
        UPDATE sessions 
        SET position = position - 1 
        WHERE program_id = $1 AND position > $2
      `, [program_id, position]);

      // Audit Log
      await logAction(client, tenantId, tenantId, 'DELETE_SESSION', 'SESSION', id, {
        title,
        program_id
      });

      return { id, title, program_id };
    });

    if (!deleted) {
      return res.status(404).json({ error: 'Session not found' });
    }

    logger.info('Session deleted successfully', { sessionId: id });
    return res.status(200).json({ message: 'Session deleted successfully', session: deleted });
  } catch (error) {
    logger.error('Failed to delete session', { error, id });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Reorders the sessions within a program to match a client-provided list.
 */
export async function reorderSessions(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { programId } = req.params;
  const { sessionIds, startIndex } = req.body;

  if (!Array.isArray(sessionIds)) {
    return res.status(400).json({ error: 'sessionIds must be an array of session UUID strings' });
  }

  const startPos = parseInt(startIndex, 10) || 0;

  try {
    const result = await runInTenantContext(tenantId, async (client) => {
      // Verify program belongs to tenant
      const checkRes = await client.query('SELECT id FROM programs WHERE id = $1', [programId]);
      if (checkRes.rows.length === 0) {
        return { error: 'Program not found' };
      }

      // Reorder sessions in database using index + 1 + startPos
      for (let index = 0; index < sessionIds.length; index++) {
        const sessionId = sessionIds[index];
        await client.query(`
          UPDATE sessions 
          SET position = $1 
          WHERE id = $2 AND program_id = $3
        `, [startPos + index + 1, sessionId, programId]);
      }

      // Write Audit Log
      await logAction(client, tenantId, tenantId, 'REORDER_SESSIONS', 'PROGRAM', programId, {
        count: sessionIds.length,
        startIndex: startPos
      });

      return { success: true };
    });

    if ('error' in result) {
      return res.status(404).json({ error: result.error });
    }

    logger.info('Sessions reordered successfully', { programId });
    return res.status(200).json({ message: 'Sessions reordered successfully' });
  } catch (error) {
    logger.error('Failed to reorder sessions', { error, programId });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Handles idempotent bulk import of sessions from a raw CSV body text.
 */
export async function importSessions(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { programId } = req.params;
  const idempotencyKey = req.headers['x-idempotency-key'] as string;

  if (!idempotencyKey) {
    return res.status(400).json({ error: 'x-idempotency-key header is required for imports' });
  }

  try {
    // 1. Check if the idempotency key has already been processed (using global transaction to check first)
    const idempotencyCheck = await runInTenantContext(tenantId, async (client) => {
      const dbRes = await client.query(`
        SELECT response_status, response_body 
        FROM idempotency_keys 
        WHERE client_idempotency_key = $1
      `, [idempotencyKey]);

      if (dbRes.rows.length > 0) {
        return dbRes.rows[0];
      }
      return null;
    });

    if (idempotencyCheck) {
      logger.info('Returning cached response for idempotency key', { idempotencyKey });
      return res.status(idempotencyCheck.response_status).json(idempotencyCheck.response_body);
    }

    // 2. Parse the body text as CSV
    const csvText = req.body;
    if (!csvText || typeof csvText !== 'string') {
      return res.status(400).json({ error: 'Invalid body: CSV content must be text/plain' });
    }

    let parsedRows: CSVRow[];
    try {
      parsedRows = await parseCSV(csvText);
    } catch (err) {
      return res.status(400).json({ error: 'Failed to parse CSV syntax' });
    }

    // 3. Validate overall CSV constraints
    if (parsedRows.length === 0) {
      return res.status(400).json({ error: 'CSV file contains no records' });
    }

    if (parsedRows.length > 1000) {
      return res.status(400).json({ error: 'CSV file exceeds the limit of 1000 rows' });
    }

    // Fetch existing session titles for this program to check for clashes
    const existingTitles = await runInTenantContext(tenantId, async (client) => {
      const progCheck = await client.query('SELECT id FROM programs WHERE id = $1', [programId]);
      if (progCheck.rows.length === 0) {
        return null;
      }
      const dbRes = await client.query('SELECT title FROM sessions WHERE program_id = $1', [programId]);
      return new Set(dbRes.rows.map((r: { title: string }) => r.title.toLowerCase()));
    });

    if (existingTitles === null) {
      return res.status(404).json({ error: 'Program not found' });
    }

    // 4. Validate row fields and collect validation errors
    const errors: Array<{ row: number; field: string; value: string; reason: string }> = [];

    // Track seen titles in the CSV to detect intra-CSV duplicates
    const csvSeenTitles = new Map<string, number[]>(); // title -> array of row numbers
    parsedRows.forEach((row, idx) => {
      const title = row.title?.trim();
      if (title) {
        const lowerTitle = title.toLowerCase();
        if (!csvSeenTitles.has(lowerTitle)) {
          csvSeenTitles.set(lowerTitle, []);
        }
        csvSeenTitles.get(lowerTitle)!.push(idx + 2); // Row numbers (1-indexed + header)
      }
    });

    const validatedRows = parsedRows.map((row, idx) => {
      const rowIndex = idx + 2; // Row number in CSV file
      const title = row.title?.trim();
      const instructorName = row.instructor_name?.trim();
      const durationStr = row.duration?.trim();
      const tagsStr = row.tags?.trim();
      const mediaUrl = row.media_url?.trim();
      const description = row.description?.trim();

      if (!title) {
        errors.push({ row: rowIndex, field: 'title', value: '', reason: 'Title is required' });
      } else if (title.length > 255) {
        errors.push({ row: rowIndex, field: 'title', value: title, reason: 'Title exceeds 255 characters' });
      } else {
        // Check duplicate within the CSV itself
        const rowsWithThisTitle = csvSeenTitles.get(title.toLowerCase());
        if (rowsWithThisTitle && rowsWithThisTitle.length > 1) {
          errors.push({
            row: rowIndex,
            field: 'title',
            value: title,
            reason: `Title is duplicated in the CSV (found on rows: ${rowsWithThisTitle.join(', ')})`
          });
        }
        // Check duplicate against the database
        if (existingTitles.has(title.toLowerCase())) {
          errors.push({
            row: rowIndex,
            field: 'title',
            value: title,
            reason: 'A session with this title already exists in the program'
          });
        }
      }

      if (!instructorName) {
        errors.push({ row: rowIndex, field: 'instructor_name', value: '', reason: 'Instructor name is required' });
      } else if (instructorName.length > 255) {
        errors.push({ row: rowIndex, field: 'instructor_name', value: instructorName, reason: 'Instructor name exceeds 255 characters' });
      }

      let durationVal = 0;
      if (!durationStr) {
        errors.push({ row: rowIndex, field: 'duration', value: '', reason: 'Duration is required' });
      } else {
        durationVal = parseInt(durationStr, 10);
        if (isNaN(durationVal) || durationVal <= 0) {
          errors.push({ row: rowIndex, field: 'duration', value: durationStr, reason: 'Duration must be a positive integer' });
        }
      }

      if (mediaUrl && !isValidUrl(mediaUrl)) {
        errors.push({ row: rowIndex, field: 'media_url', value: mediaUrl, reason: 'Media URL must be a valid URL format' });
      }

      // Parse tags
      const tags = tagsStr ? tagsStr.split(',').map(t => t.trim()).filter(Boolean) : [];

      return {
        title: title || '',
        duration: durationVal,
        instructor_name: instructorName || '',
        tags,
        media_url: mediaUrl || null,
        description: description || null
      };
    });

    // 5. If there are validation errors, return detailed reports
    if (errors.length > 0) {
      const errorBody = { success: false, errors };
      // Cache the validation failure under this idempotency key
      await runInTenantContext(tenantId, async (client) => {
        await client.query(`
          INSERT INTO idempotency_keys (tenant_id, client_idempotency_key, response_status, response_body)
          VALUES ($1, $2, $3, $4)
        `, [tenantId, idempotencyKey, 400, JSON.stringify(errorBody)]);
      });
      return res.status(400).json(errorBody);
    }

    // 6. Execute insertion inside database transaction with RLS enabled
    const finalResult = await runInTenantContext(tenantId, async (client) => {
      // Find max position
      const posRes = await client.query('SELECT COALESCE(MAX(position), 0) AS max_pos FROM sessions WHERE program_id = $1', [programId]);
      let currentMax = parseInt(posRes.rows[0].max_pos, 10);

      // Batch insert sessions
      for (const validRow of validatedRows) {
        currentMax++;
        await client.query(`
          INSERT INTO sessions (tenant_id, program_id, title, duration, position, instructor_name, tags, media_url, description)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        `, [
          tenantId,
          programId,
          validRow.title,
          validRow.duration,
          currentMax,
          validRow.instructor_name,
          validRow.tags,
          validRow.media_url,
          validRow.description
        ]);
      }

      // Fetch program details for log
      const progCheck = await client.query('SELECT name FROM programs WHERE id = $1', [programId]);
      const programName = progCheck.rows[0].name;

      // Log the bulk action
      await logAction(client, tenantId, tenantId, 'IMPORT_SESSIONS', 'PROGRAM', programId, {
        program_name: programName,
        count: validatedRows.length
      });

      // Save idempotency key success status
      const responseBody = { success: true, count: validatedRows.length };
      await client.query(`
        INSERT INTO idempotency_keys (tenant_id, client_idempotency_key, response_status, response_body)
        VALUES ($1, $2, $3, $4)
      `, [tenantId, idempotencyKey, 201, JSON.stringify(responseBody)]);

      return responseBody;
    });

    logger.info('CSV Sessions imported successfully', { programId, count: finalResult.count });
    return res.status(201).json(finalResult);
  } catch (error) {
    logger.error('Failed to import CSV sessions', { error, programId });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * Retrieves a single session detail by its ID.
 */
export async function getSession(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.creator!.id;
  const { id } = req.params;

  try {
    const session = await runInTenantContext(tenantId, async (client) => {
      const dbRes = await client.query(`
        SELECT id, program_id, title, duration, position, instructor_name, tags, media_url, description, created_at, updated_at
        FROM sessions
        WHERE id = $1
      `, [id]);

      if (dbRes.rows.length === 0) {
        return null;
      }
      return dbRes.rows[0];
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    return res.status(200).json(session);
  } catch (error) {
    logger.error('Failed to get session', { error, id });
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
