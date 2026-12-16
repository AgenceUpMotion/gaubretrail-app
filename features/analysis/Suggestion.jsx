import React, { useEffect, useRef, useState } from 'react';
import { formatClock } from '../../domain.js';
import { shiftDate } from '../race/timeline.mjs';
import Modal from '../../components/ui/Modal';
import { Button, Icon, StatusBadge } from '../organization/overview/Primitives';
import { checks, duplicate, statuses } from './model.mjs';

function stamp(anchor,minutes) {
  const value=formatClock(minutes);
  if (!value) return 'À préciser';
  const date=anchor ? shiftDate(anchor,value.dayOffset) : value.dayOffset ? 'J+'+value.dayOffset : '';
  return [date,value.time].filter(Boolean).join(' ');
}

function period(slot) {
  return [slot.date,slot.start,'–',slot.endDate!==slot.date && slot.endDate,slot.end].filter(Boolean).join(' ');
}

function Panel({title,busy,onClose,children}) {
  const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width: 760px)').matches);
  const panel=useRef(null);
  useEffect(()=>{
    const media=window.matchMedia('(max-width: 760px)');
    const resize=()=>setMobile(media.matches);
    media.addEventListener('change',resize);
    return ()=>media.removeEventListener('change',resize);
  },[]);
  useEffect(()=>{
    if (!mobile) panel.current?.focus({preventScroll:true});
  },[mobile,title]);

  if (mobile) return <Modal {...{title,busy,onClose}} className="kp-point-sheet">{children}</Modal>;
  return <aside ref={panel} tabIndex={-1} aria-label={title} className="kp-point-panel"
    onKeyDown={event=>{if (event.key==='Escape' && !busy) onClose();}}>
    <header className="kp-row kp-between">
      <h2>{title}</h2>
      <Button icon="x" className="kp-sm kp-icon" aria-label="Fermer la fiche" onClick={onClose} disabled={busy}/>
    </header>
    {children}
  </aside>;
}

function Evidence({draft}) {
  const [main,...others]=draft.evidence;
  return <section className="kp-point-evidence">
    <p>{main.fact}</p>
    <p className="kp-muted"><b>À vérifier</b> · {main.check}</p>
    <details>
      <summary>Sources et observations ({draft.evidence.length})</summary>
      <small>{main.source} · Confiance {main.confidence.toLowerCase()}</small>
      {others.map((e,i)=><div key={i}>
        <b>{e.type}</b><p>{e.fact}</p><p>{e.check}</p>
        <small>{e.source} · Confiance {e.confidence.toLowerCase()}</small>
      </div>)}
    </details>
  </section>;
}

