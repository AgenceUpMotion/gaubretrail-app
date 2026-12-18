import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { configuredOrigin } from './src/api.js';
import { connect, disconnect, readSession, reconcile, startSharing, stopSharing } from './src/tracking.js';
import { shareAllowed, sharingLabel } from './src/session.js';

function Button({ title, onPress, disabled, secondary = false, danger = false }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, danger && styles.danger, (disabled || pressed) && styles.dim]}>
    <Text style={[styles.buttonText, danger && styles.dangerText]}>{title}</Text>
  </Pressable>;
}
const formatTime = time => new Date(time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function App() {
  const [session, setSession] = useState(null), [link, setLink] = useState('');
  const [busy, setBusy] = useState(true), [error, setError] = useState(''), [now, setNow] = useState(Date.now());
  const working = useRef(false), reading = useRef(false);
  async function refresh(checkNative = false) {
    if (working.current || reading.current) return;
    reading.current = true;
    try {
      const current = checkNative ? await reconcile() : await readSession();
      if (!working.current) { setSession(current); setNow(Date.now()); }
      if (!checkNative && current?.shareUntil && !shareAllowed(current)) {
        const ended = await reconcile(); if (!working.current) setSession(ended);
      }
    } catch (e) { if (!working.current) setError(e.message); }
    finally { reading.current = false; if (!working.current) setBusy(false); }
  }
  useEffect(() => {
    void refresh(true);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(true); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 2000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, []);
  async function act(action) {
    if (working.current) return;
    working.current = true; setBusy(true); setError('');
    try { setSession(await action()); setNow(Date.now()); setLink(''); }
    catch (e) { setError(e.message); try { setSession(await readSession()); } catch {} }
    finally { working.current = false; setBusy(false); }
  }
  const sharing = shareAllowed(session, now), expired = session && session.linkExpires <= now;
  const fresh = sharing && session.lastSentAt && now - session.lastSentAt <= 45000;
  function consent() {
    Alert.alert('Partager votre position avec le PC course ?',
      'Votre position sera transmise, y compris si votre téléphone est verrouillé ou si vous utilisez une autre application. Le partage dure au maximum une heure, ou jusqu’à l’expiration de votre lien. Vous pouvez l’arrêter à tout moment. La dernière position expire sous deux minutes.',
      [{ text: 'Annuler', style: 'cancel' }, { text: 'Activer le partage', onPress: () => void act(startSharing) }]);
  }
  function forget() {
    Alert.alert('Déconnecter ce lien ?', 'Le partage GPS sera arrêté et le lien privé sera effacé de ce téléphone.',
      [{ text: 'Annuler', style: 'cancel' }, { text: 'Déconnecter', style: 'destructive', onPress: () => void act(disconnect) }]);
  }
  return <SafeAreaProvider><SafeAreaView style={styles.safe}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <View style={styles.brand}><Image source={require('./assets/icon.png')} style={styles.mark} accessibilityIgnoresInvertColors/><Text style={styles.brandText}>Kelpost</Text></View>
      <Text style={styles.title}>Espace bénévole</Text>
      <Text style={styles.description}>Partage GPS avec le PC course</Text>
      {!session ? <View style={styles.card}>
        <Text style={styles.heading}>Associer mon accès</Text>
        <Text style={styles.copy}>Copiez le lien privé original transmis par votre organisateur, puis collez-le ci-dessous.</Text>
        <TextInput value={link} onChangeText={setLink} placeholder="Lien privé Kelpost" autoCapitalize="none" autoCorrect={false}
          secureTextEntry accessibilityLabel="Lien privé Kelpost" style={styles.input} editable={!busy}/>
        <Button title={busy ? 'Vérification…' : 'Associer mon lien'} onPress={() => void act(() => connect(link))} disabled={busy || !link.trim() || !configuredOrigin}/>
        {!configuredOrigin && <Text style={styles.error}>Cette version mobile ne possède pas encore l’adresse HTTPS de Kelpost.</Text>}
      </View> : <>
        <View style={styles.card}>
          <Text style={styles.heading}>{session.name || 'Bénévole'}</Text>
          <Text style={styles.copy}>{session.editionName}</Text>
          <View style={[styles.status, fresh ? styles.active : sharing ? styles.pending : styles.inactive]}>
            <Text style={styles.statusTitle}>{expired ? 'Lien expiré' : sharingLabel(session, now)}</Text>
            {sharing && <Text style={styles.copy}>Fin du partage à {formatTime(session.shareUntil)}</Text>}
            {!!session.lastSentAt && <Text style={styles.copy}>Dernière transmission : {formatTime(session.lastSentAt)}</Text>}
          </View>
          {!!session.message && <Text style={styles.copy} accessibilityLiveRegion="polite">{session.message}</Text>}
          {sharing ? <Button title="Arrêter le partage" danger disabled={busy} onPress={() => void act(stopSharing)}/>
            : <Button title="Partager en arrière-plan" disabled={busy || expired} onPress={consent}/>}
          <Text style={styles.copy}>La localisation n’est jamais envoyée sans votre accord. Si le réseau ou le système interrompt le GPS, le PC course ne reçoit plus de position récente.</Text>
        </View>
        <View style={styles.card}>
          <Button title="Ouvrir mon espace bénévole" secondary disabled={busy || expired}
            onPress={() => Linking.openURL(session.origin + '/#mission=' + session.token).catch(() => setError('Impossible d’ouvrir votre espace bénévole.'))}/>
          <Button title="Réglages de localisation" secondary onPress={() => Linking.openSettings().catch(() => setError('Ouvrez les réglages de votre téléphone.'))}/>
          <Button title="Déconnecter mon lien" secondary disabled={busy} onPress={forget}/>
        </View>
      </>}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <Text style={styles.foot}>Partage temporaire · ne remplace pas un dispositif de secours.</Text>
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f4ef' },
  content: { padding: 22, paddingTop: 28, gap: 16, maxWidth: 540, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 8 },
  mark: { backgroundColor: '#f6df51', borderRadius: 10, height: 38, width: 38, justifyContent: 'center', alignItems: 'center' },
  brandText: { color: '#171716', fontSize: 25, fontWeight: '900' },
  title: { color: '#171716', fontSize: 30, fontWeight: '800', letterSpacing: -1 },
  description: { color: '#555850', fontSize: 16, marginTop: -8 },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#e5e3db', padding: 18, gap: 14 },
  heading: { color: '#171716', fontSize: 21, fontWeight: '800' },
  copy: { color: '#4d5049', lineHeight: 21, fontSize: 15 },
  input: { borderWidth: 1, borderColor: '#9b9e91', borderRadius: 9, padding: 13, fontSize: 16, color: '#171716' },
  button: { minHeight: 50, backgroundColor: '#f6df51', justifyContent: 'center', alignItems: 'center', borderRadius: 9, padding: 12 },
  secondary: { backgroundColor: '#f1f0eb' }, danger: { backgroundColor: '#a52326' }, dim: { opacity: 0.55 },
  buttonText: { color: '#171716', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  dangerText: { color: '#fff' },
  status: { borderRadius: 10, padding: 14, gap: 6 },
  active: { backgroundColor: '#e0f3e7' }, pending: { backgroundColor: '#fff3ca' }, inactive: { backgroundColor: '#eceeea' },
  statusTitle: { fontWeight: '800', fontSize: 16, color: '#1e2420' },
  error: { padding: 12, color: '#991b1b', backgroundColor: '#fce8e7', lineHeight: 20, borderRadius: 8 },
  foot: { color: '#66685f', fontSize: 13, textAlign: 'center', paddingBottom: 16 },
});
