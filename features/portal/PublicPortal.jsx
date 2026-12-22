import { associationPath } from '../../lib/association.mjs';
import { eventName } from '../../lib/event-name.mjs';
import { editionPath } from '../../lib/edition-link.mjs';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { signupMissionTypes } from '../../domain.js';
import { applyBranding, applySeasonTheme, brandLogoUrl } from '../../theme.js';
import ActionIcon, { ThemeToggle } from '../../components/ui/ActionIcon';
import Modal from '../../components/ui/Modal';
import AvailabilityEditor from '../../components/ui/AvailabilityEditor';
import { validAvailability } from '../../lib/participation.mjs';

export function preferredEdition(state, requested, remembered, now = new Date()) {
  const chosen = state.editions.find(e => e.id === (requested || remembered));
  if (chosen) return chosen.id;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const available=state.editions.filter(openEdition);
  const choices=available.length?available:state.editions;
  const upcoming = choices.filter(e => e.date && e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return (upcoming[0] || [...choices].sort((a, b) => (b.date || String(b.year || '')).localeCompare(a.date || String(a.year || '')))[0]).id;
}

const openEdition = e=>!e.registration || e.registration==='open';
export function Header({ settings, admin = false, home = associationPath('/') }) {
  return <header className="portal-header">
    <div className="portal-width">
      <a className="portal-brand" href={home} aria-label="Kelpost, accueil">
        <img data-brand-logo src={brandLogoUrl(settings)} alt=""/>
        <span className="brand-label" aria-hidden="true">Kelpost</span>
      </a>
      <nav aria-label="Espaces">
        <a href={home} aria-current={!admin ? 'page' : undefined}>
          <ActionIcon name="users"/> Espace bénévoles
        </a>
        <a href={associationPath('/?admin=1')} aria-current={admin ? 'page' : undefined}>
          Espace organisateurs <ActionIcon name="arrowUpRight"/>
        </a>
        <ThemeToggle/>
      </nav>
    </div>
  </header>;
}

function Mascot() {
  return <img className="trail-mascot" src="/assets/mascotte-trail.webp" alt="" width="1536" height="1024" fetchPriority="high"/>;
}

function VolunteerGuide() {
  return <ol className="volunteer-guide">
    <li><h3>Je rejoins l’équipe</h3><p>Je précise mes créneaux et mes envies. L’organisation confirme ma participation.</p></li>
    <li><h3>Je prépare ma journée</h3><p>Je vérifie mes horaires, mon poste et les coordonnées de mon référent.</p></li>
    <li><h3>J’emporte ma fiche</h3><p>Je télécharge ma fiche avant le départ pour la consulter même sans réseau.</p></li>
  </ol>;
}

export function Join({ repo, editionId, fixedEdition = false, onClose }) {
  const [draft, setDraft] = useState({ editionId, firstName: '', lastName: '', email: '', phone: '', availability: '', availabilitySlots: [], preferredMissionTypes: [], preference: '', friendName: '', notes: '', website: '', consent: false });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false);
  const update = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  const types = signupMissionTypes;
  const edition = repo.state.editions.find(e => e.id === draft.editionId);
  const choices = repo.state.editions.filter(openEdition);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!validAvailability(draft.availabilitySlots)) {
      const index = draft.availabilitySlots.findIndex(slot => !validAvailability([slot]));
      event.currentTarget.querySelectorAll('.availability-card')[index]?.scrollIntoView?.({ block: 'center' });
      setError('Vérifiez les dates et horaires. Si un créneau se termine après minuit, indiquez sa date de fin.');
      return;
    }
    setBusy(true);
    try { await repo.request('applications', 'POST', draft); setSent(true); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <Modal className="join-dialog" title={sent ? 'Votre demande a bien été reçue' : 'Devenir bénévole'} busy={busy} onClose={onClose}>
    {sent ? <div className="join-success">
      <p>Merci ! L’organisation examinera votre candidature avant de confirmer votre participation et vos missions.</p>
      <p>Si une demande est déjà en attente avec cette adresse pour cette édition, elle reste inchangée. Pour la corriger, contactez {repo.state.settings?.association?.contact ? <a href={`mailto:${repo.state.settings.association.contact}`}>l’organisation</a> : <strong>l’organisation</strong>}.</p>
      <button className="primary-button" onClick={onClose}>Terminer</button>
    </div> :
      <form id="joinForm" className="org-form" onSubmit={submit}>
        <div className="join-body">
          <fieldset className="join-fields" disabled={busy}>
            <p className="join-intro">Les champs marqués * sont obligatoires.</p>
            <section className="join-section" aria-labelledby="joinIdentity">
              <h3 id="joinIdentity">Vos coordonnées</h3>
              <div className="join-identity">
                {[['firstName', 'Prénom', 'text', 'given-name'], ['lastName', 'Nom', 'text', 'family-name'], ['email', 'Email', 'email', 'email'], ['phone', 'Téléphone', 'tel', 'tel']].map(([key, name, type, autocomplete]) =>
                  <label key={key} className={'join-field join-field-'+key}>{name}{key !== 'phone' && ' *'}
                    <input name={key} type={type} required={key !== 'phone'} maxLength={key === 'email' ? 200 : key==='phone'?50:100} autoComplete={autocomplete} value={draft[key]} onChange={e => update(key, e.target.value)}/>
                  </label>)}
              </div>
            </section>
            <section className="join-section" aria-labelledby="joinAvailability">
              <h3 id="joinAvailability">Votre participation</h3>
              {fixedEdition || choices.length === 1 ? <p>Édition <strong>{edition.name}</strong></p> : <label className="join-field">Édition
                <select name="editionId" value={draft.editionId} onChange={e => setDraft(previous => ({ ...previous, editionId: e.target.value, preferredMissionTypes: [], availabilitySlots: [] }))}>
                  {choices.map(e => <option value={e.id} key={e.id}>{e.name}</option>)}
                </select>
              </label>}
              <AvailabilityEditor compact date={edition?.date || ''} value={draft.availabilitySlots} onChange={slots => update('availabilitySlots', slots)}
                description="Indiquez vos horaires si vous les connaissez. Sinon, l’équipe vous proposera un créneau."/>
              <label className="join-field">Précisions sur vos disponibilités
                <textarea name="availability" rows={2} placeholder="Ex. disponible toute la journée" maxLength={2000} value={draft.availability} onChange={e => update('availability', e.target.value)}/>
              </label>
            </section>
            <section className="join-section" aria-labelledby="joinPreferences">
              <h3 id="joinPreferences">Vos préférences <span>Facultatif</span></h3>
              <fieldset className="join-missions"><legend>Types de mission qui vous intéressent</legend>
                <div className="join-mission-options">
                  {types.map(type => <label key={type}>
                    <input type="checkbox" disabled={draft.preferredMissionTypes.length>=8&&!draft.preferredMissionTypes.includes(type)} checked={draft.preferredMissionTypes.includes(type)} onChange={e => update('preferredMissionTypes', e.target.checked ? [...draft.preferredMissionTypes, type] : draft.preferredMissionTypes.filter(t => t !== type))}/>
                    <span>{type}</span>
                  </label>)}
                </div>
                {!types.length && <p>Les types de mission seront prochainement renseignés pour cette édition.</p>}
              </fieldset>
              <label className="join-field">Autre envie de mission<input maxLength={500} value={draft.preference} onChange={e => update('preference', e.target.value)}/></label>
              <label className="join-field">Avec un copain ? Son nom et prénom<input name="friendName" maxLength={200} value={draft.friendName} onChange={e => update('friendName', e.target.value)}/></label>
              <p className="form-note">L’équipe rapprochera vos demandes sans publier l’annuaire des bénévoles.</p>
              <label className="join-field">Un message pour l’équipe<textarea name="notes" rows={3} maxLength={2000} value={draft.notes} onChange={e => update('notes', e.target.value)}/></label>
            </section>
            <label className="honeypot" aria-hidden="true">Site web<input name="website" tabIndex={-1} autoComplete="off" value={draft.website} onChange={e => update('website', e.target.value)}/></label>
            <section className="join-section join-confirmation" aria-labelledby="joinConsent">
              <h3 id="joinConsent">Votre accord</h3>
              <label className="consent"><input name="consent" type="checkbox" required checked={draft.consent} onChange={e => update('consent', e.target.checked)}/><span>J’accepte que l’organisation utilise ces informations pour préparer ma participation et me contacter. Mes coordonnées et messages resteront privés. *</span></label>
              {repo.state.settings?.association && <p className="form-note">Votre demande est destinée à l’équipe de {repo.state.settings.association.name}. Pour la modifier, la retirer ou demander sa suppression, écrivez à <a href={'mailto:'+repo.state.settings.association.contact}>{repo.state.settings.association.contact}</a>.</p>}
            </section>
          </fieldset>
        </div>
        <footer className="join-footer">
          {error && <p role="alert" id="joinError">{error}</p>}
          <div className="org-form-actions"><button type="button" id="joinCancel" disabled={busy} onClick={onClose}>Annuler</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer ma candidature'}</button></div>
        </footer>
      </form>}
  </Modal>;
}

