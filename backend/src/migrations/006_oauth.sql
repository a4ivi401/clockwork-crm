-- OAuth 2.1 for MCP connectors (claude.ai, Claude Code). A grant is an api_tokens row, so it is listed and
-- revoked together with personal tokens.
CREATE TABLE oauth_clients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  redirect_uris text[] NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE oauth_codes (
  code_hash      text PRIMARY KEY,
  client_id      uuid NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri   text NOT NULL,
  code_challenge text NOT NULL,
  scopes         text[] NOT NULL,
  expires_at     timestamptz NOT NULL
);

ALTER TABLE api_tokens
  ADD COLUMN oauth_client_id       uuid REFERENCES oauth_clients(id) ON DELETE CASCADE,
  ADD COLUMN access_expires_at     timestamptz,           -- NULL for personal tokens
  ADD COLUMN refresh_hash          text UNIQUE,
  ADD COLUMN previous_refresh_hash text;                  -- a replayed one means the token leaked
