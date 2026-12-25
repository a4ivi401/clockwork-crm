CREATE TABLE api_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  token_prefix text NOT NULL,                  -- первые символы для отображения в CLI/UI
  token_hash   text NOT NULL UNIQUE,           -- sha256(plainToken) hex
  scopes       text[] NOT NULL DEFAULT '{read}',
  expires_at   timestamptz,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX api_tokens_user_idx ON api_tokens(user_id);
