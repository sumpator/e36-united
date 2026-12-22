-- E36 United application schema snapshot.
-- Production objects were verified read-only on 2026-08-31 from sqlite_master and schema PRAGMAs.
-- Mailing A objects below are pending migration 2026-09-03-mailing-foundation.sql and
-- have NOT been applied to production. Contains schema objects only; no production rows.
-- Cloudflare's internal _cf_KV table and SQLite autoindexes are intentionally omitted.

PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

-- Migration registry begins with the first repository-managed forward migration.
CREATE TABLE schema_migrations (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  member_code TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  nickname TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active',
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at TEXT,
  history_completed_at TEXT
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  starts_on TEXT,
  ends_on TEXT,
  registration_status TEXT NOT NULL DEFAULT 'closed',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  registration_open_at TEXT,
  registration_close_at TEXT,
  event_start_at TEXT,
  event_end_at TEXT,
  early_payment_deadline TEXT,
  payment_deadline TEXT,
  currency TEXT NOT NULL DEFAULT 'CZK',
  accommodation_capacity INTEGER,
  reservation_capacity INTEGER,
  booking_commitment_czk INTEGER NOT NULL DEFAULT 0,
  booking_due_at TEXT,
  booking_paid_czk INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  full_weekend_nights INTEGER NOT NULL DEFAULT 2 CHECK (full_weekend_nights >= 0),
  saturday_only_nights INTEGER NOT NULL DEFAULT 1 CHECK (saturday_only_nights >= 0),
  payment_recipient_name TEXT,
  payment_account_display TEXT,
  payment_iban TEXT,
  payment_message_prefix TEXT,
  payment_test_mode INTEGER NOT NULL DEFAULT 1 CHECK (payment_test_mode IN (0, 1))
);

CREATE TABLE cars (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  nickname TEXT,
  model TEXT NOT NULL,
  body TEXT,
  year INTEGER,
  color TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE car_photos (
  id TEXT PRIMARY KEY,
  car_id TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT,
  size_bytes INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE CASCADE
);

CREATE TABLE gallery_submissions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  car_id TEXT,
  r2_key TEXT NOT NULL UNIQUE,
  caption TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  reviewed_by TEXT,
  review_note TEXT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE SET NULL
);

CREATE TABLE reservations (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  car_id TEXT,
  car_model TEXT,
  car_body TEXT,
  car_year INTEGER,
  car_color TEXT,
  car_nickname TEXT,
  arrival TEXT,
  crew INTEGER NOT NULL DEFAULT 1,
  accommodation TEXT,
  show_shine TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TEXT,
  attendance_type TEXT,
  accommodation_units INTEGER NOT NULL DEFAULT 0,
  amount_due_czk INTEGER NOT NULL DEFAULT 0,
  amount_paid_czk INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  paid_at TEXT,
  payment_confirmed_by TEXT,
  payment_confirmed_at TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT,
  submitted_at TEXT,
  payment_vs TEXT,
  UNIQUE (member_id, event_id),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE SET NULL
);

CREATE TABLE event_accommodation_options (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cabin', 'tent', 'apartment')),
  inventory_mode TEXT NOT NULL CHECK (inventory_mode IN ('limited', 'unlimited')),
  units_total INTEGER NOT NULL DEFAULT 0 CHECK (units_total >= 0),
  capacity_per_unit INTEGER NOT NULL CHECK (capacity_per_unit > 0),
  unit_price_czk INTEGER NOT NULL DEFAULT 0 CHECK (unit_price_czk >= 0),
  person_price_czk INTEGER NOT NULL DEFAULT 0 CHECK (person_price_czk >= 0),
  bedding_fee_per_person_czk INTEGER NOT NULL DEFAULT 0 CHECK (bedding_fee_per_person_czk >= 0),
  city_tax_per_person_per_night_czk INTEGER NOT NULL DEFAULT 0 CHECK (city_tax_per_person_per_night_czk >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (event_id) REFERENCES events(id),
  UNIQUE (event_id, name)
);

CREATE TABLE event_accommodation_photos (
  id TEXT PRIMARY KEY,
  option_id TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 8388608),
  sort_order INTEGER NOT NULL CHECK (sort_order BETWEEN 1 AND 5),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (option_id) REFERENCES event_accommodation_options(id) ON DELETE CASCADE
);

CREATE INDEX idx_event_accommodation_photos_option_order
ON event_accommodation_photos(option_id, sort_order, id);

