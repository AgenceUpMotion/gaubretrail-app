import { getStorage } from '../server/state-storage.mjs';
import { writeBackupArchive, readBackupArchive } from '../server/backup-archive.mjs';

import { restoreArchive } from './restore-archive.mjs';

const [command = 'export', file, destination] = process.argv.slice(2);
if (command === 'verify') {
  if (!file) throw Error('Indiquez le chemin de l’archive chiffrée.');
  const bundle = await readBackupArchive(file, process.env.GAUBRE_BACKUP_KEY);
  console.log(`Archive vérifiée : révision ${bundle.revision}, ${bundle.applications.length} candidature(s), ${bundle.users.length} compte(s).`);
} else if (command === 'restore') {
  if (!file || !destination) throw Error('Indiquez une archive et un nouveau fichier .sqlite hors du dossier public.');
  const revision = await restoreArchive(file, process.env.GAUBRE_BACKUP_KEY, destination);
  console.log(`Copie SQLite vérifiée à la révision ${revision}. La base active reste inchangée.`);
} else if (command === 'export') {
  if (!process.env.GAUBRE_BACKUP_DIRECTORY) throw Error('Configurez GAUBRE_BACKUP_DIRECTORY et GAUBRE_BACKUP_KEY.');
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.RAILWAY_SERVICE_ID) await import('./railway-env.mjs');
  const storage = await getStorage({ existing: true });
  const path = await writeBackupArchive(storage, process.env.GAUBRE_BACKUP_DIRECTORY, process.env.GAUBRE_BACKUP_KEY);
  await storage.close(); console.log(`Archive chiffrée enregistrée : ${path}`);
} else throw Error('Commandes disponibles : export, verify archive.json.enc, restore archive.json.enc copie.sqlite');
