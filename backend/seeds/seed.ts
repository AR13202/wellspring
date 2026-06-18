import bcrypt from 'bcryptjs';
import { pool } from '../src/config/database';
import logger from '../src/utils/logger';

async function seed() {
  const client = await pool.connect();
  try {
    // Check if database is already seeded
    const { rows } = await client.query('SELECT COUNT(*) FROM creators');
    if (parseInt(rows[0].count, 10) > 0) {
      if (process.argv.includes('--force')) {
        logger.info('Force flag detected. Truncating database before seeding...');
        await client.query('TRUNCATE creators, programs, sessions, audit_logs, idempotency_keys CASCADE;');
      } else {
        logger.info('Database already contains creators. Seeding aborted.');
        return;
      }
    }

    logger.info('Starting database seeding...');
    await client.query('BEGIN');

    // Default password hash for seed accounts
    const passwordHash = await bcrypt.hash('password123', 10);

    // Seed 2 Creators
    const creatorsRes = await client.query(`
      INSERT INTO creators (email, password_hash, brand_name, creator_name, creator_profile_image)
      VALUES 
        ('alex@wellspring.co', $1, 'Wellspring Wellness', 'Alex Rivera', 'https://lh3.googleusercontent.com/aida-public/AB6AXuA7El1Pc3knGXktzJiL8J3Qn3Dvu_SbfBQ0vrBxb18FGKhGCXKyypJqR0_7zLyOQSYQKT4uCLTas0G5XO8msdEay0bcfMVL6GnVNVIA6CyvqfOVJaEliDRINwUlzVmN3d9mkzyhE_lY0qonhyFfMrgH2blbeBKmAjwr3niy6yy9OIV76kcdeEEcEPSORwqr0LwlSyqJCLtn3JsWVjDXXVydpyYN4HsgAc6mKU6xf0s8PljsPsfLNHERKfKoIpp1B32C32McMGiVHxWy'),
        ('sarah@wellspring.co', $1, 'Clarity Yoga', 'Sarah Chen', 'https://lh3.googleusercontent.com/aida-public/AB6AXuA7El1Pc3knGXktzJiL8J3Qn3Dvu_SbfBQ0vrBxb18FGKhGCXKyypJqR0_7zLyOQSYQKT4uCLTas0G5XO8msdEay0bcfMVL6GnVNVIA6CyvqfOVJaEliDRINwUlzVmN3d9mkzyhE_lY0qonhyFfMrgH2blbeBKmAjwr3niy6yy9OIV76kcdeEEcEPSORwqr0LwlSyqJCLtn3JsWVjDXXVydpyYN4HsgAc6mKU6xf0s8PljsPsfLNHERKfKoIpp1B32C32McMGiVHxWy')
      RETURNING id, email, brand_name;
    `, [passwordHash]);

    const alexId = creatorsRes.rows[0].id;
    const sarahId = creatorsRes.rows[1].id;

    // Seed Programs for Alex (Creator 1)
    const alexPrograms = [
      {
        name: '30-Day Sleep Reset',
        description: 'Circadian rhythm alignment and evening restorative yoga.',
        cover_img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBU3axEpm5PMTpsjha78we6bSuzQClIUZogQw3kOVgg-Xt9j2uYLS5SUjLHAUwthhvj5rovtptXuLjK2sVAn4DHbpxE25L7coe8CuWCMo43LYS2L2w-DVDB51DUW7X_t1QwlZDYg_1SfayXK_16QiP1ZMcYnRzkS5ykQwNPOuiFPyzimJwU59RegMKo3T9kGfI9QaXmX_I0U1EcbwtWExjNL164efjigOjLOAr-WyZ_tFuhQxU5v5NFqgImTW4Hd_vg16Sbbwn4PetA'
      },
      {
        name: 'Breathwork Foundations',
        description: 'Core techniques of conscious breathing to regulate your nervous system.',
        cover_img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDM5kr6H4UfV5PoVFI1xr6nTSqQLGxzPLF_p7_RmFezpbScKIxEZNWndOyFLABL5wNDJdI2fIHrHWw-_g-R1HcAVZ-F5ikbrkd_-5dMfiiWEG8StUY4HTSFVdRLJXNvw-fkeSfkZNfWVbNHkVqYnVa49b_EH1rE3P5MrBNIOpMwWvH3fTbE0fedAIrG0twXY1fAn3wKGHeNH3g3w8OTpzS-Lw8dBNQ6MGZ76TPjkzKB7OobmOfJF9vP-cQOlIf_BQjwN7qZFq0--UzL'
      },
      {
        name: 'Morning Clarity Flow',
        description: 'Start your day with intention through focused yoga movement.',
        cover_img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBHQ1QLMPisVcGskkPs7hIzLXCJTmSvSSjS48u7R5beG1004Ztgz3PEPXEBN692T8sFUCJVbTH1bw7WLMGkOxNgFYU-rxEmLjRxnkDpBomYOEttdzq4VN5WayPgEAef35Q7hDw7hd3dLdfs05vQBEUjw1WcKbf-JoPkiBvt50urbeC_RyW4HBdtvoBVV8US2n_lVSAHz57Q8nmp5jEmL-j_dAtfDVlVcKB16UvYpuz9Fy8QXahhOG1jZ4-uVzd3jOZXDn6QjTGYIxW5'
      }
    ];

    // Set tenant context for Alex's inserts
    await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [alexId]);

    for (const prog of alexPrograms) {
      const progRes = await client.query(`
        INSERT INTO programs (tenant_id, name, description, cover_img)
        VALUES ($1, $2, $3, $4) RETURNING id;
      `, [alexId, prog.name, prog.description, prog.cover_img]);
      const progId = progRes.rows[0].id;

      // Seed 10 sessions for each program
      for (let i = 1; i <= 10; i++) {
        await client.query(`
          INSERT INTO sessions (tenant_id, program_id, title, duration, position, instructor_name, tags, media_url)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
        `, [
          alexId,
          progId,
          `Session ${i}: Intro to ${prog.name.split(' ')[0]}`,
          600 + i * 120, // 10 to 30 mins
          i,
          'Alex Rivera',
          ['wellness', prog.name.split(' ')[0].toLowerCase(), 'mindful'],
          `https://wellspring-media.s3.amazonaws.com/sessions/alex-${progId}-${i}.mp4`
        ]);
      }

      // Add audit log for program creation
      await client.query(`
        INSERT INTO audit_logs (tenant_id, actor_id, action, target_type, target_id, details)
        VALUES ($1, $2, 'CREATE_PROGRAM', 'PROGRAM', $3, $4);
      `, [alexId, alexId, progId, JSON.stringify({ name: prog.name })]);
    }

    // Seed Programs for Sarah (Creator 2)
    const sarahPrograms = [
      {
        name: 'Intro to Mindfulness',
        description: 'A beginner’s guide to peaceful mindfulness and mental health.',
        cover_img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBU3axEpm5PMTpsjha78we6bSuzQClIUZogQw3kOVgg-Xt9j2uYLS5SUjLHAUwthhvj5rovtptXuLjK2sVAn4DHbpxE25L7coe8CuWCMo43LYS2L2w-DVDB51DUW7X_t1QwlZDYg_1SfayXK_16QiP1ZMcYnRzkS5ykQwNPOuiFPyzimJwU59RegMKo3T9kGfI9QaXmX_I0U1EcbwtWExjNL164efjigOjLOAr-WyZ_tFuhQxU5v5NFqgImTW4Hd_vg16Sbbwn4PetA'
      },
      {
        name: 'Advanced Vinyasa Flow',
        description: 'A strong, active yoga flow sequence for intermediate practitioners.',
        cover_img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDM5kr6H4UfV5PoVFI1xr6nTSqQLGxzPLF_p7_RmFezpbScKIxEZNWndOyFLABL5wNDJdI2fIHrHWw-_g-R1HcAVZ-F5ikbrkd_-5dMfiiWEG8StUY4HTSFVdRLJXNvw-fkeSfkZNfWVbNHkVqYnVa49b_EH1rE3P5MrBNIOpMwWvH3fTbE0fedAIrG0twXY1fAn3wKGHeNH3g3w8OTpzS-Lw8dBNQ6MGZ76TPjkzKB7OobmOfJF9vP-cQOlIf_BQjwN7qZFq0--UzL'
      },
      {
        name: 'Evening Restoration',
        description: 'Gentle stretching and deep meditation for winding down the mind and body.',
        cover_img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBHQ1QLMPisVcGskkPs7hIzLXCJTmSvSSjS48u7R5beG1004Ztgz3PEPXEBN692T8sFUCJVbTH1bw7WLMGkOxNgFYU-rxEmLjRxnkDpBomYOEttdzq4VN5WayPgEAef35Q7hDw7hd3dLdfs05vQBEUjw1WcKbf-JoPkiBvt50urbeC_RyW4HBdtvoBVV8US2n_lVSAHz57Q8nmp5jEmL-j_dAtfDVlVcKB16UvYpuz9Fy8QXahhOG1jZ4-uVzd3jOZXDn6QjTGYIxW5'
      }
    ];

    // Set tenant context for Sarah's inserts
    await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [sarahId]);

    for (const prog of sarahPrograms) {
      const progRes = await client.query(`
        INSERT INTO programs (tenant_id, name, description, cover_img)
        VALUES ($1, $2, $3, $4) RETURNING id;
      `, [sarahId, prog.name, prog.description, prog.cover_img]);
      const progId = progRes.rows[0].id;

      // Seed 10 sessions for each program
      for (let i = 1; i <= 10; i++) {
        await client.query(`
          INSERT INTO sessions (tenant_id, program_id, title, duration, position, instructor_name, tags, media_url)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
        `, [
          sarahId,
          progId,
          `Session ${i}: Mindfulness Guide ${i}`,
          900 + i * 60, // 15 to 25 mins
          i,
          'Sarah Chen',
          ['clarity', 'mindfulness', 'meditation'],
          `https://wellspring-media.s3.amazonaws.com/sessions/sarah-${progId}-${i}.mp4`
        ]);
      }

      // Add audit log for program creation
      await client.query(`
        INSERT INTO audit_logs (tenant_id, actor_id, action, target_type, target_id, details)
        VALUES ($1, $2, 'CREATE_PROGRAM', 'PROGRAM', $3, $4);
      `, [sarahId, sarahId, progId, JSON.stringify({ name: prog.name })]);
    }

    await client.query('COMMIT');
    logger.info('Database seeding completed successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error('Failed to seed database', { error: err });
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
