-- The whole schema, re-runnable. The API applies it by itself on its first
-- database call after each deploy (api/src/db.js); tool-database.ps1 also runs
-- it when it makes the database. Changes: append below, never edit above
-- (use CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT EXISTS so it can run again).

-- Who may sign in: the invite list. Operators (site setting OPERATOR_EMAILS)
-- are always let in as admin and get a row on first sign-in.
--   admin  : people, settings, everything
--   editor : changes the tool's data
--   viewer : sees it
CREATE TABLE IF NOT EXISTS people (
  email      text PRIMARY KEY,                       -- always lower case
  name       text NOT NULL DEFAULT '',
  role       text NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin','editor','viewer')),
  active     boolean NOT NULL DEFAULT true,
  invited_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz,
  ms_oid     text                                    -- the Microsoft account first used; later sign-ins must match
);

-- One-time sign-in links (only a hash of the token is kept).
CREATE TABLE IF NOT EXISTS login_links (
  token_hash text PRIMARY KEY,
  email      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX IF NOT EXISTS login_links_email ON login_links (email, created_at DESC);

-- Change log: every sign-in, invite and setting change (and the tool's own changes).
CREATE TABLE IF NOT EXISTS audit (
  id     bigserial PRIMARY KEY,
  at     timestamptz NOT NULL DEFAULT now(),
  email  text NOT NULL DEFAULT '',
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS audit_at ON audit (at DESC);

-- Settings: one row per area. JSON so it can grow. Never secrets (those are site settings).
CREATE TABLE IF NOT EXISTS settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---- The tool's own tables go below this line ----
