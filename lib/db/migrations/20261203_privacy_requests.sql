CREATE TABLE IF NOT EXISTS privacy_requests (
  id serial PRIMARY KEY,
  organization_id integer NOT NULL REFERENCES organizations(id),
  requester_id varchar NOT NULL REFERENCES users(id),
  kind varchar(16) NOT NULL CHECK (kind IN ('access', 'correction', 'export', 'deletion', 'restriction', 'objection')),
  country_code varchar(5) NOT NULL CHECK (country_code IN ('ZA', 'BW', 'UNSET')),
  status varchar(16) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewing', 'completed', 'declined')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by varchar REFERENCES users(id),
  closed_at timestamptz,
  closed_by varchar REFERENCES users(id),
  CONSTRAINT privacy_requests_review_check CHECK (
    (status = 'submitted' AND reviewed_at IS NULL AND reviewed_by IS NULL AND closed_at IS NULL AND closed_by IS NULL)
    OR (status = 'reviewing' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND closed_at IS NULL AND closed_by IS NULL)
    OR (status IN ('completed', 'declined') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND closed_at IS NOT NULL AND closed_by IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS privacy_requests_open_idx
  ON privacy_requests(organization_id, requester_id, kind)
  WHERE status IN ('submitted', 'reviewing');
CREATE INDEX IF NOT EXISTS privacy_requests_self_idx ON privacy_requests(requester_id, organization_id, id DESC);
CREATE INDEX IF NOT EXISTS privacy_requests_school_idx ON privacy_requests(organization_id, id DESC);
