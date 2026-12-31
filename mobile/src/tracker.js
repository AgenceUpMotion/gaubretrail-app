import { configuredOrigin, request } from './api.js';
import { canSend, freshPoint, missionIdentity, parseMissionLink, shareAllowed, sharingStatus, SHARE_MS,
  SEND_INTERVAL_MS, LIVE_TTL, ONCE_TTL, trustedOrigin, validSessionAssociation } from './session.js';
import { checkedRecord, freshLocation } from './mission.js';

// The platform services can be substituted in tests without bypassing the
// native GPS task, session logic, HTTP client or server permissions.
export function createTracker({ Location, TaskManager, SecureStore, PermissionsAndroid, Platform, forgetCopy }) {
  const TASK = 'kelpost-gps-sharing-v1';
  const KEY = 'kelpost.private-mission.v1';
  const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  let queue = Promise.resolve();
  let pendingStop = false;
  let latest = null;

  function sharedPoint(session, now = Date.now()) {
    if (latest?.expires <= now) latest = null;
    if (!latest || pendingStop || session?.token !== latest.token || session.lastSentAt !== latest.at ||
        !['once', 'live', 'stale'].includes(sharingStatus(session, now))) return null;
    return latest.point;
  }

  // Never persist coordinates or a track. The receipt is kept so the UI can
  // distinguish a running task from a point the server still accepts as current.
  async function confirmed(session, fix, reply, once) {
    if (reply?.ok !== true || !Number.isFinite(reply.at) || !Number.isFinite(reply.expires) ||
        reply.expires <= reply.at) throw Error('Transmission non confirmée.');
    const { lat, lng, accuracy, capturedAt } = fix;
    const expires = Math.min(reply.expires, session.linkExpires, once ? reply.at + ONCE_TTL : session.shareUntil);
    const next = await save({ ...session, onceUntil: once ? expires : 0, pointExpires: expires,
      lastSentAt: reply.at, lastCapturedAt: capturedAt, lastAccuracy: accuracy,
      deleteUntil: 0, retryAt: 0, message: '' });
    latest = { token: session.token, expires, at: reply.at, point: { lat, lng, accuracy, capturedAt } };
    return next;
  }

  function serialized(action) {
    const result = queue.then(action, action);
    queue = result.catch(() => {});
    return result;
  }

  async function readSession() {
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
  async function removeRemote(session) {
    const clean = { ...session, deleteUntil: 0, retryAt: 0 };
    if (session.retryAt && session.deleteUntil <= Date.now()) return save({ ...clean, message: 'Partage terminé.' });
    try {
      await request(session, 'my-mission/position', 'DELETE');
    } catch (error) {
      if ([401, 403, 404].includes(error.status)) return save({ ...clean, revoked: true });
      return save({ ...session, retryAt: Date.now() + SEND_INTERVAL_MS,
        message: 'GPS arrêté ici. Suppression au PC en attente de connexion ou d’expiration du point.' });
    }
    return save({ ...clean, message: session.retryAt ? 'Position supprimée au PC course.' : session.message });
  }

  async function stopInternal(session, message = 'Partage arrêté.') {
    latest = null;
    if (!session) { await stopNative(); return null; }
    // Invalidate consent first. If DELETE fails, only that deletion may be retried.
    const deleteUntil = Math.min(session.linkExpires, session.onceUntil || session.deleteUntil ||
      Math.min(session.shareUntil || Date.now(), Date.now() + LIVE_TTL));
    const next = { ...session, shareUntil: 0, onceUntil: 0, lastAttempt: 0, lastSentAt: 0,
      lastCapturedAt: 0, lastTriedFix: 0, lastAccuracy: null, pointExpires: 0, deleteUntil, retryAt: 0, message };
    try { await save(next); } finally { await stopNative(); }
    // Always make one attempt, even at the consent boundary.
    return removeRemote(next);
  }

  function connect(link) {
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

  async function locate() {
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

  function shareOnce() {
    return serialized(async () => {
      const session = await readSession();
      if (!session || session.revoked || session.onceUntil > Date.now() || shareAllowed(session) || session.linkExpires <= Date.now()) throw Error('Vérifiez votre accès et le partage actuel.');
      const fix = await locate();
      if (session.linkExpires <= Date.now()) throw Error('Ce lien privé a expiré.');
      const sending = { ...session, onceUntil: 0, deleteUntil: Date.now() + ONCE_TTL, retryAt: 0 };
      // If the app is killed between POST and its response, clean up on next launch.
      await save(sending);
      try {
        const reply = await request(session, 'my-mission/position', 'POST', { ...freshLocation(fix), mode: 'once' });
        return await confirmed(sending, fix, reply, true);
      } catch (error) {
        await stopInternal(sending, 'Envoi non confirmé. Suppression demandée.');
        throw error;
      }
    });
  }

  function startSharing() {
    return serialized(async () => {
      const session = await readSession();
      if (!session || session.revoked || session.linkExpires <= Date.now()) throw new Error('Ce lien privé a expiré.');
      if (session.onceUntil > Date.now()) throw Error('Arrêtez le partage ponctuel avant de passer en direct.');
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
      const identity = missionIdentity(checkedRecord(record));
      const startedAt = Date.now();
      const next = { ...session, ...identity, startedAt, onceUntil: 0, shareUntil: Math.min(startedAt + SHARE_MS, identity.linkExpires),
        lastSentAt: 0, lastCapturedAt: 0, lastTriedFix: 0, lastAttempt: 0, pointExpires: 0,
        deleteUntil: 0, retryAt: 0, lastAccuracy: null, message: 'Recherche de votre position…' };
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

  function stopSharing() {
    pendingStop = true;
    return serialized(async () => {
      try { return await stopInternal(await readSession()); }
      finally { pendingStop = false; }
    });
  }

  function disconnect() {
    return serialized(async () => {
      const session = await readSession();
      latest = null;
      try {
        if (session?.shareUntil || session?.onceUntil > Date.now() || session?.deleteUntil) await stopInternal(session);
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
  function reconcile() {
    return serialized(async () => {
      const session = await readSession();
      const running = await Location.hasStartedLocationUpdatesAsync(TASK);
      if (!session) { if (running) await stopNative(); return null; }
      if (session.deleteUntil && !session.shareUntil && !session.onceUntil &&
          (session.retryAt <= Date.now() || session.deleteUntil <= Date.now())) return removeRemote(session);
      if (session.onceUntil && session.onceUntil <= Date.now()) {
        latest = null;
        return save({ ...session, onceUntil: 0, lastSentAt: 0, pointExpires: 0, message: 'Partage ponctuel terminé.' });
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
    if (pendingStop || (expectedStart !== undefined && session?.startedAt !== expectedStart)) return;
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
    const attempted = { ...session, lastAttempt: now, lastTriedFix: point.capturedAt };
    await save(attempted);
    if (pendingStop || !shareAllowed(attempted)) return;
    try {
      const reply = await request(session, 'my-mission/position', 'POST', point);
      await confirmed(attempted, point, reply, false);
    } catch (error) {
      if ([401, 403, 404].includes(error.status)) {
        latest = null;
        await save({ ...attempted, shareUntil: 0, revoked: true, message: 'Lien expiré ou révoqué.' });
        await stopNative();
        await forgetCopy();
      } else {
        await save({ ...attempted, message: 'Envoi non confirmé. Le prochain relevé sera tenté automatiquement.' });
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

  return { connect, disconnect, reconcile, readSession, startSharing, shareOnce, stopSharing, locate, sharedPoint };
}
