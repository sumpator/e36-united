// A tent is an attendance preference. Only the campsite can allocate a pitch.
// Requests with a catalog ID still go through normal offer validation.
export function isOwnTent(eventId, accommodation, optionId, attendanceType) {
  return eventId === 'united-2027' && attendanceType !== 'day_visit'
    && accommodation === 'Stan' && !optionId;
}
