export const SHARE_MS = 60 * 60 * 1000;
export const SEND_INTERVAL_MS = 15000;
export const FRESH_MS = 60000;
export const LIVE_TTL = 120000;
export const ONCE_TTL = 15 * 60000;

export function trustedOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password &&
        url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch {}
  throw new Error('Configurez l’adresse HTTPS de Kelpost dans la version mobile.');
}

const associationSlug = /^[a-z][a-z0-9-]{1,39}[a-z0-9]$/;

export function validSessionAssociation(value) {
  return value === undefined || (typeof value === 'string' && associationSlug.test(value));
}

export function associationQuery(association) {
  if (!validSessionAssociation(association)) throw new Error('Association Kelpost invalide.');
  return association === undefined ? '' : '?association=' + encodeURIComponent(association);
}

export function missionLink(session) {
  if (!/^[a-f0-9]{64}$/.test(session.token || '')) throw new Error('Accès privé invalide.');
  return trustedOrigin(session.origin) + '/' + associationQuery(session.association) + '#mission=' + session.token;
}

export function parseMissionLink(value, expectedOrigin) {
  const origin = trustedOrigin(expectedOrigin);
  let url;
  try { url = new URL(value.trim()); } catch {}
  const token = url?.hash.match(/^#mission=([a-f0-9]{64})$/)?.[1];
  const association = url?.search.match(/^\?association=([a-z][a-z0-9-]{1,39}[a-z0-9])$/)?.[1];
  if (!url || url.origin !== origin || url.username || url.password ||
      url.pathname !== '/' || (url.search && !association) || !token) {
    throw new Error('Collez le lien privé original du bénévole, fourni par votre organisateur Kelpost.');
  }
  return { origin, token, ...(association === undefined ? {} : { association }) };
}

export function missionIdentity(record, now = Date.now()) {
  const person = record?.state?.volunteers?.find(v => v.id === record.volunteerId);
  if (!person || typeof record.editionId !== 'string' || !record.editionId ||
      !Number.isFinite(record.expires) || record.expires <= now) {
    throw new Error('Un lien de mission bénévole actif est nécessaire, pas un lien de candidature.');
  }
  return {
    name: [person.firstName, person.lastName].filter(Boolean).join(' '),
    editionName: record.editionName || 'Édition Kelpost',
    linkExpires: record.expires,
  };
}

export function shareAllowed(session, now = Date.now()) {
  return !!session && !session.revoked && Number.isFinite(session.shareUntil) && session.shareUntil > now &&
    Number.isFinite(session.linkExpires) && session.linkExpires > now;
}

export function freshPoint(locations, session, now = Date.now()) {
  if (!shareAllowed(session, now) || !Array.isArray(locations)) return null;
  const point = locations.filter(p => {
    const c = p?.coords;
    return Number.isFinite(p?.timestamp) && p.timestamp >= Math.max(now - FRESH_MS, session.startedAt,
      (session.lastCapturedAt || 0) + 1, (session.lastTriedFix || 0) + 1) &&
      p.timestamp <= now + 5000 && Number.isFinite(c?.latitude) && Math.abs(c.latitude) <= 90 &&
      Number.isFinite(c.longitude) && Math.abs(c.longitude) <= 180 &&
      Number.isFinite(c.accuracy) && c.accuracy >= 0 && c.accuracy <= 100000;
  }).sort((a, b) => b.timestamp - a.timestamp)[0];
  if (!point) return null;
  return { lat: point.coords.latitude, lng: point.coords.longitude, accuracy: point.coords.accuracy,
    capturedAt: point.timestamp, mode: 'live', shareUntil: session.shareUntil };
}

export function canSend(session, now = Date.now()) {
  return shareAllowed(session, now) && now - (session.lastAttempt || 0) >= SEND_INTERVAL_MS;
}

// Match the PC view. Consent can outlive an individual GPS fix.
export function sharingStatus(session, now = Date.now()) {
  if (!session || session.revoked || !(session.linkExpires > now)) return 'off';
  if (session.onceUntil > now) return 'once';
  if (!shareAllowed(session, now)) return 'off';
  if (!session.lastSentAt) return 'waiting';
  if (now >= (session.pointExpires || session.lastSentAt + LIVE_TTL)) return 'expired';
  return now - (session.lastCapturedAt || session.lastSentAt) > 45000 ? 'stale' : 'live';
}

export function sharingLabel(session, now = Date.now()) {
  return {
    off: 'Partage arrêté',
    waiting: 'En attente de la première position',
    expired: 'Dernier point expiré au PC course',
    stale: 'Dernière position connue · actualisation en attente',
    live: 'Position transmise au PC course',
    once: 'Position ponctuelle transmise',
  }[sharingStatus(session, now)];
}
