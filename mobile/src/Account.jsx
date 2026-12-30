import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Trail } from './art';
import { styles as s, Button, Card, Line, BlockTitle } from './ui';
import { clock } from './mission.js';
import Scanner from './Scanner';
import * as device from './device';

export function Login({ state, ctrl }) {
  const [link, setLink] = useState('');
  const [scan, setScan] = useState(false);
  if (scan) return <Scanner close={() => setScan(false)} onScan={value => {
    setScan(false); setLink(''); void ctrl.connect(value);
  }}/>;
  return <>
    <BlockTitle title="Espace bénévole" subtitle="Ton programme, tes postes et le PC course, au même endroit."/>
    <Card raised style={{ overflow: 'hidden', padding: 0 }}>
      <Trail height={144}/>
      <View style={{ padding: 17, paddingTop: 4, gap: 14 }}>
        <Button icon="qr" title="Scanner mon QR code" onPress={() => setScan(true)} disabled={state.busy}/>
        <Text style={s.bold}>Ou colle ton lien privé</Text>
        <TextInput value={link} onChangeText={setLink} placeholder="Lien reçu de l’organisation" autoCapitalize="none"
          autoCorrect={false} secureTextEntry accessibilityLabel="Lien privé Kelpost" style={s.input} editable={!state.busy}/>
        <Line icon="lock" small text="Ton accès est conservé sur cet appareil. Utilise ton téléphone personnel."/>
        <Button title={state.busy ? 'Vérification…' : 'Accéder à mes missions'} disabled={state.busy || !link.trim()}
          onPress={() => { const url = link; setLink(''); void ctrl.connect(url); }} tone="ink"/>
      </View>
    </Card>
    <Button title="Essayer la démo" tone="white" disabled={state.busy} onPress={ctrl.demo}/>
  </>;
}

export function Account({ state, ctrl, go, ask, reset }) {
  const { session, busy, offline, saved, demo, record, lastSync } = state;
  return <>
    <BlockTitle title={session.name || 'Mon accès'} subtitle={record?.editionName || session.editionName}/>
    {demo && <Card>
      <Text style={s.h2}>Mode démo</Text>
      <Text style={s.body}>Les postes et les échanges sont fictifs. Aucun message ni relevé GPS n’est envoyé.</Text>
      <Button title={offline ? 'Revenir en ligne' : 'Simuler une coupure réseau'} tone="blue"
        onPress={() => { ctrl.simulateOffline(); go('home'); }}/>
      <Button title="Réinitialiser la démo" icon="refresh" onPress={reset}/>
    </Card>}
    {!demo && <Card>
      <Line icon="calendar" text={'Accès valable jusqu’au ' + new Date(session.linkExpires).toLocaleDateString('fr-FR')}/>
      {!!lastSync && <Text style={s.small}>Dernière actualisation à {clock(lastSync)}</Text>}
      <Button title="Actualiser ma fiche" icon="refresh" disabled={busy} onPress={() => ctrl.reload()}/>
      <View style={s.divider}/>
      <Text style={s.h2}>Hors connexion</Text>
      <Text style={s.body}>La copie privée contient tes missions et les contacts utiles. Elle expire après 24 h sans actualisation ou à l’expiration de ton lien.</Text>
      <Button title={saved ? 'Supprimer la copie' : 'Garder mes missions'} icon="cloud" tone="white"
        disabled={busy || (!saved && (!record || offline))} onPress={() => saved ? ctrl.toggleCopy() :
          ask('Garder tes missions ?', 'Enregistre une copie locale uniquement sur ton téléphone personnel.', 'Enregistrer', ctrl.toggleCopy)}/>
    </Card>}
    <Button title="Gérer ma position" icon="gps" tone="mint" onPress={() => go('gps')}/>
    {!device.previewOnly && <Button title={demo ? 'Quitter la démo' : 'Déconnecter mon accès'} icon="exit" tone="white" disabled={busy}
      onPress={() => demo ? ctrl.logout() : ask('Déconnecter cet appareil ?', 'Le GPS sera arrêté, le lien et la copie locale seront supprimés.', 'Déconnecter', ctrl.logout)}/>}
  </>;
}
