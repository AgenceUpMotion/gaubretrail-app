import { clockMinutes, coordinateAtProgress, coordinates, durationMinutes, routePosition, runnerPassageAt, runnerProgressAt, scoped } from '../../domain.js';
import { traceSegments } from '../../map/kilometers.mjs';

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
export function simulationAt(state, editionId, courses, course, traces, time) {
  const coords = traceSegments(traces[course.id]).flat();
  const leaders = courses.map(item => {
    const runner = runnerProgressAt(item,time,'firstDuration'), route = traceSegments(traces[item.id]).flat();
    if (!runner || runner.state !== 'running' || route.length < 2) return null;
    const position = coordinateAtProgress(route,runner.progress);
    return position ? { course:item, runner, position } : null;
  }).filter(Boolean);
  const risks = leaders.flatMap((a,index) => leaders.slice(index+1).map(b => ({ a,b,distance:leaderDistance(a.position,b.position) })).filter(item => item.distance <= 150));
  const posts = scoped(state,'posts',editionId).filter(coordinates).map(post => ({ post,position:routePosition(coords,post) })).filter(({post,position}) => position && position.distanceKm <= .08 && (!post.courseIds?.length || post.courseIds.includes(course.id))).map(({post,position}) => ({ post,arrival:runnerPassageAt(course,position.progress,'firstDuration') })).filter(item => item.arrival >= time && item.arrival <= time+20).sort((a,b) => a.arrival-b.arrival);
  return { coords,leaders,risks,posts };
}
