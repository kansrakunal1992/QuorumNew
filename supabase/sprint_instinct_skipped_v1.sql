-- supabase/sprint_instinct_skipped_v1.sql
-- R1-4: "where are you leaning?" and "what matters most here?" on the confirm screen are now optional.
--
-- A skipped lean must be stored as UNANSWERED, not as 'unsure' (which means the person chose "Not sure yet").
-- initial_instinct stays NULL for a skip, but NULL alone also means "never asked", which makes the session page show its
-- blocking "where are you leaning?" screen. This flag says "asked, and deliberately skipped", so the page opens straight
-- on the verdict.
--
-- Additive and safe: one nullable-by-default column, no constraint changes, no backfill needed. Existing rows read FALSE.
-- Deploying the app BEFORE running this is safe: the flag write is best-effort and the page falls back to its old behaviour.

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS instinct_skipped BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN sessions.instinct_skipped IS
  'TRUE when the person skipped the initial lean on the confirm screen (initial_instinct stays NULL = unanswered). Not the same as initial_instinct = ''unsure''.';
