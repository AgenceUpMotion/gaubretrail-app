import { randomUUID } from 'node:crypto';
import { createClubs } from '../server/clubs.mjs';

const clubs = createClubs(process.env);
try {
  const slug = 'la-marsi';
  if (clubs.list().some(item => item.slug === slug)) {
    console.log('Identifiant la-marsi déjà utilisé. Espace conservé sans modification.');
  } else {
    clubs.createManaged({slug, name:'La Marsi', contact:'contact@la-marsi.example',
      event:'Été 2027', season:'summer', site:'À préciser', date:'2027-06-06'});
    const db = clubs.storage(clubs.resolveManaged(slug));
    const {state, revision} = db.read();
    state.editions.push({id:randomUUID(), name:'Hiver 2027', season:'winter', site:'À préciser',
      date:'2027-12-05', year:2027, registration:'draft'});
    db.save(state, revision, {id:'setup', name:'Initialisation de La Marsi'});
    console.log('La Marsi créée avec deux éditions en préparation.');
  }
} finally { clubs.close(); }
