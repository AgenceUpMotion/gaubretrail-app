import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, BackHandler, Image, KeyboardAvoidingView, Modal, Platform,
  RefreshControl, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { sharingStatus } from './src/session.js';
import { makeController } from './src/controller.js';
import * as device from './src/device';
import { itemsFor } from './src/mission.js';
import { color, styles as s, Touchable, Button, Card, Badge } from './src/ui';
import { Icon } from './src/art';
import { Logo } from './src/Logo';
import { Login, Account } from './src/Account';
import { Home, Detail, Missions } from './src/Missions';
import { Messages, Compose } from './src/Messages';
import { MapScreen, GPS } from './src/Terrain';

const tabs = [['home', 'Accueil', 'home'], ['missions', 'Missions', 'flag'], ['map', 'Carte', 'map'], ['messages', 'Messages', 'message']];
const roots = { detail: 'missions', incident: 'messages', message: 'messages', gps: 'home', account: 'home' };
const initial = { name: 'home' };
const fonts = {
  NunitoBlack: require('@expo-google-fonts/nunito/900Black/Nunito_900Black.ttf'),
  InterMedium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
  InterBold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
};

function Header({ state, go, back, child }) {
  const initials = (state.session?.name || '').split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  return <View style={[layout.bar, { borderBottomWidth: 1.6 }]}>
    <View style={[layout.limit, s.row, { paddingHorizontal: 19, minHeight: 65 }]}>
      {child && <Touchable accessibilityLabel="Retour" onPress={back} style={layout.back}><Icon name="back"/></Touchable>}
      <Touchable accessibilityLabel="Accueil Kelpost" onPress={() => go('home')} style={s.grow}><Logo width={child ? 106 : 126}/></Touchable>
      {state.demo && <Touchable onPress={() => go('account')} accessibilityLabel="Options de démonstration" hitSlop={8}>
        <Badge text="Démo" fill={color.yellow}/>
      </Touchable>}
      {state.session && <Touchable onPress={() => go('account')} style={layout.avatar} accessibilityLabel="Mon profil">
        {initials ? <Text style={s.bold}>{initials}</Text> : <Icon name="settings"/>}
      </Touchable>}
    </View>
  </View>;
}

function Navigation({ name, go, unread }) {
  const active = roots[name] || name;
  return <View style={[layout.bar, { borderTopWidth: 2 }]}>
    <View style={[layout.limit, { flexDirection: 'row', maxWidth: 760, paddingHorizontal: 7 }]}>
      {tabs.map(([id, label, icon]) => <Touchable key={id} accessibilityRole="tab"
        accessibilityState={{ selected: active === id }} onPress={() => go(id)}
        style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 8 }} accessibilityLabel={label}>
        <View style={[layout.navIcon, active === id && { backgroundColor: color.yellow, borderColor: color.ink }]}>
          <Icon name={icon} size={21} stroke={active === id ? 2.4 : 1.9}/>
          {id === 'messages' && unread && <View style={layout.dot}/>}
        </View>
        <Text style={[s.mini, { color: active === id ? color.ink : color.muted }]}>{label}</Text>
      </Touchable>)}
    </View>
  </View>;
}

function Confirm({ dialog, close }) {
  if (!dialog) return null;
  return <Modal transparent animationType="fade" onRequestClose={close} visible>
    <View style={layout.scrim}>
      <ScrollView style={{ maxWidth: 420, width: '100%', flexGrow: 0 }} keyboardShouldPersistTaps="handled">
        <Card raised>
          <Text style={s.h2}>{dialog.title}</Text>
          {!!dialog.photo && <Image source={{ uri: dialog.photo }} style={{ height: 190, borderRadius: 9 }} resizeMode="contain"/>}
          <Text style={s.body}>{dialog.message}</Text>
          <Button title={dialog.label} onPress={() => { close(); void dialog.action(); }}/>
          <Button title="Annuler" tone="white" onPress={close}/>
        </Card>
      </ScrollView>
    </View>
  </Modal>;
}

