CREATE UNIQUE INDEX IF NOT EXISTS academic_course_org_id_unique ON academic_courses (organization_id, id);
CREATE TABLE IF NOT EXISTS support_scan_schedules (
  organization_id integer NOT NULL,
  course_id integer NOT NULL,
  academic_year integer NOT NULL,
  enabled boolean NOT NULL,
  learner_cursor text NOT NULL DEFAULT '',
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_completed_at timestamptz,
  last_failure_at timestamptz,
  updated_by varchar REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, course_id, academic_year),
  CONSTRAINT support_scan_course_tenant_fk FOREIGN KEY (organization_id, course_id)
    REFERENCES academic_courses (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT support_scan_year_check CHECK (academic_year BETWEEN 2000 AND 2200)
);
CREATE INDEX IF NOT EXISTS support_scan_schedules_due_idx
  ON support_scan_schedules (next_run_at, organization_id, course_id, academic_year) WHERE enabled;
