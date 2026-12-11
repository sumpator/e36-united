-- Defaults preserve historical pricing and agreed payment dates.
ALTER TABLE event_accommodation_options ADD COLUMN city_tax_basis TEXT NOT NULL DEFAULT 'night' CHECK(city_tax_basis IN ('night','calendar_day'));
ALTER TABLE events ADD COLUMN payment_due_days INTEGER CHECK(payment_due_days>0);
ALTER TABLE reservations ADD COLUMN payment_due_at TEXT;
