CREATE TABLE IF NOT EXISTS educator_written_submissions (
  id serial PRIMARY KEY,
  assignment_id integer NOT NULL REFERENCES exam_assignments(id) ON DELETE CASCADE,
  learner_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'array'),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  result jsonb CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
  reviewed_at timestamptz,
  reviewed_by varchar REFERENCES users(id),
  CHECK ((result IS NULL AND reviewed_at IS NULL AND reviewed_by IS NULL)
      OR (result IS NOT NULL AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS educator_written_one_submission
  ON educator_written_submissions (assignment_id, learner_id);
