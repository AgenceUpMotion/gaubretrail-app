import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import { printAsync } from 'expo-print';
import { printHTML } from './mission.js';
import { request } from './api.js';
export { connect, disconnect, reconcile, readSession, startSharing, shareOnce, stopSharing, locate, sharedPoint } from './tracking.js';
export { saveCopy, loadCopy, forgetCopy } from './cache.js';

export const previewOnly = false;
export const read = session => request(session, 'my-mission');
export const update = (session, data) => request(session, 'my-mission', 'POST', data);
export const map = (session, editionId) => request(session, 'my-mission/map', 'GET', { editionId });
export const print = record => printAsync({ html: printHTML(record) });

function removeTemp(uri) {
  if (uri?.startsWith(Paths.cache.uri + (Paths.cache.uri.endsWith('/') ? '' : '/'))) {
    try { new File(uri).delete(); } catch { /* Already removed by the system. */ }
  }
}

export async function pickPhoto(camera) {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw Error('Accès à la caméra refusé.');
  const pick = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const result = await pick({ mediaTypes: ['images'], quality: 0.9, exif: false });
  if (result.canceled) return null;
  const image = result.assets[0];
  try {
    for (const [size, compress] of [[1000, 0.7], [760, 0.55], [540, 0.48], [360, 0.38]]) {
      const ctx = ImageManipulator.manipulate(image.uri);
      if (Math.max(image.width, image.height) > size) ctx.resize(image.width > image.height ? { width: size } : { height: size });
      const rendered = await ctx.renderAsync();
      try {
        const output = await rendered.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
        removeTemp(output.uri);
        if (output.base64 && output.base64.length + 23 <= 100000) return 'data:image/jpeg;base64,' + output.base64;
      } finally { rendered.release(); ctx.release(); }
    }
    throw Error('Photo trop lourde. Choisissez une image plus simple.');
  } finally { removeTemp(image.uri); }
}