export function PrivateLinkForm({ offline = false }) {
  const [error, setError] = useState('');
  function openPrivateLink(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('privateLink').trim();
    let token, association;
    try {
      const url = new URL(value);
      association = url.searchParams.get('association') || '';
      if (url.origin === location.origin && (!association || /^[a-z][a-z0-9-]{1,39}[a-z0-9]$/.test(association))) token = new URLSearchParams(url.hash.slice(1)).get('mission');
    } catch { /* The same message below covers malformed and cross-association links. */ }
    if (!/^[a-f0-9]{64}$/.test(token || '')) {
      setError('Collez le lien privé complet transmis par l’organisation pour cet espace.');
      return;
    }
    location.assign(associationPath('/?access=1#mission=' + token, association));
  }
  return (
    <section className="portal-card mission-lookup">
      <h2><span className="portal-icon"><ActionIcon name="mission"/></span>Ma mission</h2>
      {offline && <p role="status">Aucune copie de vos missions sur cet appareil. Reconnectez-vous pour ouvrir votre lien privé.</p>}
      <form onSubmit={openPrivateLink}>
        <label className="portal-field"><ActionIcon name="lock"/>
          <input id="portalPrivateLink" name="privateLink" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} required placeholder="Collez votre lien privé" aria-label="Votre lien privé" aria-describedby="privateLinkHelp" onInput={() => setError('')}/>
        </label>
        <button type="submit" disabled={offline} className="direction-button">Ouvrir mon espace</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <p id="privateLinkHelp">Ce lien vous est transmis par l’organisation pour consulter votre candidature ou vos missions.</p>
    </section>
  );
}

