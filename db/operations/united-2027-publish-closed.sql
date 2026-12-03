-- Apply only after the edition has been staged. Publishing the date is independent of taking bookings.
UPDATE events SET is_current=0 WHERE is_current=1 AND id<>'united-2027'
 AND EXISTS(SELECT 1 FROM events WHERE id='united-2027' AND starts_on='2027-06-11' AND ends_on='2027-06-13');
UPDATE events SET is_current=1, registration_status='closed',live_enabled=0
 WHERE id='united-2027' AND starts_on='2027-06-11' AND ends_on='2027-06-13';
UPDATE event_preliminary_settings SET enabled=0,revision=revision+1,write_token=lower(hex(randomblob(16)))
 WHERE event_id='united-2027' AND enabled=1;
