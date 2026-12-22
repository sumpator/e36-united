CREATE TABLE IF NOT EXISTS verification_mail_attempts (
  member TEXT NOT NULL,
  recipient TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
