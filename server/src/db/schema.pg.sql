-- PostgreSQL / Supabase schema for Random Manito-Manita Web Application

CREATE TABLE IF NOT EXISTS organizers (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizers_email_lower
  ON organizers (LOWER(email));

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  organizer_id INTEGER NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organizer_id INTEGER NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting' CHECK (status IN ('collecting', 'distributed')),
  distributed_at TIMESTAMPTZ,
  distribution_round INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS participants (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  department_or_group TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  access_token TEXT NOT NULL UNIQUE,
  access_code TEXT NOT NULL UNIQUE,
  pin_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_event_email
  ON participants (event_id, LOWER(email))
  WHERE TRIM(email) <> '';

CREATE TABLE IF NOT EXISTS submission_statuses (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  participant_id INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'draft', 'submitted')),
  submitted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (event_id, participant_id) REFERENCES participants(event_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, participant_id)
);

CREATE TABLE IF NOT EXISTS checklists (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  participant_id INTEGER NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  gift_preferences TEXT NOT NULL DEFAULT '',
  specific_suggestions TEXT NOT NULL DEFAULT '',
  dislikes TEXT NOT NULL DEFAULT '',
  additional_notes TEXT NOT NULL DEFAULT '',
  is_submitted INTEGER NOT NULL DEFAULT 0 CHECK (is_submitted IN (0, 1)),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (event_id, participant_id) REFERENCES participants(event_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, id),
  UNIQUE (event_id, participant_id)
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  checklist_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'desired_item' CHECK (category IN ('desired_item', 'specific_suggestion')),
  notes TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'nice_to_have' CHECK (priority IN ('must_have', 'nice_to_have', 'flexible')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (event_id, checklist_id) REFERENCES checklists(event_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  recipient_participant_id INTEGER NOT NULL,
  assigned_checklist_id INTEGER NOT NULL,
  distribution_date TIMESTAMPTZ NOT NULL,
  distribution_round INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (event_id, recipient_participant_id) REFERENCES participants(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, assigned_checklist_id) REFERENCES checklists(event_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, recipient_participant_id),
  UNIQUE (event_id, assigned_checklist_id)
);

CREATE OR REPLACE FUNCTION prevent_invalid_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_owner_id INTEGER;
  v_is_submitted INTEGER;
BEGIN
  SELECT participant_id, is_submitted
  INTO v_owner_id, v_is_submitted
  FROM checklists
  WHERE id = NEW.assigned_checklist_id;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Assigned checklist does not exist';
  END IF;

  IF v_owner_id = NEW.recipient_participant_id THEN
    RAISE EXCEPTION 'Self-assignment is not allowed: participant cannot receive their own checklist';
  END IF;

  IF v_is_submitted <> 1 THEN
    RAISE EXCEPTION 'Checklist must be submitted before it can be assigned';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assignments_prevent_invalid ON assignments;
CREATE TRIGGER trg_assignments_prevent_invalid
BEFORE INSERT OR UPDATE ON assignments
FOR EACH ROW
EXECUTE FUNCTION prevent_invalid_assignment();