CREATE TABLE reservation_accommodation (
  reservation_id TEXT PRIMARY KEY,
  option_id TEXT NOT NULL,
  option_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cabin', 'tent', 'apartment')),
  people_count INTEGER NOT NULL CHECK (people_count > 0),
  unit_count INTEGER NOT NULL CHECK (unit_count > 0),
  unit_price_czk INTEGER NOT NULL CHECK (unit_price_czk >= 0),
  person_price_czk INTEGER NOT NULL CHECK (person_price_czk >= 0),
  bedding_fee_per_person_czk INTEGER NOT NULL CHECK (bedding_fee_per_person_czk >= 0),
  city_tax_per_person_per_night_czk INTEGER NOT NULL CHECK (city_tax_per_person_per_night_czk >= 0),
  nights INTEGER NOT NULL CHECK (nights >= 0),
  base_total_czk INTEGER NOT NULL CHECK (base_total_czk >= 0),
  person_total_czk INTEGER NOT NULL CHECK (person_total_czk >= 0),
  bedding_total_czk INTEGER NOT NULL CHECK (bedding_total_czk >= 0),
  city_tax_total_czk INTEGER NOT NULL CHECK (city_tax_total_czk >= 0),
  total_czk INTEGER NOT NULL CHECK (total_czk >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
  FOREIGN KEY (option_id) REFERENCES event_accommodation_options(id)
);

CREATE TABLE admin_actions (
  id TEXT PRIMARY KEY,
  admin_member_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  old_state_json TEXT,
  new_state_json TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE attendance (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'claimed',
  winner INTEGER NOT NULL DEFAULT 0,
  category TEXT,
  claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_at TEXT,
  verified_by TEXT,
  UNIQUE (member_id, event_id),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE TABLE attendance_claims (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  proof_r2_key TEXT NOT NULL UNIQUE,
  proof_mime_type TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (member_id, event_id),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE TABLE points_ledger (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  event_id TEXT,
  source_type TEXT NOT NULL,
  points INTEGER NOT NULL,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source_id TEXT,
  idempotency_key TEXT,
  reversed_entry_id TEXT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL
);

CREATE TABLE reward_redemptions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  reward_type TEXT NOT NULL,
  points_cost INTEGER NOT NULL,
  value_czk INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested',
  reference TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at TEXT,
  redeemed_at TEXT,
  handled_by TEXT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE mail_campaigns (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_html TEXT,
  segment_json TEXT,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE mail_campaign_recipients (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  member_id TEXT,
  reservation_id TEXT,
  email TEXT NOT NULL,
  personalization_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  sent_at TEXT,
  error_message TEXT,
  FOREIGN KEY (campaign_id) REFERENCES mail_campaigns(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
);

-- Pending Mailing A foundation. The legacy mail_campaigns/mail_campaign_recipients
-- tables above remain unchanged and are not repurposed by this migration.
CREATE TABLE mailing_contacts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  normalized_email TEXT NOT NULL UNIQUE,
  name TEXT,
  nickname TEXT,
  current_member_id TEXT UNIQUE,
  privacy_consent_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (privacy_consent_status IN ('yes', 'no', 'unknown')),
  privacy_consent_source TEXT,
  privacy_consent_at TEXT,
  mailing_consent_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (mailing_consent_status IN ('yes', 'no', 'unknown')),
  mailing_consent_source TEXT,
  mailing_consent_at TEXT,
  deliverability_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (deliverability_status IN ('unknown', 'deliverable', 'hard_bounce', 'blocked')),
  suppression_status TEXT NOT NULL DEFAULT 'eligible'
    CHECK (suppression_status IN ('eligible', 'unsubscribed', 'hard_bounce', 'blocked', 'manually_suppressed')),
  possible_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (possible_duplicate IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (current_member_id) REFERENCES members(id) ON DELETE SET NULL
);

CREATE TABLE mailing_contact_sources (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  source_type TEXT NOT NULL
    CHECK (source_type IN ('current_member', 'event_registration', 'historical_import', 'manual_admin')),
  source_reference TEXT NOT NULL DEFAULT '',
  event_id TEXT,
  event_year INTEGER CHECK (event_year IS NULL OR event_year BETWEEN 1990 AND 2100),
  source_date TEXT,
  privacy_consent_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (privacy_consent_status IN ('yes', 'no', 'unknown')),
  mailing_consent_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (mailing_consent_status IN ('yes', 'no', 'unknown')),
  consent_source TEXT,
  consent_at TEXT,
  original_record_json TEXT CHECK (original_record_json IS NULL OR json_valid(original_record_json)),
  imported_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES mailing_contacts(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL,
  UNIQUE (contact_id, source_type, source_reference)
);

CREATE TABLE mailing_contact_tags (
  contact_id TEXT NOT NULL,
  tag TEXT NOT NULL COLLATE NOCASE,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (contact_id, tag),
  FOREIGN KEY (contact_id) REFERENCES mailing_contacts(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE SET NULL
);

CREATE TABLE mailing_campaigns (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  internal_name TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  preheader TEXT NOT NULL DEFAULT '',
  template_version TEXT NOT NULL DEFAULT 'e36-default-v1',
  content_json TEXT NOT NULL DEFAULT '{"template":"e36-default-v1","blocks":[]}' CHECK (json_valid(content_json)),
  segment_definition_json TEXT NOT NULL CHECK (json_valid(segment_definition_json)),
  recipient_count INTEGER NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'prepared', 'sent', 'archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE RESTRICT
);

CREATE TABLE mailing_campaign_recipients (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  member_id TEXT,
  email TEXT NOT NULL,
  normalized_email TEXT NOT NULL,
  name TEXT,
  source_snapshot_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(source_snapshot_json)),
  eligibility_status TEXT NOT NULL
    CHECK (eligibility_status IN ('eligible', 'ineligible', 'review_required', 'suppressed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (campaign_id) REFERENCES mailing_campaigns(id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id) REFERENCES mailing_contacts(id) ON DELETE RESTRICT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL,
  UNIQUE (campaign_id, normalized_email)
);

CREATE TABLE email_outbox (
  id TEXT PRIMARY KEY,
  member_id TEXT,
  reservation_id TEXT,
  campaign_id TEXT,
  template_key TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  provider_message_id TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
);

CREATE TABLE member_planner_drafts (
  member_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  draft_id TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  source_created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (member_id, event_id),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE TABLE united_history_claims (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  attendance_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (attendance_status IN ('pending', 'approved', 'rejected')),
  attendance_review_note TEXT,
  attendance_reviewed_by TEXT,
  attendance_reviewed_at TEXT,
  sns_competed INTEGER NOT NULL DEFAULT 0 CHECK (sns_competed IN (0, 1)),
  sns_category TEXT,
  sns_placement INTEGER CHECK (sns_placement IN (1, 2, 3)),
  sns_best_of_best INTEGER NOT NULL DEFAULT 0 CHECK (sns_best_of_best IN (0, 1)),
  sns_best_exhaust INTEGER NOT NULL DEFAULT 0 CHECK (sns_best_exhaust IN (0, 1)),
  sns_status TEXT NOT NULL DEFAULT 'not_claimed'
    CHECK (sns_status IN ('not_claimed', 'pending', 'approved', 'rejected')),
  sns_review_note TEXT,
  sns_reviewed_by TEXT,
  sns_reviewed_at TEXT,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (member_id, event_id),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (attendance_reviewed_by) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (sns_reviewed_by) REFERENCES members(id) ON DELETE SET NULL
);

CREATE TABLE united_history_evidence (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (claim_id) REFERENCES united_history_claims(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE united_points_ledger (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  source_type TEXT NOT NULL,
  source_key TEXT NOT NULL,
  reason TEXT NOT NULL,
  event_id TEXT,
  related_object_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (member_id, source_key),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL
);

CREATE INDEX idx_attendance_claims_status
  ON attendance_claims(status, created_at);
CREATE INDEX idx_attendance_member
  ON attendance(member_id);
CREATE INDEX idx_cars_member
  ON cars(member_id);
CREATE INDEX idx_event_accommodation_event_active
  ON event_accommodation_options(event_id, active, sort_order, name);
CREATE UNIQUE INDEX idx_events_single_current
  ON events(is_current) WHERE is_current = 1;
CREATE INDEX idx_gallery_status
  ON gallery_submissions(status, created_at);
CREATE INDEX idx_mail_campaign_recipients_campaign
  ON mail_campaign_recipients(campaign_id, status);

CREATE INDEX idx_mailing_contacts_member
  ON mailing_contacts(current_member_id);

CREATE INDEX idx_mailing_contacts_suppression
  ON mailing_contacts(suppression_status, mailing_consent_status);

CREATE INDEX idx_mailing_contact_sources_contact
  ON mailing_contact_sources(contact_id, event_year);

CREATE INDEX idx_mailing_contact_sources_event
  ON mailing_contact_sources(event_id, event_year);

CREATE INDEX idx_mailing_campaigns_status
  ON mailing_campaigns(status, updated_at);

CREATE INDEX idx_mailing_campaign_recipients_campaign
  ON mailing_campaign_recipients(campaign_id, eligibility_status);

INSERT INTO schema_migrations (id, description)
VALUES ('2026-09-03-mailing-foundation', 'Mailing contact, segmentation and campaign foundation');
INSERT INTO schema_migrations (id, description)
VALUES ('2026-09-03-mailing-editor', 'Mailing B structured email editor and E36 template');
CREATE INDEX idx_member_planner_drafts_active
  ON member_planner_drafts(member_id, expires_at, updated_at);
CREATE UNIQUE INDEX idx_points_ledger_idempotency
  ON points_ledger(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_points_member
  ON points_ledger(member_id);
CREATE INDEX idx_reservation_accommodation_option
  ON reservation_accommodation(option_id, unit_count);
CREATE INDEX idx_reservations_event_status
  ON reservations(event_id, status);
CREATE INDEX idx_reservations_member
  ON reservations(member_id);
CREATE INDEX idx_reservations_payment
  ON reservations(event_id, payment_status);
CREATE UNIQUE INDEX idx_reservations_payment_vs_unique
  ON reservations(payment_vs) WHERE payment_vs IS NOT NULL;
CREATE INDEX idx_united_history_claims_attendance
  ON united_history_claims(attendance_status, submitted_at DESC);
CREATE INDEX idx_united_history_claims_member
  ON united_history_claims(member_id, updated_at DESC);
CREATE INDEX idx_united_history_claims_sns
  ON united_history_claims(sns_status, submitted_at DESC);
CREATE INDEX idx_united_history_evidence_claim
  ON united_history_evidence(claim_id, sort_order, created_at);
CREATE INDEX idx_united_points_member
  ON united_points_ledger(member_id, created_at DESC);

CREATE TRIGGER united_points_ledger_no_update
BEFORE UPDATE ON united_points_ledger
BEGIN
  SELECT RAISE(ABORT, 'united_points_ledger is immutable');
END;

CREATE TRIGGER united_points_ledger_no_delete
BEFORE DELETE ON united_points_ledger
BEGIN
  SELECT RAISE(ABORT, 'united_points_ledger is immutable');
END;

-- Mailing C. LOCAL ONLY until a separately authorized rollout. No historical rewrite.
-- Include the already-deployed Production Feedback migration in the canonical snapshot.
-- This is schema documentation, not a new migration or historical data backfill.
ALTER TABLE events ADD COLUMN venue_name TEXT;
CREATE TABLE public_planner_handoffs (
  draft_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  event_year INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
  member_claimed_at TEXT,
  member_portal_opened_at TEXT,
  reservation_id TEXT REFERENCES reservations(id) ON DELETE SET NULL,
  reservation_created_at TEXT
);
CREATE INDEX public_planner_handoffs_event ON public_planner_handoffs(event_id, created_at);
CREATE INDEX public_planner_handoffs_member ON public_planner_handoffs(member_id);
CREATE TABLE member_onboarding (
  firebase_uid TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  firebase_account_seen_at TEXT NOT NULL,
  member_profile_created_at TEXT,
  first_portal_loaded_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX member_onboarding_incomplete ON member_onboarding(member_profile_created_at, firebase_account_seen_at);
INSERT INTO schema_migrations (id, description)
VALUES ('2026-09-07-production-feedback', 'Forward-only onboarding and Planner funnel; optional event venue');

-- Mailing C additive schema follows. Not yet deployed.
PRAGMA foreign_keys = ON;
ALTER TABLE mailing_campaigns ADD COLUMN prepared_subject TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN prepared_preheader TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN prepared_template_version TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN prepared_content_json TEXT CHECK(prepared_content_json IS NULL OR json_valid(prepared_content_json));
ALTER TABLE mailing_campaigns ADD COLUMN prepared_html TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN prepared_at TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN preparation_id TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN provider TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN provider_request_id TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN provider_status TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN delivery_lock TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN delivery_operation TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN delivery_operation_at TEXT;
ALTER TABLE mailing_campaigns ADD COLUMN delivery_error TEXT;
ALTER TABLE mailing_campaign_recipients ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'prepared';
ALTER TABLE mailing_campaign_recipients ADD COLUMN provider_email_id TEXT;
ALTER TABLE mailing_campaign_recipients ADD COLUMN sent_at TEXT;
ALTER TABLE mailing_campaign_recipients ADD COLUMN delivered_at TEXT;
ALTER TABLE mailing_campaign_recipients ADD COLUMN last_opened_at TEXT;
ALTER TABLE mailing_campaign_recipients ADD COLUMN last_clicked_at TEXT;
ALTER TABLE mailing_campaign_recipients ADD COLUMN updated_at TEXT;
CREATE TABLE mailing_delivery_events (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES mailing_campaigns(id) ON DELETE RESTRICT,
  recipient_id TEXT REFERENCES mailing_campaign_recipients(id) ON DELETE RESTRICT,
  normalized_email TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider='smtp2go'),
  provider_event_key TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('sent','delivered','opened','click','soft_bounce','hard_bounce','blocked','unsubscribed','rejected','resubscribed')),
  occurred_at TEXT NOT NULL,
  clicked_url TEXT,
  provider_payload_json TEXT NOT NULL CHECK(json_valid(provider_payload_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider,provider_event_key)
);
CREATE UNIQUE INDEX idx_mailing_recipient_provider_email ON mailing_campaign_recipients(provider_email_id) WHERE provider_email_id IS NOT NULL;
CREATE INDEX idx_mailing_delivery_events_campaign ON mailing_delivery_events(campaign_id,event_type,recipient_id);
CREATE INDEX idx_mailing_delivery_events_recipient ON mailing_delivery_events(recipient_id,occurred_at);
CREATE INDEX idx_mailing_delivery_operation ON mailing_campaigns(delivery_operation,delivery_operation_at);
INSERT INTO schema_migrations(id,description) VALUES('2026-09-07-mailing-delivery','Mailing C preparation, SMTP2GO delivery and tracking');

-- Stage 1 only: expected-state versions and durable local Admin outcomes.
-- Apply once after 2026-09-07-mailing-delivery. No explicit transaction wrapper (D1 runner owns it).
CREATE TABLE admin_resource_versions (
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  PRIMARY KEY (resource_type, resource_id)
);
CREATE TABLE admin_operation_receipts (
  operation_id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  event_id TEXT,
  base_revision INTEGER NOT NULL,
  payload_hash TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  cas_applied INTEGER NOT NULL CHECK (cas_applied = 1),
  primary_applied INTEGER NOT NULL CHECK (primary_applied = 1),
  result_revision INTEGER,
  committed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX admin_receipts_actor ON admin_operation_receipts(actor_id, committed_at);
INSERT INTO admin_resource_versions(resource_type, resource_id) VALUES ('event-settings', '*');
INSERT INTO admin_resource_versions(resource_type, resource_id) SELECT 'accommodation-catalog', id FROM events;
INSERT INTO admin_resource_versions(resource_type, resource_id) SELECT 'reservation', id FROM reservations;
CREATE TRIGGER admin_version_reservations_insert AFTER INSERT ON reservations
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('reservation', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_reservations_update AFTER UPDATE ON reservations
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('reservation', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_reservations_delete AFTER DELETE ON reservations
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('reservation', OLD.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
INSERT INTO admin_resource_versions(resource_type, resource_id) SELECT 'accommodation', id FROM event_accommodation_options;
CREATE TRIGGER admin_version_event_accommodation_options_insert AFTER INSERT ON event_accommodation_options
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_event_accommodation_options_update AFTER UPDATE ON event_accommodation_options
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_event_accommodation_options_delete AFTER DELETE ON event_accommodation_options
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation', OLD.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
INSERT INTO admin_resource_versions(resource_type, resource_id) SELECT 'gallery', id FROM gallery_submissions;
CREATE TRIGGER admin_version_gallery_submissions_insert AFTER INSERT ON gallery_submissions
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('gallery', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_gallery_submissions_update AFTER UPDATE ON gallery_submissions
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('gallery', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_gallery_submissions_delete AFTER DELETE ON gallery_submissions
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('gallery', OLD.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
INSERT INTO admin_resource_versions(resource_type, resource_id) SELECT 'history', id FROM united_history_claims;
CREATE TRIGGER admin_version_united_history_claims_insert AFTER INSERT ON united_history_claims
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('history', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_united_history_claims_update AFTER UPDATE ON united_history_claims
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('history', NEW.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_united_history_claims_delete AFTER DELETE ON united_history_claims
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('history', OLD.id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_events_insert AFTER INSERT ON events
BEGIN
  UPDATE admin_resource_versions SET revision = revision + 1 WHERE resource_type = 'event-settings' AND resource_id = '*';
  INSERT OR IGNORE INTO admin_resource_versions(resource_type, resource_id) VALUES ('accommodation-catalog', NEW.id);
END;
CREATE TRIGGER admin_catalog_insert AFTER INSERT ON event_accommodation_options
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation-catalog', NEW.event_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_allocation_insert AFTER INSERT ON reservation_accommodation
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('reservation', NEW.reservation_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_events_update AFTER UPDATE ON events
BEGIN
  UPDATE admin_resource_versions SET revision = revision + 1 WHERE resource_type = 'event-settings' AND resource_id = '*';
  INSERT OR IGNORE INTO admin_resource_versions(resource_type, resource_id) VALUES ('accommodation-catalog', NEW.id);
END;
CREATE TRIGGER admin_catalog_update AFTER UPDATE ON event_accommodation_options
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation-catalog', NEW.event_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_allocation_update AFTER UPDATE ON reservation_accommodation
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('reservation', NEW.reservation_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_version_events_delete AFTER DELETE ON events
BEGIN
  UPDATE admin_resource_versions SET revision = revision + 1 WHERE resource_type = 'event-settings' AND resource_id = '*';
  INSERT OR IGNORE INTO admin_resource_versions(resource_type, resource_id) VALUES ('accommodation-catalog', OLD.id);
END;
CREATE TRIGGER admin_catalog_delete AFTER DELETE ON event_accommodation_options
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation-catalog', OLD.event_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_accommodation_photos_insert AFTER INSERT ON event_accommodation_photos
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation', NEW.option_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision)
  SELECT 'accommodation-catalog', event_id, 1 FROM event_accommodation_options WHERE id = NEW.option_id
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_accommodation_photos_update AFTER UPDATE ON event_accommodation_photos
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation', NEW.option_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision)
  SELECT 'accommodation-catalog', event_id, 1 FROM event_accommodation_options WHERE id = NEW.option_id
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_accommodation_photos_delete AFTER DELETE ON event_accommodation_photos
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('accommodation', OLD.option_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision)
  SELECT 'accommodation-catalog', event_id, 1 FROM event_accommodation_options WHERE id = OLD.option_id
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
CREATE TRIGGER admin_allocation_delete AFTER DELETE ON reservation_accommodation
BEGIN
  INSERT INTO admin_resource_versions(resource_type, resource_id, revision) VALUES ('reservation', OLD.reservation_id, 1)
  ON CONFLICT(resource_type, resource_id) DO UPDATE SET revision = revision + 1;
END;
INSERT INTO schema_migrations (id, description) VALUES ('2026-09-08-admin-safe-operations', 'Admin expected state, atomic operation receipts and all-writer version triggers');

-- Stage 2: apply once after admin-safe-operations; provision existing IDs explicitly.
-- No business/profile rewrite or read-side token generation.
CREATE TABLE member_qr_identities (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE CHECK(length(token)=48 AND token NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX admin_members_order ON members(created_at DESC,id);
CREATE INDEX admin_car_photos_car ON car_photos(car_id,sort_order,id);
CREATE INDEX admin_gallery_member ON gallery_submissions(member_id,status,created_at DESC,id);
CREATE INDEX admin_recipients_member ON mailing_campaign_recipients(member_id,created_at DESC,id);
CREATE INDEX admin_recipients_contact ON mailing_campaign_recipients(contact_id,created_at DESC,id);
CREATE INDEX admin_history_member_sns ON united_history_claims(member_id,sns_status);
INSERT INTO schema_migrations(id,description) VALUES('2026-09-08-admin-member-identity','Canonical Admin member reads and stable QR identities; explicit existing-member provisioning required');

-- Stage 2 budget follow-up: page order before expensive hydration/capacity joins.
-- Forward-only; apply after 2026-09-08-admin-member-identity, locally first.
CREATE INDEX admin_reservations_page ON reservations (
  event_id,
  CASE status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,
  submitted_at DESC, updated_at DESC, id
);
INSERT INTO schema_migrations(id,description) VALUES ('2026-09-08-admin-read-budget','Index reservation page order; no data or policy changes');

-- Stage 3 only: after admin-read-budget. No read-side creation or business backfill.
CREATE TABLE admin_preferences (
  id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL CHECK(schema_version=1),
  configuration_json TEXT NOT NULL CHECK(json_valid(configuration_json) AND length(configuration_json)<=32768),
  revision INTEGER NOT NULL CHECK(revision>0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO schema_migrations(id,description) VALUES('2026-09-08-admin-preferences','Per-Admin dashboard compositions; existing expected-revision/receipt boundary');

-- Forward-only reservation change/cancellation requests.
-- Apply after 2026-09-08-admin-preferences. No historical request rows are invented.
PRAGMA foreign_keys = ON;

CREATE TABLE reservation_requests (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK(request_type IN ('change','cancellation')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  original_json TEXT NOT NULL CHECK(json_valid(original_json)),
  proposed_json TEXT CHECK(proposed_json IS NULL OR json_valid(proposed_json)),
  member_note TEXT,
  admin_comment TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT,
  decided_by TEXT REFERENCES members(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX reservation_requests_one_pending
  ON reservation_requests(reservation_id) WHERE status='pending';
CREATE INDEX reservation_requests_reservation_history
  ON reservation_requests(reservation_id,created_at DESC,id);
CREATE INDEX reservation_requests_admin_queue
  ON reservation_requests(status,created_at DESC,id);

-- Public decision text is intentionally separate from reservations.review_note,
-- which remains an internal Admin note and is never returned to members.
CREATE TABLE reservation_member_comments (
  reservation_id TEXT PRIMARY KEY REFERENCES reservations(id) ON DELETE CASCADE,
  member_comment TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT REFERENCES members(id) ON DELETE SET NULL
);

CREATE TRIGGER admin_version_reservation_requests_insert AFTER INSERT ON reservation_requests
BEGIN
  INSERT INTO admin_resource_versions(resource_type,resource_id,revision)
  VALUES('reservation',NEW.reservation_id,1)
  ON CONFLICT(resource_type,resource_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER admin_version_reservation_requests_update AFTER UPDATE ON reservation_requests
BEGIN
  INSERT INTO admin_resource_versions(resource_type,resource_id,revision)
  VALUES('reservation',NEW.reservation_id,1)
  ON CONFLICT(resource_type,resource_id) DO UPDATE SET revision=revision+1;
END;

INSERT INTO schema_migrations(id,description)
VALUES('2026-09-11-reservation-requests','Member reservation requests, public decision comments and review history');

INSERT INTO schema_migrations(id, description)
VALUES('2026-09-12-accommodation-gallery', 'Add ordered accommodation gallery metadata without moving existing cover media');

-- Member acknowledgement is request-specific and server-persisted.
-- Existing decided requests intentionally keep the natural NULL default.
ALTER TABLE reservation_requests ADD COLUMN member_acknowledged_at TEXT;

INSERT INTO schema_migrations(id,description)
VALUES('2026-09-12-reservation-request-acknowledgement','Persist member acknowledgement of an approved reservation change');

-- Club-profile privacy is opt-out. Existing and new members remain visible by default.
ALTER TABLE members ADD COLUMN hide_on_club INTEGER NOT NULL DEFAULT 0
  CHECK (hide_on_club IN (0, 1));

CREATE INDEX members_club_visibility
  ON members(status, hide_on_club, created_at DESC, id);

INSERT INTO schema_migrations(id, description)
VALUES('2026-09-13-club-profile-visibility', 'Add server-enforced United Club profile visibility');

-- Additive only: no existing reservation, allocation, price, payment or QR changes.
CREATE TABLE event_preliminary_settings (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1,
  write_token TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE preliminary_reservations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('active','cancelled','converted')),
  preferences_json TEXT NOT NULL CHECK(json_valid(preferences_json)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(member_id,event_id)
);
CREATE INDEX idx_preliminary_event_status ON preliminary_reservations(event_id,status,updated_at DESC,id);
INSERT INTO schema_migrations(id,description) VALUES('2026-09-19-preliminary-reservations','Explicit non-binding member interest, separate from reservations');

-- UNITED LIVE v1. See forward migration 2026-09-22-united-live.sql.
ALTER TABLE events ADD COLUMN live_enabled INTEGER NOT NULL DEFAULT 0 CHECK(live_enabled IN (0,1));
ALTER TABLE gallery_submissions ADD COLUMN event_id TEXT REFERENCES events(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX events_single_live ON events(live_enabled) WHERE live_enabled=1;
CREATE TABLE event_program_items (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,day TEXT NOT NULL,starts_at TEXT NOT NULL,ends_at TEXT,title TEXT NOT NULL,venue TEXT,description TEXT,status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','changed','cancelled')),visible INTEGER NOT NULL DEFAULT 1 CHECK(visible IN (0,1)),sort_order INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX event_program_schedule ON event_program_items(event_id,visible,day,starts_at,sort_order,id);
CREATE TABLE event_live_judges (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,created_by TEXT REFERENCES members(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,member_id));
CREATE TABLE event_member_presence (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,present INTEGER NOT NULL DEFAULT 1 CHECK(present IN (0,1)),confirmed_by TEXT REFERENCES members(id) ON DELETE SET NULL,confirmed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,member_id));
CREATE TABLE live_entries (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,car_id TEXT NOT NULL REFERENCES cars(id) ON DELETE RESTRICT,category TEXT,presented_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,discipline,car_id));
CREATE INDEX live_entries_event ON live_entries(event_id,discipline,presented_at,id);
CREATE TABLE live_competition_state (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),status TEXT NOT NULL DEFAULT 'idle' CHECK(status IN ('idle','live','paused','closed','published')),current_entry_id TEXT REFERENCES live_entries(id) ON DELETE SET NULL,version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),updated_by TEXT REFERENCES members(id) ON DELETE SET NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,discipline));
CREATE TABLE live_public_votes (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,voter_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 10),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,discipline,entry_id,voter_id));
CREATE INDEX live_public_votes_results ON live_public_votes(event_id,discipline,entry_id);
CREATE TABLE live_judge_scores (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,scores_json TEXT NOT NULL CHECK(json_valid(scores_json)),note TEXT,submitted INTEGER NOT NULL DEFAULT 0 CHECK(submitted IN (0,1)),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,entry_id,judge_id));
CREATE INDEX live_judge_scores_results ON live_judge_scores(event_id,entry_id,submitted);
CREATE TABLE live_judge_photos (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,r2_key TEXT NOT NULL UNIQUE,mime_type TEXT NOT NULL,size_bytes INTEGER NOT NULL,gallery_submission_id TEXT REFERENCES gallery_submissions(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX live_judge_photos_entry ON live_judge_photos(event_id,entry_id,judge_id,created_at);
UPDATE events SET live_enabled=1 WHERE is_current=1 AND NOT EXISTS(SELECT 1 FROM events WHERE live_enabled=1);
INSERT INTO schema_migrations(id,description) VALUES('2026-09-22-united-live','UNITED LIVE event, program, presence, voting, jury and internal media foundation');

-- UNITED LIVE category state. Existing entries are intentionally not categorized by guesswork.
CREATE TABLE live_category_state (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL DEFAULT 'show_shine' CHECK(discipline = 'show_shine'),
  category TEXT NOT NULL CHECK(category IN ('Sedan','Coupé','Touring','Cabrio','Compact','Z3','///M Power')),
  status TEXT NOT NULL DEFAULT 'idle' CHECK(status IN ('idle','live','closed')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  updated_by TEXT REFERENCES members(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(event_id,discipline,category)
);
CREATE INDEX live_category_state_overview ON live_category_state(event_id,discipline,status,category);
INSERT INTO schema_migrations(id,description) VALUES('2026-09-22-united-live-categories','Server-owned Show & Shine category lifecycle without guessing legacy entries');

-- Execute with LIVE writes gated by the schema marker and a verified backup.
-- D1 keeps foreign keys enabled. Remove dependants before rebuilding the parent;
-- copying only live_entries would cascade-delete scores/votes or null the current entry.
CREATE TABLE live_competition_cars (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  model TEXT NOT NULL CHECK(length(trim(model)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK(body IN ('Sedan','Coupé','Touring','Cabrio','Compact','Z3')),
  engine TEXT NOT NULL DEFAULT '',
  original_m INTEGER NOT NULL DEFAULT 0 CHECK(original_m IN (0,1)),
  created_by TEXT NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
  r2_key TEXT UNIQUE,
  mime_type TEXT,
  size_bytes INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id,event_id,member_id)
);
CREATE INDEX live_competition_cars_owner ON live_competition_cars(event_id,member_id,id);
CREATE TABLE _live_v2_backup_live_entries AS SELECT * FROM live_entries;
CREATE TABLE _live_v2_backup_live_competition_state AS SELECT * FROM live_competition_state;
CREATE TABLE _live_v2_backup_live_public_votes AS SELECT * FROM live_public_votes;
CREATE TABLE _live_v2_backup_live_judge_scores AS SELECT * FROM live_judge_scores;
CREATE TABLE _live_v2_backup_live_judge_photos AS SELECT * FROM live_judge_photos;
DROP TABLE live_competition_state;
DROP TABLE live_public_votes;
DROP TABLE live_judge_scores;
DROP TABLE live_judge_photos;
DROP TABLE live_entries;
CREATE TABLE live_entries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  car_id TEXT REFERENCES cars(id) ON DELETE RESTRICT,
  competition_car_id TEXT,
  category TEXT,
  original_m_confirmed_by TEXT REFERENCES members(id) ON DELETE RESTRICT,
  presented_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((car_id IS NOT NULL) <> (competition_car_id IS NOT NULL)),
  FOREIGN KEY(competition_car_id,event_id,member_id)
    REFERENCES live_competition_cars(id,event_id,member_id) ON DELETE RESTRICT,
  UNIQUE(event_id,discipline,car_id),
  UNIQUE(event_id,discipline,competition_car_id)
);
CREATE INDEX live_entries_event ON live_entries(event_id,discipline,presented_at,id);
INSERT INTO live_entries(id,event_id,discipline,member_id,car_id,category,presented_at,created_at)
  SELECT id,event_id,discipline,member_id,car_id,category,presented_at,created_at FROM _live_v2_backup_live_entries;
CREATE TABLE live_competition_state (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),status TEXT NOT NULL DEFAULT 'idle' CHECK(status IN ('idle','live','paused','closed','published')),current_entry_id TEXT REFERENCES live_entries(id) ON DELETE SET NULL,version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),updated_by TEXT REFERENCES members(id) ON DELETE SET NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,discipline));
INSERT INTO live_competition_state SELECT * FROM _live_v2_backup_live_competition_state;
CREATE TABLE live_public_votes (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,voter_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 10),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,discipline,entry_id,voter_id));
CREATE INDEX live_public_votes_results ON live_public_votes(event_id,discipline,entry_id);
INSERT INTO live_public_votes SELECT * FROM _live_v2_backup_live_public_votes;
CREATE TABLE live_judge_scores (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,scores_json TEXT NOT NULL CHECK(json_valid(scores_json)),note TEXT,submitted INTEGER NOT NULL DEFAULT 0 CHECK(submitted IN (0,1)),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,entry_id,judge_id));
CREATE INDEX live_judge_scores_results ON live_judge_scores(event_id,entry_id,submitted);
INSERT INTO live_judge_scores SELECT * FROM _live_v2_backup_live_judge_scores;
CREATE TABLE live_judge_photos (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,r2_key TEXT NOT NULL UNIQUE,mime_type TEXT NOT NULL,size_bytes INTEGER NOT NULL,gallery_submission_id TEXT REFERENCES gallery_submissions(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX live_judge_photos_entry ON live_judge_photos(event_id,entry_id,judge_id,created_at);
INSERT INTO live_judge_photos SELECT * FROM _live_v2_backup_live_judge_photos;
DROP TABLE _live_v2_backup_live_competition_state;
DROP TABLE _live_v2_backup_live_public_votes;
DROP TABLE _live_v2_backup_live_judge_scores;
DROP TABLE _live_v2_backup_live_judge_photos;
DROP TABLE _live_v2_backup_live_entries;

-- A cheap monotonic revision: UPDATE of an existing vote/score also invalidates readers.
CREATE TRIGGER IF NOT EXISTS events_live_write_guard BEFORE UPDATE OF live_enabled ON events
WHEN OLD.live_enabled<>NEW.live_enabled AND NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TABLE live_event_revisions (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)
);
INSERT INTO live_event_revisions(event_id) SELECT id FROM events;
CREATE TRIGGER live_public_votes_revision_insert AFTER INSERT ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_revision_update AFTER UPDATE ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_revision_delete AFTER DELETE ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_insert AFTER INSERT ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_update AFTER UPDATE ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_delete AFTER DELETE ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_insert AFTER INSERT ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_update AFTER UPDATE ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_delete AFTER DELETE ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_member_presence_revision_insert AFTER INSERT ON event_member_presence
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_member_presence_revision_update AFTER UPDATE ON event_member_presence
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_member_presence_revision_delete AFTER DELETE ON event_member_presence
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_program_items_revision_insert AFTER INSERT ON event_program_items
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_program_items_revision_update AFTER UPDATE ON event_program_items
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_program_items_revision_delete AFTER DELETE ON event_program_items
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_insert AFTER INSERT ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_update AFTER UPDATE ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_delete AFTER DELETE ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_category_state_revision_insert AFTER INSERT ON live_category_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_category_state_revision_update AFTER UPDATE ON live_category_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_category_state_revision_delete AFTER DELETE ON live_category_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_insert AFTER INSERT ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_update AFTER UPDATE ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_delete AFTER DELETE ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_cars_revision_insert AFTER INSERT ON live_competition_cars
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_cars_revision_update AFTER UPDATE ON live_competition_cars
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_cars_revision_delete AFTER DELETE ON live_competition_cars
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_live_judges_revision_insert AFTER INSERT ON event_live_judges
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_live_judges_revision_update AFTER UPDATE ON event_live_judges
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER event_live_judges_revision_delete AFTER DELETE ON event_live_judges
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
-- Unified read-only vehicle projection; garage records retain their own identity.
CREATE VIEW live_vehicle_catalog AS
SELECT c.id,c.member_id,NULL event_id,c.model,c.body,c.nickname,c.is_primary,
  NULL engine,0 original_m,'garage' source,
  (SELECT p.id FROM car_photos p WHERE p.car_id=c.id ORDER BY p.sort_order,p.id LIMIT 1) photo_id
FROM cars c
UNION ALL
SELECT id,member_id,event_id,model,body,'' nickname,0 is_primary,
  engine,original_m,'competition' source,CASE WHEN r2_key IS NOT NULL THEN id END photo_id
FROM live_competition_cars;
CREATE TRIGGER IF NOT EXISTS live_entries_write_guard_insert BEFORE INSERT ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_entries_write_guard_update BEFORE UPDATE ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_entries_write_guard_delete BEFORE DELETE ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_competition_state_write_guard_insert BEFORE INSERT ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_competition_state_write_guard_update BEFORE UPDATE ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_competition_state_write_guard_delete BEFORE DELETE ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_public_votes_write_guard_insert BEFORE INSERT ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_public_votes_write_guard_update BEFORE UPDATE ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_public_votes_write_guard_delete BEFORE DELETE ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_judge_scores_write_guard_insert BEFORE INSERT ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_judge_scores_write_guard_update BEFORE UPDATE ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_judge_scores_write_guard_delete BEFORE DELETE ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_judge_photos_write_guard_insert BEFORE INSERT ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_judge_photos_write_guard_update BEFORE UPDATE ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_judge_photos_write_guard_delete BEFORE DELETE ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_category_state_write_guard_insert BEFORE INSERT ON live_category_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_category_state_write_guard_update BEFORE UPDATE ON live_category_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_category_state_write_guard_delete BEFORE DELETE ON live_category_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_program_items_write_guard_insert BEFORE INSERT ON event_program_items
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_program_items_write_guard_update BEFORE UPDATE ON event_program_items
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_program_items_write_guard_delete BEFORE DELETE ON event_program_items
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_live_judges_write_guard_insert BEFORE INSERT ON event_live_judges
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_live_judges_write_guard_update BEFORE UPDATE ON event_live_judges
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_live_judges_write_guard_delete BEFORE DELETE ON event_live_judges
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_member_presence_write_guard_insert BEFORE INSERT ON event_member_presence
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_member_presence_write_guard_update BEFORE UPDATE ON event_member_presence
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS event_member_presence_write_guard_delete BEFORE DELETE ON event_member_presence
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_competition_cars_write_guard_insert BEFORE INSERT ON live_competition_cars
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_competition_cars_write_guard_update BEFORE UPDATE ON live_competition_cars
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER IF NOT EXISTS live_competition_cars_write_guard_delete BEFORE DELETE ON live_competition_cars
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
INSERT INTO schema_migrations(id,description) VALUES('2026-09-23-live-competition-cars','Preserve LIVE identities and related records; separate event cars and monotonic read revision');

INSERT INTO schema_migrations(id,description) VALUES('2026-09-23-live-writes-enabled','LIVE schema verified and write fence released');

-- Apply once, before the Worker. No existing business rows are updated.
CREATE TABLE merch_config (
 id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL DEFAULT 1,
 data TEXT NOT NULL CHECK(json_valid(data))
);
INSERT INTO merch_config(id,data) VALUES(1,'{"paused":true,"seller":{"name":"United Classic Cars, z.s.","street":"Valdštejnská 150/4","city":"Praha 1","postalCode":"","ico":"","taxStatus":"","email":"united@e36united.cz","phone":""},"shippingMinor":12900,"pickupInstructions":"Konkrétní předání po domluvě.","deliveryInformation":"","activeHours":72,"discountBasisPoints":null,"rewardThreshold":12,"bank":null,"documents":{},"termsVersion":"","legalApproved":false}');
CREATE TABLE merch_products (
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 1,
 data TEXT NOT NULL CHECK(json_valid(data))
);
CREATE TABLE merch_addresses (
 member_id TEXT PRIMARY KEY REFERENCES members(id), data TEXT NOT NULL CHECK(json_valid(data)), updated_at TEXT NOT NULL
);
CREATE TABLE merch_orders (
 seq INTEGER PRIMARY KEY AUTOINCREMENT CHECK(seq < 1000000000),
 id TEXT NOT NULL UNIQUE, member_id TEXT NOT NULL REFERENCES members(id),
 request_key TEXT NOT NULL, request_hash TEXT NOT NULL,
 payment_vs TEXT NOT NULL UNIQUE CHECK(length(payment_vs)<=10),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
 state TEXT NOT NULL CHECK(json_valid(state)), revision INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
 UNIQUE(member_id,request_key)
);
CREATE INDEX merch_orders_member_created ON merch_orders(member_id,created_at DESC);
CREATE INDEX merch_orders_created ON merch_orders(created_at DESC);
CREATE TABLE merch_audit (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES members(id),
 resource TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL,
 details TEXT NOT NULL CHECK(json_valid(details))
);
CREATE INDEX merch_audit_resource ON merch_audit(resource,created_at);
CREATE TABLE merch_outbox (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES merch_orders(id),
 kind TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','sending','sent','failed','uncertain')),
 created_at TEXT NOT NULL, sent_at TEXT, error_code TEXT,
 UNIQUE(order_id,kind)
);
CREATE TABLE merch_media (
 id TEXT PRIMARY KEY, object_key TEXT NOT NULL UNIQUE, content_type TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES members(id), created_at TEXT NOT NULL,
 public INTEGER NOT NULL DEFAULT 0 CHECK(public IN(0,1))
);
CREATE TRIGGER merch_variant_insert BEFORE INSERT ON merch_products
 WHEN EXISTS(SELECT 1 FROM merch_products p,json_each(p.data,'$.variants') v,json_each(NEW.data,'$.variants') n WHERE p.id<>NEW.id AND json_extract(v.value,'$.id')=json_extract(n.value,'$.id'))
 BEGIN SELECT RAISE(ABORT,'duplicate_merch_variant'); END;
CREATE TRIGGER merch_variant_update BEFORE UPDATE OF data ON merch_products
 WHEN EXISTS(SELECT 1 FROM merch_products p,json_each(p.data,'$.variants') v,json_each(NEW.data,'$.variants') n WHERE p.id<>NEW.id AND json_extract(v.value,'$.id')=json_extract(n.value,'$.id'))
 BEGIN SELECT RAISE(ABORT,'duplicate_merch_variant'); END;
-- Published product photographs stay available to immutable historical orders.
CREATE TRIGGER merch_publish_media_insert AFTER INSERT ON merch_products WHEN json_extract(NEW.data,'$.status')='published'
 BEGIN UPDATE merch_media SET public=1 WHERE 'r2:'||id IN(SELECT json_extract(value,'$.image') FROM json_each(NEW.data,'$.variants')); END;
CREATE TRIGGER merch_publish_media_update AFTER UPDATE OF data ON merch_products WHEN json_extract(NEW.data,'$.status')='published'
 BEGIN UPDATE merch_media SET public=1 WHERE 'r2:'||id IN(SELECT json_extract(value,'$.image') FROM json_each(NEW.data,'$.variants')); END;
-- Both allocators must honour the same namespace, including future event years.
CREATE TRIGGER merch_vs_insert BEFORE INSERT ON merch_orders WHEN EXISTS(SELECT 1 FROM reservations WHERE payment_vs=NEW.payment_vs)
 BEGIN SELECT RAISE(ABORT,'payment_vs_collision'); END;
CREATE TRIGGER reservation_merch_vs_insert BEFORE INSERT ON reservations WHEN NEW.payment_vs IS NOT NULL AND EXISTS(SELECT 1 FROM merch_orders WHERE payment_vs=NEW.payment_vs)
 BEGIN SELECT RAISE(ABORT,'payment_vs_collision'); END;
CREATE TRIGGER reservation_merch_vs_update BEFORE UPDATE OF payment_vs ON reservations WHEN NEW.payment_vs IS NOT NULL AND EXISTS(SELECT 1 FROM merch_orders WHERE payment_vs=NEW.payment_vs)
 BEGIN SELECT RAISE(ABORT,'payment_vs_collision'); END;
CREATE TRIGGER merch_snapshot_immutable BEFORE UPDATE OF snapshot,member_id,payment_vs,created_at,request_key,request_hash ON merch_orders
 BEGIN SELECT RAISE(ABORT,'immutable_order_snapshot'); END;
INSERT INTO schema_migrations(id,description) VALUES('2026-09-24-merch','Separate member merchandise orders, immutable snapshots, ledger and outbox');
ALTER TABLE live_entries ADD COLUMN voting_closed INTEGER NOT NULL DEFAULT 0 CHECK(voting_closed IN (0,1));
INSERT INTO schema_migrations(id,description) VALUES('2026-09-28-live-entry-close','Explicit per-car voting closure');
INSERT INTO schema_migrations(id,description) VALUES('2026-09-28-accommodation-apartment','Apartment accommodation kind');
-- One official score set per entry. Duplicate data aborts here; never choose or merge it.
CREATE UNIQUE INDEX live_judge_one_official_set ON live_judge_scores(event_id,entry_id);
ALTER TABLE live_judge_scores ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE live_judge_scores ADD COLUMN updated_by TEXT REFERENCES members(id);
ALTER TABLE live_judge_scores ADD COLUMN correction_reason TEXT;
CREATE TABLE live_judge_score_audit (
 id INTEGER PRIMARY KEY, event_id TEXT NOT NULL, entry_id TEXT NOT NULL,
 author_id TEXT NOT NULL, changed_by TEXT NOT NULL, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL, before_scores TEXT NOT NULL, after_scores TEXT NOT NULL,
 before_note TEXT, after_note TEXT, from_version INTEGER NOT NULL, to_version INTEGER NOT NULL
);
CREATE TRIGGER live_judge_correction_audit AFTER UPDATE ON live_judge_scores
WHEN OLD.submitted=1 AND NEW.version<>OLD.version
BEGIN
 INSERT INTO live_judge_score_audit(event_id,entry_id,author_id,changed_by,reason,before_scores,after_scores,before_note,after_note,from_version,to_version)
 VALUES(OLD.event_id,OLD.entry_id,OLD.judge_id,NEW.updated_by,NEW.correction_reason,OLD.scores_json,NEW.scores_json,OLD.note,NEW.note,OLD.version,NEW.version);
END;
CREATE TABLE live_car_photos (
 id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), car_id TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES members(id), r2_key TEXT NOT NULL UNIQUE,
 mime_type TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX live_car_photos_vehicle ON live_car_photos(event_id,car_id);
CREATE TRIGGER live_car_photos_revision AFTER INSERT ON live_car_photos
BEGIN
 INSERT INTO live_event_revisions(event_id,revision) VALUES(NEW.event_id,1)
 ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
INSERT INTO schema_migrations(id,description) VALUES('2026-09-29-live-official-scoring','One official jury set, versioned correction audit and separate competition photography');
-- Local proposal only. No historical check-in/payment conversion and no data reset.
ALTER TABLE events ADD COLUMN admission_registered_czk INTEGER CHECK(admission_registered_czk IS NULL OR admission_registered_czk>=0);
ALTER TABLE events ADD COLUMN admission_onsite_czk INTEGER CHECK(admission_onsite_czk IS NULL OR admission_onsite_czk>=0);
ALTER TABLE reservations ADD COLUMN admission_czk INTEGER CHECK(admission_czk IS NULL OR admission_czk>=0);

CREATE TABLE event_arrivals (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  member_id TEXT REFERENCES members(id) ON DELETE RESTRICT,
  reservation_id TEXT UNIQUE REFERENCES reservations(id) ON DELETE RESTRICT,
  name TEXT NOT NULL DEFAULT '', nickname TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  car_key TEXT NOT NULL,
  garage_car_id TEXT REFERENCES cars(id) ON DELETE RESTRICT,
  competition_car_id TEXT REFERENCES live_competition_cars(id) ON DELETE RESTRICT,
  model TEXT NOT NULL CHECK(length(trim(model)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK(body IN ('Sedan','Coupé','Touring','Cabrio','Compact','Z3')),
  plate TEXT NOT NULL DEFAULT '',
  crew INTEGER NOT NULL CHECK(crew BETWEEN 1 AND 99),
  registered INTEGER NOT NULL CHECK(registered IN (0,1)),
  admission_czk INTEGER NOT NULL CHECK(admission_czk>=0),
  services_czk INTEGER NOT NULL DEFAULT 0 CHECK(services_czk>=0),
  free_reason TEXT, free_by TEXT REFERENCES members(id), free_at TEXT,
  arrived_at TEXT, confirmed_by TEXT REFERENCES members(id),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(event_id,car_key),
  CHECK((free_reason IS NULL AND free_by IS NULL AND free_at IS NULL) OR (length(trim(free_reason))>0 AND free_by IS NOT NULL AND free_at IS NOT NULL))
);
CREATE UNIQUE INDEX arrivals_plate ON event_arrivals(event_id,plate) WHERE plate<>'';
CREATE INDEX arrivals_member ON event_arrivals(event_id,member_id);

-- One method-aware ledger for reservation and gate payments. No inferred opening balances.
CREATE TABLE event_payments (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  reservation_id TEXT REFERENCES reservations(id) ON DELETE RESTRICT,
  arrival_id TEXT REFERENCES event_arrivals(id) ON DELETE RESTRICT,
  method TEXT NOT NULL CHECK(method IN ('cash','bank')),
  amount_czk INTEGER NOT NULL CHECK(amount_czk<>0),
  actor_id TEXT NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK(length(trim(reason))>0),
  reverses_id TEXT UNIQUE REFERENCES event_payments(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(reservation_id IS NOT NULL OR arrival_id IS NOT NULL)
);
CREATE INDEX event_payments_reservation ON event_payments(reservation_id);
CREATE INDEX event_payments_arrival ON event_payments(arrival_id);
CREATE TRIGGER event_payment_relations BEFORE INSERT ON event_payments BEGIN
  SELECT CASE WHEN NEW.reservation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM reservations WHERE id=NEW.reservation_id AND event_id=NEW.event_id) THEN RAISE(ABORT,'payment_event_mismatch') END;
  SELECT CASE WHEN NEW.arrival_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM event_arrivals WHERE id=NEW.arrival_id AND event_id=NEW.event_id AND reservation_id IS NEW.reservation_id) THEN RAISE(ABORT,'payment_arrival_mismatch') END;
  SELECT CASE WHEN NEW.amount_czk<0 AND NOT EXISTS(SELECT 1 FROM event_payments p WHERE p.id=NEW.reverses_id AND p.amount_czk=-NEW.amount_czk AND p.method=NEW.method AND p.event_id=NEW.event_id AND p.reservation_id IS NEW.reservation_id AND (p.arrival_id IS NEW.arrival_id OR p.reservation_id IS NOT NULL) AND p.reverses_id IS NULL) THEN RAISE(ABORT,'invalid_payment_reversal') END;
END;
CREATE TRIGGER event_payment_snapshot AFTER INSERT ON event_payments WHEN NEW.reservation_id IS NOT NULL
BEGIN
  UPDATE reservations SET amount_paid_czk=(SELECT COALESCE(SUM(amount_czk),0) FROM event_payments WHERE reservation_id=NEW.reservation_id),payment_confirmed_by=NEW.actor_id,payment_confirmed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=NEW.reservation_id;
  UPDATE reservations SET payment_status=CASE WHEN amount_paid_czk>amount_due_czk THEN 'overpaid' WHEN amount_due_czk=0 THEN 'not_required' WHEN amount_paid_czk=amount_due_czk THEN 'paid' WHEN amount_paid_czk>0 THEN 'underpaid' ELSE 'unpaid' END,paid_at=CASE WHEN amount_paid_czk>=amount_due_czk AND amount_paid_czk>0 THEN COALESCE(paid_at,CURRENT_TIMESTAMP) ELSE NULL END WHERE id=NEW.reservation_id;
END;
CREATE TRIGGER event_payment_immutable_update BEFORE UPDATE ON event_payments BEGIN SELECT RAISE(ABORT,'payment_is_append_only'); END;
CREATE TRIGGER event_payment_immutable_delete BEFORE DELETE ON event_payments BEGIN SELECT RAISE(ABORT,'payment_reset_requires_explicit_maintenance'); END;

CREATE TABLE arrival_invitations (
  id TEXT PRIMARY KEY,
  arrival_id TEXT NOT NULL UNIQUE REFERENCES event_arrivals(id) ON DELETE RESTRICT,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_by TEXT REFERENCES members(id), consumed_at TEXT, claim_id TEXT UNIQUE,
  outbox_id TEXT NOT NULL UNIQUE REFERENCES email_outbox(id) ON DELETE RESTRICT
);
ALTER TABLE email_outbox ADD COLUMN payload_json TEXT;

-- Preserve legacy rows untouched, but stop using them as an independent check-in.
ALTER TABLE event_member_presence RENAME TO legacy_event_member_presence;
CREATE VIEW event_member_presence AS SELECT event_id,member_id,1 present,MAX(confirmed_by) confirmed_by,MIN(arrived_at) confirmed_at FROM event_arrivals WHERE arrived_at IS NOT NULL AND member_id IS NOT NULL GROUP BY event_id,member_id;
CREATE TRIGGER arrivals_revision_insert AFTER INSERT ON event_arrivals BEGIN
  INSERT INTO live_event_revisions(event_id,revision) VALUES(NEW.event_id,1) ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER arrivals_revision_update AFTER UPDATE ON event_arrivals BEGIN
  INSERT INTO live_event_revisions(event_id,revision) VALUES(NEW.event_id,1) ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER arrival_reservation_price AFTER UPDATE OF amount_due_czk,admission_czk ON reservations WHEN NEW.admission_czk IS NOT NULL BEGIN
  UPDATE event_arrivals SET services_czk=NEW.amount_due_czk-NEW.admission_czk,version=version+1 WHERE reservation_id=NEW.id;
  UPDATE reservations SET payment_status=CASE WHEN amount_paid_czk>amount_due_czk THEN 'overpaid' WHEN amount_due_czk=0 THEN 'not_required' WHEN amount_paid_czk=amount_due_czk THEN 'paid' WHEN amount_paid_czk>0 THEN 'underpaid' ELSE 'unpaid' END WHERE id=NEW.id;
END;
INSERT OR IGNORE INTO admin_resource_versions(resource_type,resource_id,revision) SELECT 'arrivals',id,0 FROM events;
CREATE TRIGGER arrivals_event_version AFTER INSERT ON events BEGIN
  INSERT OR IGNORE INTO admin_resource_versions(resource_type,resource_id,revision) VALUES('arrivals',NEW.id,0);
END;
CREATE TRIGGER event_arrivals_write_guard_insert BEFORE INSERT ON event_arrivals
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER event_arrivals_write_guard_update BEFORE UPDATE ON event_arrivals
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER event_arrivals_write_guard_delete BEFORE DELETE ON event_arrivals
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER event_payments_write_guard_insert BEFORE INSERT ON event_payments
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER event_payments_write_guard_update BEFORE UPDATE ON event_payments
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER event_payments_write_guard_delete BEFORE DELETE ON event_payments
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER arrival_invitations_write_guard_insert BEFORE INSERT ON arrival_invitations
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER arrival_invitations_write_guard_update BEFORE UPDATE ON arrival_invitations
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
CREATE TRIGGER arrival_invitations_write_guard_delete BEFORE DELETE ON arrival_invitations
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'arrivals_schema_upgrading'); END;
INSERT INTO schema_migrations(id,description) VALUES('2026-09-30-arrivals','Car arrivals, explicit admission snapshot and method-aware payments; no legacy conversion');
-- Confirmed-arrival competition identity
-- Approved explicit rebuild of the five competition tables; preserves all existing rows.
-- Requires 2026-09-30-arrivals. Execute as one transaction under technical write protection.
-- Existing IDs and values copied verbatim. No inferred arrival, member or car conversion.
PRAGMA defer_foreign_keys=ON;
CREATE TABLE _arrival_rebuild_live_entries AS SELECT * FROM live_entries;
CREATE TABLE _arrival_rebuild_live_competition_state AS SELECT * FROM live_competition_state;
CREATE TABLE _arrival_rebuild_live_public_votes AS SELECT * FROM live_public_votes;
CREATE TABLE _arrival_rebuild_live_judge_scores AS SELECT * FROM live_judge_scores;
CREATE TABLE _arrival_rebuild_live_judge_photos AS SELECT * FROM live_judge_photos;
DROP TABLE live_judge_photos;
DROP TABLE live_judge_scores;
DROP TABLE live_public_votes;
DROP TABLE live_competition_state;
DROP TABLE live_entries;
CREATE TABLE live_entries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),
  member_id TEXT REFERENCES members(id) ON DELETE CASCADE,
  car_id TEXT REFERENCES cars(id) ON DELETE RESTRICT,
  competition_car_id TEXT,
  arrival_id TEXT REFERENCES event_arrivals(id) ON DELETE RESTRICT,
  category TEXT,
  original_m_confirmed_by TEXT REFERENCES members(id) ON DELETE RESTRICT,
  presented_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, voting_closed INTEGER NOT NULL DEFAULT 0 CHECK(voting_closed IN (0,1)),
  CHECK((car_id IS NOT NULL)+(competition_car_id IS NOT NULL)+(arrival_id IS NOT NULL)=1),
  CHECK(member_id IS NOT NULL OR arrival_id IS NOT NULL),
  FOREIGN KEY(competition_car_id,event_id,member_id)
    REFERENCES live_competition_cars(id,event_id,member_id) ON DELETE RESTRICT,
  UNIQUE(event_id,discipline,car_id),
  UNIQUE(event_id,discipline,competition_car_id)
);
INSERT INTO live_entries(id,event_id,discipline,member_id,car_id,competition_car_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed) SELECT id,event_id,discipline,member_id,car_id,competition_car_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM _arrival_rebuild_live_entries;
CREATE TABLE live_competition_state (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),status TEXT NOT NULL DEFAULT 'idle' CHECK(status IN ('idle','live','paused','closed','published')),current_entry_id TEXT REFERENCES live_entries(id) ON DELETE SET NULL,version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),updated_by TEXT REFERENCES members(id) ON DELETE SET NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,discipline));
INSERT INTO live_competition_state(event_id,discipline,status,current_entry_id,version,updated_by,updated_at) SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM _arrival_rebuild_live_competition_state;
CREATE TABLE live_public_votes (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,voter_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 10),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,discipline,entry_id,voter_id));
INSERT INTO live_public_votes(id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at) SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM _arrival_rebuild_live_public_votes;
CREATE TABLE live_judge_scores (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,scores_json TEXT NOT NULL CHECK(json_valid(scores_json)),note TEXT,submitted INTEGER NOT NULL DEFAULT 0 CHECK(submitted IN (0,1)),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, version INTEGER NOT NULL DEFAULT 1, updated_by TEXT REFERENCES members(id), correction_reason TEXT,UNIQUE(event_id,entry_id,judge_id));
INSERT INTO live_judge_scores(id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason) SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM _arrival_rebuild_live_judge_scores;
CREATE TABLE live_judge_photos (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,r2_key TEXT NOT NULL UNIQUE,mime_type TEXT NOT NULL,size_bytes INTEGER NOT NULL,gallery_submission_id TEXT REFERENCES gallery_submissions(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO live_judge_photos(id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at) SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM _arrival_rebuild_live_judge_photos;
CREATE INDEX live_entries_event ON live_entries(event_id,discipline,presented_at,id);
CREATE UNIQUE INDEX live_judge_one_official_set ON live_judge_scores(event_id,entry_id);
CREATE INDEX live_judge_photos_entry ON live_judge_photos(event_id,entry_id,judge_id,created_at);
CREATE INDEX live_judge_scores_results ON live_judge_scores(event_id,entry_id,submitted);
CREATE INDEX live_public_votes_results ON live_public_votes(event_id,discipline,entry_id);
CREATE TRIGGER live_competition_state_revision_delete AFTER DELETE ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_insert AFTER INSERT ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_update AFTER UPDATE ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_write_guard_delete BEFORE DELETE ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_competition_state_write_guard_insert BEFORE INSERT ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_competition_state_write_guard_update BEFORE UPDATE ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_entries_revision_delete AFTER DELETE ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_insert AFTER INSERT ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_update AFTER UPDATE ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_write_guard_delete BEFORE DELETE ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_entries_write_guard_insert BEFORE INSERT ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_entries_write_guard_update BEFORE UPDATE ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_correction_audit AFTER UPDATE ON live_judge_scores
WHEN OLD.submitted=1 AND NEW.version<>OLD.version
BEGIN
 INSERT INTO live_judge_score_audit(event_id,entry_id,author_id,changed_by,reason,before_scores,after_scores,before_note,after_note,from_version,to_version)
 VALUES(OLD.event_id,OLD.entry_id,OLD.judge_id,NEW.updated_by,NEW.correction_reason,OLD.scores_json,NEW.scores_json,OLD.note,NEW.note,OLD.version,NEW.version);
END;
CREATE TRIGGER live_judge_photos_revision_delete AFTER DELETE ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_insert AFTER INSERT ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_update AFTER UPDATE ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_write_guard_delete BEFORE DELETE ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_photos_write_guard_insert BEFORE INSERT ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_photos_write_guard_update BEFORE UPDATE ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_scores_revision_delete AFTER DELETE ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_insert AFTER INSERT ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_update AFTER UPDATE ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_write_guard_delete BEFORE DELETE ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_scores_write_guard_insert BEFORE INSERT ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_scores_write_guard_update BEFORE UPDATE ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_public_votes_revision_delete AFTER DELETE ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_revision_insert AFTER INSERT ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_revision_update AFTER UPDATE ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_write_guard_delete BEFORE DELETE ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_public_votes_write_guard_insert BEFORE INSERT ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_public_votes_write_guard_update BEFORE UPDATE ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;

CREATE UNIQUE INDEX live_entries_arrival ON live_entries(event_id,discipline,arrival_id);
CREATE VIEW live_entry_vehicles AS
SELECT e.id entry_id,e.event_id,COALESCE(a.member_id,e.member_id) member_id,
  COALESCE(a.car_key,e.car_id,e.competition_car_id) car_id,
  COALESCE(a.model,c.model) model,COALESCE(a.body,c.body) body,COALESCE(c.nickname,'') nickname,
  COALESCE(NULLIF(m.nickname,''),NULLIF(a.nickname,''),NULLIF(m.name,''),NULLIF(a.name,''),'Účastník č. '||substr(a.id,-8)) participant_name,
  c.photo_id,e.arrival_id
FROM live_entries e
LEFT JOIN event_arrivals a ON a.id=e.arrival_id AND a.event_id=e.event_id
LEFT JOIN live_vehicle_catalog c ON c.id=COALESCE(e.car_id,e.competition_car_id,a.garage_car_id,a.competition_car_id) AND (c.event_id IS NULL OR c.event_id=e.event_id)
LEFT JOIN members m ON m.id=COALESCE(a.member_id,e.member_id);
CREATE TRIGGER live_entry_arrival_identity_insert BEFORE INSERT ON live_entries
BEGIN
 SELECT CASE WHEN NEW.arrival_id IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM event_arrivals a WHERE a.id=NEW.arrival_id AND a.event_id=NEW.event_id
    AND a.arrived_at IS NOT NULL AND (NEW.member_id IS NULL OR NEW.member_id=a.member_id)
 ) THEN RAISE(ABORT,'confirmed_arrival_identity_required') END;
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM live_entry_vehicles v WHERE v.entry_id<>NEW.id AND v.event_id=NEW.event_id
    AND v.car_id=COALESCE(NEW.car_id,NEW.competition_car_id,(SELECT car_key FROM event_arrivals WHERE id=NEW.arrival_id))
    AND EXISTS(SELECT 1 FROM live_entries e WHERE e.id=v.entry_id AND e.discipline=NEW.discipline)
 ) THEN RAISE(ABORT,'duplicate_physical_competition_car') END;
END;
CREATE TRIGGER live_entry_arrival_identity_update BEFORE UPDATE ON live_entries
BEGIN
 SELECT CASE WHEN NEW.arrival_id IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM event_arrivals a WHERE a.id=NEW.arrival_id AND a.event_id=NEW.event_id
    AND a.arrived_at IS NOT NULL AND (NEW.member_id IS NULL OR NEW.member_id=a.member_id)
 ) THEN RAISE(ABORT,'confirmed_arrival_identity_required') END;
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM live_entry_vehicles v WHERE v.entry_id<>NEW.id AND v.event_id=NEW.event_id
    AND v.car_id=COALESCE(NEW.car_id,NEW.competition_car_id,(SELECT car_key FROM event_arrivals WHERE id=NEW.arrival_id))
    AND EXISTS(SELECT 1 FROM live_entries e WHERE e.id=v.entry_id AND e.discipline=NEW.discipline)
 ) THEN RAISE(ABORT,'duplicate_physical_competition_car') END;
END;
CREATE TRIGGER live_arrival_car_immutable BEFORE UPDATE OF car_key,event_id ON event_arrivals
WHEN (NEW.car_key<>OLD.car_key OR NEW.event_id<>OLD.event_id) AND EXISTS(SELECT 1 FROM live_entries WHERE arrival_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'competition_arrival_identity_locked'); END;
CREATE TABLE _arrival_rebuild_assert(ok INTEGER CHECK(ok=1));
INSERT INTO _arrival_rebuild_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,discipline,member_id,car_id,competition_car_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM live_entries EXCEPT SELECT id,event_id,discipline,member_id,car_id,competition_car_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM _arrival_rebuild_live_entries) AND NOT EXISTS(SELECT id,event_id,discipline,member_id,car_id,competition_car_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM _arrival_rebuild_live_entries EXCEPT SELECT id,event_id,discipline,member_id,car_id,competition_car_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM live_entries) THEN 1 ELSE 0 END;
INSERT INTO _arrival_rebuild_assert SELECT CASE WHEN NOT EXISTS(SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM live_competition_state EXCEPT SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM _arrival_rebuild_live_competition_state) AND NOT EXISTS(SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM _arrival_rebuild_live_competition_state EXCEPT SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM live_competition_state) THEN 1 ELSE 0 END;
INSERT INTO _arrival_rebuild_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM live_public_votes EXCEPT SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM _arrival_rebuild_live_public_votes) AND NOT EXISTS(SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM _arrival_rebuild_live_public_votes EXCEPT SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM live_public_votes) THEN 1 ELSE 0 END;
INSERT INTO _arrival_rebuild_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM live_judge_scores EXCEPT SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM _arrival_rebuild_live_judge_scores) AND NOT EXISTS(SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM _arrival_rebuild_live_judge_scores EXCEPT SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM live_judge_scores) THEN 1 ELSE 0 END;
INSERT INTO _arrival_rebuild_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM live_judge_photos EXCEPT SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM _arrival_rebuild_live_judge_photos) AND NOT EXISTS(SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM _arrival_rebuild_live_judge_photos EXCEPT SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM live_judge_photos) THEN 1 ELSE 0 END;
INSERT INTO _arrival_rebuild_assert SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check) THEN 1 ELSE 0 END;
DROP TABLE _arrival_rebuild_assert;
DROP TABLE _arrival_rebuild_live_judge_photos;
DROP TABLE _arrival_rebuild_live_judge_scores;
DROP TABLE _arrival_rebuild_live_public_votes;
DROP TABLE _arrival_rebuild_live_competition_state;
DROP TABLE _arrival_rebuild_live_entries;
INSERT INTO schema_migrations(id,description) VALUES('2026-09-30-live-arrival-entries','Direct confirmed-arrival competition identity without synthetic member or copied car');
-- Explicit jury participants without arrivals
-- LOCAL ONLY: explicit guest competition car without an arrival or synthetic account.
-- Rebuild six existing tables (car parent + five competition dependants); preserve data.
-- A future production application requires separate approval, backup and write fence.
PRAGMA defer_foreign_keys=ON;
CREATE TABLE _explicit_backup_live_competition_cars AS SELECT * FROM live_competition_cars;
CREATE TABLE _explicit_backup_live_entries AS SELECT * FROM live_entries;
CREATE TABLE _explicit_backup_live_competition_state AS SELECT * FROM live_competition_state;
CREATE TABLE _explicit_backup_live_public_votes AS SELECT * FROM live_public_votes;
CREATE TABLE _explicit_backup_live_judge_scores AS SELECT * FROM live_judge_scores;
CREATE TABLE _explicit_backup_live_judge_photos AS SELECT * FROM live_judge_photos;
DROP VIEW live_entry_vehicles;
DROP VIEW live_vehicle_catalog;
DROP TABLE live_judge_photos;
DROP TABLE live_judge_scores;
DROP TABLE live_public_votes;
DROP TABLE live_competition_state;
DROP TABLE live_entries;
DROP TABLE live_competition_cars;
CREATE TABLE live_competition_cars (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id TEXT REFERENCES members(id) ON DELETE CASCADE,
  participant_name TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL CHECK(length(trim(model)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK(body IN ('Sedan','Coupé','Touring','Cabrio','Compact','Z3')),
  engine TEXT NOT NULL DEFAULT '',
  original_m INTEGER NOT NULL DEFAULT 0 CHECK(original_m IN (0,1)),
  created_by TEXT NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
  r2_key TEXT UNIQUE,
  mime_type TEXT,
  size_bytes INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id,event_id,member_id)
);
INSERT INTO live_competition_cars(id,event_id,member_id,model,body,engine,original_m,created_by,r2_key,mime_type,size_bytes,created_at) SELECT id,event_id,member_id,model,body,engine,original_m,created_by,r2_key,mime_type,size_bytes,created_at FROM _explicit_backup_live_competition_cars;
CREATE TABLE live_entries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),
  member_id TEXT REFERENCES members(id) ON DELETE CASCADE,
  car_id TEXT REFERENCES cars(id) ON DELETE RESTRICT,
  competition_car_id TEXT,
  arrival_id TEXT REFERENCES event_arrivals(id) ON DELETE RESTRICT,
  category TEXT,
  original_m_confirmed_by TEXT REFERENCES members(id) ON DELETE RESTRICT,
  presented_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, voting_closed INTEGER NOT NULL DEFAULT 0 CHECK(voting_closed IN (0,1)),
  CHECK((car_id IS NOT NULL)+(competition_car_id IS NOT NULL)+(arrival_id IS NOT NULL)=1),
  CHECK(member_id IS NOT NULL OR arrival_id IS NOT NULL OR competition_car_id IS NOT NULL),
  FOREIGN KEY(competition_car_id,event_id,member_id)
    REFERENCES live_competition_cars(id,event_id,member_id) ON DELETE RESTRICT,
  UNIQUE(event_id,discipline,car_id),
  UNIQUE(event_id,discipline,competition_car_id)
);
INSERT INTO live_entries(id,event_id,discipline,member_id,car_id,competition_car_id,arrival_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed) SELECT id,event_id,discipline,member_id,car_id,competition_car_id,arrival_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM _explicit_backup_live_entries;
CREATE TABLE live_competition_state (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),status TEXT NOT NULL DEFAULT 'idle' CHECK(status IN ('idle','live','paused','closed','published')),current_entry_id TEXT REFERENCES live_entries(id) ON DELETE SET NULL,version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),updated_by TEXT REFERENCES members(id) ON DELETE SET NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,discipline));
INSERT INTO live_competition_state(event_id,discipline,status,current_entry_id,version,updated_by,updated_at) SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM _explicit_backup_live_competition_state;
CREATE TABLE live_public_votes (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,discipline TEXT NOT NULL CHECK(discipline IN ('show_shine','best_exhaust')),entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,voter_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 10),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(event_id,discipline,entry_id,voter_id));
INSERT INTO live_public_votes(id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at) SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM _explicit_backup_live_public_votes;
CREATE TABLE live_judge_scores (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,scores_json TEXT NOT NULL CHECK(json_valid(scores_json)),note TEXT,submitted INTEGER NOT NULL DEFAULT 0 CHECK(submitted IN (0,1)),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, version INTEGER NOT NULL DEFAULT 1, updated_by TEXT REFERENCES members(id), correction_reason TEXT,UNIQUE(event_id,entry_id,judge_id));
INSERT INTO live_judge_scores(id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason) SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM _explicit_backup_live_judge_scores;
CREATE TABLE live_judge_photos (id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,entry_id TEXT NOT NULL REFERENCES live_entries(id) ON DELETE CASCADE,judge_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,r2_key TEXT NOT NULL UNIQUE,mime_type TEXT NOT NULL,size_bytes INTEGER NOT NULL,gallery_submission_id TEXT REFERENCES gallery_submissions(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO live_judge_photos(id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at) SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM _explicit_backup_live_judge_photos;
CREATE VIEW live_vehicle_catalog AS
SELECT c.id,c.member_id,NULL event_id,c.model,c.body,c.nickname,c.is_primary,
  NULL engine,0 original_m,'garage' source,
  (SELECT p.id FROM car_photos p WHERE p.car_id=c.id ORDER BY p.sort_order,p.id LIMIT 1) photo_id
FROM cars c
UNION ALL
SELECT id,member_id,event_id,model,body,'' nickname,0 is_primary,
  engine,original_m,'competition' source,CASE WHEN r2_key IS NOT NULL THEN id END photo_id
FROM live_competition_cars;
CREATE VIEW live_entry_vehicles AS
SELECT e.id entry_id,e.event_id,COALESCE(a.member_id,e.member_id,c.member_id) member_id,
 COALESCE(a.car_key,e.car_id,e.competition_car_id) car_id,
 COALESCE(a.model,c.model) model,COALESCE(a.body,c.body) body,COALESCE(c.nickname,'') nickname,
 COALESCE(NULLIF(m.nickname,''),NULLIF(a.nickname,''),NULLIF(m.name,''),NULLIF(a.name,''),NULLIF(cc.participant_name,''),'Účastník č. '||substr(COALESCE(a.id,c.id),-8)) participant_name,
 c.photo_id,a.id arrival_id
FROM live_entries e
LEFT JOIN event_arrivals a ON a.event_id=e.event_id AND (a.id=e.arrival_id OR (e.arrival_id IS NULL AND a.car_key=COALESCE(e.car_id,e.competition_car_id)))
LEFT JOIN live_vehicle_catalog c ON c.id=COALESCE(e.car_id,e.competition_car_id,a.garage_car_id,a.competition_car_id) AND (c.event_id IS NULL OR c.event_id=e.event_id)
LEFT JOIN live_competition_cars cc ON cc.id=c.id AND cc.event_id=e.event_id
LEFT JOIN members m ON m.id=COALESCE(a.member_id,e.member_id,c.member_id);
CREATE INDEX live_competition_cars_owner ON live_competition_cars(event_id,member_id,id);
CREATE TRIGGER live_competition_cars_revision_insert AFTER INSERT ON live_competition_cars
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_cars_revision_update AFTER UPDATE ON live_competition_cars
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_cars_revision_delete AFTER DELETE ON live_competition_cars
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_cars_write_guard_insert BEFORE INSERT ON live_competition_cars
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_competition_cars_write_guard_update BEFORE UPDATE ON live_competition_cars
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_competition_cars_write_guard_delete BEFORE DELETE ON live_competition_cars
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE INDEX live_entries_event ON live_entries(event_id,discipline,presented_at,id);
CREATE UNIQUE INDEX live_judge_one_official_set ON live_judge_scores(event_id,entry_id);
CREATE INDEX live_judge_photos_entry ON live_judge_photos(event_id,entry_id,judge_id,created_at);
CREATE INDEX live_judge_scores_results ON live_judge_scores(event_id,entry_id,submitted);
CREATE INDEX live_public_votes_results ON live_public_votes(event_id,discipline,entry_id);
CREATE TRIGGER live_competition_state_revision_delete AFTER DELETE ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_insert AFTER INSERT ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_revision_update AFTER UPDATE ON live_competition_state
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_competition_state_write_guard_delete BEFORE DELETE ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_competition_state_write_guard_insert BEFORE INSERT ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_competition_state_write_guard_update BEFORE UPDATE ON live_competition_state
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_entries_revision_delete AFTER DELETE ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_insert AFTER INSERT ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_revision_update AFTER UPDATE ON live_entries
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_entries_write_guard_delete BEFORE DELETE ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_entries_write_guard_insert BEFORE INSERT ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_entries_write_guard_update BEFORE UPDATE ON live_entries
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_correction_audit AFTER UPDATE ON live_judge_scores
WHEN OLD.submitted=1 AND NEW.version<>OLD.version
BEGIN
 INSERT INTO live_judge_score_audit(event_id,entry_id,author_id,changed_by,reason,before_scores,after_scores,before_note,after_note,from_version,to_version)
 VALUES(OLD.event_id,OLD.entry_id,OLD.judge_id,NEW.updated_by,NEW.correction_reason,OLD.scores_json,NEW.scores_json,OLD.note,NEW.note,OLD.version,NEW.version);
END;
CREATE TRIGGER live_judge_photos_revision_delete AFTER DELETE ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_insert AFTER INSERT ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_revision_update AFTER UPDATE ON live_judge_photos
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_photos_write_guard_delete BEFORE DELETE ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_photos_write_guard_insert BEFORE INSERT ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_photos_write_guard_update BEFORE UPDATE ON live_judge_photos
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_scores_revision_delete AFTER DELETE ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_insert AFTER INSERT ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_revision_update AFTER UPDATE ON live_judge_scores
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_judge_scores_write_guard_delete BEFORE DELETE ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_scores_write_guard_insert BEFORE INSERT ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_judge_scores_write_guard_update BEFORE UPDATE ON live_judge_scores
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_public_votes_revision_delete AFTER DELETE ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT OLD.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=OLD.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_revision_insert AFTER INSERT ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_revision_update AFTER UPDATE ON live_public_votes
BEGIN
  INSERT INTO live_event_revisions(event_id,revision) SELECT NEW.event_id,1 WHERE EXISTS(SELECT 1 FROM events WHERE id=NEW.event_id)
  ON CONFLICT(event_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER live_public_votes_write_guard_delete BEFORE DELETE ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_public_votes_write_guard_insert BEFORE INSERT ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE TRIGGER live_public_votes_write_guard_update BEFORE UPDATE ON live_public_votes
WHEN NOT EXISTS(SELECT 1 FROM schema_migrations WHERE id='2026-09-23-live-writes-enabled')
BEGIN SELECT RAISE(ABORT,'live_schema_upgrading'); END;
CREATE UNIQUE INDEX live_entries_arrival ON live_entries(event_id,discipline,arrival_id);
CREATE TRIGGER live_entry_arrival_identity_insert BEFORE INSERT ON live_entries
BEGIN
 SELECT CASE WHEN NEW.arrival_id IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM event_arrivals a WHERE a.id=NEW.arrival_id AND a.event_id=NEW.event_id
    AND a.arrived_at IS NOT NULL AND (NEW.member_id IS NULL OR NEW.member_id=a.member_id)
 ) THEN RAISE(ABORT,'confirmed_arrival_identity_required') END;
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM live_entry_vehicles v WHERE v.entry_id<>NEW.id AND v.event_id=NEW.event_id
    AND v.car_id=COALESCE(NEW.car_id,NEW.competition_car_id,(SELECT car_key FROM event_arrivals WHERE id=NEW.arrival_id))
    AND EXISTS(SELECT 1 FROM live_entries e WHERE e.id=v.entry_id AND e.discipline=NEW.discipline)
 ) THEN RAISE(ABORT,'duplicate_physical_competition_car') END;
END;
CREATE TRIGGER live_entry_arrival_identity_update BEFORE UPDATE ON live_entries
BEGIN
 SELECT CASE WHEN NEW.arrival_id IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM event_arrivals a WHERE a.id=NEW.arrival_id AND a.event_id=NEW.event_id
    AND a.arrived_at IS NOT NULL AND (NEW.member_id IS NULL OR NEW.member_id=a.member_id)
 ) THEN RAISE(ABORT,'confirmed_arrival_identity_required') END;
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM live_entry_vehicles v WHERE v.entry_id<>NEW.id AND v.event_id=NEW.event_id
    AND v.car_id=COALESCE(NEW.car_id,NEW.competition_car_id,(SELECT car_key FROM event_arrivals WHERE id=NEW.arrival_id))
    AND EXISTS(SELECT 1 FROM live_entries e WHERE e.id=v.entry_id AND e.discipline=NEW.discipline)
 ) THEN RAISE(ABORT,'duplicate_physical_competition_car') END;
END;
CREATE TRIGGER live_explicit_car_owner_insert BEFORE INSERT ON live_entries WHEN NEW.competition_car_id IS NOT NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM live_competition_cars c WHERE c.id=NEW.competition_car_id AND c.event_id=NEW.event_id AND c.member_id IS NEW.member_id)
 THEN RAISE(ABORT,'competition_car_owner_mismatch') END;
END;
CREATE TRIGGER live_explicit_car_owner_update BEFORE UPDATE ON live_entries WHEN NEW.competition_car_id IS NOT NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM live_competition_cars c WHERE c.id=NEW.competition_car_id AND c.event_id=NEW.event_id AND c.member_id IS NEW.member_id)
 THEN RAISE(ABORT,'competition_car_owner_mismatch') END;
END;
CREATE TABLE _explicit_assert(ok INTEGER CHECK(ok=1));
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,member_id,model,body,engine,original_m,created_by,r2_key,mime_type,size_bytes,created_at FROM _explicit_backup_live_competition_cars EXCEPT SELECT id,event_id,member_id,model,body,engine,original_m,created_by,r2_key,mime_type,size_bytes,created_at FROM live_competition_cars) AND NOT EXISTS(SELECT id,event_id,member_id,model,body,engine,original_m,created_by,r2_key,mime_type,size_bytes,created_at FROM live_competition_cars EXCEPT SELECT id,event_id,member_id,model,body,engine,original_m,created_by,r2_key,mime_type,size_bytes,created_at FROM _explicit_backup_live_competition_cars) THEN 1 ELSE 0 END;
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,discipline,member_id,car_id,competition_car_id,arrival_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM _explicit_backup_live_entries EXCEPT SELECT id,event_id,discipline,member_id,car_id,competition_car_id,arrival_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM live_entries) AND NOT EXISTS(SELECT id,event_id,discipline,member_id,car_id,competition_car_id,arrival_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM live_entries EXCEPT SELECT id,event_id,discipline,member_id,car_id,competition_car_id,arrival_id,category,original_m_confirmed_by,presented_at,created_at,voting_closed FROM _explicit_backup_live_entries) THEN 1 ELSE 0 END;
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM _explicit_backup_live_competition_state EXCEPT SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM live_competition_state) AND NOT EXISTS(SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM live_competition_state EXCEPT SELECT event_id,discipline,status,current_entry_id,version,updated_by,updated_at FROM _explicit_backup_live_competition_state) THEN 1 ELSE 0 END;
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM _explicit_backup_live_public_votes EXCEPT SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM live_public_votes) AND NOT EXISTS(SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM live_public_votes EXCEPT SELECT id,event_id,discipline,entry_id,voter_id,score,created_at,updated_at FROM _explicit_backup_live_public_votes) THEN 1 ELSE 0 END;
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM _explicit_backup_live_judge_scores EXCEPT SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM live_judge_scores) AND NOT EXISTS(SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM live_judge_scores EXCEPT SELECT id,event_id,entry_id,judge_id,scores_json,note,submitted,created_at,updated_at,version,updated_by,correction_reason FROM _explicit_backup_live_judge_scores) THEN 1 ELSE 0 END;
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM _explicit_backup_live_judge_photos EXCEPT SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM live_judge_photos) AND NOT EXISTS(SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM live_judge_photos EXCEPT SELECT id,event_id,entry_id,judge_id,r2_key,mime_type,size_bytes,gallery_submission_id,created_at FROM _explicit_backup_live_judge_photos) THEN 1 ELSE 0 END;
INSERT INTO _explicit_assert SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check WHERE parent NOT LIKE '_explicit_backup_%') THEN 1 ELSE 0 END;
DROP TABLE _explicit_assert;
DROP TABLE _explicit_backup_live_judge_photos;
DROP TABLE _explicit_backup_live_judge_scores;
DROP TABLE _explicit_backup_live_public_votes;
DROP TABLE _explicit_backup_live_competition_state;
DROP TABLE _explicit_backup_live_entries;
DROP TABLE _explicit_backup_live_competition_cars;
INSERT INTO schema_migrations(id,description) VALUES('2026-09-30-live-explicit-participants','Explicit jury enrolment using existing car identities; no arrival or finance side effects');

