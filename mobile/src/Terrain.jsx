import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { clock, routesFor, point } from './mission.js';
import { sharingLabel, sharingStatus, shareAllowed, FRESH_MS } from './session.js';
import { distanceLabel } from './geo.js';
import { demoMap } from './demo.js';
import FieldMap from './FieldMap';
import { styles as s, color, Touchable, Button, Card, Line, BlockTitle, Badge, directions } from './ui';

const time = value => new Date(value).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
const previewLines = routesFor(demoMap);

function MapTabs({ items, selected, change }) {
  return <View style={{ flexDirection:'row', gap:4, padding:4, backgroundColor:color.pale, borderRadius:14 }}>
    {items.map(([id,label]) => <Touchable key={id} onPress={() => change(id)} accessibilityLabel={label}
      style={[s.grow, { minHeight:44, padding:5, alignItems:'center', justifyContent:'center', borderRadius:11,
        backgroundColor: selected === id ? color.yellow : color.pale }]}>
      <Text style={[s.mini,s.centered]}>{label}</Text>
    </Touchable>)}
  </View>;
}

export function MapScreen({ state, ctrl, items, go, focus }) {
  const { record, offline, demo, session, now, sharedPoint } = state;
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [issue, setIssue] = useState('');
  const [focusKey, select] = useState(focus);
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [camera, frame] = useState({ mode:focus ? 'post' : 'all' });
  const [localFirst, setLocalFirst] = useState(false);
  const pins = useMemo(() => items.filter(i => i.point), [items]);
  const selected = pins.find(i => i.key === focusKey) || pins[0];
  const local = location && now - location.capturedAt <= FRESH_MS ? location : null;
  const sent = sharedPoint && session.pointExpires > now ? sharedPoint : null;
  const fix = (localFirst && local) || sent || local;
  const position = fix ? point(fix.lat,fix.lng) : null;
  const shared = !!fix && fix === sent;
  const status = sharingStatus(session, now);
  const stale = shared && status === 'stale';
  const positionTitle = !shared ? 'Position locale' : stale ? 'Dernier point connu du PC' :
    demo ? 'Point reçu par le PC simulé' : 'Point envoyé au PC course';
  const center = mode => frame({ mode });
  function choose(key) { select(key); center('post'); }
  useEffect(() => {
    if (!local && location) { setLocation(null); setLocalFirst(false); }
    if (!position && camera.mode === 'me') frame({mode:'all'});
  }, [!!local, !!position, location, camera.mode]);
  useEffect(() => {
    let active = true;
    setIssue(''); setLoading(false);
    if (demo) { setLines(previewLines); return; }
    if (offline || !record.mapAvailable) { setLines([]); return; }
    setLoading(true);
    ctrl.map().then(data => { if (active) setLines(routesFor(data)); }).catch(e => {
      if (!active) return;
      setLines([]);
      setIssue('Tracé indisponible. Les repères proviennent de ta fiche.');
      if ([401,403].includes(e.status)) void ctrl.reload(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ctrl, demo, offline, record.mapAvailable, record.revision, record.editionId]);
  async function locate() {
    setLocating(true);
    try {
      setLocation(await ctrl.locate());
      setLocalFirst(true);
      center('me');
    } catch (e) { ctrl.warn(e.message); }
    finally { setLocating(false); }
  }
  const tabs = [['all','Ensemble']];
  if (selected) tabs.push(['post','Mission']);
  if (position) tabs.push(['me',shared ? 'Point partagé' : 'Ma position']);
  return <>
    <BlockTitle title="Carte" subtitle={demo ? 'Parcours et positions fictifs' : offline ? 'Repères de la copie locale' :
      Platform.OS === 'ios' ? 'Tes postes et parcours' : 'Plan schématique de tes missions'}/>
    {loading && <Text style={s.small}>Chargement du parcours…</Text>}
    {!!issue && <Text style={s.small}>{issue}</Text>}
    {pins.length || lines.length || position ? <Card raised style={{ overflow:'hidden', padding:0, gap:0 }}>
      <FieldMap {...{ pins, lines, position, positionTitle, selected:selected?.key, select:choose, camera, stale, demo }}/>
      <View style={{ padding:12, gap:10, borderTopWidth:2, borderColor:color.ink }}>
        <MapTabs items={tabs} selected={camera.mode} change={center}/>
        {!!fix && <View style={{ gap:4 }}>
          <View style={s.row}>
            <View style={{ backgroundColor:stale ? '#AD5119' : '#2360EB', height:12, width:12, borderRadius:6 }}/>
            <Text style={[s.bold, s.grow]}>{positionTitle}</Text>
          </View>
          <Text style={s.small}>Relevé à {time(fix.capturedAt)} · ± {Math.round(fix.accuracy)} m</Text>
          {local && sent && <Button tone="blue" title={shared ? 'Voir mon relevé local' : 'Voir le point partagé'}
            onPress={() => { setLocalFirst(shared); center('me'); }}/>}
        </View>}
        {!sent && status !== 'off' && <Text style={s.small}>{sharingLabel(session, now)}</Text>}
        {pins.length > 1 && <View style={[s.row, { flexWrap:'wrap', gap:6 }]}>
          {pins.map((p,index) => <Touchable key={p.key} accessibilityLabel={p.title} onPress={() => choose(p.key)}
            style={{ minHeight:44, justifyContent:'center' }}>
            <Badge text={(index+1)+' · '+p.type} fill={selected === p ? color.yellow : color.white}/>
          </Touchable>)}
        </View>}
        {selected && <>
          <Text style={s.bold}>{selected.type} · {selected.title}</Text>
          {!!position && <Line small icon="route" text={distanceLabel(position,selected.point)+' à vol d’oiseau depuis le point affiché'}/>}
          <Text selectable style={s.small}>{selected.point.latitude.toFixed(5)}, {selected.point.longitude.toFixed(5)}</Text>
        </>}
      </View>
    </Card> : !loading && <Text style={s.body}>Aucun repère disponible pour tes missions.</Text>}
    <View style={{ gap:10 }}>
      <Button title={locating ? 'Localisation…' : local ? 'Actualiser ma position' : 'Me localiser'}
        icon="gps" tone="mint" disabled={locating} onPress={locate}/>
      <Text style={s.small}>{demo ? 'Ce relevé est fictif et reste sur cet écran.' : 'Ce relevé reste sur ta carte et ne modifie pas le partage GPS.'}</Text>
      <Button title="Gérer le partage GPS" icon="pin" onPress={() => go('gps')}/>
      {demo && status === 'live' && !offline && <Button tone="blue" title="Simuler un déplacement"
        onPress={() => { setLocalFirst(false); ctrl.moveDemo(); center('all'); }}/>}
    </View>
    {selected && <>
      {!demo && <Button title="Itinéraire" icon="navigation" onPress={() => directions(selected.point,ctrl)}/>}
      <Button title="Consulter la mission" tone="white" onPress={() => go('detail',selected.key)}/>
    </>}
  </>;
}

function PreviewPC({ state, ctrl, live }) {
  const { session, sharedPoint:fix, offline, now } = state;
  const stale = sharingStatus(session, now) === 'stale';
  return <Card style={{ padding:0, overflow:'hidden', gap:0 }}>
    <View style={{ padding:16, gap:5 }}>
      <Text style={s.label}>PC course simulé</Text>
      <Text style={s.h2}>{fix ? session.name : 'Aucune position active'}</Text>
      {!!fix && <Text style={s.small}>{!live ? 'Position ponctuelle' : stale ? 'Actualisation en attente' : 'GPS en direct'} · ± {Math.round(fix.accuracy)} m</Text>}
    </View>
    {!!fix && <FieldMap pins={[]} lines={previewLines} position={point(fix.lat,fix.lng)}
      positionTitle={session.name} stale={stale} demo/>}
    <View style={{ padding:16, gap:10 }}>
      {!!fix && <Text style={s.small}>Dernier point à {time(session.lastSentAt)} · {fix.lat.toFixed(5)}, {fix.lng.toFixed(5)}</Text>}
      {live && !offline && <Button tone="blue" title="Simuler un déplacement" onPress={ctrl.moveDemo}/>}
      {live && <Button tone="white" title={offline ? 'Revenir en ligne' : 'Simuler une coupure réseau'} onPress={ctrl.simulateOffline}/>}
      <Text style={s.small}>La démo utilise un parcours fictif. Elle ne demande pas ton GPS et ne contacte pas le PC réel.</Text>
    </View>
  </Card>;
}

export function GPS({ state, ctrl, go, ask }) {
  const { session, demo, now, offline, busy, stopping } = state;
  const live = shareAllowed(session,now), once = session.onceUntil > now;
  const on = live || once;
  const status = sharingStatus(session,now);
  const pending = ['waiting','expired','stale'].includes(status);
  function consent(mode) {
    const message = mode === 'once' ? 'Un seul relevé restera visible par le PC course pendant 15 minutes maximum.' :
      'Le PC course recevra ta position même écran verrouillé, pendant une heure maximum et dans la limite de validité de ton lien. La dernière position expire sous deux minutes.';
    ask(mode === 'once' ? 'Envoyer une position ?' : 'Partager en direct ?',
      (demo ? 'Simulation sans localisation réelle. ' : '') + message + ' Tu peux arrêter à tout moment.',
      demo ? 'Simuler' : 'Partager', () => ctrl.gps(mode));
  }
  return <>
    <BlockTitle title="Ma position" subtitle={demo ? 'Simulation de partage avec le PC course' : 'Partage avec le PC course'}/>
    <Card raised>
      <Badge text={once ? 'Envoi ponctuel' : live ? 'Suivi activé' : 'Partage désactivé'} fill={on ? pending ? color.yellow : color.mint : color.pale}/>
      <Text style={s.h2}>{stopping ? 'Arrêt en cours…' : on ? sharingLabel(session,now) : 'Tu gardes le contrôle'}</Text>
      {on ? <>
        {session.lastSentAt > 0 && <Text style={s.small}>Dernier envoi à {time(session.lastSentAt)}
          {Number.isFinite(session.lastAccuracy) ? ' · ± '+Math.round(session.lastAccuracy)+' m' : ''}</Text>}
        {live && status === 'expired' && <Text style={s.body}>Le PC attend un nouveau point. Vérifie le réseau et la localisation.</Text>}
        {live && offline && <Text style={s.small}>Hors connexion. Le PC ne reçoit plus de nouveau point.</Text>}
        <Line icon="clock" text={'Arrêt à '+clock(live ? session.shareUntil : session.onceUntil)}/>
        <Button title="Arrêter le partage" tone="red" onPress={() => ctrl.gps('stop')} disabled={stopping}/>
      </> : <>
        <Text style={s.body}>Envoie un seul point ou active le suivi, même quand ton téléphone est verrouillé.</Text>
        <Button icon="pin" title="Envoyer ma position · 15 min" tone="white" disabled={busy || offline || stopping} onPress={() => consent('once')}/>
        <Button icon="gps" title="Partager en direct · 1 h" disabled={busy || offline || stopping} onPress={() => consent('live')}/>
      </>}
      {!!session.message && <Text style={s.small}>{session.message}</Text>}
    </Card>
    {demo && on && <PreviewPC {...{ state, ctrl, live }}/>}
    {state.record && <Button title="Me repérer sur la carte" icon="map" tone="white" onPress={() => go('map')}/>}
    {!demo && <Button title="Réglages de localisation" icon="settings" tone="white"
      onPress={() => Linking.openSettings().catch(() => ctrl.warn('Ouvre les réglages du téléphone.'))}/>}
    <Text style={s.small}>Le système ou le réseau peut interrompre les envois. Le GPS ne remplace pas un dispositif de secours.</Text>
  </>;
}
