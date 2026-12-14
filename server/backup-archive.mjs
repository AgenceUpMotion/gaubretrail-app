import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, writeFile, readdir, unlink, readFile } from 'node:fs/promises';
import { resolve, join, sep } from 'node:path';
import { validate } from '../domain.js';

function keyBuffer(key) {
  if (!/^[a-f0-9]{64}$/i.test(key || '')) throw Error('GAUBRE_BACKUP_KEY doit contenir 64 caractères hexadécimaux.');
  return Buffer.from(key, 'hex');
}
export function encryptArchive(bundle, key) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', keyBuffer(key), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(bundle), 'utf8'), cipher.final()]);
  return JSON.stringify({ format: 'gaubretrail-encrypted-v1', iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), ciphertext: ciphertext.toString('base64') });
}
export function decryptArchive(text, key) {
  const archive = JSON.parse(text);
  if (archive.format !== 'gaubretrail-encrypted-v1') throw Error('Archive non reconnue.');
  const decipher = createDecipheriv('aes-256-gcm', keyBuffer(key), Buffer.from(archive.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(archive.tag, 'hex'));
  const bundle = JSON.parse(Buffer.concat([decipher.update(Buffer.from(archive.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
  validate(bundle.state);
  return bundle;
}
export async function writeBackupArchive(storage, directory, key, now = new Date(), daily = false) {
  const destination = resolve(directory), publicPath = resolve('public');
  const comparable = value => process.platform === 'win32' ? value.toLowerCase() : value;
  if (comparable(destination) === comparable(publicPath) || comparable(destination).startsWith(comparable(publicPath + sep))) throw Error('Les sauvegardes doivent rester hors du dossier public.');
  const bundle = { format: 'gaubretrail-private-v1', createdAt: now.toISOString(), ...await storage.exportArchive() };
  const encrypted = encryptArchive(bundle, key);
  // Verify decryption and state integrity before keeping the archive.
  decryptArchive(encrypted, key);
  await mkdir(destination, { recursive: true });
  const suffix = daily ? now.toISOString().slice(0, 10) : now.toISOString().replaceAll(':','-') + '-r' + bundle.revision + '-' + randomBytes(4).toString('hex');
  const path = join(destination, `gaubretrail-${suffix}.json.enc`);
  await writeFile(path, encrypted, { flag: 'wx', mode: 0o600 }).catch(error => { if (!daily || error.code !== 'EEXIST') throw error; });
  const saved = await readBackupArchive(path, key);
  if (!daily && saved.revision !== bundle.revision) throw Error('Révision de sauvegarde inattendue.');
  const files = (await readdir(destination)).filter(file => /^gaubretrail-\d{4}-\d{2}-\d{2}\.json\.enc$/.test(file)).sort().reverse();
  for (const file of files.slice(30)) await unlink(join(destination, file));
  return path;
}
export function startAutomaticBackups(storage, env = process.env) {
  if (!env.GAUBRE_BACKUP_DIRECTORY || !env.GAUBRE_BACKUP_KEY) return;
  let pending = false;
  const run = async () => { if (pending) return; pending = true; try { await writeBackupArchive(storage, env.GAUBRE_BACKUP_DIRECTORY, env.GAUBRE_BACKUP_KEY, new Date(), true); } catch (error) { console.error('Sauvegarde GaubreTrail:', error.message); } finally { pending = false; } };
  void run(); const timer = setInterval(run, 60 * 60 * 1000); timer.unref();
}
export async function readBackupArchive(file, key) { return decryptArchive(await readFile(file, 'utf8'), key); }
