CREATE TABLE IF NOT EXISTS family_support_updates (
  id serial PRIMARY KEY,
  organization_id integer NOT NULL REFERENCES organizations(id),
  ticket_id integer NOT NULL REFERENCES learner_support_tickets(id),
  academic_year integer NOT NULL,
  message text NOT NULL,
  request_key uuid NOT NULL,
  published_by varchar NOT NULL REFERENCES users(id),
  published_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_by varchar REFERENCES users(id),
  withdrawn_at timestamptz,
  CONSTRAINT family_support_update_message_check CHECK (char_length(trim(message)) BETWEEN 10 AND 500),
  CONSTRAINT family_support_update_withdrawal_check CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS family_support_update_request_unique ON family_support_updates (ticket_id, request_key);
CREATE UNIQUE INDEX IF NOT EXISTS family_support_update_active_unique ON family_support_updates (ticket_id) WHERE withdrawn_at IS NULL;

CREATE TABLE IF NOT EXISTS family_support_recipients (
  update_id integer NOT NULL REFERENCES family_support_updates(id),
  relationship_id integer NOT NULL REFERENCES guardian_relationships(id),
  verification_id integer NOT NULL REFERENCES guardian_verification_events(id),
  PRIMARY KEY (update_id, relationship_id)
);
CREATE INDEX IF NOT EXISTS family_support_recipients_relationship_idx ON family_support_recipients (relationship_id, update_id);
