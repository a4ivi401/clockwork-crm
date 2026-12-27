-- Per-address quota for anonymous OAuth client registration.
ALTER TABLE oauth_clients ADD COLUMN registered_ip text;
