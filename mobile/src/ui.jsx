import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './art';
import { states } from './mission.js';

export const color = { ink: '#151515', paper: '#FFF9EF', white: '#FFFFFF', yellow: '#FCFE47', pink: '#FA65A5',
  mint: '#91E0C3', blue: '#BEE3FB', muted: '#595751', line: '#E4DED2', pale: '#F3EFE6', red: '#A01E37' };
export const font = { heading: 'NunitoBlack', bold: 'InterBold', normal: 'InterMedium' };
export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  stack: { gap: 15 }, grow: { flex: 1, minWidth: 0 },
  divider: { height: 1, backgroundColor: color.line },
  card: { backgroundColor: color.white, borderRadius: 19, borderColor: color.ink, borderWidth: 2, padding: 17, gap: 13 },
  raised: { backgroundColor: color.ink, borderRadius: 20, paddingBottom: 3, paddingRight: 3 },
  h1: { fontFamily: font.heading, fontSize: 33, lineHeight: 39, letterSpacing: -1.05, color: color.ink },
  h2: { fontFamily: font.heading, fontSize: 23, lineHeight: 29, letterSpacing: -0.5, color: color.ink },
  body: { fontFamily: font.normal, fontSize: 16, lineHeight: 23, color: color.ink },
  bold: { fontFamily: font.bold, fontSize: 16, lineHeight: 22, color: color.ink },
  small: { fontFamily: font.normal, fontSize: 14, lineHeight: 20, color: color.muted },
  label: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.15, textTransform: 'uppercase', color: color.muted },
  input: { paddingHorizontal: 13, paddingVertical: 13, minHeight: 50, color: color.ink, backgroundColor: color.white,
    fontFamily: font.normal, fontSize: 16, borderRadius: 12, borderWidth: 1.6, borderColor: color.ink, textAlignVertical: 'top' },
  pill: { borderWidth: 1.5, borderColor: color.ink, borderRadius: 40, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  mini: { fontFamily: font.bold, fontSize: 13, color: color.ink },
  centered: { textAlign: 'center' },
  iconBox: { width: 43, height: 43, justifyContent: 'center', alignItems: 'center', borderRadius: 13,
    borderWidth: 1.7, borderColor: color.ink, backgroundColor: color.mint },
  button: { minHeight: 49, minWidth: 44, paddingVertical: 11, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center',
    flexDirection: 'row', gap: 9, borderWidth: 1.8, borderColor: color.ink, borderRadius: 13, backgroundColor: color.yellow },
  hint: { padding: 13, borderRadius: 14, gap: 8, backgroundColor: '#FFF1B6' },
});

export function Touchable({ children, style, disabled, ...props }) {
  return <Pressable accessibilityRole="button" disabled={!!disabled} accessibilityState={{ disabled: !!disabled }}
    style={({ pressed }) => [style, disabled && { opacity: 0.46 }, pressed && { opacity: 0.68 }]} {...props}>{children}</Pressable>;
}
export function Button({ title, icon, tone = 'yellow', style, ...props }) {
  const fg = ['ink','red'].includes(tone) ? color.white : color.ink;
  return <Touchable style={[styles.button, { backgroundColor: color[tone] || tone }, style]} {...props}>
    {icon && <Icon name={icon} color={fg} size={20}/>}
    <Text style={[styles.bold, styles.centered, { flexShrink: 1, color: fg }]}>{title}</Text>
  </Touchable>;
}
export function Card({ children, raised = false, style }) {
  const content = <View style={[styles.card, style]}>{children}</View>;
  return raised ? <View style={styles.raised}>{content}</View> : content;
}
export function Badge({ text, status, fill }) {
  const tint = fill || (['confirmed','done','marked','present','unmarked','closed'].includes(status) ?
    color.mint : status === 'absent' ? '#FFB8CD' : color.yellow);
  return <View style={[styles.pill, { backgroundColor: tint }]}>
    <Text style={styles.mini}>{text ?? states[status] ?? status}</Text>
  </View>;
}
export function BlockTitle({ title, subtitle }) {
  return <View style={{ gap: 3 }}>
    <Text accessibilityRole="header" style={styles.h1}>{title}</Text>
    {!!subtitle && <Text style={styles.small}>{subtitle}</Text>}
  </View>;
}
export function Line({ icon, text, small, strong }) {
  return <View style={styles.row}><Icon name={icon} size={small ? 17 : 20}/>
    <Text style={[strong ? styles.bold : small ? styles.small : styles.body, { flexShrink: 1 }]}>{text}</Text></View>;
}
export function Tile({ icon, tint = color.mint, title, caption, ...props }) {
  return <Touchable style={[styles.row, { minHeight: 56, gap: 13 }]} {...props}>
    <View style={[styles.iconBox, { backgroundColor: tint }]}><Icon name={icon}/></View>
    <View style={[styles.grow, { gap: 2 }]}><Text style={styles.bold}>{title}</Text>
      {!!caption && <Text style={styles.small}>{caption}</Text>}</View>
    <Icon name="more" size={18}/>
  </Touchable>;
}
export function Call({ phone, title, ctrl }) {
  const digits = String(phone || '').replace(/[^+0-9]/g, '');
  if (!/^\+?[0-9]{3,15}$/.test(digits)) return null;
  return <Button tone="mint" icon="phone" title={title || phone}
    onPress={() => Linking.openURL('tel:' + digits).catch(() => ctrl.warn('Impossible de lancer l’appel.'))}/>;
}
export function directions(p, ctrl) {
  const ll = p.latitude + ',' + p.longitude;
  const url = Platform.OS === 'ios' ? 'https://maps.apple.com/?daddr=' + ll :
    'https://www.google.com/maps/dir/?api=1&destination=' + ll;
  Linking.openURL(url).catch(() => ctrl.warn('Impossible d’ouvrir l’itinéraire.'));
}
