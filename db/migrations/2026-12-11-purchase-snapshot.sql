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
