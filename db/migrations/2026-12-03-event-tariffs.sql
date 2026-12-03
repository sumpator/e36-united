ALTER TABLE events ADD COLUMN admission_early_czk INTEGER CHECK (admission_early_czk >= 0);
ALTER TABLE events ADD COLUMN admission_early_through TEXT;
-- Zero retains the original per-person, per-stay tariff. A positive minimum
-- charges the person rate per night, respecting the minimum in each unit.
ALTER TABLE event_accommodation_options ADD COLUMN nightly_min_people INTEGER NOT NULL DEFAULT 0 CHECK (nightly_min_people >= 0);
