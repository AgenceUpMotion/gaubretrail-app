import React, { useState } from 'react';
import { agreementNames } from '../../lib/terrain-work.mjs';
import { compressPhoto } from '../../lib/terrain-photo.mjs';
import { Icon } from './overview/Primitives';
import { types, stages, states, statusOf, operations, measure, isShape, titleOf, snap, sectionOf, terrainIcon, colors, statusPatch, geometryPatch, sectorKm, fmt } from './terrain-model.mjs';

export function makeDraft(kind,row,course,paths) {
  const item=row?.item || {};
  const suggestedCourse=course || paths[0]?.course.id || '';
  // An existing marking sector keeps its saved association, even when empty.
  const courseId=kind==='marking'
    ? (row ? item.courseId || '' : paths.some(p=>p.course.id===suggestedCourse) ? suggestedCourse : '')
    : item.courseId || course || '';
  // An existing sector stays linked even if its trace has not loaded.
  const snapped=kind==='marking' && (row ? !!item.courseId : paths.some(p=>p.course.id===courseId));
  return {
    key:row?.key || 'draft',kind,item,courseId,snapped,anchors:[],
    points:row?.points || [],drawing:!row?.points.length,
    title:row ? titleOf(item) : kind==='sign' ? 'Attention – Course à pied' : '',
    note:row?.note || '',manager:item.manager || '',date:item.deadline || item.date || '',
    priority:item.priority || 'normal',start:item.start || '',end:item.end || '',
    volunteerId:item.terrainVolunteerId || '',unmarkDate:item.unmarkDate || '',
    equipment:(item.terrainEquipment || []).map(n=>({...n})),photos:{...(item.terrainPhotos||{})},
    courseIds:item.courseIds || (course?[course]:[]),
    stage:kind==='marking' && statusOf(kind,item)!=='progress' ? item.status || 'to_mark' : statusOf(kind,item),
  };
}

export function placePoint(draft,point,paths,tolerance) {
  if (draft.snapped) {
    const lines=paths.find(p=>p.course.id===draft.courseId)?.lines;
    if (!lines) throw Error('Sélectionnez un parcours avec un tracé disponible.');
    const anchor=snap(lines,point,tolerance);
    const first=draft.anchors[0];
    if (!first) return {...draft,points:[anchor.point],anchors:[anchor]};
    const section=sectionOf(lines,first,anchor);
    return {...draft,points:section.coordinates,anchors:[first,anchor],drawing:false};
  }
  if (!isShape(draft.kind)) return {...draft,points:[point],drawing:false};
  return {...draft,points:[...draft.points,point]};
}

export function drawHint(draft) {
  if (!draft.drawing) return 'Emplacement sélectionné';
  if (draft.kind==='brush') return 'Délimitez la zone sur la carte · 3 points minimum';
  if (draft.snapped) return draft.points.length ? 'Cliquez sur la fin du secteur, sur la trace' : 'Cliquez sur le début du secteur, sur la trace';
  if (draft.kind==='marking') return 'Dessinez le secteur sur la carte · 2 points minimum';
  return 'Cliquez sur la carte pour placer le repère';
}

