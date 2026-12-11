-- Stages the edition without making it current or changing registration status.
INSERT INTO events(id, year, title, starts_on, ends_on, registration_status, is_current,
                   admission_early_czk, admission_early_through, admission_registered_czk, admission_onsite_czk)
SELECT 'united-2027', 2027, 'United 2027', '2027-06-11', '2027-06-13', 'closed', 0,
       500, '2027-01-31', 600, 800 WHERE NOT EXISTS(SELECT 1 FROM events WHERE id='united-2027');
UPDATE events SET admission_early_czk=500, admission_early_through='2027-01-31',
  admission_registered_czk=600, admission_onsite_czk=800 WHERE id='united-2027';

-- Organizer approved 20 brick cabins and 5 hotel apartments on 11 December.
INSERT OR IGNORE INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,capacity_per_unit,units_total)
 VALUES('united-2027-brick','united-2027','Zděná chatka','cabin','limited',4,20),
 ('united-2027-apartment','united-2027','Hotelový apartmán','apartment','limited',5,5);
-- Apply the approved inventory and tariff without changing reservation snapshots
-- or opening registrations.
UPDATE event_accommodation_options SET units_total=20, city_tax_basis='calendar_day', inventory_mode='limited', capacity_per_unit=4, nightly_min_people=2, unit_price_czk=0,
  person_price_czk=680, bedding_fee_per_person_czk=61, city_tax_per_person_per_night_czk=15
WHERE event_id='united-2027' AND kind='cabin'
  AND (id='united-2027-brick' OR name IN ('Zděná chatka', 'Chatka zděná'));

UPDATE events SET starts_on='2027-06-11',ends_on='2027-06-13',title='United 2027',venue_name='Zbraslavice',payment_recipient_name='United Classic Cars, z.s.',
 payment_account_display='3636363601/2010',payment_iban='CZ0220100000003636363601',payment_message_prefix='United 2027',payment_due_days=14
 WHERE id='united-2027';
UPDATE event_accommodation_options SET purchase_person_night_czk=620 WHERE event_id='united-2027'
 AND kind='cabin' AND (id='united-2027-brick' OR name IN ('Zděná chatka','Chatka zděná'));
UPDATE event_accommodation_options SET units_total=5, city_tax_basis='calendar_day', inventory_mode='limited', capacity_per_unit=5, nightly_min_people=4,unit_price_czk=0,person_price_czk=790,
 purchase_person_night_czk=720,bedding_fee_per_person_czk=61,city_tax_per_person_per_night_czk=15
 WHERE event_id='united-2027' AND kind='apartment' AND (id='united-2027-apartment' OR name='Hotelový apartmán');
-- Remove superseded offers without deleting historic allocations or prices.
UPDATE event_accommodation_options SET active=0 WHERE event_id='united-2027'
 AND NOT ((kind='cabin' AND (id='united-2027-brick' OR name IN ('Zděná chatka','Chatka zděná')))
 OR (kind='apartment' AND (id='united-2027-apartment' OR name='Hotelový apartmán')));
WITH days(day) AS (VALUES ('2027-06-11'),('2027-06-12'),('2027-06-13')),
 meals(kind,price) AS (VALUES ('breakfast',150),('lunch',164),('dinner',142))
INSERT OR IGNORE INTO event_meals(event_id,day,kind,price_czk)
 SELECT 'united-2027',day,kind,price FROM days CROSS JOIN meals;

-- Inclusive 31 May in Prague (CEST); slots close at the start of 1 June.
UPDATE event_meals SET available=CASE WHEN day='2027-06-12' OR (day='2027-06-13' AND kind='breakfast') THEN 1 ELSE 0 END,
 closes_at='2027-05-31T22:00:00.000Z' WHERE event_id='united-2027';