-- Per-member visibility, independent of event activation and judge permissions.
ALTER TABLE members ADD COLUMN show_program_live INTEGER NOT NULL DEFAULT 0 CHECK(show_program_live IN (0,1));
INSERT INTO schema_migrations(id,description) VALUES('2026-10-31-member-live-preference','Per-member opt-in visibility of Program LIVE, initially off');
COMMIT;

-- Member gallery upload attempts (additive, 2026-10-11).
BEGIN;
-- Additive: existing photographs, IDs, timestamps and references are untouched.
CREATE TABLE member_gallery_upload_attempts (
 attempt_id TEXT PRIMARY KEY,
 upload_id TEXT NOT NULL,
 member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 content_sha256 TEXT NOT NULL,
 r2_key TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','committed','failed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL,
 cleanup_checked_at TEXT
);
CREATE INDEX member_gallery_upload_identity ON member_gallery_upload_attempts(member_id,upload_id);
CREATE INDEX member_gallery_upload_pending ON member_gallery_upload_attempts(member_id,state,expires_at);
CREATE INDEX IF NOT EXISTS gallery_member_upload_window ON gallery_submissions(member_id,created_at);
-- Also protects in-flight requests from the previous Worker during rollout.
-- LIVE inserts have event_id and retain their existing independent policy.
CREATE TRIGGER member_gallery_daily_limit BEFORE INSERT ON gallery_submissions
WHEN NEW.event_id IS NULL AND
 (SELECT COUNT(*) FROM gallery_submissions WHERE member_id=NEW.member_id AND created_at>=datetime('now','-1 day'))>=24