export function TerrainEditor({draft,setDraft,onSave,onCancel,busy,courses,paths,error,onDraw,volunteers=[],equipmentTypes=[],warnings=[]}) {
  const [photoError,setPhotoError]=useState(''),[photoBusy,setPhotoBusy]=useState(false);
  async function photo(slot,file) {
    if(!file)return;
    setPhotoBusy(true);setPhotoError('');
    try {const data=await compressPhoto(file);setDraft(old=>old?({...old,photos:{...old.photos,[slot]:data}}):old);}
    catch(e){setPhotoError(e.message);}
    finally{setPhotoBusy(false);}
  }
  const addEquipment=id=>{if(id&&!draft.equipment.some(n=>n.typeId===id))setDraft({...draft,equipment:[...draft.equipment,{typeId:id,quantity:1}]});};
  const {kind,points,item}=draft;
  const shape=isShape(kind);
  const field=key=>({value:draft[key],onChange:e=>setDraft({...draft,[key]:e.target.value})});
  const restart=(changes={})=>{
    setDraft({...draft,...changes,points:[],anchors:[],drawing:true});
    onDraw();
  };
  const courseOptions=kind==='marking' ? paths.map(p=>p.course) : courses;
  const traceUnavailable=kind==='marking' && draft.snapped && !courseOptions.some(course=>course.id===draft.courseId);
  const linkedCourse=traceUnavailable ? courses.find(course=>course.id===draft.courseId) : null;
  const note=kind==='aid'?'Informations publiques':'Consigne';
  const tone=colors[statusOf(kind,statusPatch(kind,draft.stage))];
  let validGeometry=false;
  try { geometryPatch(kind,points); validGeometry=true; } catch {}
  const finish=()=>setDraft({...draft,drawing:false});
  const sector=kind==='marking'&&draft.snapped?sectorKm(points,paths.find(p=>p.course.id===draft.courseId)?.lines):null;
  return <form className="tf-form" onSubmit={onSave} aria-label="Fiche terrain">
    <div className="tf-heading">
      <div className="tf-editor-title"><img className="tf-type-icon" src={terrainIcon(kind)} alt=""/><h2>{item.id?'Modifier':'Ajouter'} · {types[kind][0]}</h2></div>
      <button type="button" onClick={onCancel} disabled={busy||photoBusy}>Annuler</button>
    </div>
    <fieldset disabled={busy||photoBusy}>
      <section className="tf-form-section">
      <h3><span>1</span> Emplacement</h3>
      {kind==='marking' && <label>Tracé à suivre
        <select value={draft.courseId||''} onChange={e=>restart({courseId:e.target.value,snapped:!!e.target.value})}>
          {draft.courseId&&!courseOptions.some(c=>c.id===draft.courseId)&&<option value={draft.courseId} disabled>{courses.find(c=>c.id===draft.courseId)?.name||'Parcours associé'} · tracé indisponible</option>}
          {courseOptions.map(course=><option key={course.id} value={course.id}>{course.name}</option>)}
          {traceUnavailable && <option value={draft.courseId} disabled>{linkedCourse?.name || 'Parcours lié'} (tracé indisponible)</option>}
          <option value="">Dessin libre</option>
        </select>
      </label>}
      {traceUnavailable && <p className="tf-help">Le secteur reste lié à ce parcours. Le tracé est nécessaire pour redessiner le secteur.</p>}
      <div className="tf-location">
        <div><Icon name="pin" small/><strong>{drawHint(draft)}</strong></div>
        {!!points.length && <div>
          <span>{shape ? measure(kind,points) : points[0].slice(0,2).reverse().map(v=>v.toFixed(5)).join(', ')}</span>
          {draft.drawing && shape && <button type="button" onClick={()=>setDraft({...draft,points:points.slice(0,-1),anchors:draft.anchors.slice(0,-1)})}>Retirer le dernier point</button>}
          {draft.drawing && shape && validGeometry && !draft.snapped && <button type="button" onClick={finish}>Terminer le dessin</button>}
          {!draft.drawing && <button type="button" disabled={traceUnavailable} onClick={()=>restart()}>{shape?'Redessiner':'Déplacer'}</button>}
        </div>}
      </div>
      {sector && <p className="tf-help">Km {fmt(sector[0])} → Km {fmt(sector[1])} sur le tracé</p>}
      {warnings.length>0 && <div className="tf-agreement-warning"><strong>Accord de passage à vérifier</strong>
        {warnings.map(p=><small key={p.id}>{p.ownerName} · {agreementNames[p.agreementStatus]||'À contacter'}</small>)}
        <small>Vérifiez les autorisations avant intervention. Le contrôle utilise uniquement les parcelles enregistrées.</small></div>}
      </section>
      <section className="tf-form-section">
      <h3><span>2</span> Intervention</h3>
      <label>{kind==='sign'?'Texte du panneau':'Nom'}
        <input required placeholder={types[kind][0]} {...field('title')}/>
      </label>
      {kind!=='marking' && !!courses.length && <div className="tf-linked">
        <strong>Parcours concernés</strong>
        {courses.map(course=><label key={course.id}><input type="checkbox" checked={draft.courseIds.includes(course.id)}
          onChange={e=>setDraft({...draft,courseIds:e.target.checked?[...draft.courseIds,course.id]:draft.courseIds.filter(id=>id!==course.id)})}/>
          {course.name}</label>)}
      </div>}
      <label>{note}<textarea rows="3" {...field('note')}/></label>
      </section>
      <section className="tf-form-section">
      <h3><span>3</span> Organisation</h3>
      <label>Équipe ou contact terrain<input {...field('manager')} placeholder="Nom ou équipe"/></label>
      <label>Mission dans l’application bénévole
        <select {...field('volunteerId')}>
          <option value="">Non attribué</option>
          {draft.volunteerId&&!volunteers.some(v=>v.id===draft.volunteerId)&&<option value={draft.volunteerId}>Ancien responsable</option>}
          {volunteers.map(v=><option key={v.id} value={v.id}>{[v.firstName,v.lastName].filter(Boolean).join(' ')}</option>)}
        </select>
      </label>
      <small>{draft.volunteerId?'La mission apparaîtra dans le lien privé du bénévole.':'Sans bénévole attribué, cette intervention reste uniquement dans l’organisation.'}</small>
      {kind==='aid' ? <div className="tf-fields">
        <label>Ouverture<input type="time" {...field('start')}/></label>
        <label>Fermeture<input type="time" {...field('end')}/></label>
      </div> : <label>{kind==='brush'?'Échéance':kind==='marking'?'Date de balisage':'Date prévue'}<input type="date" {...field('date')}/></label>}
      {kind==='marking'&&<label>Date de débalisage<input type="date" {...field('unmarkDate')}/></label>}
      <div className="tf-fields">
        <label>Statut<div className="tf-status" style={{'--tone':tone}}><i aria-hidden="true"/><select {...field('stage')} className="tf-status-field">
          {Object.entries(kind==='marking'?stages:states).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></div></label>
        {kind==='brush' && <label>Priorité<select {...field('priority')}>
          <option value="high">Haute</option><option value="normal">Normale</option><option value="low">Basse</option>
        </select></label>}
      </div>
      </section>
      <details className="tf-form-section tf-optional">
        <summary><Icon name="box" small/>Matériel {draft.equipment.length>0&&'('+draft.equipment.length+')'}<Icon name="down" small/></summary>
        <label>Ajouter depuis le catalogue<select value="" onChange={e=>addEquipment(e.target.value)}>
          <option value="">Choisir un matériel…</option>
          {equipmentTypes.filter(t=>!draft.equipment.some(n=>n.typeId===t.id)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        {draft.equipment.map((n,i)=><div className="tf-equipment-row" key={n.typeId}>
          <label>{equipmentTypes.find(t=>t.id===n.typeId)?.name||n.typeId}<input type="number" min="1" max="100000" required value={n.quantity}
            onChange={e=>setDraft({...draft,equipment:draft.equipment.map((x,j)=>j===i?{...x,quantity:e.target.value}:x)})}/></label>
          <button type="button" onClick={()=>setDraft({...draft,equipment:draft.equipment.filter((_,j)=>j!==i)})}>Retirer</button>
        </div>)}
        <small>Les quantités alimentent les besoins matériels de l’édition.</small>
      </details>
      <details className="tf-form-section tf-optional">
        <summary><Icon name="file" small/>Photos avant / après {Object.keys(draft.photos).length>0&&'('+Object.keys(draft.photos).length+')'}<Icon name="down" small/></summary>
        <div className="tf-photo-grid">{[['before','Avant'],['after','Après']].map(([slot,title])=><div key={slot}>
          {draft.photos[slot]&&<img src={draft.photos[slot]} alt={'Photo '+title.toLowerCase()}/>}
          <label>{title}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value='';photo(slot,file);}}/></label>
          {draft.photos[slot]&&<button type="button" onClick={()=>setDraft(old=>{const photos={...old.photos};delete photos[slot];return {...old,photos};})}>Retirer</button>}
        </div>)}</div>
        {photoBusy&&<small>Compression de la photo…</small>}
        {photoError&&<p role="alert">{photoError}</p>}
        <small>Deux photos compressées par intervention.</small>
      </details>
      {!operations[kind] && !item.id && <small>Ce repère restera privé à la création.</small>}
    </fieldset>
    <footer className="tf-editor-footer">
      {error && <p role="alert" className="org-error">{error}</p>}
      {!validGeometry && <p className="tf-help">Indiquez un emplacement valide pour enregistrer.</p>}
      <button className="primary-button tf-save" disabled={busy||photoBusy}>{busy?'Enregistrement…':'Enregistrer'}</button>
    </footer>
  </form>;
}