export function VolunteerStart({repo} = {}) {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return <>
    <Header/>
    <main className="portal-width volunteer-start">
      <h1>Kelpost Bénévole</h1>
      {!!repo?.associations?.length && <section className="portal-card" aria-label="Associations mémorisées">
        <h2>Choisir mon association</h2>
        <p>Plusieurs espaces sont mémorisés sur cet appareil.</p>
        <ul>{repo.associations.map(scope=><li key={scope}>
          <a href={scope ? associationPath('/?benevole=1',scope) : '/?benevole=1&profil=principal'}>{scope || 'Association principale'}</a>
        </li>)}</ul>
      </section>}
      <p>Pour retrouver votre espace sur ce téléphone, collez le lien privé reçu de l’organisation.</p>
      <PrivateLinkForm offline={offline}/>
    </main>
  </>;
}

export function PublicPortal({ repo }) {
  const state = useSyncExternalStore(repo.store.subscribe, repo.store.getSnapshot, repo.store.getSnapshot);
  const requested = new URLSearchParams(location.search).get('edition');
  const targeted = requested !== null;
  const editionId = targeted ? requested : preferredEdition(state);
  const edition = state.editions.find(e => e.id === editionId || e.publicSlug === editionId);
  const [joining, setJoining] = useState(false);
  useEffect(() => { applySeasonTheme(edition?.season); applyBranding(state.settings); }, [edition?.season, state.settings]);
  const canJoin = edition && repo.capabilities.includes('applications') && openEdition(edition);
  const event = eventName(state.settings);
  function focusSearch() {
    const input = document.getElementById('portalPrivateLink');
    input.focus({ preventScroll: true });
    input.scrollIntoView?.({ block: 'center' });
  }
  return <>
    <Header settings={state.settings} home={targeted && edition ? editionPath(edition) : associationPath('/')}/>
    <main className="portal-width">
      <section className="public-hero">
        <div className="hero-copy">
          <span className="team-label"><ActionIcon name="heart"/>Bienvenue dans l’équipe</span>
          <h1>Le bon bénévole.<br/><em>Au bon poste.</em></h1>
          <p>Retrouvez votre poste, vos horaires et vos consignes pour {event}{targeted && edition && edition.name !== event && <> · <strong>{edition.name}</strong></>}{canJoin && ', ou rejoignez l’équipe des bénévoles'}.</p>
          <div className="hero-actions">
            <button className="portal-cta hero-access" onClick={focusSearch}><ActionIcon name="search"/><span>Retrouver ma mission</span></button>
            {canJoin && <button className="portal-cta hero-join" id="joinVolunteer" onClick={() => setJoining(true)}>
              Devenir bénévole <span>→</span>
            </button>}
            {!edition ? <span role="alert">Édition introuvable. Demandez le bon lien à l’organisation.</span> :
              !openEdition(edition) && <span>Inscriptions fermées pour cette édition</span>}
          </div>
        </div>
        <div className="hero-pin" aria-hidden="true"><img src="/assets/kelpost-map/benevole.svg" alt="" width="64" height="76"/></div>
      </section>
      <PrivateLinkForm/>
      <VolunteerGuide/>
    </main>
    <footer className="portal-footer portal-width">
      <strong>{state.settings?.association?.name || eventName(state.settings)} · Kelpost</strong>
      {state.settings?.association ? <a href={'mailto:' + state.settings.association.contact}>Contacter l’équipe <ActionIcon name="arrowUpRight"/></a>
      : <span>Une question ? Contactez l’organisation.</span>}
    </footer>
    {joining && canJoin && <Join repo={repo} editionId={edition.id} fixedEdition={targeted} onClose={() => setJoining(false)}/>}
  </>;
}

