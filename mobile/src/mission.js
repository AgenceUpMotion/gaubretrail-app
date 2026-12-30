import { missionIdentity, FRESH_MS } from './session.js';

export const states = {
  expected: 'À confirmer', confirmed: 'Confirmé', absent: 'Indisponible', present: 'Sur place',
  todo: 'À faire', progress: 'En cours', done: 'Terminé', to_mark: 'À baliser',
  marked: 'Balisé', to_unmark: 'À débaliser', unmarked: 'Débalisé',
};
export const nextLabels = {
  done: 'Terminer l’intervention', marked: 'Marquer comme balisé',
  to_unmark: 'Préparer le débalisage', unmarked: 'Confirmer le débalisage',
};
export const day = iso => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || 'Date à préciser';
  const date = new Date(iso + 'T12:00:00Z');
  if (Number.isNaN(date.valueOf())) return iso;
  return date.toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
};
export const clock = value => new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export function slot(a) {
  if (!a.start && !a.end) return '';
  const endDate = a.endDate && a.date !== a.endDate ? day(a.endDate) + ' ' : '';
  return (a.start || '…') + ' – ' + endDate + (a.end || '…');
}
export function point(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { latitude: lat, longitude: lng } : null;
}
export function freshLocation(p, now = Date.now()) {
  if (!point(p?.lat, p?.lng) || !Number.isFinite(p.accuracy) || p.accuracy < 0 || p.accuracy > 100000 ||
    !Number.isFinite(p.capturedAt) || p.capturedAt < now - FRESH_MS || p.capturedAt > now + 5000) {
    throw Error('Actualisez votre position avant de la joindre.');
  }
  return { lat: p.lat, lng: p.lng, accuracy: p.accuracy };
}
export function checkedRecord(record, previous, now = Date.now()) {
  missionIdentity(record, now);
  const { state, editionId, volunteerId } = record;
  if (!volunteerId || !Number.isSafeInteger(record.revision) || !Array.isArray(state.posts) ||
    !Array.isArray(state.assignments) || state.volunteers.length !== 1 ||
    state.assignments.some(a => a.editionId !== editionId || a.volunteerId !== volunteerId) ||
    (previous && (previous.editionId !== editionId || previous.volunteerId !== volunteerId))) {
    throw Error('La fiche reçue ne correspond pas à cet accès.');
  }
  return record;
}

export function itemsFor(record) {
  const posts = new Map(record.state.posts.map(p => [p.id, p]));
  const shifts = record.state.assignments.map(a => {
    const post = posts.get(a.postId) || {};
    return { ...a, key: 'post:' + a.id, post, title: post.name || 'Mon poste',
      type: post.number ? 'Poste ' + post.number : 'Poste', point: point(post.lat, post.lng) };
  });
  const work = (record.terrain || []).map(t => ({
    ...t, key: t.kind + ':' + t.id, title: t.name, point: point(t.point?.[1], t.point?.[0]),
  }));
  const order = a => (a.date || '9999') + ' ' + (a.start || '24:00');
  return [...shifts, ...work].sort((a, b) => order(a).localeCompare(order(b)));
}

export function featured(items) {
  return items.find(i => i.status === 'expected') ||
    items.find(i => i.status === 'confirmed' || i.status === 'present' || i.next) || items[0];
}

export function actionFor(record, item, status, photo) {
  const current = itemsFor(record).find(i => i.key === item.key);
  if (!current || item.status !== current.status || item.next !== current.next) throw Error('Vérifiez votre mission actualisée.');
  const revision = record.revision;
  if (current.post) {
    if (current.status === 'present' || !['confirmed', 'absent'].includes(status)) throw Error('Réponse non autorisée.');
    return { assignmentId: item.id, revision, status };
  }
  const task = { terrainKind: item.kind, terrainId: item.id, revision };
  if (photo) {
    if (!['before', 'after'].includes(status) || photo.length > 100000 ||
      !/^data:image\/jpeg;base64,[a-z0-9+/]+={0,2}$/i.test(photo)) throw Error('Photo non compatible ou trop volumineuse.');
    return { ...task, photoSlot: status, photo };
  }
  if (!nextLabels[status] || item.next !== status) throw Error('Étape non autorisée.');
  return { ...task, status };
}
export function reportFor(record, kind, message, location) {
  const text = message.trim();
  if (!['message', 'incident'].includes(kind) || !text || text.length > 2000) throw Error('Vérifiez votre message.');
  return { revision: record.revision, report: { kind, text, ...(location ? { position: freshLocation(location) } : {}) } };
}

export function routesFor(data) {
  const courses = (data?.courses || []).flatMap(course =>
    (course.geojson?.features || []).filter(f => f.geometry?.type === 'LineString').map(f => ({
      color: /^#[0-9a-f]{6}$/i.test(course.color) ? course.color : '#197454',
      name: course.name, coordinates: f.geometry.coordinates.map(c => point(c[1], c[0])).filter(Boolean),
    })));
  const work = (data?.terrain || []).map(t => ({
    name: t.name, color: '#CC3276', coordinates: t.points.map(c => point(c[1], c[0])).filter(Boolean),
  }));
  return [...courses, ...work].filter(route => route.coordinates.length >= 2);
}

export function snapshot(record, now = Date.now()) {
  checkedRecord(record, null, now);
  if (record.offline) throw Error('Reconnectez-vous avant d’enregistrer.');
  const { state, terrain, editionId, editionName, volunteerId, revision, expires, pcContact, status } = record;
  const { volunteers, assignments, posts, editions } = state;
  return { until: Math.min(expires, now + 86400000), savedAt: now,
    record: { editionId, editionName, volunteerId, revision, expires, pcContact, status,
      state: { volunteers, assignments, posts, editions },
      terrain: (terrain || []).map(task => ({ ...task, photos: {} })), ownMessages: [] } };
}
export function restoreSnapshot(copy, now = Date.now()) {
  if (!Number.isFinite(copy?.until) || !Number.isFinite(copy.savedAt) || now < copy.savedAt ||
    now >= Math.min(copy.until, copy.savedAt + 86400000)) return null;
  try {
    return { ...checkedRecord(copy.record, null, now), offlineUntil: copy.until, offline: true };
  } catch { return null; }
}

const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
export function printHTML(record) {
  const name = record.state.volunteers[0].firstName;
  const blocks = itemsFor(record).map(i => {
    const lines = [day(i.date), slot(i), states[i.status], i.post?.instructions, i.instructions, i.note,
      i.agreementWarning && 'Accord de passage à vérifier avec l’organisation.',
      i.equipment?.map(e => e.name + ' × ' + e.quantity).join(' · '),
      i.post?.publicContactName, i.post?.publicContactPhone,
      i.point && (i.point.latitude.toFixed(5) + ', ' + i.point.longitude.toFixed(5))];
    return '<article><h2>' + escape(i.type + ' · ' + i.title) + '</h2>' +
      lines.filter(Boolean).map(s => '<p>' + escape(s) + '</p>').join('') + '</article>';
  });
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>body{font:16px system-ui;margin:32px}article{break-inside:avoid;border-top:2px solid #222}p{white-space:pre-wrap}</style></head>' +
    '<body><h1>Kelpost · ' + escape(record.editionName) + '</h1><p>' + escape(name) + '</p>' +
    (record.pcContact?.phone ? '<p>PC course · ' + escape(record.pcContact.phone) + '</p>' : '') + blocks.join('') + '</body></html>';
}
