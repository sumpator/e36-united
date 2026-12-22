-- Opt-in, per-event. No existing ledger rows or event flags are modified.
CREATE TABLE IF NOT EXISTS fio_control (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  iban TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('off','suggest','auto')),
  authorized_by TEXT NOT NULL REFERENCES members(id),
  version TEXT NOT NULL,
  last_ok TEXT,
  last_error TEXT,
  checked_at TEXT
);
CREATE TABLE IF NOT EXISTS fio_movements (
  iban TEXT NOT NULL, movement TEXT NOT NULL, ingest_id TEXT NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id),
  booked TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL, vs TEXT,
  candidate TEXT, disposition TEXT NOT NULL DEFAULT 'review' CHECK(disposition IN ('review','suggest','auto','ignored','confirmed')),
  reason TEXT NOT NULL,
  decision_by TEXT, decided_at TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(iban,movement)
);
CREATE INDEX IF NOT EXISTS fio_event_queue ON fio_movements(event_id,disposition,booked);
CREATE TABLE IF NOT EXISTS fio_audit (
  version TEXT PRIMARY KEY, event_id TEXT NOT NULL, actor TEXT NOT NULL, mode TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS fio_fetch_lock (
  id INTEGER PRIMARY KEY CHECK(id=1), attempted_at INTEGER NOT NULL
);
-- Append-only ledger remains authoritative. Its existing triggers update status and notifications.
CREATE TRIGGER IF NOT EXISTS fio_link AFTER INSERT ON event_payments
WHEN NEW.id LIKE 'fio:%'
BEGIN
  UPDATE fio_movements SET disposition=CASE WHEN NEW.reason LIKE 'Fio auto%' THEN 'auto' ELSE 'confirmed' END,
    decided_at=CURRENT_TIMESTAMP,decision_by=NEW.actor_id
    WHERE 'fio:'||iban||':'||movement=NEW.id AND event_id=NEW.event_id
      AND candidate=NEW.reservation_id AND amount_minor=NEW.amount_czk*100 AND disposition='suggest';
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'invalid_fio_link') END;
END;
