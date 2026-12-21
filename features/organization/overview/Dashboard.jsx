import React, { useMemo, useState } from 'react';
import { POST_STATUS, postStatus } from '../../../map/post-markers.mjs';
import { coverage, label } from '../../../domain.js';
import { eventName } from '../../../lib/event-name.mjs';
import { participates, participationDetails } from '../../../lib/participation.mjs';
import { planningOverview, staffingTotals } from '../../planning/model.mjs';
import { operationalOverview } from '../../race/model.mjs';
import VolunteerForm from '../../volunteers/VolunteerForm';
import { editionIds } from '../../volunteers/model.mjs';
import { useResource } from '../useResource.mjs';
import MapContainer from './MapContainer';
import { Button, Card, DataTable, EmptyState, Icon, IconTile, MetricCard, PageHeader, ProgressBar, StatusBadge, formattedDate, initials } from './Primitives';

const steps = [
  ['Parcours', 'Importer et analyser', 'courses'],
  ['Équipe', 'Recruter et affecter', 'volunteers'],
  ['Logistique', 'Préparer les besoins', 'logistics'],
  ['Jour J', 'Piloter le terrain', 'raceControl'],
];
const terrainStatuses = {
  to_mark: 'À baliser', marked: 'Balisé', to_unmark: 'À débaliser', unmarked: 'Débalisé',
};

const postTones = { complete: 'full', needs_people: 'warn', empty: 'empty', review: 'review' };

function awaitingReview(volunteer, editionId) {
  const details = participationDetails(volunteer, editionId);
  if (details.status) return details.status === 'pending';
  return volunteer.applicationPending && !volunteer.applicationReviews?.[editionId] &&
    (details.editionId === editionId || (!volunteer.application && !volunteer.applicationHistory?.length));
}

function CoverageCard({ posts, counts, courses, assigned, required, percent, onNavigate, onFilterPosts, onEditPost }) {
  const priorities = posts.filter(row => row.tone !== 'full').slice(0, 3);
  return <Card className="kp-accent kp-coverage">
    <div className="kp-row kp-between">
      <div><h2>Couverture des postes</h2><p className="kp-small kp-muted kp-caption">{assigned} places couvertes sur {required} par relève</p></div>
      <strong className="kp-coverage-rate">{percent}%</strong>
    </div>
    <ProgressBar value={assigned} max={required} label="Places couvertes"/>
    <div className="kp-row kp-wrap kp-status-row">
      {Object.entries(POST_STATUS).map(([id, { label }]) => (
        <button key={id} type="button" className={`kp-chip kp-${postTones[id]}`}
          onClick={() => onFilterPosts(id)}>
          {counts[id]} {id === 'complete' && counts[id] > 1 ? 'complets' : label.toLowerCase()}
          <Icon name="arrow" small/>
        </button>
      ))}
    </div>
    <div className="kp-rule"/>
    <div className="kp-row kp-between">
      <h3>Les priorités</h3>
      <Button className="kp-sm kp-ghost" icon="arrow" onClick={() => onNavigate?.('posts')}>Tous les postes</Button>
    </div>
    {priorities.map(({ post, result, tone }) => {
      const courseNames = courses.filter(course => post.courseIds?.includes(course.id)).map(course => course.name);
      return <div className="kp-row kp-priority" key={post.id}>
        <IconTile icon="pin" color={tone === 'empty' ? 'pink' : 'yellow'}/>
        <div className="kp-grow">
          <b>{post.name}</b>
          <div className="kp-small kp-muted">{[`Poste ${post.number ?? '—'}`, ...courseNames].join(' · ')}</div>
        </div>
        <span className="kp-small"><b>{tone === 'review' ? POST_STATUS.review.label : `${result.assigned}/${result.required}`}</b></span>
        {onEditPost && <Button className="kp-sm kp-icon" icon="chevron" aria-label={`Gérer le poste ${post.name}`} onClick={() => onEditPost(post)}/>}
      </div>;
    })}
    {!priorities.length && <EmptyState>{posts.length ? 'Tous les postes sont couverts.' : 'Aucun poste pour cette édition.'}</EmptyState>}
  </Card>;
}

