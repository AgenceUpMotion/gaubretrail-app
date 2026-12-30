import { trustedOrigin, associationQuery, validSessionAssociation } from './session.js';

export const configuredOrigin = process.env.EXPO_PUBLIC_KELPOST_ORIGIN || 'https://kelpost.up.railway.app';
const routes = new Map([
  ['my-mission', ['GET', 'POST']],
  ['my-mission/position', ['POST', 'DELETE']],
  ['my-mission/map', ['GET']],
]);

export async function request(session, path, method = 'GET', data) {
  const origin = trustedOrigin(configuredOrigin);
  if (session?.origin !== origin || !/^[a-f0-9]{64}$/.test(session.token) ||
    !validSessionAssociation(session.association) || !routes.get(path)?.includes(method)) {
    throw new Error('Accès privé invalide.');
  }
  let query = associationQuery(session.association);
  if (path === 'my-mission/map') {
    if (typeof data?.editionId !== 'string' || !data.editionId.trim()) throw new Error('Édition manquante.');
    query += (query ? '&' : '?') + 'editionId=' + encodeURIComponent(data.editionId);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(origin + '/api/' + path + query, {
      method, signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + session.token, Origin: origin,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify(data) } : {}),
    });
    if (response.redirected || (response.url && new URL(response.url).origin !== origin)) {
      throw new Error('Adresse du serveur inattendue.');
    }
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = typeof body?.error === 'string' ? body.error : 'Serveur indisponible.';
      throw Object.assign(new Error(message), { status: response.status });
    }
    if (!body) throw new Error('Réponse Kelpost invalide.');
    return body;
  } finally { clearTimeout(timeout); }
}
