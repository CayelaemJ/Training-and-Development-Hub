CREATE TABLE IF NOT EXISTS academic_written_grade_reviews (
  submission_id integer PRIMARY KEY REFERENCES educator_written_submissions(id) ON DELETE RESTRICT,
  link_id integer NOT NULL REFERENCES academic_exam_links(id) ON DELETE RESTRICT,
  grade_id integer NOT NULL UNIQUE REFERENCES academic_grades(id) ON DELETE RESTRICT,
  reviewer_id varchar NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