function RecentVolunteers({ volunteers, assignments, editionId, onNavigate }) {
  return <Card>
    <div className="kp-row kp-between kp-subheading"><h2>Derniers bénévoles</h2>
      <Button className="kp-sm kp-ghost" icon="arrow" onClick={() => onNavigate?.('volunteers')}>Voir l'annuaire</Button>
    </div>
    {volunteers.slice(-3).reverse().map((volunteer, index) => {
      const count = assignments.filter(a => a.volunteerId === volunteer.id).length;
      const [tone, status] = awaitingReview(volunteer, editionId) ? ['warn', 'En attente'] :
        !participates(volunteer, editionId) ? ['neutral', 'Inactif pour cette édition'] :
        count ? ['ok', `Affecté · ${count} mission${count > 1 ? 's' : ''}`] : ['neutral', 'Validé · sans poste'];
      const name = label(volunteer);
      return <div key={volunteer.id} className="kp-list-row">
        <span className={`kp-avatar kp-${['mint', 'cream', 'yellow'][index]}`} aria-hidden="true">{initials(name)}</span>
        <div className="kp-grow"><b>{name}</b><small>{volunteer.role || (volunteer.active ? 'Actif' : 'Inactif')}</small></div>
        <StatusBadge tone={tone}>{status}</StatusBadge>
      </div>;
    })}
    {!volunteers.length && <EmptyState>Aucun bénévole pour cette édition.</EmptyState>}
  </Card>;
}

function TerrainPreparation({ operations = {}, aidStations, onNavigate }) {
  const items = [
    ...(operations.signs || []).map(item => ({ item, icon: 'flag', status: item.done ? 'Prêt' : 'À préparer', ready: !!item.done })),
    ...(operations.brushZones || []).map(item => ({ item, icon: 'tree', status: item.done ? 'Terminé' : 'À faire', ready: item.done })),
    ...(operations.markingSections || []).map(item => ({
      item, icon: 'flag', status: terrainStatuses[item.status] || 'À baliser', ready: ['marked', 'unmarked'].includes(item.status),
    })),
    ...aidStations.map(item => ({
      item, icon: 'water', status: item.done ? 'Prêt' : 'À préparer',
      ready: !!item.done, time: [item.start, item.end].filter(Boolean).join(' – '),
    })),
  ];
  return <Card>
    <div className="kp-row kp-between kp-subheading"><h2>Préparation du terrain</h2>
      <Button className="kp-sm kp-ghost" icon="arrow" onClick={() => onNavigate?.('terrain')}>Voir les tâches</Button>
    </div>
    {items.slice(0, 3).map(({ item, icon, status, ready, time }) => <div key={`${status}-${item.id}`} className="kp-list-row">
      <IconTile icon={icon} color={ready ? 'mint' : 'yellow'}/>
      <div className="kp-grow"><b>{item.name || item.label || 'Sans nom'}</b><small>{time || formattedDate(item.deadline || item.date)}</small></div>
      <StatusBadge tone={ready ? 'ok' : 'warn'}>{status}</StatusBadge>
    </div>)}
    {!items.length && <EmptyState>Aucune intervention terrain pour cette édition.</EmptyState>}
  </Card>;
}

