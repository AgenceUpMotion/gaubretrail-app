import { clockMinutes, durationMinutes, coordinates, estimatePresence, formatClock, routePosition } from '../../domain.js';
import { courseCoordinates } from '../../map/kilometers.mjs';
import { raceOperations } from '../../lib/race-state.mjs';

const DAY = 1440;
const dayStamp = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return NaN;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed / 60000 : NaN;
};
const dateOffset = (date, anchor) => Number.isFinite(dayStamp(date)) && Number.isFinite(dayStamp(anchor)) ? dayStamp(date) - dayStamp(anchor) : 0;
export function shiftDate(date, days) {
  return Number.isFinite(dayStamp(date)) ? new Date((dayStamp(date) + days * DAY) * 60000).toISOString().slice(0, 10) : '';
}
const pointMatches = (post, course, coords) => post.courseIds?.length ? post.courseIds.includes(course.id) : coordinates(post) && coords.length > 0 && routePosition(coords, post)?.distanceKm <= .1;

export function timelinePlan(state, editionId, traces = {}, { courseId = 'all', delay = 0 } = {}) {
  const edition = state.editions.find(item => item.id === editionId);
  if (!edition) throw Error('Édition introuvable.');
  const allCourses = state.courses.filter(course => course.editionId === editionId);
  const courses = allCourses.filter(course => courseId === 'all' || course.id === courseId);
  const courseData = courses.map(course => ({ course, coords: courseCoordinates(course, traces) }));
  const anchor = edition.date || courses.find(course => course.date)?.date || '';
  const posts = state.posts.filter(post => post.editionId === editionId && (courseId === 'all' || courseData.some(({ course, coords }) => pointMatches(post, course, coords))));
  const rows = courses.map(course => {
    const date = course.date || edition.date || '', start = clockMinutes(course.departureTime) + dateOffset(date, anchor);
    return { id: `course:${course.id}`, kind: 'course', label: course.name, date, start: start + delay, end: start + durationMinutes(course.lastDuration) + delay, estimated: true };
  });
  const comparisons = posts.map(post => {
    const date = post.date || edition.date || '', assigned = new Set(state.assignments.filter(assignment => assignment.postId === post.id).map(assignment => assignment.volunteerId)).size;
    const passages = courseData.flatMap(({ course, coords }) => {
      if (post.courseIds?.length && !post.courseIds.includes(course.id)) return [];
      const position = routePosition(coords, post);
      if (!position || position.distanceKm > .1) return [];
      const estimate = estimatePresence([{ course, progress: position.progress }], post);
      if (!estimate) return [];
      const offset = dateOffset(course.date || edition.date || anchor, anchor) + delay;
      return [{ start: clockMinutes(estimate.start.time) + DAY * estimate.start.dayOffset + offset, end: clockMinutes(estimate.end.time) + DAY * estimate.end.dayOffset + offset }];
    });
    let estimate = null;
    if (passages.length) {
      const start = Math.min(...passages.map(p => p.start)), end = Math.max(...passages.map(p => p.end));
      const first = formatClock(start), last = formatClock(end);
      estimate = { start, end, date: shiftDate(anchor, first.dayOffset), endDate: shiftDate(anchor, last.dayOffset), startTime: first.time, endTime: last.time };
    }
    const slots = post.timeSlots?.length ? post.timeSlots.map(([start, end]) => ({ date, start, end })) : post.start && post.end ? [{ date, endDate: post.endDate || date, start: post.start, end: post.end }] : [];
    const current = slots.map((slot, index) => ({ id: `post:${post.id}:${index}`, postId: post.id, kind: 'post', label: `P${post.number} · ${post.name || ''}`, date: slot.date, start: clockMinutes(slot.start) + dateOffset(slot.date, anchor), end: clockMinutes(slot.end) + dateOffset(slot.endDate || slot.date, anchor), estimated: false, critical: post.priority === 'critical' }));
    if (current.length) rows.push(...current);
    else rows.push({ id: `post:${post.id}`, postId: post.id, kind: 'post', label: `P${post.number} · ${post.name || ''}`, date: estimate?.date || date, start: estimate?.start ?? NaN, end: estimate?.end ?? NaN, estimated: Boolean(estimate), critical: post.priority === 'critical' });
    return { post, current: slots, estimate, assigned, eligible: Boolean(!assigned && slots.length <= 1 && estimate?.date && estimate.end > estimate.start) };
  });
  const dates = [...new Set([edition.date, ...rows.map(row => row.date)].filter(Boolean))].sort();
  return { edition, anchor, allCourses, courses, posts, rows, comparisons, dates, drafts: (raceOperations(state, editionId).manualShifts || []).filter(draft => courseId === 'all' || posts.some(post => post.id === draft.postId)) };
}

export function delayTimelinePlan(plan, delay) {
  if (!delay) return plan;
  const shifted = estimate => {
    const start = estimate.start + delay, end = estimate.end + delay, first = formatClock(start), last = formatClock(end);
    return { ...estimate, start, end, date: shiftDate(plan.anchor, first.dayOffset), endDate: shiftDate(plan.anchor, last.dayOffset), startTime: first.time, endTime: last.time };
  };
  const rows = plan.rows.map(row => row.estimated ? { ...row, start: row.start + delay, end: row.end + delay, date: shiftDate(plan.anchor, Math.floor((row.start + delay) / DAY)) || row.date } : row);
  return { ...plan, rows, comparisons: plan.comparisons.map(item => ({ ...item, estimate: item.estimate ? shifted(item.estimate) : null })), dates: [...new Set([plan.edition.date, ...rows.map(row => row.date)].filter(Boolean))].sort() };
}

export function timelineWindow(plan, date) {
  const offset = dateOffset(date, plan.anchor);
  const rows = plan.rows.filter(row => !date || row.date === date || row.start < offset + DAY && row.end > offset).map(row => ({ ...row, start: row.start - offset, end: row.end - offset }));
  const timed = rows.filter(row => Number.isFinite(row.start) && Number.isFinite(row.end) && row.end > row.start);
  const min = timed.length ? Math.floor(Math.min(...timed.map(row => row.start)) / 60) * 60 : 360;
  const max = timed.length ? Math.max(min + 60, Math.ceil(Math.max(...timed.map(row => row.end)) / 60) * 60) : 1080;
  return { rows, min, max, ticks: Array.from({ length: 12 }, (_, index) => min + (max - min) * index / 12) };
}

export function applyTimelineSchedules(state, editionId, plan, selectedIds) {
  const next = structuredClone(state), selected = [...new Set(selectedIds)];
  for (const id of selected) {
    const proposal = plan.comparisons.find(item => item.post.id === id);
    const post = next.posts.find(item => item.id === id && item.editionId === editionId);
    if (!post || !proposal?.eligible || post.timeSlots?.length > 1 || state.assignments.some(assignment => assignment.postId === id)) throw Error('Un poste affecté, avec relèves ou sans estimation ne peut pas être modifié depuis cette sélection.');
    const estimate = proposal.estimate;
    Object.assign(post, { date: estimate.date, start: estimate.startTime, end: estimate.endTime });
    if (estimate.endDate !== estimate.date) post.endDate = estimate.endDate;
    else delete post.endDate;
    delete post.timeSlots;
  }
  return next;
}
