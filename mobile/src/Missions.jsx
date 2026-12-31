import React, { useState } from 'react';
import { Image, Text, View, useWindowDimensions } from 'react-native';
import { sharingLabel } from './session.js';
import { Trail, Icon } from './art';
import { day, slot, actionFor, nextLabels, featured } from './mission.js';
import { styles as s, color, Touchable, Button, Card, Line, Tile, BlockTitle, Badge, Call, directions } from './ui';
import * as device from './device';

function Time({ item }) {
  return <View style={[s.row, { flexWrap: 'wrap', columnGap: 16, rowGap: 4 }]}>
    <Line icon="calendar" text={day(item.date)} small/>
    {!!slot(item) && <Line icon="clock" text={slot(item)} small/>}
  </View>;
}

function Hero({ item, onPress, wide }) {
  if (!item) return <Card><Text style={s.h2}>Participation validée</Text>
    <Text style={s.body}>Tes missions s’afficheront ici dès que l’équipe les aura attribuées.</Text></Card>;
  return <Card raised style={{ overflow: 'hidden', padding: 0, gap: 0 }}>
    <View style={{ borderBottomWidth: 2, borderColor: color.ink }}>
      <Trail height={wide ? 174 : 133}/>
      <View style={{ position: 'absolute', top: 13, left: 13 }}>
        <Badge text={item.type} fill={color.white}/>
      </View>
    </View>
    <View style={{ padding: 16, gap: 11 }}>
      <View style={s.spread}>
        <Text style={[s.h2, { letterSpacing: -0.75, fontSize: 24 }]}>{item.title}</Text>
        <Badge status={item.status}/>
      </View>
      <Time item={item}/>
      <Button title="Voir ma mission" icon="flag" style={{ marginTop: 4 }} onPress={onPress}/>
    </View>
  </Card>;
}

export function Home({ state, go, items, ctrl }) {
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const { record, session, now, offline, unread } = state;
  const first = record.state.volunteers[0].firstName;
  const current = featured(items);
  const event = record.editionName || session.editionName;
  const active = session.shareUntil > now || session.onceUntil > now;
  const overview = <View style={s.stack}>
    <View style={s.spread}>
      <Text style={s.h2}>Sur le terrain</Text>
    </View>
    <Card style={{ gap: 8, paddingVertical: 9 }}>
      <Tile icon="gps" title={active ? 'Gérer le partage GPS' : 'Ma position'} tint={color.mint}
        caption={active ? sharingLabel(session, now) : 'Partage désactivé'} onPress={() => go('gps')}/>
      <View style={s.divider}/>
      <Tile icon="alert" title="Signaler un problème" tint="#FFACCD" disabled={offline}
        caption="Prévenir le PC course" onPress={() => go('incident')}/>
    </Card>
    {unread && !offline && <Card style={{ backgroundColor: '#E5F3FC', paddingVertical: 10 }}>
      <Tile icon="message" tint={color.blue} title="Réponse du PC course" caption="Consulter le message" onPress={() => go('messages')}/>
    </Card>}
    {wide && <Button icon="checksquare" title="Toutes mes missions" tone="white" onPress={() => go('missions')}/>}
  </View>;
  return <>
    <View style={{ gap: 6 }}>
      <BlockTitle title={first ? 'Bonjour ' + first + ' !' : 'Bonjour !'}/>
      <View style={[s.row, { flexWrap: 'wrap' }]}><Icon name="flag" size={17}/><Text style={[s.small, { flexShrink: 1 }]}>{event}</Text>
        <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color.muted }}/>
        <Touchable onPress={() => go('missions')} hitSlop={9}><Text style={[s.mini, { fontSize: 14, textDecorationLine: 'underline' }]}>
          {items.length} {items.length === 1 ? 'mission' : 'missions'}</Text></Touchable></View>
    </View>
    <View style={wide ? { flexDirection: 'row', gap: 24 } : { gap: 22 }}>
      <View style={wide && { flex: 1.25, minWidth: 0 }}>
        <Hero item={current} wide={wide} onPress={() => go('detail', current.key)}/>
      </View>
      <View style={wide && s.grow}>{overview}</View>
    </View>
  </>;
}

export function Missions({ state, ctrl, go, items }) {
  const { record, demo } = state;
  return <>
    <BlockTitle title="Mes missions" subtitle={record.editionName}/>
    {!items.length && <Text style={s.body}>L’équipe n’a pas encore attribué de mission.</Text>}
    {items.map(item => <Touchable key={item.key} accessibilityLabel={'Détails · ' + item.title} onPress={() => go('detail', item.key)}>
      <Card style={{ gap: 10 }}>
        <View style={s.spread}><Text style={s.label}>{item.type}</Text><Badge status={item.status}/></View>
        <View style={s.row}><Text style={[s.h2, s.grow]}>{item.title}</Text><Icon name="more"/></View>
        <Time item={item}/>
      </Card>
    </Touchable>)}
    {items.length > 0 && !demo && <Button title="Imprimer ma fiche" tone="white" icon="print"
      onPress={() => device.print(record).catch(() => ctrl.warn('Impression indisponible ou annulée.'))}/>}
  </>;
}

