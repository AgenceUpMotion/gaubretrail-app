import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import { PermissionsAndroid, Platform } from 'react-native';
import { configuredOrigin, request } from './api.js';
import { canSend, freshPoint, missionIdentity, parseMissionLink, shareAllowed, SHARE_MS, trustedOrigin, validSessionAssociation } from './session.js';
import { checkedRecord, freshLocation } from './mission.js';
import { forgetCopy } from './cache.js';

const TASK = 'kelpost-gps-sharing-v1';
const KEY = 'kelpost.private-mission.v1';
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
let queue = Promise.resolve();
function serialized(action) {
  const result = queue.then(action, action);
  queue = result.catch(() => {});
  return result;
}

export async function readSession() {
  const raw = await SecureStore.getItemAsync(KEY, options);
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (value.origin !== trustedOrigin(configuredOrigin) || !/^[a-f0-9]{64}$/.test(value.token) || !validSessionAssociation(value.association)) {
    throw new Error('Le serveur configuré ne correspond plus au lien privé.');
  }
  return value;
}
async function save(session) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session), options);
  return session;
}
async function stopNative() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
}
async function stopInternal(session, message = 'Partage arrêté.') {
  if (!session) { await stopNative(); return null; }
  // Invalidate consent before stopping the task or making another network call.
  const next = { ...session, shareUntil: 0, onceUntil: 0, lastAttempt: 0, message };
  try { await save(next); } finally { await stopNative(); }
  try {
    await request(session, 'my-mission/position', 'DELETE');
  } catch {
    next.message = 'Partage arrêté sur ce téléphone. La dernière position expirera automatiquement.';
    await save(next);
  }
  return next;
}

export function connect(link) {
  return serialized(async () => {
    const previous = await readSession();
    if (previous) throw new Error('Déconnectez le lien actuel avant d’en associer un autre.');
    const access = parseMissionLink(link, configuredOrigin);
    const record = await request(access, 'my-mission');
    checkedRecord(record);
    await forgetCopy();
    const session = await save({ ...access, ...missionIdentity(record), shareUntil: 0, message: '' });
    return { session, record };
  });
}

export async function locate() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw Error('Autorisez la localisation dans les réglages du téléphone.');
  let timer;
  try {
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Position indisponible. Réessayez en extérieur.')), 18000); }),
    ]);
    const result = { lat: fix.coords.latitude, lng: fix.coords.longitude, accuracy: fix.coords.accuracy, capturedAt: fix.timestamp };
    freshLocation(result);
    return result;
  } finally { clearTimeout(timer); }
}

export function shareOnce() {
  return serialized(async () => {
    const session = await readSession();
    if (!session || shareAllowed(session) || session.linkExpires <= Date.now()) throw Error('Vérifiez votre accès et le partage actuel.');
    const fix = await locate();
    const reply = await request(session, 'my-mission/position', 'POST', { ...freshLocation(fix), mode: 'once' });
    if (reply.ok !== true || !Number.isFinite(reply.expires)) throw Error('Transmission non confirmée.');
    return save({ ...session, onceUntil: reply.expires, lastSentAt: reply.at, message: 'Position ponctuelle transmise.' });
  });
}