BEGIN SELECT RAISE(ABORT,'member_gallery_daily_limit'); END;
INSERT INTO schema_migrations(id,description) VALUES('2026-10-11-photo-upload-attempts','Fenced member gallery uploads and atomic rolling 24-hour quota');
COMMIT;

-- Additive: no backfill, resend, business-state update or historical outbox rebuild.
BEGIN TRANSACTION;
ALTER TABLE email_outbox ADD COLUMN tx_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE email_outbox ADD COLUMN event_key TEXT;
ALTER TABLE email_outbox ADD COLUMN entity_type TEXT;
ALTER TABLE email_outbox ADD COLUMN entity_id TEXT;
ALTER TABLE email_outbox ADD COLUMN event_id TEXT;
ALTER TABLE email_outbox ADD COLUMN source_outbox_id TEXT;
ALTER TABLE email_outbox ADD COLUMN retry_of TEXT;
ALTER TABLE email_outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE email_outbox ADD COLUMN started_at TEXT;
ALTER TABLE email_outbox ADD COLUMN provider_request_id TEXT;
ALTER TABLE email_outbox ADD COLUMN delivered_at TEXT;
ALTER TABLE email_outbox ADD COLUMN rendered_html TEXT;
ALTER TABLE email_outbox ADD COLUMN rendered_text TEXT;
CREATE UNIQUE INDEX email_transaction_event ON email_outbox(event_key) WHERE event_key IS NOT NULL;
CREATE UNIQUE INDEX email_transaction_source ON email_outbox(source_outbox_id) WHERE source_outbox_id IS NOT NULL;
CREATE UNIQUE INDEX email_transaction_retry ON email_outbox(retry_of) WHERE retry_of IS NOT NULL;
CREATE INDEX email_transaction_pending ON email_outbox(tx_version,status,created_at);
CREATE TABLE transactional_email_events(
 id TEXT PRIMARY KEY, outbox_id TEXT NOT NULL REFERENCES email_outbox(id),
 provider_event_key TEXT NOT NULL UNIQUE, event_type TEXT NOT NULL, occurred_at TEXT NOT NULL
);
CREATE TABLE transactional_email_audit(
 id TEXT PRIMARY KEY, outbox_id TEXT NOT NULL REFERENCES email_outbox(id), actor_id TEXT NOT NULL,
 action TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One server-side switch. Initial deployment never enables delivery.
CREATE TABLE transactional_email_control(
 id INTEGER PRIMARY KEY CHECK(id=1),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(typeof(enabled)='integer' AND enabled IN (0,1)),
 activated_at TEXT,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)
);
INSERT INTO transactional_email_control(id) VALUES(1);
CREATE TRIGGER email_transport_control_changed AFTER UPDATE OF enabled ON transactional_email_control
WHEN NEW.enabled<>OLD.enabled BEGIN
 UPDATE transactional_email_control SET activated_at=COALESCE(OLD.activated_at,CASE WHEN NEW.enabled=1 THEN CURRENT_TIMESTAMP END),
 revision=OLD.revision+1 WHERE id=1;
