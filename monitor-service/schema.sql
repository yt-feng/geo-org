CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  workspace TEXT NOT NULL REFERENCES workspaces(id),
  config TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER, scheduler TEXT, ceiling INTEGER,
  notice TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS project_ws ON projects(workspace,created);
CREATE INDEX IF NOT EXISTS project_due ON projects(next_at);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY NOT NULL, project TEXT NOT NULL REFERENCES projects(id),
  workspace TEXT NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, day TEXT NOT NULL, size INTEGER NOT NULL,
  price INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS run_usage ON runs(workspace,day);
CREATE TABLE IF NOT EXISTS tasks (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
  project TEXT NOT NULL REFERENCES projects(id), run TEXT NOT NULL REFERENCES runs(id),
  day TEXT NOT NULL, platform TEXT NOT NULL, query TEXT NOT NULL,
  status TEXT NOT NULL, remote TEXT UNIQUE, due INTEGER NOT NULL,
  submitted INTEGER, created INTEGER NOT NULL, finished INTEGER, credits INTEGER NOT NULL DEFAULT 0,
  unit INTEGER NOT NULL, region TEXT NOT NULL, code TEXT, note TEXT,
  answer TEXT, refs TEXT, large INTEGER NOT NULL DEFAULT 0,
  UNIQUE(run,platform,query)
);
CREATE INDEX IF NOT EXISTS task_due ON tasks(due) WHERE due>0;
CREATE INDEX IF NOT EXISTS task_list ON tasks(project,seq);
CREATE TABLE IF NOT EXISTS payloads (
  task TEXT NOT NULL REFERENCES tasks(id), part INTEGER NOT NULL, chunk TEXT NOT NULL,
  PRIMARY KEY(task,part)
);

-- Historical observations never enter the submission queue or quota ledger.
CREATE TABLE IF NOT EXISTS imported_answers (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  project TEXT NOT NULL REFERENCES projects(id),
  day TEXT NOT NULL, platform TEXT NOT NULL, query TEXT NOT NULL,
  answer TEXT NOT NULL, summary TEXT NOT NULL, refs TEXT NOT NULL,
  source_id TEXT, mentioned INTEGER CHECK (mentioned IN (0,1)),
  rank INTEGER CHECK (rank>0),
  actor TEXT NOT NULL REFERENCES users(id), imported_at INTEGER NOT NULL,
  UNIQUE(project,day,platform,query)
);
CREATE INDEX IF NOT EXISTS imported_answers_by_project ON imported_answers(project,seq);

-- Official totals may include references absent from the individual excerpts.
-- Keep them separate from both the immutable import config and row analytics.
CREATE TABLE IF NOT EXISTS imported_snapshots (
  project TEXT PRIMARY KEY NOT NULL REFERENCES projects(id),
  snapshot TEXT NOT NULL
);
