import { checkedRecord, restoreSnapshot, snapshot } from './mission.js';
import { example, simulate, demoGPS, demoMap, demoPoint } from './demo.js';
import { missionIdentity, shareAllowed, SEND_INTERVAL_MS } from './session.js';

const empty = {
  session: null, record: null, sharedPoint: null, stopping: false, original: null, demo: false, saved: false, offline: false,
  busy: false, ready: true, error: '', notice: '', now: 0, lastSync: 0, unread: false,
};
const denied = error => [401, 403, 404].includes(error?.status);
const network = 'Connexion indisponible. Actualisez la fiche pour reprendre.';
const revoked = 'Votre accès a expiré ou a été révoqué. Demandez un nouveau lien à l’organisation.';

// One writer. A refresh never runs concurrently with a volunteer response.
// Every view receives immutable snapshots and uses the revision it actually displayed.
export function makeController(device, clock = Date.now) {
  let state = { ...empty, ready: false, now: clock() };
  const listeners = new Set();
  let locked = false;
  let stopRevision = 0, lastReconciled = 0;
  function set(changes) {
    state = { ...state, ...changes };
    for (const listener of listeners) listener();
  }
  async function run(action, quiet = false) {
    if (locked) {
      if (!quiet) set({ error: 'Actualisation en cours. Réessaie dans un instant.' });
      return false;
    }
    locked = true;
    if (!quiet) set({ busy: true, error: '', notice: '' });
    try { await action(); return true; }
    catch (error) {
      set({ error: error?.name === 'AbortError' || error instanceof TypeError ? network : error.message || 'Action impossible.' });
      return false;
    } finally {
      locked = false;
      set({ busy: false, ready: true, now: clock() });
    }
  }
  function demo() {
    const record = example();
    set({ ...empty, demo: true, now: clock(), record, lastSync: clock(), unread: true,
      session: { ...missionIdentity(record), shareUntil: 0 } });
  }
  async function end(message = '') {
    const native = !state.demo && !device.previewOnly;
    set({ ...empty, ready: true, busy: true, error: message });
    if (native) await device.disconnect();
  }
  async function accept(record) {
    const before = state.record;
    checkedRecord(record, before, clock());
    const changes = { record, lastSync: clock(), offline: false, error: '' };
    if (before && !state.offline) {
      const reply = record.ownMessages?.some(m => m.volunteerReply &&
        m.volunteerReply !== before.ownMessages?.find(old => old.id === m.id)?.volunteerReply);
      const newTask = record.state.assignments.some(a => !before.state.assignments.some(b => b.id === a.id)) ||
        record.terrain?.some(t => !before.terrain?.some(old => old.kind === t.kind && old.id === t.id));
      if (reply) Object.assign(changes, { unread: true, notice: 'Le PC course vous a répondu.' });
      else if (newTask) changes.notice = 'Une nouvelle mission vous attend.';
    }
    if (!state.demo) {
      try { changes.saved = await device.saveCopy(state.session, record); }
      catch {
        await device.forgetCopy().catch(() => {});
        changes.saved = false;
        changes.notice = 'Copie hors connexion indisponible. La fiche en ligne reste accessible.';
      }
    }
    set(changes);
  }

  async function refresh() {
    if (!state.session || state.demo) return;
    if (expired()) return end(revoked);
    try {
      const record = await device.read(state.session);
      if (expired() || record?.expires <= clock()) return end(revoked);
      await accept(record);
    } catch (error) {
      if (denied(error)) return end(revoked);
      const copy = await device.loadCopy(state.session).catch(() => null);
      set({ record: copy, offline: true, saved: !!copy, error: copy ? '' : network, lastSync: 0 });
    }
  }
  function expired() {
    return state.session && !state.demo && (state.session.revoked || state.session.linkExpires <= clock() ||
      state.record?.expires <= clock());
  }
  async function checkSession(reconcile) {
    const revision = stopRevision;
    if (reconcile) lastReconciled = clock();
    const session = await (reconcile ? device.reconcile() : device.readSession());
    if (state.stopping || revision !== stopRevision) return;
    if (!session || (state.session && session.token !== state.session.token)) {
      set({ ...empty, busy: true, now: clock() });
      return;
    }
    set({ session, sharedPoint: device.sharedPoint?.(session, clock()) ?? null });
    if (expired()) return end(revoked);
    if (state.record?.offlineUntil <= clock()) {
      set({ record: null, saved: false, error: 'Copie expirée. Actualisez la fiche en ligne.' });
      await device.forgetCopy();
    }
  }
  function requireOnline() {
    if (!state.record || state.offline || expired()) throw Error('Reconnectez-vous et actualisez votre fiche.');
  }

  // An unrelated refresh must never swallow the volunteer's stop request.
  async function stop() {
    const current = state.session;
    if (!current || state.stopping) return false;
    if (state.demo) {
      set({ ...demoGPS(state, clock(), 'stop'), notice: 'Simulation arrêtée.' });
      return true;
    }
    stopRevision++;
    set({ stopping: true, sharedPoint: null, notice: '', error: '' });
    try {
      const session = await device.stopSharing();
      if (state.session?.token === current.token) {
        set({ session, sharedPoint: null, now: clock(), notice: session?.message || '' });
      }
      return true;
    } catch {
      set({ error: 'Arrêt non confirmé. Vérifiez le partage ou retirez l’autorisation GPS dans les réglages.' });
      return false;
    } finally { set({ stopping: false }); }
  }

  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get: () => state,
    clear: () => set({ notice: '', error: '' }),
    seen: () => set({ unread: false }),
    warn: message => set({ error: message, notice: '' }),
    boot: () => run(async () => {
      if (device.previewOnly) return demo();
      await checkSession(true);
      await refresh();
    }),
    connect: link => run(async () => {
      if (state.session || device.previewOnly) return;
      const { session, record } = await device.connect(link);
      set({ session });
      await accept(record);
    }),
    demo: () => { if (!locked && (!state.session || state.demo)) demo(); },
    logout: () => run(() => end()),
    tick: (foreground = false) => {
      const now = clock();
      if (state.demo) {
        set(demoGPS(state, now));
        return;
      }
      if (!state.session) return;
      set({ now, sharedPoint: state.session.pointExpires > now ? state.sharedPoint : null });
      if (state.stopping) return;
      const sync = foreground || expired() || state.record?.offlineUntil <= now ||
        (state.session.shareUntil && (!shareAllowed(state.session, now) || now - lastReconciled >= SEND_INTERVAL_MS)) ||
        (state.session.deleteUntil && (state.session.retryAt <= now || state.session.deleteUntil <= now)) ||
        (state.session.onceUntil && state.session.onceUntil <= now);
      if (!sync && !state.session.shareUntil) return;
      return run(async () => {
        await checkSession(sync);
        if (foreground) await refresh();
      }, true);
    },
    reload: (quiet = false) => run(async () => {
      if (state.demo) { if (!quiet) set({ notice: 'Démo à jour.' }); return; }
      await refresh();
      if (!quiet && state.record && !state.offline) set({ notice: 'Fiche actualisée.' });
    }, quiet),
    send: (data, notice) => run(async () => {
      requireOnline();
      if (data.revision !== state.record.revision) throw Error('La fiche a changé. Vérifiez votre action.');
      let result;
      try {
        result = state.demo ? simulate(state.record, data) : await device.update(state.session, data);
        if (expired()) { await end(revoked); throw Error(revoked); }
        await accept(result);
      } catch (error) {
        if (denied(error)) { await end(revoked); throw Error(revoked); }
        if (error.status === 409) {
          await refresh();
          throw Error(state.session ? 'La fiche a changé. Vérifiez les données actualisées puis réessayez.' : revoked);
        }
        if (!error.status) {
          await refresh();
          throw Error(state.session ? 'Envoi non confirmé. Vérifiez la fiche avant de réessayer.' : revoked);
        }
        throw error;
      }
      set({ notice: state.demo ? 'Démo · ' + notice : notice });
    }),
    toggleCopy: () => run(async () => {
      if (state.saved) {
        if (!state.demo) await device.forgetCopy();
        set({ saved: false, record: state.offline ? null : state.record, notice: 'Copie supprimée.' });
      } else {
        requireOnline();
        if (!state.demo) await device.saveCopy(state.session, state.record, true);
        set({ saved: true, notice: state.demo ? 'Démo · copie simulée.' : 'Missions disponibles hors connexion pendant 24 h maximum.' });
      }
    }),
    simulateOffline: () => {
      if (!state.demo || locked) return;
      if (state.offline) {
        set({ offline: false, record: state.original, original: null, notice: 'Connexion rétablie.' });
        set(demoGPS(state, clock()));
      } else {
        const original = state.record;
        set({ original, offline: true, record: restoreSnapshot(snapshot(original)), saved: true, notice: '' });
      }
    },
    moveDemo: () => {
      if (state.demo && !state.offline && shareAllowed(state.session, clock())) set(demoGPS(state, clock(), 'move'));
    },
    gps: mode => mode === 'stop' ? stop() : run(async () => {
      requireOnline();
      if (!['live','once'].includes(mode) || state.stopping || shareAllowed(state.session, clock()) ||
          state.session.onceUntil > clock()) throw Error('Vérifiez le partage actuel.');
      if (state.demo) {
        set({ ...demoGPS(state, clock(), mode), notice: 'Démo · aucune position réelle transmise.' });
        return;
      }
      try {
        const session = await (mode === 'live' ? device.startSharing() : device.shareOnce());
        set({ session, sharedPoint: device.sharedPoint(session, clock()) });
      } catch (error) {
        if (denied(error)) { await end(revoked); throw Error(revoked); }
        await checkSession(false);
        throw error;
      }
    }),
    locate: () => state.demo ? Promise.resolve(demoPoint(state.session.step, clock())) : device.locate(),
    map: async () => {
      const current = state.session;
      if (state.demo) return demoMap;
      requireOnline();
      const result = await device.map(current, state.record.editionId);
      if (state.session?.token !== current.token || expired() || result.expires <= clock()) throw Error(revoked);
      return result;
    },
  };
}
