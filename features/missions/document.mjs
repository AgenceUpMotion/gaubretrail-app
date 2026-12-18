import { eventName } from '../../lib/event-name.mjs';
import { canPublish, isMissionAssignment } from '../../lib/participation.mjs';
import { downloadFile } from '../../lib/download.mjs';
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export function missionDocument(state, volunteerId, editionId, { privateView = false } = {}) {
  const volunteer = state.volunteers.find(v => v.id === volunteerId), edition = state.editions.find(e => e.id === editionId);
  if (!volunteer || !edition || (!privateView && !canPublish(volunteer, editionId))) throw Error('Cette fiche n’est pas publiée.');
  const attendance = state.raceOperations?.[editionId]?.attendance;
  const labels = { absent: 'Absence signalée', present: 'Sur place', confirmed: 'Présence confirmée', expected: 'Présence à confirmer' };
  const presence = a => labels[attendance?.[a.id]?.status || a.status] || labels.expected;
  const missions = state.assignments.filter(a => (isMissionAssignment(a) || (privateView && Object.hasOwn(labels, a.status))) && a.volunteerId === volunteerId && a.editionId === editionId).map(a => ({ assignment: a, post: state.posts.find(p => p.id === a.postId && (privateView || p.publicVisible)) })).filter(item => item.post);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Ma fiche mission · ${escape(edition.name)}</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#181818;max-width:760px;margin:32px auto;padding:0 20px}header{border-bottom:6px solid #ffcc00}article{border:1px solid #ccc;border-radius:12px;padding:20px;margin:20px 0;break-inside:avoid}p{white-space:pre-wrap}a{color:#181818}small{color:#555}@media print{body{margin:0}article{border-color:#777}.screen-note{display:none}}</style></head><body><header><small>${escape(eventName(state.settings))} · ${escape(edition.name)}</small><h1>${escape(volunteer.firstName)} ${escape(volunteer.lastName)}</h1><p>${escape(edition.site)}</p></header><p class="screen-note">Fiche enregistrée le ${escape(new Date().toLocaleString('fr-FR'))}. Elle se consulte hors connexion. Pour l’imprimer, utilisez le menu de votre navigateur. Les itinéraires nécessitent une connexion. Vérifiez les changements auprès de l’organisation.</p>${missions.map(({assignment:a,post:p}) => `<article><p><strong>${escape(presence(a))}</strong></p><strong>${escape(a.date)} · ${escape(a.start || 'À préciser')}–${escape(a.end || 'À préciser')}${a.endDate && a.endDate !== a.date ? ` · fin le ${escape(a.endDate)}` : ''}</strong><h2>Poste ${escape(p.number)} · ${escape(p.name)}</h2><p>${escape([a.instructions, p.instructions].filter(Boolean).join('\n\n') || 'Consignes à confirmer avec l’organisation.')}</p>${Number.isFinite(p.lat) && Number.isFinite(p.lng) ? `<p>GPS : ${escape(p.lat)}, ${escape(p.lng)}</p><a rel="noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=${p.lat},${p.lng}">Ouvrir l’itinéraire</a>` : '<p>Emplacement à préciser.</p>'}${p.publicContactName || p.publicContactPhone ? `<p>Référent : ${escape(p.publicContactName)} ${escape(p.publicContactPhone)}</p>` : '<p>Contact référent : à confirmer auprès de l’organisation.</p>'}</article>`).join('')}</body></html>`;
}

export function downloadMission(state, volunteerId, editionId, options) {
  downloadFile('kelpost-ma-fiche-mission.html', missionDocument(state, volunteerId, editionId, options), 'text/html;charset=utf-8');
}

export function printMission(state, volunteerId, editionId, options) {
  const frame = document.createElement('iframe');
  frame.title = 'Fiche mission à imprimer'; frame.style.cssText = 'position:fixed;width:1px;height:1px;bottom:0;border:0';
  frame.onload = () => { frame.contentWindow.addEventListener('afterprint', () => frame.remove(), { once: true }); frame.contentWindow.print(); };
  frame.srcdoc = missionDocument(state, volunteerId, editionId, options); document.body.append(frame);
  setTimeout(() => frame.remove(), 60000);
}