function Workspace() {
  const [ctrl] = useState(() => makeController(device));
  const state = useSyncExternalStore(ctrl.subscribe, ctrl.get, ctrl.get);
  const [path, setPath] = useState([initial]);
  const [dialog, setDialog] = useState(null);
  const [drafts, setDrafts] = useState({});
  const scroll = useRef(null);
  const { width } = useWindowDimensions();
  const { name, key } = path[path.length - 1];
  const { session, record, ready, demo, offline, busy, error, notice } = state;
  const items = useMemo(() => record ? itemsFor(record) : [], [record]);
  const ask = (title, message, label, action, photo) => setDialog({ title, message, label, action, photo });
  const reset = () => { ctrl.demo(); setDrafts({}); setPath([initial]); setDialog(null); };
  function go(to, id, keepNotice = false) {
    if (!keepNotice) ctrl.clear();
    const screen = { name: to, key: id };
    setPath(prev => roots[to] && to !== name ? [...prev.slice(-4), screen] : [{ ...screen }]);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function back() {
    ctrl.clear();
    setPath(prev => prev.length > 1 ? prev.slice(0, -1) : [initial]);
  }
  useEffect(() => {
    void ctrl.boot();
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active') void ctrl.tick(true);
    });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void ctrl.tick(); }, 4000);
    const refresh = setInterval(() => {
      if (AppState.currentState === 'active' && ctrl.get().session && !ctrl.get().demo) void ctrl.reload(true);
    }, 45000);
    return () => { sub?.remove(); clearInterval(timer); clearInterval(refresh); };
  }, [ctrl]);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const handle = BackHandler.addEventListener('hardwareBackPress', () => {
      if (name === 'home') return false;
      back(); return true;
    });
    return () => handle.remove();
  }, [name, ctrl]);
  useEffect(() => {
    if (!session) { setPath([initial]); setDrafts({}); setDialog(null); }
  }, [!!session]);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [name, key, !!session]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(ctrl.clear, 5500);
    return () => clearTimeout(timeout);
  }, [ctrl, notice]);
  const props = { state, ctrl, go, ask, items };
  const gps = sharingStatus(session,state.now);
  const gpsText = { live:'En direct', once:'Point envoyé', waiting:'En attente', stale:'Point ancien', expired:'Point expiré' }[gps];
  function screen() {
    if (!ready) return <ActivityIndicator size="large" color={color.ink}/>;
    if (!session) return <Login {...props}/>;
    if (name === 'account') return <Account {...props} reset={reset}/>;
    if (name === 'gps') return <GPS {...props}/>;
    if (!record) return <Card><Text style={s.h2}>Fiche indisponible</Text>
      <Text style={s.body}>Rétablis ta connexion et actualise tes missions.</Text>
      <Button title="Actualiser" icon="refresh" disabled={busy} onPress={() => ctrl.reload()}/>
      <Button title="Mon profil" tone="white" onPress={() => go('account')}/></Card>;
    if (name === 'missions') return <Missions {...props}/>;
    if (name === 'detail') return <Detail key={key} item={items.find(i => i.key === key)} {...props}/>;
    if (name === 'map') return <MapScreen {...props} focus={key}/>;
    if (name === 'messages') return <Messages {...props}/>;
    if (name === 'incident' || name === 'message') return <Compose key={name} kind={name} {...props}
      draft={drafts[name] || ''} changeDraft={value => setDrafts(old => ({ ...old, [name]: value }))}/>;
    return <Home {...props}/>;
  }

  return <SafeAreaView style={layout.fill}>
    <StatusBar barStyle="dark-content"/>
    <KeyboardAvoidingView style={s.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header state={state} go={go} back={back} child={!!roots[name]}/>
      {offline && !!record && <Touchable onPress={() => demo ? ctrl.simulateOffline() : ctrl.reload()}
        style={[layout.banner, { backgroundColor: '#FFE7AC' }]}>
        <Text style={s.mini}>Hors connexion · Lecture seule · {demo ? 'Revenir en ligne' : 'Actualiser'}</Text>
      </Touchable>}
      {!!gpsText && name !== 'gps' && <View style={[layout.banner, { paddingVertical:2,
        backgroundColor: ['live','once'].includes(gps) ? color.mint : '#FFE7AC' }]}>
        <Touchable onPress={() => go('gps')} accessibilityLabel="Gérer le partage GPS"
          style={[s.row,{ minHeight:44, flexShrink:1 }]}>
          <Icon name="gps" size={18}/><Text style={[s.mini,{ flexShrink:1 }]}>{demo ? 'Démo' : 'GPS'} · {gpsText}</Text>
          <Icon name="more" size={15}/>
        </Touchable>
        <Touchable onPress={() => ctrl.gps('stop')} disabled={state.stopping} accessibilityLabel="Arrêter le partage"
          style={{ minHeight:44, justifyContent:'center', paddingHorizontal:8 }}>
          <Text style={[s.mini,{ color:'#81132C' }]}>{state.stopping ? 'Arrêt…' : 'Arrêter'}</Text>
        </Touchable>
      </View>}
      {(!!error || !!notice) && <Touchable style={[layout.banner, { backgroundColor: error ? '#FFD3DC' : '#C5F5E0' }]}
        accessibilityRole="alert" onPress={ctrl.clear}><Text style={[s.small, { color: color.ink, flexShrink: 1 }]}>{error || notice}</Text>
        <Icon name="close" size={17}/></Touchable>}
      <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: color.paper }} keyboardShouldPersistTaps="handled"
        refreshControl={session && !demo && Platform.OS !== 'web' ?
          <RefreshControl refreshing={false} onRefresh={() => ctrl.reload()} tintColor={color.ink}/> : undefined}
        contentContainerStyle={{ alignItems: 'center' }}>
        <View style={[layout.page, { paddingHorizontal: width < 360 ? 13 : 20, paddingTop: width > 759 ? 30 : 21,
          maxWidth: width >= 760 && name === 'home' && session ? 1000 : 590 }]}>
          {screen()}
        </View>
      </ScrollView>
      {!!session && <Navigation name={name} unread={state.unread && !offline} go={go}/>}
      <Confirm dialog={dialog} close={() => setDialog(null)}/>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export default function App() {
  const [loaded, fontError] = useFonts(fonts);
  return <SafeAreaProvider>{loaded || fontError ? <Workspace/> :
    <View style={[layout.fill, { justifyContent: 'center' }]}><ActivityIndicator size="large" color={color.ink}/></View>}
  </SafeAreaProvider>;
}
const layout = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.white },
  bar: { borderColor: color.ink, backgroundColor: color.white },
  limit: { alignSelf: 'center', width: '100%', maxWidth: 1000 },
  page: { width: '100%', paddingBottom: 28, gap: 18 },
  avatar: { width: 43, height: 43, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFB7D9', borderColor: color.ink, borderWidth: 1.8 },
  back: { height: 44, width: 36, justifyContent: 'center' },
  navIcon: { height: 32, width: 49, borderRadius: 20, borderWidth: 1.6, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 0, right: 6, height: 10, width: 10, backgroundColor: color.pink, borderColor: color.ink, borderWidth: 1.5, borderRadius: 6 },
  banner: { flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.42)', justifyContent: 'center', alignItems: 'center', padding: 18 },
});
