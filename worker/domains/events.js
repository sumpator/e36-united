import { nextEventPresentation } from '../../public-event-presentation.js';
import { json } from "../http/responses.js";
import { clean } from "../utils/text.js";

export const registeredAdmissionSql = (dateSql) =>
  `CASE WHEN admission_early_czk IS NOT NULL AND ${dateSql} <= admission_early_through
        THEN admission_early_czk ELSE admission_registered_czk END`;

const eventSelect = env => `
  SELECT
    id, year, title, registration_status, is_current, COALESCE(live_enabled,0) AS live_enabled,
    ${env.ADMIN_READ ? "COALESCE((SELECT revision FROM admin_resource_versions WHERE resource_type='event-settings' AND resource_id='*'),0)" : '0'} AS admin_revision,
    ${env.ADMIN_READ ? "COALESCE((SELECT revision FROM admin_resource_versions WHERE resource_type='accommodation-catalog' AND resource_id=events.id),0)" : '0'} AS accommodation_revision,
    accommodation_capacity, reservation_capacity,
    full_weekend_nights, saturday_only_nights, ${env.ADMIN_READ ? "admission_registered_czk" : registeredAdmissionSql("?")+" AS admission_registered_czk"}, admission_onsite_czk,
    booking_commitment_czk, booking_due_at, booking_paid_czk,
    event_end_at, starts_on, ends_on, venue_name,
    currency, payment_deadline, payment_due_days,
    payment_recipient_name, payment_account_display, payment_iban,
    payment_message_prefix, payment_test_mode
  FROM events
`;

const priceDateBindings = env => env.ADMIN_READ ? [] : [pragueToday(env.clock?.())];

async function getCurrentEvent(env) {
  return await env.DB.prepare(`${eventSelect(env)}
    ORDER BY is_current DESC, year DESC
    LIMIT 1
  `).bind(...priceDateBindings(env)).first();
}

export function eventIsPublished(event, today=pragueToday()) {
  if (!event?.is_current || !event.starts_on || !event.ends_on ||
      Number(event.starts_on.slice(0,4)) !== Number(event.year)) return false;
  return Boolean(nextEventPresentation({startsOn:event.starts_on, endsOn:event.ends_on},today));
}
export function pragueToday(now=new Date()) {
  return now.toLocaleDateString('sv-SE',{timeZone:'Europe/Prague'});
}
async function getEventById(env, eventId) {
  if (!eventId) return null;
  return await env.DB.prepare(`${eventSelect(env)}
    WHERE id = ?
    LIMIT 1
  `).bind(...priceDateBindings(env),eventId).first();
}

async function getRequestedAdminEvent(env, url) {
  const eventId = clean(url.searchParams.get("eventId"));
  return eventId ? await getEventById(env, eventId) : await getCurrentEvent(env);
}

function publicAdminEvent(event) {
  if (!event) return null;
  return {
    id: event.id,
    title: event.title || `United ${event.year}`,
    revision: Number(event.admin_revision || 0),
    accommodationRevision: Number(event.accommodation_revision || 0),
    year: Number(event.year || 0),
    isCurrent: !!event.is_current,
    liveEnabled: !!event.live_enabled,
    registrationStatus: event.registration_status || "", admissionRegisteredCzk:event.admission_registered_czk, admissionOnsiteCzk:event.admission_onsite_czk,
    accommodationCapacity: Number(event.accommodation_capacity || 0),
    reservationCapacity: Number(event.reservation_capacity || 0),
    fullWeekendNights: Number(event.full_weekend_nights ?? 2),
    saturdayOnlyNights: Number(event.saturday_only_nights ?? 1),
    bookingCommitmentCzk: Number(event.booking_commitment_czk || 0),
    bookingDueAt: event.booking_due_at || null,
    bookingPaidCzk: Number(event.booking_paid_czk || 0),
    currency: event.currency || "CZK",
    paymentDeadline: event.payment_deadline || null, paymentDueDays:event.payment_due_days || null,
    eventEndAt: event.event_end_at || null,
    venueName: event.venue_name || null,
    paymentTestMode: event.payment_test_mode !== 0,
  };
}

async function getAdminEvents(env, origin) {
  const rows = await env.DB.prepare(`${eventSelect(env)}
    ORDER BY year DESC
  `).bind(...priceDateBindings(env)).all();
  return json({ ok: true, events: (rows.results || []).map(publicAdminEvent) }, 200, origin);
}

export {
  getAdminEvents,
  getCurrentEvent,
  getEventById,
  getRequestedAdminEvent,
  publicAdminEvent,
};
