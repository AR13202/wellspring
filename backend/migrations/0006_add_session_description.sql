-- Migration: Add description column to sessions table and program-level title uniqueness constraint

ALTER TABLE sessions ADD COLUMN description TEXT;
ALTER TABLE sessions ADD CONSTRAINT unique_program_session_title UNIQUE (program_id, title);