function Photos({ item, state, ctrl, ask }) {
  const [choosing, setChoosing] = useState(null);
  const [processing, setProcessing] = useState(false);
  async function pick(camera) {
    setProcessing(true);
    try {
      const photo = await device.pickPhoto(camera);
      if (!photo) return;
      const data = actionFor(state.record, item, choosing, photo);
      ask('Transmettre cette photo ?', 'La photo sera visible par l’organisation et remplacera la photo de cette étape.',
        'Transmettre', () => ctrl.send(data, 'Photo transmise.'), photo);
      setChoosing(null);
    } catch (error) { ctrl.warn(error.message); }
    finally { setProcessing(false); }
  }
  if (state.offline) return <Text style={s.small}>Les photos nécessitent une connexion.</Text>;
  if (state.demo) return <Text style={s.small}>Les photos avant et après sont réservées à la version installée avec un accès réel.</Text>;
  return <View style={s.stack}>
    <Text style={s.bold}>Photos de l’intervention</Text>
    <View style={s.row}>{[['before','Avant'],['after','Après']].map(([key, title]) =>
      <View key={key} style={[s.grow, { gap: 8 }]}>
        {!!item.photos?.[key] && <Image source={{ uri: item.photos[key] }} style={{ height: 110, borderRadius: 9 }} accessibilityLabel={title}/>}
        <Button title={title} icon="camera" tone={key === choosing ? 'yellow' : 'white'}
          onPress={() => setChoosing(key === choosing ? null : key)} disabled={processing || state.busy}/>
      </View>)}</View>
    {!!choosing && <><Button title="Prendre une photo" disabled={processing} onPress={() => pick(true)}/>
      <Button title="Choisir dans mes photos" tone="white" disabled={processing} onPress={() => pick(false)}/></>}
  </View>;
}

export function Detail({ item, state, ctrl, go, ask }) {
  if (!item) return <><BlockTitle title="Mission modifiée"/><Button title="Revoir le programme" onPress={() => go('missions')}/></>;
  const post = item.post;
  const disabled = state.offline || state.busy;
  function change(status) {
    try {
      const data = actionFor(state.record, item, status);
      const send = () => ctrl.send(data, status === 'absent' ? 'Absence signalée au PC course.' :
        status === 'confirmed' ? 'Participation confirmée.' : 'Intervention mise à jour.');
      if (status === 'absent') ask('Signaler ton absence ?', 'L’organisation sera prévenue pour le poste « ' + item.title + ' ».', 'Prévenir le PC', send);
      else if (!post) ask('Mettre à jour cette mission ?', item.agreementWarning ?
        'Vérifie l’accord de passage auprès de l’organisation avant de continuer.' : item.title, nextLabels[status], send);
      else void send();
    } catch (error) { ctrl.warn(error.message); }
  }
  return <>
    <View style={s.spread}><Text style={s.label}>{item.type}</Text><Badge status={item.status}/></View>
    <BlockTitle title={item.title}/>
    <Time item={item}/>
    <Card raised>
      <Text style={s.h2}>Consignes</Text>
      {!!post?.instructions && <Text style={s.body}>{post.instructions}</Text>}
      {!!item.instructions && <Text style={s.body}>{item.instructions}</Text>}
      {!!item.note && <Text style={s.body}>{item.note}</Text>}
      {!post?.instructions && !item.instructions && !item.note && <Text style={s.small}>Aucune consigne supplémentaire.</Text>}
      {!!item.agreementWarning && <View style={s.hint}><Text style={s.bold}>Accord de passage à vérifier avec l’organisation avant toute intervention.</Text></View>}
      {!!item.courses?.length && <Line icon="route" text={item.courses.join(' · ')}/>}
      {item.lengthKm > 0 && <Line icon="map" text={Number(item.lengthKm).toLocaleString('fr-FR') + ' km'}/>}
      {item.area > 0 && <Line icon="map" text={Math.round(item.area) + ' m²'}/>}
      {!!item.unmarkDate && <Line icon="calendar" text={'Débalisage le ' + day(item.unmarkDate)}/>}
      {!!item.equipment?.length && <Line icon="box" text={item.equipment.map(e => e.name + ' × ' + e.quantity).join(' · ')}/>}
      {post && item.status !== 'present' && <>
        {item.status !== 'confirmed' && <Button icon="check" title="Je confirme ma présence" disabled={disabled} onPress={() => change('confirmed')}/>}
        {item.status !== 'absent' && <Button tone="white" title="Je suis indisponible" disabled={disabled} onPress={() => change('absent')}/>}
      </>}
      {!post && !!nextLabels[item.next] && <Button title={nextLabels[item.next]} icon="check" disabled={disabled} onPress={() => change(item.next)}/>}
    </Card>
    {!!item.point && <Card>
      <Line icon="pin" text={item.point.latitude.toFixed(5) + ', ' + item.point.longitude.toFixed(5)}/>
      <Button icon="map" tone="blue" title="Voir sur la carte" onPress={() => go('map', item.key)}/>
      {!state.demo && <Button icon="navigation" tone="white" title="Itinéraire" onPress={() => directions(item.point, ctrl)}/>}
    </Card>}
    {!post && <Card><Photos item={item} state={state} ctrl={ctrl} ask={ask}/></Card>}
    {!!post?.publicContactName && <Line icon="users" text={post.publicContactName}/>}
    <Call ctrl={ctrl} phone={post?.publicContactPhone}/>
    <Button title="Écrire au PC course" tone="white" icon="message" disabled={disabled} onPress={() => go('message')}/>
  </>;
}
