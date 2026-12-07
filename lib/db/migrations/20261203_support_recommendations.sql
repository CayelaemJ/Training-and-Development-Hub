CREATE TABLE IF NOT EXISTS support_recommendations (
  id serial PRIMARY KEY,
  organization_id integer NOT NULL REFERENCES organizations(id),
  course_id integer NOT NULL REFERENCES academic_courses(id),
  learner_id varchar NOT NULL REFERENCES users(id),
  academic_year integer NOT NULL CHECK (academic_year BETWEEN 2000 AND 2200),
  framework_version_id integer REFERENCES education_framework_versions(id),
  category varchar(32) NOT NULL,
  fingerprint varchar(64) NOT NULL,
  evidence jsonb NOT NULL,
  ticket_id integer REFERENCES learner_support_tickets(id),
  reviewer_id varchar REFERENCES users(id),
  review_reason text,
  status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','dismissed')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'pending' AND reviewer_id IS NULL AND reviewed_at IS NULL AND review_reason IS NULL)
      OR (status <> 'pending' AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL AND review_reason IS NOT NULL)),
  CHECK ((status = 'accepted') = (ticket_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS support_recommendation_evidence_unique
  ON support_recommendations (organization_id, course_id, learner_id, academic_year, category, fingerprint);
CREATE UNIQUE INDEX IF NOT EXISTS support_recommendation_ticket_unique
  ON support_recommendations (ticket_id);
CREATE INDEX IF NOT EXISTS support_recommendation_queue
  ON support_recommendations (organization_id, course_id, academic_year, status, id);
