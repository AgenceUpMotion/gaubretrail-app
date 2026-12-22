import { trustedOrigin, associationQuery, validSessionAssociation } from './session.js';

export const configuredOrigin = process.env.EXPO_PUBLIC_KELPOST_ORIGIN || 'https://kelpost.up.railway.app';

export async function request(session, path, method = 'GET', data) {
  const origin = trustedOrigin(configuredOrigin);
  if (session.origin !== origin || !/^[a-f0-9]{64}$/.test(session.token) || !validSessionAssociation(session.association) ||
      !['my-mission', 'my-mission/position'].includes(path)) {
    throw new Error('Accès privé invalide.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(origin + '/api/' + path + associationQuery(session.association), {
      method, signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + session.token, Origin: origin,
        ...(data ? { 'Content-Type': 'application/json' } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    if (response.url && new URL(response.url).origin !== origin) throw new Error('Adresse du serveur inattendue.');
    let body;
    try { body = await response.json(); } catch { throw new Error('Réponse Kelpost invalide.'); }
    if (!response.ok) throw Object.assign(new Error(typeof body?.error === 'string' ? body.error : 'Serveur indisponible.'), { status: response.status });
    return body;
  } finally { clearTimeout(timeout); }
}
