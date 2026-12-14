import { statSync } from 'node:fs';
import { validPasswordHash } from '../server/passwords.mjs';

const env = process.env;
if (env.RAILWAY_VOLUME_MOUNT_PATH !== '/data' || !statSync('/data', { throwIfNoEntry: false })?.isDirectory()) {
  throw Error('Montez le volume Railway sur /data avant de lancer Kelpost.');
}
if (!validPasswordHash(env.GAUBRE_ADMIN_PASSWORD_HASH)) {
  throw Error('GAUBRE_ADMIN_PASSWORD_HASH absent ou invalide.');
}
const origin = env.GAUBRE_APP_ORIGIN;
if (!origin?.startsWith('https://') || new URL(origin).origin !== origin) {
  throw Error('GAUBRE_APP_ORIGIN doit être une origine HTTPS sans barre finale.');
}
env.GAUBRE_STORAGE_DRIVER = 'sqlite';
env.GAUBRE_DATABASE_PATH = '/data/gaubretrail.sqlite';
