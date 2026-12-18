import React, { useEffect, useRef } from 'react';
import Modal from '../../components/ui/Modal';
import { Button, Icon } from '../organization/overview/Primitives';
import { categories, duplicate, isIntersection, placeName, priorities, statuses } from './model.mjs';

export const pointTone = item => item.priority==='Haute'?'high':item.priority==='Normale'?'normal':'low';
const choices = list => list.map(value=>[value,value]);

export function Filters({filters,change,courses,filtered,subset,scope,setScope,disabled,children}) {
  const crossings=filtered.filter(isIntersection).length;
  const courseOptions=courses.map(c=>[c.id,c.name]);
  if (subset) courseOptions.unshift(['@analysis','Parcours de la dernière analyse']);
  return <div className="kp-review-controls">
    <div className="kp-row kp-between kp-wrap">
      <div className="kp-review-switch" role="group" aria-label="Emplacements affichés">
        {[['crossings','Intersections',crossings],['other','Autres postes',filtered.length-crossings],['all','Tous',filtered.length]].map(([key,title,count])=>
          <button type="button" disabled={disabled} key={key} aria-pressed={scope===key} onClick={()=>setScope(key)}>
            {title}<b>{count}</b>
          </button>)}
      </div>
      {children}
    </div>
    <div className="kp-review-filters">
      <input type="search" aria-label="Rechercher une voie, un kilomètre ou un type de poste" placeholder="Rue, km, rond-point…" disabled={disabled}
        value={filters.place || ''} onChange={e=>change({...filters,place:e.target.value})}/>
      {[['status','Tous les statuts',Object.entries(statuses),'Statuts'],['course','Tous les parcours',courseOptions,'Parcours'],
        ['category','Toutes les catégories',choices(categories),'Catégories'],['priority','Toutes les priorités',choices(priorities),'Priorités']].map(([key,title,options,label])=>
        <select key={key} aria-label={title} disabled={disabled} value={filters[key] || ''} onChange={e=>change({...filters,[key]:e.target.value})}>
          <option value="">{label}</option>{options.map(([id,text])=><option key={id} value={id}>{text}</option>)}
        </select>)}
    </div>
  </div>;
}

export function PointList({visible,posts,busy,selected,setSelected,open,pending,hidden,returnId,numbers}) {
  const check=useRef(null);
  const last=useRef(null);
  useEffect(()=>{
    if (check.current) check.current.indeterminate=selected.length>0 && selected.length<pending.length;
  },[selected,pending]);
  useEffect(()=>{
    if (!hidden && last.current) last.current.scrollIntoView?.({block:'nearest',container:'nearest'});
  },[hidden]);
  return <section className="kp-point-list" aria-label="Liste des suggestions" hidden={hidden}>
    <header className="kp-row kp-between">
      {pending.length ? <label className="kp-check"><input ref={check} type="checkbox" disabled={busy}
        checked={selected.length===pending.length}
        onChange={e=>setSelected(e.target.checked?pending.map(s=>s.id):[])}/>Tout sélectionner</label> : <b>Suggestions</b>}
      <small>{selected.length ? selected.length+' / '+pending.length+' en sélection' : visible.length+' affichée'+(visible.length>1?'s':'')}</small>
    </header>
    <div className="kp-plan-list">
      {visible.map((s,i)=>{
        const number=numbers?.get(s.id) ?? i+1;
        const conflict=s.status==='pending' && duplicate(posts,s);
        const checked=selected.includes(s.id);
        return <div key={s.id} className={'kp-point-row'+(checked?' is-checked':'')}>
          {s.status==='pending' && <input type="checkbox" aria-label={'Sélectionner '+s.type+' '+number} checked={checked} disabled={busy}
            onChange={()=>setSelected(checked?selected.filter(id=>id!==s.id):[...selected,s.id])}/>}
          <button type="button" ref={s.id===returnId ? last : null} disabled={busy} onClick={()=>open(s)}>
            <span><b className={'kp-point-index kp-point-'+pointTone(s)}>{number} · {s.type}</b>
              {placeName(s) && <span className="kp-road-name">{placeName(s)}</span>}
              <small>{s.passages.map(p=>p.name+' · km '+p.km.toLocaleString('fr-FR',{maximumFractionDigits:2})).join(' / ')}</small>
              <small>{s.status==='pending'?'Priorité '+s.priority.toLowerCase():statuses[s.status]} · {s.required} bénévole{s.required>1?'s':''}</small>
              {conflict && <strong>Doublon possible · poste {conflict.number}</strong>}
            </span>
            <Icon name="chevron" small/>
          </button>
        </div>;
      })}
    </div>
  </section>;
}

export function BatchConfirmation({batch,onClose,onConfirm,busy,error}) {
  const {eligible,skipped}=batch;
  const count=eligible.length;
  const crossingCount=eligible.filter(isIntersection).length;
  const otherCount=count-crossingCount;
  const withoutHours=eligible.filter(s=>!s.slots.length).length;
  return <Modal title="Validation groupée" {...{onClose,busy}} className="kp-batch">
    <div className="kp-plan-stack">
      {count>0 && <>
        <h3>Créer {count} poste{count>1?'s':''} privé{count>1?'s':''} ?</h3>
        <p>{[crossingCount && (crossingCount===1?'1 intersection':crossingCount+' intersections'),
          otherCount && (otherCount===1?'1 autre poste':otherCount+' autres postes')].filter(Boolean).join(' · ')}</p>
        {withoutHours>0 && <p>Horaires à compléter pour {withoutHours} poste{withoutHours>1?'s':''}.</p>}
        <div className="kp-plan-note"><Icon name="shield" small/>Vérifiez les emplacements et les effectifs sur le terrain. Aucune affectation de bénévole ne sera créée.</div>
      </>}
      {skipped.length>0 && <details open={!count}>
        <summary>{skipped.length} suggestion{skipped.length>1?'s restent':' reste'} à examiner</summary>
        {skipped.map(({item,reason})=><p key={item.id}><b>{item.type}</b> · {reason}</p>)}
      </details>}
      {error && <p role="alert">{error}</p>}
    </div>
    <footer className="kp-row">
      <Button disabled={busy} onClick={onClose}>{count?'Annuler':'Fermer'}</Button>
      {count>0 && <Button icon="check" className="kp-primary" disabled={busy} onClick={onConfirm}>Confirmer la création ({count})</Button>}
    </footer>
  </Modal>;
}
