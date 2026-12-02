CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login            text NOT NULL UNIQUE,
  password_hash    text NOT NULL,
  name             text NOT NULL DEFAULT '',
  avatar_path      text,
  hourly_rate      numeric(12,2) NOT NULL DEFAULT 0,
  payment_details  text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE projects (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  client_name  text NOT NULL DEFAULT '',
  description  text NOT NULL DEFAULT '',
  color        text NOT NULL DEFAULT '#6366f1',
  hourly_rate  numeric(12,2),               -- NULL = use user's rate
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_user_idx ON projects(user_id);

CREATE TABLE stages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name        text NOT NULL,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stages_project_idx ON stages(project_id);

CREATE TABLE tasks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id     uuid NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
  title        text NOT NULL,
  description  text NOT NULL DEFAULT '',
  is_done      boolean NOT NULL DEFAULT false,  -- used for progress when task has no subtasks
  position     integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_stage_idx ON tasks(stage_id);

CREATE TABLE subtasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title       text NOT NULL,
  is_done     boolean NOT NULL DEFAULT false,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subtasks_task_idx ON subtasks(task_id);

CREATE TABLE time_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subtask_id  uuid NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
  started_at  timestamptz NOT NULL,
  ended_at    timestamptz,
  note        text NOT NULL DEFAULT '',
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX time_entries_subtask_idx ON time_entries(subtask_id);
CREATE INDEX time_entries_user_started_idx ON time_entries(user_id, started_at);
-- at most one running timer per user
CREATE UNIQUE INDEX time_entries_one_running ON time_entries(user_id) WHERE ended_at IS NULL;

CREATE TABLE artifacts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title       text NOT NULL,
  kind        text NOT NULL DEFAULT 'note' CHECK (kind IN ('doc','note','link','other')),
  content     text NOT NULL DEFAULT '',
  pos_x       double precision NOT NULL DEFAULT 0,
  pos_y       double precision NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX artifacts_task_idx ON artifacts(task_id);

CREATE TABLE artifact_links (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  source_id   uuid NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  target_id   uuid NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  label       text NOT NULL DEFAULT '',
  CHECK (source_id <> target_id),
  UNIQUE (source_id, target_id)
);
CREATE INDEX artifact_links_task_idx ON artifact_links(task_id);

CREATE TABLE exports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id       uuid REFERENCES projects(id) ON DELETE SET NULL,
  project_name     text NOT NULL,
  report_number    integer NOT NULL,
  period_from      date NOT NULL,
  period_to        date NOT NULL,
  total_hours      numeric(12,2) NOT NULL,
  total_usd        numeric(14,2) NOT NULL,
  exchange_rate    numeric(12,4),
  snapshot         jsonb NOT NULL,          -- full report data; file is re-rendered from it
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exports_user_idx ON exports(user_id, created_at DESC);
