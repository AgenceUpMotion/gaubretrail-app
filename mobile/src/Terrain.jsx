import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { clock, routesFor, point } from './mission.js';
import { sharingLabel, shareAllowed } from './session.js';
import FieldMap from './FieldMap';
import { styles as s, color, Touchable, Button, Card, Line, BlockTitle, Badge, directions } from './ui';

export function MapScreen({ state, ctrl, items, go, focus }) {
  const { record, offline, demo } = state;
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [issue, setIssue] = useState('');
  const [focusKey, select] = useState(focus);
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const pins = useMemo(() => items.filter(i => i.point), [items]);
  const selected = pins.find(i => i.key === focusKey) || pins[0];
  const visiblePosition = location && state.now - location.capturedAt <= 60000 ? point(location.lat, location.lng) : null;
  useEffect(() => {
    let active = true;
    setIssue(''); setLines([]); setLoading(false);
    if (!offline && record.mapAvailable) {
      setLoading(true);
      ctrl.map().then(data => { if (active) setLines(routesFor(data)); }).catch(e => {
        if (active) {
          setIssue('Tracé indisponible. Les repères proviennent de ta fiche.');
          if ([401,403].includes(e.status)) void ctrl.reload(true);
        }
      }).finally(() => { if (active) setLoading(false); });
    }
    return () => { active = false; };
  }, [ctrl, offline, record.mapAvailable, record.revision]);
  async function locate() {
    setLocating(true);
    try { setLocation(await ctrl.locate()); } catch (e) { ctrl.warn(e.message); }
    finally { setLocating(false); }
  }
  return <>
    <BlockTitle title="Carte" subtitle={demo ? 'Parcours fictif · simulation' : offline ? 'Repères de la copie locale' :
      Platform.OS === 'ios' ? 'Tes postes et parcours' : 'Plan schématique de tes missions'}/>
    {loading && <Text style={s.small}>Chargement du parcours…</Text>}
    {!!issue && <Text style={s.small}>{issue}</Text>}
    {pins.length || lines.length || visiblePosition ? <Card raised style={{ overflow: 'hidden', padding: 0, gap: 0 }}>
      <FieldMap {...{ pins, lines, position: visiblePosition, selected: selected?.key, select, demo }}/>
      {selected && <View style={{ padding: 14, gap: 10, borderTopWidth: 2, borderColor: color.ink }}>
        <Text style={s.bold}>{selected.type} · {selected.title}</Text>
        <Text selectable style={s.small}>{selected.point.latitude.toFixed(5)}, {selected.point.longitude.toFixed(5)}</Text>
        {!demo && <Button title="Itinéraire" icon="navigation" onPress={() => directions(selected.point, ctrl)}/>}
        <Button title="Consulter la mission" tone="white" onPress={() => go('detail', selected.key)}/>
      </View>}
    </Card> : !loading && <Text style={s.body}>Aucun repère disponible pour tes missions.</Text>}
    {pins.length > 1 && <View style={[s.row, { flexWrap: 'wrap' }]}>
      {pins.map((p, index) => <Touchable key={p.key} accessibilityLabel={p.title} onPress={() => select(p.key)}
        style={{ minHeight: 44, justifyContent: 'center' }}>
        <Badge text={(index + 1) + ' · ' + p.type} fill={selected === p ? color.yellow : color.white}/>
      </Touchable>)}
    </View>}
    <Button title={locating ? 'Localisation…' : visiblePosition ? 'Actualiser ma position' : 'Me localiser'}
      icon="gps" tone="mint" disabled={locating} onPress={locate}/>
    <Text style={s.small}>{visiblePosition ? 'Relevé à ' + clock(location.capturedAt) + ' · ± ' + Math.round(location.accuracy) + ' m. ' : ''}
      {demo ? 'La position est simulée.' : 'Cette action affiche ta position ici, sans l’envoyer au PC course.'}</Text>
    <Button title="Gérer le partage GPS" tone="white" onPress={() => go('gps')}/>
  </>;
}

export function GPS({ state, ctrl, go, ask }) {
  const { session, demo, now, offline, busy } = state;
  const live = shareAllowed(session, now), once = session.onceUntil > now;
  const on = live || once;
  function consent(mode) {
    const message = mode === 'once' ? 'Un seul relevé restera visible par le PC course pendant 15 minutes maximum.' :
      'Le PC course recevra ta position même écran verrouillé, pendant une heure maximum et dans la limite de validité de ton lien. La dernière position expire sous deux minutes.';
    ask(mode === 'once' ? 'Envoyer une position ?' : 'Partager en direct ?',
      (demo ? 'Simulation sans localisation réelle. ' : '') + message + ' Tu peux arrêter à tout moment.',
      demo ? 'Simuler' : 'Partager', () => ctrl.gps(mode));
  }
  return <>
    <BlockTitle title="Ma position" subtitle="Partage avec le PC course"/>
    <Card raised>
      <Badge text={once ? 'Envoi ponctuel' : live ? 'Partage en cours' : 'Partage désactivé'} fill={on ? color.mint : color.pale}/>
      <Text style={s.h2}>{demo && on ? 'Partage simulé' : once ? 'Position envoyée' :
        live ? sharingLabel(session, now) : 'Tu gardes le contrôle'}</Text>
      {on ? <>
        <Line icon="clock" text={'Arrêt à ' + clock(live ? session.shareUntil : session.onceUntil)}/>
        {session.lastSentAt > 0 && !demo && <Text style={s.small}>Dernier envoi à {clock(session.lastSentAt)}</Text>}
        <Button title="Arrêter le partage" tone="red" onPress={() => ctrl.gps('stop')} disabled={busy}/>
      </> : <>
        <Text style={s.body}>Envoie un seul point ou active le suivi, même quand ton téléphone est verrouillé.</Text>
        <Button icon="pin" title="Envoyer ma position · 15 min" tone="white" disabled={busy || offline} onPress={() => consent('once')}/>
        <Button icon="gps" title="Partager en direct · 1 h" disabled={busy || offline} onPress={() => consent('live')}/>
      </>}
      {!!session.message && !demo && <Text style={s.small}>{session.message}</Text>}
    </Card>
    <Button title="Me repérer sur la carte" icon="map" tone="white" onPress={() => go('map')}/>
    {!demo && <Button title="Réglages de localisation" icon="settings" tone="white"
      onPress={() => Linking.openSettings().catch(() => ctrl.warn('Ouvre les réglages du téléphone.'))}/>}
    <Text style={s.small}>Le système ou le réseau peut interrompre les envois. Le GPS ne remplace pas un dispositif de secours.</Text>
  </>;
}
