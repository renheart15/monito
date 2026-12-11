PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS organizers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  organizer_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (organizer_id) REFERENCES organizers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organizer_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting' CHECK (status IN ('collecting', 'distributed')),
  distributed_at TEXT,
  distribution_round INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (organizer_id) REFERENCES organizers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  department_or_group TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  access_token TEXT NOT NULL UNIQUE,
  access_code TEXT NOT NULL UNIQUE,
  pin_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  UNIQUE (event_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_event_email
  ON participants(event_id, lower(email))
  WHERE trim(email) != '';

CREATE TABLE IF NOT EXISTS submission_statuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL,
  participant_id INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'draft', 'submitted')),
  submitted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, participant_id) REFERENCES participants(event_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, participant_id)
);

CREATE TABLE IF NOT EXISTS checklists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL,
  participant_id INTEGER NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  gift_preferences TEXT NOT NULL DEFAULT '',
  specific_suggestions TEXT NOT NULL DEFAULT '',
  dislikes TEXT NOT NULL DEFAULT '',
  additional_notes TEXT NOT NULL DEFAULT '',
  is_submitted INTEGER NOT NULL DEFAULT 0 CHECK (is_submitted IN (0, 1)),
  submitted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, participant_id) REFERENCES participants(event_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, id),
  UNIQUE (event_id, participant_id)
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  checklist_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'desired_item' CHECK (category IN ('desired_item', 'specific_suggestion')),
  notes TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'nice_to_have' CHECK (priority IN ('must_have', 'nice_to_have', 'flexible')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (event_id, checklist_id) REFERENCES checklists(event_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL,
  recipient_participant_id INTEGER NOT NULL,
  assigned_checklist_id INTEGER NOT NULL,
  distribution_date TEXT NOT NULL,
  distribution_round INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, recipient_participant_id) REFERENCES participants(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, assigned_checklist_id) REFERENCES checklists(event_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, recipient_participant_id),
  UNIQUE (event_id, assigned_checklist_id)
);

-- Integrity triggers to enforce no self-assignment and submitted-only checklists at the DB engine level
CREATE TRIGGER IF NOT EXISTS trg_assignments_prevent_invalid_insert
BEFORE INSERT ON assignments
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT participant_id FROM checklists WHERE id = NEW.assigned_checklist_id) IS NULL THEN
      RAISE(ABORT, 'Assigned checklist does not exist')
    WHEN (SELECT participant_id FROM checklists WHERE id = NEW.assigned_checklist_id) = NEW.recipient_participant_id THEN
      RAISE(ABORT, 'Self-assignment is not allowed: participant cannot receive their own checklist')
    WHEN (SELECT is_submitted FROM checklists WHERE id = NEW.assigned_checklist_id) != 1 THEN
      RAISE(ABORT, 'Checklist must be submitted before it can be assigned')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_assignments_prevent_invalid_update
BEFORE UPDATE ON assignments
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT participant_id FROM checklists WHERE id = NEW.assigned_checklist_id) IS NULL THEN
      RAISE(ABORT, 'Assigned checklist does not exist')
    WHEN (SELECT participant_id FROM checklists WHERE id = NEW.assigned_checklist_id) = NEW.recipient_participant_id THEN
      RAISE(ABORT, 'Self-assignment is not allowed: participant cannot receive their own checklist')
    WHEN (SELECT is_submitted FROM checklists WHERE id = NEW.assigned_checklist_id) != 1 THEN
      RAISE(ABORT, 'Checklist must be submitted before it can be assigned')
  END;
END;
