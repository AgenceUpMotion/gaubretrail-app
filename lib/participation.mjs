// Event wall-clock times: comparisons do not depend on the device timezone.
export function slotInterval(slot) {
  if (!slot || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.start || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.end || '')) return null;
  const endDate = slot.endDate || slot.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return null;
  const start = Date.parse(`${slot.date}T${slot.start}:00Z`), end = Date.parse(`${endDate}T${slot.end}:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || new Date(start).toISOString().slice(0, 10) !== slot.date || new Date(end).toISOString().slice(0, 10) !== endDate) return null;
  return [start, end];
}

export function validAvailability(slots) {
  return Array.isArray(slots) && slots.length <= 20 && slots.every(slot => Boolean(slotInterval(slot)));
}

export function participationDetails(volunteer, editionId) {
  return volunteer.participations?.[editionId] || [...(volunteer.applicationHistory || []), volunteer.application].filter(Boolean).findLast(application => application.editionId === editionId) || {};
}

export function participates(volunteer, editionId) {
  if (!volunteer?.active) return false;
  const legacyPending = volunteer.applicationPending && !volunteer.applicationReviews?.[editionId] && [...(volunteer.applicationHistory || []), volunteer.application].some(application => application?.editionId === editionId);
  return !legacyPending && (volunteer.organizationMember || !Array.isArray(volunteer.editionIds) || volunteer.editionIds.includes(editionId)) && !['pending', 'rejected'].includes(volunteer.participations?.[editionId]?.status);
}

export function canPublish(volunteer, editionId) {
  if (volunteer?.publicVisible !== true || !participates(volunteer, editionId)) return false;
  const local = participationDetails(volunteer, editionId);
  if (local.publicVisible !== undefined) return local.publicVisible === true;
  // A scoped permission must not implicitly enable another edition.
  return !Object.values(volunteer.participations || {}).some(p => p.publicVisible !== undefined);
}

export function availableFor(volunteer, editionId, slots) {
  const availability = participationDetails(volunteer, editionId).availabilitySlots;
  // Unstructured or missing availability requires a human decision.
  if (!validAvailability(availability) || !availability.length) return false;
  return slots.every(slot => {
    const interval = slotInterval(slot);
    return interval && availability.some(available => { const [start, end] = slotInterval(available); return start <= interval[0] && end >= interval[1]; });
  });
}
