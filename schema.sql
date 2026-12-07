-- Readers Rep storage (Cloudflare D1). No phone numbers anywhere, by design.

-- The fact pack: the ONLY things the line may state. Each fact expires;
-- expired facts drop out of answers automatically.
CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL DEFAULT 'other',       -- local | elections | deadlines | services | safety | fixes | fraud | other
  place TEXT NOT NULL DEFAULT 'STATEWIDE',   -- STATEWIDE, or a city/county/district name
  text TEXT NOT NULL,                        -- one plain-English fact, written by an editor
  source_url TEXT NOT NULL,                  -- where the fact comes from (official record or the operator's reporting)
  as_of TEXT NOT NULL,                       -- YYYY-MM-DD the editor checked it
  expires TEXT NOT NULL,                     -- YYYY-MM-DD after which it is not used
  added_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- What people asked. Words only. 'unanswered' rows are the editor's to-do list.
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  lang TEXT,
  question TEXT NOT NULL,
  reply TEXT,
  answered INTEGER NOT NULL DEFAULT 1,       -- 0 = the line said "we don't know"
  status TEXT NOT NULL DEFAULT 'new'         -- new | added | skipped
);

-- Human-reviewed versions of the fixed messages (welcome, help, stop...).
-- A row here overrides the built-in text; reviewed=1 removes the machine tag.
CREATE TABLE IF NOT EXISTS messages (
  lang TEXT NOT NULL,
  key TEXT NOT NULL,
  text TEXT NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (lang, key)
);

-- Candidates pulled from official feeds. Never used by the line: an editor
-- turns one into a fact in the desk (or skips it). source_url is unique so a
-- skipped item never comes back.
CREATE TABLE IF NOT EXISTS suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT 'other',
  place TEXT NOT NULL DEFAULT 'STATEWIDE',
  text TEXT NOT NULL,
  source_url TEXT NOT NULL UNIQUE,
  event_date TEXT,
  expires TEXT,                              -- suggested stop-using date
  status TEXT NOT NULL DEFAULT 'new',        -- new | added | skipped
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_suggestions_status ON suggestions(status);

CREATE INDEX IF NOT EXISTS idx_facts_expires ON facts(expires);
CREATE INDEX IF NOT EXISTS idx_questions_open ON questions(answered, status);
