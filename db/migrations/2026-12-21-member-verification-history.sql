-- Only the issuance time of a verified Firebase ID token is stored.
ALTER TABLE members ADD COLUMN email_claim_iat INTEGER NOT NULL DEFAULT 0;

-- An unverified account receives its one verification message directly from Firebase.
DROP TRIGGER email_account_created;
CREATE TRIGGER email_account_created AFTER INSERT ON members
WHEN NEW.last_login_at IS NOT NULL AND NEW.status='active' AND NEW.email_verified=1 BEGIN
 INSERT INTO email_outbox(id,member_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id)
 VALUES(lower(hex(randomblob(16))),NEW.id,'account_created',NEW.email,'Účet Můj United je připravený',1,'account-created:'||NEW.id,'account',NEW.id);
END;

-- Personal notes never enter the review queue, public profiles or points ledger.
CREATE TABLE private_attendance_notes (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  PRIMARY KEY(member_id,event_id)
);
CREATE TRIGGER replace_private_attendance_note AFTER INSERT ON united_history_claims BEGIN
  DELETE FROM private_attendance_notes WHERE member_id=NEW.member_id AND event_id=NEW.event_id;
END;
