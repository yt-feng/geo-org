-- Dedicated monitor D1. Account email is the login identifier, unique across organizations.
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  monthly_limit INTEGER NOT NULL CHECK (monthly_limit >= 0)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  expires_at TEXT,
  password_hash TEXT,
  invite_hash TEXT UNIQUE,
  invite_expires_at TEXT,
  session_version INTEGER NOT NULL DEFAULT 1,
  CHECK (role != 'owner' OR (enabled = 1 AND expires_at IS NULL AND password_hash IS NOT NULL AND invite_hash IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS users_single_owner ON users(role) WHERE role = 'owner';
CREATE INDEX IF NOT EXISTS users_by_workspace ON users(workspace_id, email);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  session_version INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_by_expiry ON auth_sessions(expires_at);
CREATE INDEX IF NOT EXISTS auth_sessions_by_user ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_limits (
  key TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_limits_by_expiry ON auth_limits(expires_at);
