-- Existing material-backed exams keep their source. School exams have no uploaded source.
ALTER TABLE written_exams ADD COLUMN IF NOT EXISTS organization_id integer REFERENCES organizations(id) ON DELETE RESTRICT;
ALTER TABLE written_exams ADD COLUMN IF NOT EXISTS author_request_key uuid;
ALTER TABLE written_exams ALTER COLUMN material_id DROP NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'written_exams'::regclass AND conname = 'written_exams_source_check') THEN
    ALTER TABLE written_exams ADD CONSTRAINT written_exams_source_check CHECK (
      (organization_id IS NULL AND material_id IS NOT NULL AND author_request_key IS NULL)
      OR (organization_id IS NOT NULL AND material_id IS NULL AND author_request_key IS NOT NULL AND model_id = 'educator_authored')
    );
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS written_exams_school_request_unique
  ON written_exams (organization_id, user_id, author_request_key);
CREATE INDEX IF NOT EXISTS written_exams_school_list_idx ON written_exams (organization_id, id DESC);
