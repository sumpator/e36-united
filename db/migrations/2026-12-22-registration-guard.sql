-- Short-lived, one-time registration passes. No raw e-mail, IP or Turnstile token.
CREATE TABLE IF NOT EXISTS registration_passes (
  ticket TEXT PRIMARY KEY,
  challenge TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  recipient TEXT NOT NULL,
  issued INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK(used IN (0,1))
);
CREATE INDEX IF NOT EXISTS registration_by_source ON registration_passes(source,issued);
CREATE INDEX IF NOT EXISTS registration_by_time ON registration_passes(issued);