function Operations({ edition, overview, toStaff, counts, operations, applications, pending, hasApplications, onNavigate, onCreate, canBackup, canAudit }) {
  const priorities = [
    [toStaff, 'Compléter les équipes', 'posts'],
    ...(hasApplications ? [[applications.value ? pending : '–', 'Examiner les candidatures', 'applications']] : []),
    [overview.conflicts.length, 'Résoudre les chevauchements', 'posts'],
    [overview.inactive.length, 'Remplacer les bénévoles désactivés', 'posts'],
    [counts.review, 'Compléter les horaires et emplacements', 'posts'],
  ];
  const shortcuts = [
    [`PC course · ${operations.incidents.length} événement(s) ouvert(s)`, 'raceControl', 'shield'],
    ['Préparer le roadbook', 'roadbook', 'file'],
    ['Voir la frise des horaires', 'timeline', 'clock'],
    ['Mon événement', 'club', 'settings'],
    ['Inscriptions Njuko', 'flows', 'external'],
    ['Convocations', 'briefing', 'mail'],
    ...(canBackup ? [['Consulter les sauvegardes', 'backup', 'download']] : []),
    ...(canAudit ? [['Voir les derniers changements', 'audit', 'lock']] : []),
  ];
  return <div className="kp-grid2 kp-dashboard-section">
    <Card>
      <h2>Suivi de l’organisation</h2>
      {operations.replacements.length > 0 && <Button className="kp-sm kp-yellow" icon="alert" onClick={() => onNavigate?.('raceControl')}>
        {operations.replacements.length} créneau(x) à renforcer après absence
      </Button>}
      <DataTable label="Priorités de l’organisation" headings={['Action', 'À traiter']}>
        {priorities.map(([count, title, target]) => <tr key={title}>
          <td><Button className="kp-sm kp-ghost" onClick={() => onNavigate?.(target)}>{title}</Button></td>
          <td className="kp-num">{count}</td>
        </tr>)}
      </DataTable>
      {hasApplications && applications.error && <p role="alert">Le nombre de candidatures n’a pas pu être chargé. <Button className="kp-sm" onClick={applications.load}>Réessayer</Button></p>}
      <p className="kp-small kp-muted">La couverture tient compte des bénévoles actifs et de chaque créneau du poste.</p>
      {edition.site && <p className="kp-small kp-muted">{edition.site}</p>}
    </Card>
    <Card>
      <h2>Actions rapides</h2>
      <div className="kp-row kp-wrap kp-shortcuts">
        {shortcuts.map(([title, target, icon]) => <Button className="kp-sm" key={target} icon={icon} onClick={() => onNavigate?.(target)}>{title}</Button>)}
        {onCreate && <Button className="kp-sm" icon="plus" onClick={() => onCreate('posts')}>Créer un poste</Button>}
      </div>
    </Card>
  </div>;
}