export function startSharing() {
  return serialized(async () => {
    const session = await readSession();
    if (!session || session.linkExpires <= Date.now()) throw new Error('Ce lien privé a expiré.');
    if (shareAllowed(session) && await Location.hasStartedLocationUpdatesAsync(TASK)) return session;
    if (!await TaskManager.isAvailableAsync()) {
      throw new Error('Le GPS en arrière-plan nécessite la version native installée, pas Expo Go.');
    }
    const foreground = await Location.requestForegroundPermissionsAsync();
    if (!foreground.granted) throw new Error('Autorisez la localisation dans les réglages du téléphone.');
    const background = await Location.requestBackgroundPermissionsAsync();
    if (!background.granted) throw new Error('Autorisez la localisation en arrière-plan (Toujours) dans les réglages du téléphone.');
    if (!await Location.hasServicesEnabledAsync()) throw new Error('Activez le service de localisation du téléphone.');
    if (!await Location.isBackgroundLocationAvailableAsync()) throw new Error('Le GPS en arrière-plan est indisponible sur cet appareil.');
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const notification = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      if (notification !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Autorisez les notifications pour voir quand le partage GPS est actif.');
    }
    const record = await request(session, 'my-mission');
    const identity = missionIdentity(record);
    const startedAt = Date.now();
    const next = { ...session, ...identity, startedAt, onceUntil: 0, shareUntil: Math.min(startedAt + SHARE_MS, identity.linkExpires),
      lastSentAt: 0, lastCapturedAt: 0, lastAttempt: 0, message: 'Recherche de votre position…' };
    await save(next);
    try {
      await Location.startLocationUpdatesAsync(TASK, {
        accuracy: Location.Accuracy.High,
        distanceInterval: 0,
        timeInterval: 20000,
        deferredUpdatesInterval: 0,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        activityType: Location.ActivityType.Other,
        ...(Platform.OS === 'android' ? { foregroundService: {
          notificationTitle: 'Kelpost · partage GPS actif',
          notificationBody: 'Votre position est partagée avec le PC course. Ouvrez Kelpost pour arrêter.',
          notificationColor: '#f5dc57',
          killServiceOnDestroy: true,
        } } : {}),
      });
      // Request an initial fix while still in the foreground. The native
      // task remains the source of subsequent updates when the app is hidden.
      void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then(position =>
        serialized(() => onLocations({ locations: [position] }, null, startedAt))).catch(() => {});
      return next;
    } catch (error) {
      await stopInternal(next, 'Le suivi GPS n’a pas pu démarrer.');
      throw error;
    }
  });
}

export function stopSharing() {
  return serialized(async () => stopInternal(await readSession()));
}

export function disconnect() {
  return serialized(async () => {
    const session = await readSession();
    try {
      if (session?.shareUntil || session?.onceUntil > Date.now()) await stopInternal(session);
      else await stopNative();
    } finally {
      try { await forgetCopy(); }
      finally { await SecureStore.deleteItemAsync(KEY, options); }
    }
    return null;
  });
}

// Never restart tracking automatically. Restore only an ongoing native task
// with still-valid consent; otherwise clear the previous shared position.
export function reconcile() {
  return serialized(async () => {
    const session = await readSession();
    const running = await Location.hasStartedLocationUpdatesAsync(TASK);
    if (!session) { if (running) await stopNative(); return null; }
    if (session.onceUntil && session.onceUntil <= Date.now()) {
      return save({ ...session, onceUntil: 0, message: 'Partage ponctuel terminé.' });
    }
    if (session.shareUntil && (!shareAllowed(session) || !running)) {
      return stopInternal(session, shareAllowed(session) ? 'Le système a interrompu le partage. Réactivez-le si nécessaire.' : 'Durée du partage terminée.');
    }
    if (session.shareUntil && running) {
      const permission = await Location.getBackgroundPermissionsAsync();
      if (!permission.granted) return stopInternal(session, 'Autorisation GPS retirée. Partage arrêté.');
    }
    if (!session.shareUntil && running) await stopNative();
    return session;
  });
}

async function onLocations(data, error, expectedStart) {
  const session = await readSession();
  if (expectedStart !== undefined && session?.startedAt !== expectedStart) return;
  if (!shareAllowed(session)) {
    if (session?.shareUntil) await stopInternal(session, 'Durée du partage terminée.');
    else await stopNative();
    return;
  }
  if (error) {
    await save({ ...session, message: 'GPS momentanément indisponible. Nouvelle tentative automatique.' });
    return;
  }
  const now = Date.now(), point = freshPoint(data?.locations, session, now);
  if (!point || !canSend(session, now)) return;
  const attempted = { ...session, lastAttempt: now };
  await save(attempted);
  try {
    const reply = await request(session, 'my-mission/position', 'POST', point);
    if (!Number.isFinite(reply.at) || reply.ok !== true) throw new Error('Transmission non confirmée.');
    await save({ ...attempted, lastSentAt: reply.at, lastCapturedAt: point.capturedAt, message: 'Position transmise.' });
  } catch (error) {
    if ([401, 403, 404].includes(error.status)) {
      await save({ ...attempted, shareUntil: 0, revoked: true, message: 'Lien expiré ou révoqué.' });
      await stopNative();
      await forgetCopy();
    } else {
      await save({ ...attempted, message: 'Position non transmise : ' + (error.status ? error.message : 'connexion indisponible') + '. Nouvelle tentative automatique.' });
    }
  }
}

TaskManager.defineTask(TASK, ({ data, error }) => serialized(async () => {
  try { await onLocations(data, error); }
  catch {
    // If access to credentials fails, stop rather than collect or transmit.
    try { await stopNative(); } catch {}
  }
}));