END;
CREATE TRIGGER email_transport_activation_immutable BEFORE UPDATE OF activated_at ON transactional_email_control
WHEN OLD.activated_at IS NOT NULL AND NEW.activated_at IS NOT OLD.activated_at BEGIN
 SELECT RAISE(ABORT,'transactional_activation_is_immutable');
END;
CREATE TRIGGER email_transport_control_retain BEFORE DELETE ON transactional_email_control BEGIN
 SELECT RAISE(ABORT,'transactional_control_must_be_retained');
END;
-- Admission is decided atomically with the business intent, not by wall-clock comparisons.
-- After first activation, pauses retain queued work instead of discarding it.
CREATE TRIGGER email_transport_initial_insert AFTER INSERT ON email_outbox
WHEN NEW.tx_version=1 AND NEW.status='queued' AND NOT EXISTS(SELECT 1 FROM transactional_email_control WHERE id=1 AND activated_at IS NOT NULL) BEGIN
 UPDATE email_outbox SET status='skipped',error_message='before_initial_activation' WHERE id=NEW.id;
END;
CREATE TRIGGER email_transport_initial_promote AFTER UPDATE OF tx_version ON email_outbox
WHEN OLD.tx_version=0 AND NEW.tx_version=1 AND NEW.status='queued' AND NOT EXISTS(SELECT 1 FROM transactional_email_control WHERE id=1 AND activated_at IS NOT NULL) BEGIN
 UPDATE email_outbox SET status='skipped',error_message='before_initial_activation' WHERE id=NEW.id;
