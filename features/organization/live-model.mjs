import { clockMinutes, coordinateAtProgress, coordinates, durationMinutes, routePosition, runnerPassageAt, runnerProgressAt, scoped } from '../../domain.js';
import { traceSegments } from '../../map/kilometers.mjs';
import { editionMissionAssignments, participates, slotInterval } from '../../lib/participation.mjs';
import { raceOperations } from '../../lib/race-state.mjs';

export function passageContacts(state, editionId, course, post, arrival) {
  const date = course.date || state.editions.find(edition => edition.id === editionId)?.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(arrival)) return [];
  // Compare event wall-clock times, including passages after midnight. Round
  // to the same minute as the alert, and hand over at the exact shift boundary.
  const midnight = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return [];
  const passage = midnight + Math.round(arrival) * 60000;
  const { attendance } = raceOperations(state, editionId);
  const volunteers = new Map(state.volunteers.map(person => [person.id, person]));
  const contacts = new Map();
  for (const assignment of editionMissionAssignments(state, editionId)) {
    if (assignment.postId !== post.id || attendance[assignment.id]?.status === 'absent') continue;
    const slot = slotInterval(assignment);
    if (!slot || passage < slot[0] || passage >= slot[1]) continue;
    const person = volunteers.get(assignment.volunteerId);
    if (participates(person, editionId)) contacts.set(person.id, person);
  }
  return [...contacts.values()];
}

export function simulationCourses(state, editionId) {
  return scoped(state, 'courses', editionId).filter(course => Number.isFinite(clockMinutes(course.departureTime)) && Number.isFinite(durationMinutes(course.firstDuration)) && Number.isFinite(durationMinutes(course.lastDuration)) && durationMinutes(course.lastDuration) >= durationMinutes(course.firstDuration));
}
export function simulationRange(courses) {
  return courses.length ? { start: Math.min(...courses.map(course => clockMinutes(course.departureTime))), end: Math.max(...courses.map(course => clockMinutes(course.departureTime) + durationMinutes(course.lastDuration))) } : null;
}
export function leaderDistance(a, b) {
  const rad = Math.PI / 180, lat = (b[1]-a[1])*rad, lng = (b[0]-a[0])*rad;
  const value = Math.sin(lat/2)**2 + Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(lng/2)**2;
  return 6371000*2*Math.asin(Math.min(1,Math.sqrt(value)));
}
// Project each post onto the course once, independently of the playback speed.
export function simulationRoute(state, editionId, course, trace) {
  const coords = traceSegments(trace).flat();
  const arrivals = coords.length < 2 ? [] : scoped(state, 'posts', editionId)
    .filter(post => coordinates(post) && (!post.courseIds?.length || post.courseIds.includes(course.id)))
    .map(post => ({ post, position: routePosition(coords, post) }))
    .filter(({ position }) => position && position.distanceKm <= .08)
    .map(({ post, position }) => ({ post, arrival: runnerPassageAt(course, position.progress, 'firstDuration') }))
    .sort((a, b) => a.arrival - b.arrival);
  return { coords, arrivals };
}

export function simulationAt(courses, traces, { coords, arrivals }, time) {
  const leaders = courses.map(item => {
    const runner = runnerProgressAt(item,time,'firstDuration'), route = traceSegments(traces[item.id]).flat();
    if (!runner || runner.state !== 'running' || route.length < 2) return null;
    const position = coordinateAtProgress(route,runner.progress);
    return position ? { course:item, runner, position } : null;
  }).filter(Boolean);
  const risks = leaders.flatMap((a,index) => leaders.slice(index+1).map(b => ({ a,b,distance:leaderDistance(a.position,b.position) })).filter(item => item.distance <= 150));
  const posts = arrivals.filter(item => item.arrival >= time && item.arrival <= time + 20);
  return { coords,leaders,risks,posts };
}