export function Dashboard({ repo, state, editionId, applications: sharedApplications, onNavigate, onCreate, onSave, onMap, onFilterPosts, onEditPost, onMapPoint, loadTrace, visibleCourses, notice }) {
  const [addingVolunteer, setAddingVolunteer] = useState(false);
  const edition = state.editions.find(item => item.id === editionId);
  const canEdit = repo.user?.role !== 'viewer';
  const hasApplications = repo.capabilities.includes('applications');
  const localApplications = useResource(repo, hasApplications && !sharedApplications ? `applications?editionId=${encodeURIComponent(editionId)}` : null);
  const applications = sharedApplications || localApplications;
  const pending = applications.value?.applications?.filter(item => item.status === 'pending').length || 0;
  const overview = useMemo(() => planningOverview(state, editionId), [state, editionId]);
  const posts = useMemo(() => overview.posts.map(post => {
    const result = coverage(state, post);
    const status = postStatus(post, result);
    return { post, result, status, tone: postTones[status] };
  }), [overview, state]);
  const counts = Object.fromEntries(Object.keys(POST_STATUS).map(id => [id, 0]));
  for (const { status } of posts) counts[status]++;
  const toStaff = counts.empty + counts.needs_people;
  const courses = useMemo(() => (state.courses || []).filter(course => course.editionId === editionId), [state, editionId]);
  const mapCourses = useMemo(() => courses.filter(course => visibleCourses ? visibleCourses(course) : course.visible !== false), [courses, visibleCourses]);
  const aidStations = useMemo(() => state.aidStations.filter(item => item.editionId === editionId), [state, editionId]);
  const operations = operationalOverview(state, editionId);
  const { required, assigned } = staffingTotals(state,editionId);
  const percent = required ? Math.round(100 * assigned / required) : 0;
  const volunteers = state.volunteers.filter(volunteer => !volunteer.organizationMember && editionIds(state, volunteer).includes(editionId));
  const active = volunteers.filter(volunteer => participates(volunteer, editionId));
  const assignedVolunteers = new Set(operations.assignments.map(assignment => assignment.volunteerId));
  const available = active.filter(volunteer => !awaitingReview(volunteer, editionId) && !assignedVolunteers.has(volunteer.id)).length;
  const date = formattedDate(edition.date);
  return <>
    {notice?.message && <div className="kp-dashboard-notice" role={notice.error ? 'alert' : 'status'}>
      <span>{notice.message}</span><Button className="kp-icon kp-sm kp-ghost" icon="x" aria-label="Fermer la notification" onClick={notice.dismiss}/>
    </div>}
    <PageHeader date={date || 'Date à renseigner'} title="Bonjour, l'équipe !"
      description={`Voici où en est la préparation de ${eventName(state.settings)} ${edition.name}.`}>
      {canEdit && <Button className="kp-primary" icon="plus" onClick={() => setAddingVolunteer(true)}>Ajouter un bénévole</Button>}
    </PageHeader>

    <div className="kp-v4-band">
      {steps.map(([title, description, id], index) => <button key={id} type="button" className="kp-v4-step"
        onClick={() => onNavigate?.(id)}>
        <span className="kp-stepno">0{index + 1} / <Icon name="arrow" small/></span>
        <strong>{title}</strong><small>{description}</small>
      </button>)}
    </div>

    <div className="kp-grid4">
      <MetricCard title="Bénévoles" value={active.length} description={`${available} disponibles à affecter`} icon="users" color="pink"/>
      <MetricCard title="Postes terrain" value={posts.length} description={`${counts.complete} ${counts.complete === 1 ? 'poste complet' : 'postes complets'}`} icon="pin"/>
      <MetricCard title="Postes à traiter" value={toStaff + counts.review} description={`${toStaff} à pourvoir · ${counts.review} à vérifier`} icon="alert" color="yellow" tinted/>
      <MetricCard title="Affectations" value={`${assigned}/${required}`} description={`${percent}% des besoins couverts`} icon="checksquare" color="cream"/>
    </div>

    <div className="kp-grid2 kp-dashboard-section kp-field-grid">
      <CoverageCard {...{ posts, counts, courses, required, assigned, percent, onNavigate, onFilterPosts }} onEditPost={canEdit ? onEditPost : undefined}/>
      <Card className="kp-mint-shadow kp-terrain">
        <div className="kp-row kp-between">
          <div><h2>Le terrain en un coup d'œil</h2><p className="kp-small kp-muted kp-caption">Aperçu des postes et parcours</p></div>
          <IconTile icon="map"/>
        </div>
        <MapContainer edition={edition} courses={mapCourses} posts={posts} aidStations={aidStations}
          loadTrace={loadTrace} onPoint={onMapPoint}/>
        <Button className="kp-full" icon="map" onClick={onMap}>Ouvrir la carte terrain</Button>
      </Card>
    </div>

    <div className="kp-grid2 kp-dashboard-section">
      <RecentVolunteers volunteers={volunteers} assignments={operations.assignments} editionId={editionId} onNavigate={onNavigate}/>
      <TerrainPreparation operations={state.operations?.[editionId]} aidStations={aidStations} onNavigate={onNavigate}/>
    </div>
    <Operations {...{ edition, overview, toStaff, counts, operations, applications, pending, hasApplications, onNavigate }} onCreate={canEdit ? onCreate : undefined}
      canBackup={repo.capabilities.includes('backups')} canAudit={repo.capabilities.includes('audit')}/>
    {state.migrationNotes?.length > 0 && <details className="kp-card kp-dashboard-section">
      <summary>{state.migrationNotes.length} éléments importés à vérifier</summary>
      {state.migrationNotes.map((note, i) => <p key={i}>{note}</p>)}
    </details>}
    {addingVolunteer && <VolunteerForm initial={{}} state={state} editionId={editionId}
      getSnapshot={repo.store.getSnapshot} onSave={onSave} onClose={() => setAddingVolunteer(false)} modalClassName="kp-form-drawer"/>}
  </>;
}
