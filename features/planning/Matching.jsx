import React, { useMemo, useRef, useState } from 'react';
import { coverage, label, scoped } from '../../domain.js';
import { Button, Card, DataTable, Icon, MetricCard, PageHeader } from '../organization/overview/Primitives';
import { planAssignments, postSlots } from './model.mjs';

const constraints = [
  ['clock', 'Créneaux et déplacements', 'Couverture du poste et marge fixe de 15 min entre missions.'],
  ['shield', 'Sécurité', 'Postes critiques d’abord, places restantes respectées.'],
  ['users', 'Binômes et préférences', 'Missions compatibles et binômes réunis sur le même créneau.'],
  ['lock', 'Affectations existantes', 'Les missions validées ne sont pas déplacées.'],
];

function simulate(state, editionId) {
  const edition = state.editions.find(e => e.id === editionId);
  const plan = planAssignments(state, editionId, { additional:true });
  const projected = { ...state, assignments: [...state.assignments, ...plan.planned.map(p => p.assignment)] };
  let required = 0, missing = 0, filled = 0;
  for (const post of scoped(state, 'posts', editionId)) {
    const slots = postSlots(post, edition);
    for (const slot of slots.length ? slots : [{}]) {
      const shift = { ...post, ...slot, endDate: slot.endDate, timeSlots: undefined };
      required += post.required;
      missing += Math.max(0, post.required - coverage(state, shift).assigned);
      filled += Math.min(post.required, coverage(projected, shift).assigned);
    }
  }
  return { ...plan, missing, rate: required ? Math.round(100 * filled / required) + '%' : '—' };
}

export function Matching({ state, editionId, applications, onNavigate, onSave }) {
  const plan = useMemo(() => simulate(state, editionId), [state, editionId]);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const panel = useRef(null);
  const pending = applications.value?.applications.filter(a => a.status === 'pending').length;
  const assignments = scoped(state, 'assignments', editionId);
  const volunteers = new Map(state.volunteers.map(v => [v.id, v]));
  const posts = new Map(state.posts.map(p => [p.id, p]));
  const show = () => {
    setPreview(true);
    setMessage('');
    globalThis.requestAnimationFrame?.(() => panel.current?.focus());
  };
  async function confirm() {
    setBusy(true);
    try {
      await onSave({ ...state, assignments: [...state.assignments, ...plan.planned.map(item => item.assignment)] });
      setPreview(false);
      setMessage('Affectations enregistrées dans le planning.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  function planning(rows, editable) {
    return <DataTable label={editable ? 'Planning individuel' : 'Propositions'} headings={['Bénévole', 'Missions', 'Horaires', editable ? 'Action' : 'Binôme']}>
      {rows.map(({ assignment: a, paired }) => {
        const post = posts.get(a.postId);
        return <tr key={a.id}><td><b>{label(volunteers.get(a.volunteerId))}</b><small>{post?.postType}</small></td>
          <td>P{post?.number} · {post?.name}</td>
          <td>{a.date}<small>{a.start || 'À préciser'} – {a.endDate && a.endDate !== a.date && a.endDate} {a.end}</small></td>
          <td>{editable ? <Button className="kp-sm" onClick={() => onNavigate('assignments')}>Ajouter / modifier</Button> : paired ? 'Oui' : '—'}</td></tr>;
      })}
    </DataTable>;
  }
  return <section className="kp-planning">
    <div className="kp-eyebrow kp-muted">Équipe / Optimisation</div>
    <PageHeader title="Affectation intelligente" description="Des postes couverts, des bénévoles respectés. Validez les propositions avant de les publier.">
      <Button icon="pin" onClick={() => onNavigate('posts')}>Postes</Button>
      <Button icon="checksquare" className="kp-primary" onClick={show}>Proposer les affectations</Button>
    </PageHeader>
    <div className="kp-plan-hero">
      <span className="kp-eyebrow">Kelpost Matching</span>
      <h2>Et si on faisait les équipes ?</h2>
      <p>Priorité aux postes de sécurité, puis à la couverture globale. Les souhaits de mission et de binôme sont favorisés. Les affectations existantes restent verrouillées.</p>
    </div>
    <div className="kp-plan-metrics">
      <MetricCard title="Places à pourvoir" value={plan.missing} description="Avant proposition" icon="pin" color="yellow"/>
      <MetricCard title="Couverture prévue" value={plan.rate} description="Après simulation" icon="checksquare"/>
      <MetricCard title="Candidatures en attente" value={pending ?? '—'} description={applications.error || 'À valider'} icon="clock" color="pink"/>
    </div>
    {message && <p role="status" className="kp-plan-note">{message}</p>}
    {preview && <section tabIndex={-1} ref={panel} className="kp-card kp-plan-section" aria-label="Propositions">
      <h2>Propositions à valider ({plan.planned.length})</h2>
      {plan.planned.length ? planning(plan.planned, false) : <p>Aucune affectation possible. Vérifiez les créneaux des postes et les disponibilités des bénévoles.</p>}
      {plan.skipped.length > 0 && <details><summary>À traiter manuellement ({plan.skipped.length})</summary>
        {plan.skipped.map(item => <p key={item.volunteer.id}><b>{label(item.volunteer)}</b> · {item.reason}</p>)}</details>}
      <div className="kp-row kp-wrap"><Button disabled={busy} onClick={() => setPreview(false)}>Annuler</Button>
        <Button className="kp-primary" disabled={busy || !plan.planned.length} onClick={confirm}>Confirmer les affectations</Button></div>
    </section>}
    <div className="kp-grid2">
      <Card className="kp-plan-section"><header><h2>Contraintes respectées</h2></header>
        <div className="kp-plan-stack">{constraints.map(([icon, title, detail]) =>
          <div className="kp-plan-detail" key={icon}><Icon name={icon}/><div><b>{title}</b><p>{detail}</p></div></div>)}</div>
      </Card>
      <Card className="kp-plan-section"><header><h2>Tester le scénario</h2></header>
        <p>Examinez les candidatures avant de lancer le calcul. Pour réunir deux bénévoles sur un poste, vérifiez que leurs souhaits de mission et leurs disponibilités sont compatibles.</p>
        <Button icon="users" className="kp-plan-pink" onClick={() => onNavigate('applications')}>Examiner les candidatures</Button>
        <div className="kp-plan-note"><Icon name="info" small/><span>La simulation prévoit jusqu’à trois postes par personne et une marge fixe entre deux postes. Vérifiez les temps de déplacement réels et les relèves avant de confirmer les propositions.</span></div>
      </Card>
    </div>
    <Card className="kp-plan-section"><header><h2>Planning individuel</h2><p>Affectations déjà validées. Une personne peut avoir plusieurs missions compatibles.</p></header>
      {assignments.length ? planning(assignments.map(assignment => ({ assignment })), true) : <p>Aucune affectation pour cette édition.</p>}
      <Button onClick={() => onNavigate('assignments')}>Gérer les affectations</Button>
    </Card>
  </section>;
}
