CREATE TABLE credentials (user_id uuid PRIMARY KEY REFERENCES users, email text UNIQUE NOT NULL, password_hash text NOT NULL);
CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users, expires_at timestamptz NOT NULL);
