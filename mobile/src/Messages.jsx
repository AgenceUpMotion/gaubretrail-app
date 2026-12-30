import React, { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { clock, reportFor } from './mission.js';
import { styles as s, color, Button, Card, Line, BlockTitle, Badge, Call } from './ui';

function EmergencyNote() {
  return <Text style={s.small}>En cas de danger immédiat, appelle les secours (112 en France). Ce formulaire ne remplace pas un appel d’urgence.</Text>;
}
export function Messages({ state, ctrl, go }) {
  const { record, offline, demo, unread } = state;
  const messages = record.ownMessages || [];
  useEffect(() => { if (unread) ctrl.seen(); }, [ctrl, unread]);
  return <>
    <BlockTitle title="Messages" subtitle="Échanges avec le PC course"/>
    <Card>
      {!demo && <Call phone={record.pcContact?.phone} title={'Appeler ' + (record.pcContact?.name || 'le PC course')} ctrl={ctrl}/>}
      <Button icon="edit" title="Écrire au PC" disabled={offline} onPress={() => go('message')}/>
      <Button icon="alert" title="Signaler un problème" tone="#FFBAD6" disabled={offline} onPress={() => go('incident')}/>
      <EmergencyNote/>
    </Card>
    {offline ? <Text style={s.body}>Les échanges sont disponibles avec une connexion.</Text> :
      !messages.length ? <Text style={s.body}>Aucun message envoyé.</Text> :
      messages.map(m => <Card key={m.id}>
        <View style={s.spread}>
          <Text style={s.label}>{m.volunteerReportKind === 'incident' ? 'Signalement' : 'Mon message'}</Text>
          <Badge text={m.status === 'closed' ? 'Traité' : demo ? 'Simulé' : 'Transmis'} status={m.status}/>
        </View>
        <Text style={s.body}>{m.description}</Text>
        <Text style={s.small}>{new Date(m.createdAt).toLocaleDateString('fr-FR')} · {clock(m.createdAt)}</Text>
        {!!m.volunteerReply && <View style={[s.hint, { backgroundColor: '#D5F6EA' }]}>
          <Text style={s.bold}>PC course</Text><Text style={s.body}>{m.volunteerReply}</Text>
        </View>}
      </Card>)}
  </>;
}

export function Compose({ state, ctrl, go, kind, ask, draft, changeDraft }) {
  const [location, setLocation] = useState(null);
  const [working, setWorking] = useState(false);
  const disabled = state.offline || state.busy || working;
  const incident = kind === 'incident';
  async function attach() {
    setWorking(true);
    try { setLocation(await ctrl.locate()); } catch (e) { ctrl.warn(e.message); }
    finally { setWorking(false); }
  }
  async function send() {
    try {
      const data = reportFor(state.record, kind, draft, location);
      const ok = await ctrl.send(data, state.demo ? 'Message ajouté à la simulation.' : 'Message transmis au PC course.');
      if (ok) { changeDraft(''); go('messages', null, true); }
    } catch (e) { ctrl.warn(e.message); }
  }
  return <>
    <BlockTitle title={incident ? 'Signaler un problème' : 'Écrire au PC'} subtitle={state.demo ? 'Démo · aucun envoi réel' : 'Destinataire · PC course'}/>
    {incident && <EmergencyNote/>}
    <Card>
      <Text style={s.bold}>Ton message</Text>
      <TextInput value={draft} onChangeText={changeDraft} accessibilityLabel="Ton message" multiline maxLength={2000}
        placeholder={incident ? 'Où es-tu et que se passe-t-il ?' : 'Écris ton message…'} placeholderTextColor={color.muted}
        style={[s.input, { minHeight: 140 }]} editable={!state.busy}/>
      <Text style={[s.small, { textAlign: 'right' }]}>{draft.length} / 2 000</Text>
      {location && <><Line icon="pin" text={'Position de ' + clock(location.capturedAt) + ' · ± ' + Math.round(location.accuracy) + ' m'}/>
        <Button title="Retirer la position" tone="white" onPress={() => setLocation(null)}/></>}
      <Button title={working ? 'Localisation…' : location ? 'Actualiser ma position' : 'Joindre ma position'}
        icon="gps" tone="white" disabled={disabled} onPress={attach}/>
      <Text style={s.small}>La position jointe reste dans la main courante du PC course.</Text>
      <Button title={state.demo ? 'Simuler l’envoi' : 'Envoyer au PC course'} icon="message" disabled={disabled || !draft.trim()}
        onPress={() => location ? ask('Envoyer avec ta position ?', 'La position jointe sera conservée avec ton message.',
          state.demo ? 'Simuler' : 'Envoyer', send) : send()}/>
    </Card>
  </>;
}
