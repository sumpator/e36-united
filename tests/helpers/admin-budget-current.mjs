// Historical budget evidence stays frozen. These explicit projection additions
// were approved for LIVE/event identity and the arrivals price model; joins,
// predicates, ordering and pagination must still match the accepted baseline.
export const normalizeSql = sql => sql.replace(/\s+/g, ' ').trim();
const paymentState = "(CASE WHEN r.amount_paid_czk>r.amount_due_czk THEN 'overpaid' WHEN r.amount_paid_czk=r.amount_due_czk THEN CASE WHEN r.amount_due_czk=0 THEN 'not_required' ELSE 'paid' END WHEN r.amount_paid_czk>0 THEN 'underpaid' ELSE 'unpaid' END)";
export function currentBudgetSql(sql) {
  return normalizeSql(sql)
    // Compare the linked member address with the stored subscription using already joined columns.
    .replace("c.id AS persisted_contact_id,", "c.id AS persisted_contact_id, CASE WHEN c.normalized_email <> lower(trim(COALESCE(NULLIF(trim(m.email), ''), c.email))) THEN 1 ELSE 0 END AS address_changed,")
    .replace("NULL AS persisted_contact_id,", "NULL AS persisted_contact_id, 0 AS address_changed,")
    // Per-reservation due date and configurable fee basis: no new joins or scans.
    .replaceAll('(SELECT payment_deadline FROM selected)','COALESCE(payment_due_at,(SELECT payment_deadline FROM selected))')
    .replaceAll('e.payment_deadline','COALESCE(r.payment_due_at,e.payment_deadline)')
    .replaceAll('COALESCE(r.payment_due_at,e.payment_deadline),','COALESCE(r.payment_due_at,e.payment_deadline) AS payment_deadline,')
    .replaceAll('currency, payment_deadline,','currency, payment_deadline, payment_due_days,')
    .replaceAll('o.city_tax_per_person_per_night_czk,','o.city_tax_per_person_per_night_czk, o.city_tax_basis,')
    .replaceAll('o.units_total, o.capacity_per_unit, o.unit_price','o.units_total, o.capacity_per_unit, o.purchase_person_night_czk, o.unit_price')
    .replaceAll('o.unit_price_czk, o.person_price_czk', 'o.nightly_min_people, o.unit_price_czk, o.person_price_czk')
    .replace('SELECT id, year, registration_status', 'SELECT id, year, title, registration_status')
    .replace('is_current, COALESCE((SELECT', 'is_current, COALESCE(live_enabled,0) AS live_enabled, COALESCE((SELECT')
    .replace('full_weekend_nights, saturday_only_nights, booking_commitment_czk', 'full_weekend_nights, saturday_only_nights, admission_registered_czk, admission_onsite_czk, booking_commitment_czk')
    .replace("COALESCE(SUM(status IN ('pending','approved') AND attendance_type='full_weekend')", "COALESCE(SUM(status IN ('pending','approved') AND attendance_type='friday_only'),0) AS attendance_friday_only, COALESCE(SUM(status IN ('pending','approved') AND attendance_type='full_weekend')")
    // Collectible dues are limited to approved reservations in both existing counts.
    .replace("SUM(amount_due_czk>0 AND amount_paid_czk=0),0) AS pay_unpaid", "SUM(status='approved' AND amount_due_czk>0 AND amount_paid_czk=0),0) AS pay_unpaid")
    .replace("SUM(amount_paid_czk>0 AND amount_paid_czk<amount_due_czk),0) AS pay_underpaid", "SUM(status='approved' AND amount_paid_czk>0 AND amount_paid_czk<amount_due_czk),0) AS pay_underpaid")
    .replace(`COUNT(CASE WHEN ${paymentState}='unpaid' THEN`, `COUNT(CASE WHEN (r.status='approved' AND ${paymentState}='unpaid') THEN`)
    .replace(`COUNT(CASE WHEN ${paymentState}='underpaid' THEN`, `COUNT(CASE WHEN (r.status='approved' AND ${paymentState}='underpaid') THEN`)
    // Separate active tent registrations within the existing aggregate.
    .replace('AS no_accommodation FROM r', "AS no_accommodation, COALESCE(SUM(status IN ('pending','approved') AND accommodation='Stan'),0) AS tent_registrations FROM r")
    .replace('metrics.no_accommodation,','metrics.no_accommodation, metrics.tent_registrations,')
    .replace('metrics.attendance_full_weekend,','metrics.attendance_friday_only, metrics.attendance_full_weekend,')
    .replace('ra.total_czk AS accommodation_total_czk,','ra.total_czk AS accommodation_total_czk, ra.purchase_total_czk AS private_purchase_total_czk,')
    .replace('r.paid_at, r.amount_due_czk', 'r.paid_at, r.meal_items, r.meal_total_czk, r.admission_czk, r.amount_due_czk');
}
export const MEMBER_ARRIVALS_SQL = "SELECT a.id,a.model,a.plate,a.arrived_at arrivedAt,a.crew,a.services_czk+CASE WHEN a.free_reason IS NULL THEN a.admission_czk ELSE 0 END due,COALESCE((SELECT SUM(p.amount_czk) FROM event_payments p WHERE (a.reservation_id IS NOT NULL AND p.reservation_id=a.reservation_id) OR (a.reservation_id IS NULL AND p.arrival_id=a.id)),0) paid FROM event_arrivals a WHERE a.member_id=? AND a.event_id=? ORDER BY a.arrived_at DESC";
