CREATE TABLE login_throttle (
  key           text PRIMARY KEY,          -- 'login:<lowercased login>' or 'ip:<address>'
  failures      integer NOT NULL DEFAULT 0,
  locked_until  timestamptz,
  last_failure  timestamptz NOT NULL DEFAULT now()
);