export function Login({ repo }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try { await repo.login(data.get('password'), data.get('username')); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }
  return <>
    <Header settings={repo.state.settings} admin/>
    <main className="portal-width organizer-entry">
      <section className="organizer-story">
        <Mascot/>
        <h1>À vous de <em>jouer&nbsp;!</em></h1>
        <p>Retrouvez votre équipe, les parcours et les préparatifs de chaque édition.</p>
      </section>
      <section className="portal-card organizer-login">
        <span className="team-label"><ActionIcon name="lock"/>Espace organisateurs</span>
        <h2>{repo.association ? eventName(repo.state.settings) : <>Bon retour&nbsp;!</>}</h2>
        <form id="portalLogin" onSubmit={submit}>
          <label htmlFor="loginUsername">Identifiant</label>
          <div className="portal-field">
            <ActionIcon name="person"/>
            <input id="loginUsername" name="username" autoComplete="username" required maxLength={200} autoFocus/>
          </div>
          <label htmlFor="loginPassword">Mot de passe</label>
          <div className="portal-field">
            <ActionIcon name="lock"/>
            <input id="loginPassword" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={256}/>
            <button type="button" className="show-password" aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={() => setVisible(!visible)}>
              <ActionIcon name={visible ? 'eyeOff' : 'eye'}/>
            </button>
          </div>
          <p id="portalLoginError" role="alert">{error}</p>
          <button type="submit" className="portal-cta" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}<ActionIcon name="arrow"/></button>
        </form>
        <a href={associationPath('/')}><ActionIcon name="back"/>Retour à l’espace bénévoles</a>
      </section>
    </main>
  </>;
}