export function Suggestion({ draft, setDraft, posts, busy, onMove, onSave, onReopen, onClose, index, count, onStep, dirty, error, message }) {
  const change = data => setDraft({...draft,...data});
  const readOnly=draft.status!=='pending';
  const existing=duplicate(posts,draft);
  const selected=draft.checks || [];
  const editSlot=(i,update)=>change({slots:draft.slots.map((slot,j)=>j===i?{...slot,...update}:slot)});
  const branches=Math.max(...draft.evidence.map(e=>e.branches || 0));
  const title=(index>=0 ? (index+1)+' · ' : '')+draft.type;
  return <Panel {...{title,busy,onClose}}>
    <article className="kp-suggestion">
      <div className="kp-point-body" key={draft.id}>
        <div className="kp-row kp-between">
          <StatusBadge tone={draft.priority==='Haute'?'empty':draft.priority==='Normale'?'warn':'full'}>{draft.category} · {draft.priority}</StatusBadge>
          {index>=0 && count>1 && <div className="kp-row kp-step">
            <Button icon="back" className="kp-icon kp-sm" aria-label="Suggestion précédente" disabled={busy || index===0} onClick={()=>onStep(-1)}/>
            <small>{index+1} / {count}</small>
            <Button icon="chevron" className="kp-icon kp-sm" aria-label="Suggestion suivante" disabled={busy || index===count-1} onClick={()=>onStep(1)}/>
          </div>}
        </div>
        <small className="kp-muted">{statuses[draft.status]} · Confiance {draft.confidence.toLowerCase()}
          {branches>0 && !draft.evidence[0].junction && ' · '+branches+' branches'}</small>
        {existing && <p className="kp-plan-note"><b>{existing.id===draft.postId?'Poste créé':'Doublon possible à moins de 20 m'} · {existing.number} · {existing.name}</b></p>}
        {draft.relocated && <p className="kp-plan-note">Position modifiée. Les observations concernent le point initial. Revérifiez les créneaux et l’effectif.</p>}
        <Evidence draft={draft}/>
        <section className="kp-point-passages">
          <h3>Passages estimés</h3>
          {draft.passages.map((p,i)=><div key={i}><b>{p.name} · km {p.km.toLocaleString('fr-FR',{maximumFractionDigits:2})}</b>
            <p>{Number.isFinite(p.first) ? stamp(draft.anchor,p.first)+' – '+stamp(draft.anchor,p.last) : 'Horaires à préciser sur le parcours'}</p></div>)}
          {draft.overlaps.map((o,i)=><b key={i}>{o.count} flux simultanés · {stamp(draft.anchor,o.start)} – {stamp(draft.anchor,o.end)}</b>)}
        </section>
        <fieldset disabled={readOnly || busy} className="kp-plan-stack">
          <label className="kp-point-staff">Effectif indicatif<input type="number" min="1" step="1" value={draft.required} onChange={e=>change({required:e.target.value===''?'':Number(e.target.value)})}/></label>
          <details>
            <summary>Créneaux de présence
              <small>{draft.slots.map(period).join(' / ') || 'Horaires à définir'}</small>
            </summary>
            {draft.slots.map((slot,i)=><div key={i} className="kp-grid2">
              {[['date','Date de début'],['start','Début'],['endDate','Date de fin'],['end','Fin']].map(([key,title])=>
                <label key={key}>{title}<input type={key==='date'||key==='endDate'?'date':'time'} value={slot[key] || ''}
                  onChange={e=>editSlot(i,{[key]:e.target.value,...(key==='date' && (!slot.endDate || slot.endDate===slot.date)?{endDate:e.target.value}:{})})}/></label>)}
              {!readOnly && <Button className="kp-sm" onClick={()=>change({slots:draft.slots.filter((_,j)=>i!==j)})}>Retirer le créneau</Button>}
            </div>)}
            {!readOnly && <Button className="kp-sm" onClick={()=>change({slots:[...draft.slots,{date:draft.anchor,endDate:draft.anchor}]})}>Ajouter un créneau</Button>}
          </details>
          <details>
            <summary>Reconnaissance terrain · {selected.length}/{checks.length}</summary>
            <div className="kp-plan-stack">
              {checks.map(title=><label key={title} className="kp-check"><input type="checkbox" checked={selected.includes(title)}
                onChange={e=>change({checks:e.target.checked?[...selected,title]:selected.filter(item=>item!==title)})}/>{title}</label>)}
              <label>Consignes du poste<textarea rows={3} value={draft.instructions || ''} onChange={e=>change({instructions:e.target.value})}/></label>
              <label>Notes de reconnaissance<textarea rows={3} value={draft.notes || ''} onChange={e=>change({notes:e.target.value})}/></label>
            </div>
          </details>
          <details>
            <summary>Coordonnées GPS<small>{Number(draft.lat).toFixed(6)}, {Number(draft.lng).toFixed(6)}</small></summary>
            <div className="kp-grid2">{[['lat','Latitude'],['lng','Longitude']].map(([key,title])=>
              <label key={key}>{title}<input type="number" step="any" value={draft[key]} onChange={e=>change({[key]:e.target.value===''?'':Number(e.target.value)})}/></label>)}</div>
          </details>
          {!readOnly && <Button icon="pin" className="kp-sm" onClick={onMove}>Déplacer sur la carte</Button>}
        </fieldset>
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        {!error && (dirty || message) && <small role="status">{dirty?'Modifications à enregistrer':message}</small>}
        {!readOnly && <div className="kp-row">
          <Button className="kp-sm" disabled={busy} onClick={()=>onSave('rejected')}>Refuser</Button>
          <Button className="kp-sm" disabled={busy} onClick={()=>onSave('pending')}>Enregistrer</Button>
          <Button className="kp-primary kp-sm" disabled={busy || Boolean(existing)} onClick={()=>onSave('accepted')}><Icon name="check" small/>Valider et créer le poste</Button>
        </div>}
        {draft.status==='rejected' && <Button disabled={busy} onClick={onReopen}>Réexaminer</Button>}
        {readOnly && draft.status!=='rejected' && <Button className="kp-sm" onClick={onClose}>Retour à la liste</Button>}
      </footer>
    </article>
  </Panel>;
}
