-- Stages the edition without making it current or changing registration status.
INSERT INTO events(id, year, title, starts_on, ends_on, registration_status, is_current,
                   admission_early_czk, admission_early_through, admission_registered_czk, admission_onsite_czk)
SELECT 'united-2027', 2027, 'United 2027', '2027-06-11', '2027-06-13', 'closed', 0,
       500, '2027-01-31', 600, 800 WHERE NOT EXISTS(SELECT 1 FROM events WHERE id='united-2027');
UPDATE events SET admission_early_czk=500, admission_early_through='2027-01-31',
  admission_registered_czk=600, admission_onsite_czk=800 WHERE id='united-2027';

-- Apply after provisioning the brick cabin inventory. Capacity and sales status
-- belong to the organizer. Reapplying does not change any reservation snapshots.
UPDATE event_accommodation_options SET nightly_min_people=2, unit_price_czk=0,
  person_price_czk=660, bedding_fee_per_person_czk=61, city_tax_per_person_per_night_czk=15
WHERE event_id='united-2027' AND kind='cabin'
  AND (id='united-2027-brick' OR name IN ('Zděná chatka', 'Chatka zděná'));