END;
-- Also stop older Worker versions which have read an intent but have not claimed it yet.
-- Claims already made before migration can be in flight and must be drained separately.
CREATE TRIGGER email_transport_arrival_claim BEFORE UPDATE OF status ON email_outbox
WHEN NEW.status='sending' AND OLD.status<>'sending' AND (NEW.tx_version=1 OR NEW.template_key='arrival_invitation')
 AND (NEW.tx_version<>1 OR NOT EXISTS(SELECT 1 FROM transactional_email_control WHERE id=1 AND enabled=1 AND activated_at IS NOT NULL)) BEGIN
 SELECT RAISE(IGNORE);
END;
CREATE TRIGGER email_transport_merch_claim BEFORE UPDATE OF status ON merch_outbox
WHEN NEW.status='sending' AND OLD.status<>'sending' AND NOT EXISTS(
 SELECT 1 FROM email_outbox o JOIN transactional_email_control c ON c.id=1
 WHERE o.source_outbox_id=NEW.id AND o.tx_version=1 AND o.status='queued' AND c.enabled=1 AND c.activated_at IS NOT NULL) BEGIN
 SELECT RAISE(IGNORE);
END;

-- Bootstrap inserts last_login_at; fixture/import-only member rows do not represent new logins/accounts.
CREATE TRIGGER email_account_created AFTER INSERT ON members WHEN NEW.last_login_at IS NOT NULL AND NEW.status='active' BEGIN
 INSERT INTO email_outbox(id,member_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id)
 VALUES(lower(hex(randomblob(16))),NEW.id,'account_created',NEW.email,'Účet Můj United je připravený',1,'account-created:'||NEW.id,'account',NEW.id);
