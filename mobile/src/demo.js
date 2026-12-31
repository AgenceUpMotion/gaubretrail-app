// Standalone exercise. No credential, real volunteer, network call or device GPS.
import { LIVE_TTL, ONCE_TTL, SHARE_MS, SEND_INTERVAL_MS } from './session.js';

export function example() {
  const date = '2027-06-13', editionId = 'example', volunteerId = 'demo';
  return {
    editionId, volunteerId, revision: 1, editionName: 'Gaubre’Trail 2027',
    expires: Date.now() + 86400000, mapAvailable: true, status: 'assigned',
    state: {
      volunteers: [{ id: volunteerId, firstName: 'Camille', lastName: 'Martin' }],
      editions: [{ id: editionId, date, site: 'Parc de Landebaudière' }],
      posts: [
        { id: 'm', number: '7A', name: 'Pont du Moulin', lat: 46.9398, lng: -1.055,
          instructions: 'Accueillez les coureurs à la sortie du pont et indiquez le sentier sur la gauche.', publicContactName: 'Équipe signaleurs' },
        { id: 'r', number: '14B', name: 'Ravito du parc', lat: 46.9445, lng: -1.043,
          instructions: 'Retrouvez l’équipe à la tente bleue pour remplir les bidons et préparer les fruits.' },
      ],
      assignments: [
        { id: 'first', postId: 'm', volunteerId, editionId, date, start: '07:30', end: '10:00',
          instructions: 'Gilet jaune et sifflet à récupérer au PC course dès 7 h.', status: 'expected' },
        { id: 'second', postId: 'r', volunteerId, editionId, date, start: '10:30', end: '12:00', status: 'confirmed' },
      ],
    },
    terrain: [{ id: 'last', name: 'Chemin des chênes', kind: 'marking', type: 'Balisage',
      date, point: [-1.061, 46.948], courses: ['17 km'], status: 'to_unmark', next: 'unmarked',
      note: 'Après le passage du serre-file, récupérez les fanions et ramenez-les au PC course.',
      equipment: [{ name: 'Sac de collecte', quantity: 1 }], lengthKm: 1.4, photos: {} }],
    ownMessages: [{ id: 'instructions', description: 'Où récupérer mon gilet avant la course ?',
      volunteerReportKind: 'message', createdAt: new Date(Date.now() - 12 * 60000).toISOString(),
      status: 'closed', volunteerReply: 'Au chalet du PC course, près du départ. On y sera dès 7 h !' }],
  };
}
export const demoMap = { courses: [{ name: 'Boucle de démonstration', color: '#C83276', geojson: {
  features: [{ geometry: { type: 'LineString', coordinates: [
    [-1.065,46.94],[-1.064,46.942],[-1.066,46.943],[-1.063,46.944],[-1.0625,46.947],[-1.061,46.948],
    [-1.059,46.9475],[-1.058,46.9485],[-1.055,46.949],[-1.054,46.947],[-1.051,46.9465],
    [-1.049,46.9475],[-1.047,46.946],[-1.044,46.9465],[-1.043,46.9445],[-1.042,46.943],
    [-1.044,46.9435],[-1.0455,46.942],[-1.05,46.9415],[-1.052,46.94],[-1.053,46.9405],
    [-1.055,46.9398],[-1.058,46.939],[-1.061,46.94],[-1.063,46.939],[-1.065,46.94],
  ] } }],
} }] };

export function demoPoint(index = 0, capturedAt = Date.now()) {
  const loop = demoMap.courses[0].geojson.features[0].geometry.coordinates;
  const [lng, lat] = loop[(index + 18) % (loop.length - 1)];
  return { lat, lng, accuracy: 9, capturedAt };
}

export function demoGPS(state, now, action = 'tick') {
  const { session, offline } = state;
  const live = session.shareUntil > now;
  const once = session.onceUntil > now;
  if (action === 'stop' || (action === 'tick' && !live && !once)) {
    const pending = offline && session.pointExpires > now;
    return { now, sharedPoint: null, session: { ...session, onceUntil: 0, shareUntil: 0,
      lastSentAt: 0, pointExpires: pending ? session.pointExpires : 0,
      message: pending ? 'GPS arrêté. Le point simulé sera supprimé à la reconnexion ou à son expiration.' : '' } };
  }
  if (action === 'tick' && (offline || once || now - session.lastSentAt < SEND_INTERVAL_MS)) {
    return { now, sharedPoint: session.pointExpires > now ? state.sharedPoint : null };
  }
  const start = action === 'live' || action === 'once';
  const step = start ? 0 : session.step + 1;
  const fix = demoPoint(step, now);
  const shareUntil = action === 'once' ? 0 : start ? now + SHARE_MS : session.shareUntil;
  const onceUntil = action === 'once' ? now + ONCE_TTL : 0;
  return { now, sharedPoint: fix, session: { ...session, step, shareUntil, onceUntil,
    pointExpires: onceUntil || Math.min(now + LIVE_TTL, shareUntil),
    lastSentAt: now, lastCapturedAt: now, lastAccuracy: fix.accuracy, message: '' } };
}

export function simulate(record, data) {
  if (data.revision !== record.revision) throw Object.assign(Error('La fiche a changé.'), { status: 409 });
  const result = { ...record, revision: record.revision + 1 };
  if (data.report) {
    result.ownMessages = [{ id: String(result.revision), description: data.report.text,
      volunteerReportKind: data.report.kind, createdAt: new Date().toISOString(), status: 'open' }, ...record.ownMessages];
  } else if (data.assignmentId) {
    result.state = { ...record.state, assignments: record.state.assignments.map(a =>
      a.id === data.assignmentId ? { ...a, status: data.status } : a) };
  } else {
    result.terrain = record.terrain.map(t => t.id !== data.terrainId || t.kind !== data.terrainKind ? t :
      data.photo ? { ...t, photos: { ...t.photos, [data.photoSlot]: data.photo } } : { ...t, status: data.status, next: '' });
  }
  return result;
}
