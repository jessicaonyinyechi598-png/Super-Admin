-- Failed-login monitoring (brief 6.4 and 14). Stores the email that was tried,
-- never the password. Used for the sign-in lockout and, later, the security feed.
CREATE TABLE IF NOT EXISTS login_events (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  ip         TEXT,
  user_agent TEXT,
  success    INTEGER NOT NULL,
  reason     TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_login_events_email_time ON login_events (email, created_at);
CREATE INDEX IF NOT EXISTS idx_login_events_time ON login_events (created_at);