END;
CREATE TRIGGER email_preliminary_created AFTER INSERT ON preliminary_reservations WHEN NEW.status='active' BEGIN
 INSERT INTO email_outbox(id,member_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),NEW.member_id,'preliminary_saved',m.email,'Nezávazný plán je uložený',1,'preliminary:'||NEW.id,'preliminary',NEW.id,NEW.event_id FROM members m WHERE m.id=NEW.member_id;
END;
CREATE TRIGGER email_reservation_created AFTER INSERT ON reservations BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),NEW.member_id,NEW.id,'reservation_submitted',m.email,'Žádost o rezervaci jsme přijali',1,'reservation-created:'||NEW.id,'reservation',NEW.id,NEW.event_id FROM members m WHERE m.id=NEW.member_id;
END;
CREATE TRIGGER email_reservation_status AFTER UPDATE OF status ON reservations WHEN NEW.status<>OLD.status AND NEW.status IN ('pending','approved','rejected','cancelled') BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),NEW.member_id,NEW.id,
 CASE NEW.status WHEN 'pending' THEN 'reservation_submitted' WHEN 'approved' THEN 'reservation_approved' WHEN 'rejected' THEN 'reservation_rejected' ELSE 'reservation_cancelled' END,
 m.email,'Rozhodnutí rezervace',1,'reservation-status:'||lower(hex(randomblob(16))),'reservation',NEW.id,NEW.event_id FROM members m WHERE m.id=NEW.member_id
 AND NOT EXISTS(SELECT 1 FROM reservation_requests WHERE reservation_id=NEW.id AND status='pending');
