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
