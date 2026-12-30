import * as SecureStore from 'expo-secure-store';
import { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { restoreSnapshot, snapshot } from './mission.js';

const keyName = 'kelpost.offline.v1';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const file = () => new File(Paths.cache, 'kelpost-missions.v1');
const encode = value => new TextEncoder().encode(JSON.stringify(value));
function context(session) {
  return { additionalData: encode([session.origin, session.association || '', session.token]) };
}

export async function forgetCopy() {
  try { await SecureStore.deleteItemAsync(keyName, options); }
  finally { const copy = file(); if (copy.exists) copy.delete(); }
}

export async function saveCopy(session, record, optIn = false) {
  const previous = await SecureStore.getItemAsync(keyName, options);
  if (!previous && !optIn) return false;
  const data = snapshot(record);
  const key = previous ? await AESEncryptionKey.import(previous, 'base64') : await AESEncryptionKey.generate();
  const sealed = await aesEncryptAsync(encode(data), key, context(session));
  await file().write(await sealed.combined());
  if (!previous) await SecureStore.setItemAsync(keyName, await key.encoded('base64'), options);
  return true;
}

export async function loadCopy(session) {
  const raw = await SecureStore.getItemAsync(keyName, options);
  if (!raw) return null;
  try {
    const key = await AESEncryptionKey.import(raw, 'base64');
    const data = AESSealedData.fromCombined(await file().bytes());
    const plain = await aesDecryptAsync(data, key, context(session));
    const copy = restoreSnapshot(JSON.parse(new TextDecoder().decode(plain)));
    if (copy && session.linkExpires > Date.now()) return copy;
  } catch { /* Missing, corrupted or no longer associated with this private access. */ }
  await forgetCopy();
  return null;
}