END;
CREATE TRIGGER email_reservation_payment AFTER UPDATE OF amount_paid_czk ON reservations WHEN NEW.amount_paid_czk<>OLD.amount_paid_czk BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id,payload_json)
 SELECT lower(hex(randomblob(16))),NEW.member_id,NEW.id,'reservation_payment',m.email,'Evidence platby rezervace',1,'reservation-payment:'||lower(hex(randomblob(16))),'reservation',NEW.id,NEW.event_id,json_object('deltaCzk',NEW.amount_paid_czk-OLD.amount_paid_czk) FROM members m WHERE m.id=NEW.member_id;
END;
CREATE TRIGGER email_reservation_price AFTER UPDATE OF amount_due_czk ON reservations WHEN NEW.status='approved' AND OLD.status='approved' AND NEW.amount_due_czk<>OLD.amount_due_czk BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),NEW.member_id,NEW.id,'reservation_changed',m.email,'Potvrzená změna ceny rezervace',1,'reservation-price:'||lower(hex(randomblob(16))),'reservation',NEW.id,NEW.event_id FROM members m WHERE m.id=NEW.member_id
 AND NOT EXISTS(SELECT 1 FROM reservation_requests WHERE reservation_id=NEW.id AND status='pending');
END;
CREATE TRIGGER email_request_created AFTER INSERT ON reservation_requests BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),NEW.member_id,NEW.reservation_id,'request_'||NEW.request_type,m.email,'Žádost byla přijata',1,'request-created:'||NEW.id,'request',NEW.id,r.event_id FROM members m JOIN reservations r ON r.id=NEW.reservation_id WHERE m.id=NEW.member_id;
END;
CREATE TRIGGER email_request_decided AFTER UPDATE OF status ON reservation_requests WHEN OLD.status='pending' AND NEW.status IN ('approved','rejected') BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),NEW.member_id,NEW.reservation_id,
 CASE WHEN NEW.status='approved' AND NEW.request_type='cancellation' THEN 'reservation_cancelled' ELSE 'request_'||NEW.status END,
 m.email,'Žádost byla vyřízena',1,'request-decision:'||NEW.id,'request',NEW.id,r.event_id FROM members m JOIN reservations r ON r.id=NEW.reservation_id WHERE m.id=NEW.member_id;
END;
-- Existing Merch intent stays authoritative. Only NEW intents enter the shared transport.
CREATE TRIGGER email_merch_intent AFTER INSERT ON merch_outbox BEGIN
 INSERT INTO email_outbox(id,member_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,source_outbox_id,payload_json)
 SELECT lower(hex(randomblob(16))),o.member_id,COALESCE(json_extract(NEW.payload,'$.template'),CASE WHEN NEW.kind LIKE 'withdraw-%' THEN 'merch_withdraw' WHEN NEW.kind LIKE 'complaint-%' THEN 'merch_complaint' WHEN NEW.kind LIKE 'status-%' THEN 'merch_sent' ELSE 'merch_confirmation' END),json_extract(o.snapshot,'$.address.email'),json_extract(NEW.payload,'$.subject'),1,'merch:'||NEW.id,'merch',NEW.order_id,NEW.id,NEW.payload FROM merch_orders o WHERE o.id=NEW.order_id;
END;
CREATE TRIGGER email_arrival_intent AFTER INSERT ON email_outbox WHEN NEW.template_key='arrival_invitation' AND NEW.tx_version=0 BEGIN
 UPDATE email_outbox SET tx_version=1,event_key='arrival:'||NEW.id,entity_type='arrival',entity_id=json_extract(NEW.payload_json,'$.arrivalId') WHERE id=NEW.id;
END;
CREATE TRIGGER email_event_payment_details AFTER UPDATE OF payment_deadline,payment_recipient_name,payment_account_display,payment_iban ON events
WHEN OLD.payment_deadline IS NOT NEW.payment_deadline OR OLD.payment_recipient_name IS NOT NEW.payment_recipient_name OR OLD.payment_account_display IS NOT NEW.payment_account_display OR OLD.payment_iban IS NOT NEW.payment_iban BEGIN
 INSERT INTO email_outbox(id,member_id,reservation_id,template_key,recipient_email,subject,tx_version,event_key,entity_type,entity_id,event_id)
 SELECT lower(hex(randomblob(16))),r.member_id,r.id,'reservation_changed',m.email,'Potvrzená změna platebních údajů',1,'payment-details:'||lower(hex(randomblob(16))),'reservation',r.id,r.event_id FROM reservations r JOIN members m ON m.id=r.member_id WHERE r.event_id=NEW.id AND r.status='approved' AND r.amount_due_czk>r.amount_paid_czk;
END;
-- During schema -> Worker rollout, a previous Worker may still finish a Merch send.
-- Mirror only linked NEW intents; never re-enqueue or backfill historical messages.
CREATE TRIGGER email_merch_delivery_compat AFTER UPDATE OF status ON merch_outbox BEGIN
 UPDATE email_outbox SET status=CASE NEW.status WHEN 'pending' THEN status WHEN 'sending' THEN CASE WHEN status='queued' THEN 'sending' ELSE status END WHEN 'sent' THEN CASE WHEN status IN ('delivered','failed') THEN status ELSE 'sent' END ELSE CASE WHEN status IN ('queued','sending') THEN NEW.status ELSE status END END,
 started_at=CASE WHEN NEW.status='sending' THEN COALESCE(started_at,CURRENT_TIMESTAMP) ELSE started_at END,
 sent_at=CASE WHEN NEW.status='sent' THEN COALESCE(sent_at,CURRENT_TIMESTAMP) ELSE sent_at END,
 error_message=COALESCE(NEW.error_code,error_message) WHERE source_outbox_id=NEW.id AND tx_version=1;
END;
INSERT INTO schema_migrations(id,description) VALUES('2026-10-23-transactional-emails','Shared transactional delivery metadata and atomic event intents; no historical backfill');
COMMIT;

-- Additive, separate from members, campaigns, bookings and LIVE. No recipients seeded.
CREATE TABLE private_polls (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES members(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 closed_at TEXT
);
CREATE TABLE private_poll_invitations (
 id TEXT PRIMARY KEY,
 poll_id TEXT NOT NULL REFERENCES private_polls(id),
 recipient_email TEXT NOT NULL COLLATE NOCASE,
 recipient_name TEXT NOT NULL DEFAULT '',
 token_hash TEXT NOT NULL UNIQUE,
 answer TEXT CHECK(answer IN ('yes','no','maybe')),
 score INTEGER CHECK(score IS NULL OR (typeof(score)='integer' AND score BETWEEN 0 AND 10)),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 last_operation_id TEXT,
 updated_at TEXT,
 UNIQUE(poll_id,recipient_email),
 CHECK(score IS NULL OR (answer IS NOT NULL AND answer='yes'))
);
CREATE INDEX private_poll_results ON private_poll_invitations(poll_id,updated_at);
INSERT INTO schema_migrations(id,description) VALUES('2026-10-27-private-polls','Private invitation choices and optional 0-10 score; no mail intents or existing-data changes');

ALTER TABLE events ADD COLUMN admission_early_czk INTEGER CHECK (admission_early_czk >= 0);
ALTER TABLE events ADD COLUMN admission_early_through TEXT;
-- Zero retains the original per-person, per-stay tariff. A positive minimum
-- charges the person rate per night, respecting the minimum in each unit.
ALTER TABLE event_accommodation_options ADD COLUMN nightly_min_people INTEGER NOT NULL DEFAULT 0 CHECK (nightly_min_people >= 0);

ALTER TABLE reservations ADD COLUMN meal_items TEXT NOT NULL DEFAULT '[]';
ALTER TABLE reservations ADD COLUMN meal_total_czk INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reservations ADD COLUMN meal_revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE event_meals (
 event_id TEXT NOT NULL REFERENCES events(id), day TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('breakfast','lunch','dinner')),
 price_czk INTEGER NOT NULL CHECK(price_czk>=0), available INTEGER NOT NULL DEFAULT 0 CHECK(available IN(0,1)),
 closes_at TEXT, PRIMARY KEY(event_id, day, kind)
);
ALTER TABLE event_accommodation_options ADD COLUMN purchase_person_night_czk INTEGER NOT NULL DEFAULT 0;

-- Private purchase snapshot. Existing negotiated reservations keep their original amounts.
ALTER TABLE reservation_accommodation ADD COLUMN purchase_total_czk INTEGER;

CREATE TRIGGER reservation_purchase_insert AFTER INSERT ON reservation_accommodation
WHEN EXISTS(SELECT 1 FROM event_accommodation_options o WHERE o.id=NEW.option_id AND o.event_id='united-2027')
BEGIN
 UPDATE reservation_accommodation SET purchase_total_czk=(
   SELECT CASE WHEN o.purchase_person_night_czk>0 THEN
      MAX(NEW.people_count,o.nightly_min_people*NEW.unit_count)*NEW.nights*o.purchase_person_night_czk
      + NEW.bedding_total_czk + NEW.city_tax_total_czk END
   FROM event_accommodation_options o WHERE o.id=NEW.option_id)
 WHERE reservation_id=NEW.reservation_id;
END;

CREATE TRIGGER reservation_purchase_update AFTER UPDATE OF option_id,people_count,unit_count,nights,total_czk ON reservation_accommodation
WHEN EXISTS(SELECT 1 FROM event_accommodation_options o WHERE o.id=NEW.option_id AND o.event_id='united-2027')
BEGIN
 UPDATE reservation_accommodation SET purchase_total_czk=(
   SELECT CASE WHEN o.purchase_person_night_czk>0 THEN
      MAX(NEW.people_count,o.nightly_min_people*NEW.unit_count)*NEW.nights*o.purchase_person_night_czk
      + NEW.bedding_total_czk + NEW.city_tax_total_czk END
   FROM event_accommodation_options o WHERE o.id=NEW.option_id)
 WHERE reservation_id=NEW.reservation_id;
END;

-- Preserve a historical purchase quote when only the reservation note changes.
DROP TRIGGER IF EXISTS reservation_purchase_update;
CREATE TRIGGER reservation_purchase_update AFTER UPDATE OF option_id,people_count,unit_count,nights,total_czk ON reservation_accommodation
WHEN EXISTS(SELECT 1 FROM event_accommodation_options o WHERE o.id=NEW.option_id AND o.event_id='united-2027')
AND (OLD.option_id IS NOT NEW.option_id OR OLD.people_count IS NOT NEW.people_count
 OR OLD.unit_count IS NOT NEW.unit_count OR OLD.nights IS NOT NEW.nights OR OLD.total_czk IS NOT NEW.total_czk)
BEGIN
 UPDATE reservation_accommodation SET purchase_total_czk=(
   SELECT CASE WHEN o.purchase_person_night_czk>0 THEN
      MAX(NEW.people_count,o.nightly_min_people*NEW.unit_count)*NEW.nights*o.purchase_person_night_czk
      + NEW.bedding_total_czk + NEW.city_tax_total_czk END
   FROM event_accommodation_options o WHERE o.id=NEW.option_id)
 WHERE reservation_id=NEW.reservation_id;
END;

-- Defaults preserve historical pricing and agreed payment dates.
ALTER TABLE event_accommodation_options ADD COLUMN city_tax_basis TEXT NOT NULL DEFAULT 'night' CHECK(city_tax_basis IN ('night','calendar_day'));
ALTER TABLE events ADD COLUMN payment_due_days INTEGER CHECK(payment_due_days>0);
ALTER TABLE reservations ADD COLUMN payment_due_at TEXT;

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

CREATE TABLE IF NOT EXISTS verification_mail_attempts (
  member TEXT NOT NULL,
  recipient TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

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
