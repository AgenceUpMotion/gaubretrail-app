import React from 'react';
import { Icon } from './overview/Primitives';
import { types, stages, states, statusOf, operations, measure, isShape, titleOf, snap, sectionOf, terrainIcon, colors, statusPatch, geometryPatch } from './terrain-model.mjs';

export function makeDraft(kind,row,course,paths) {
  const item=row?.item || {};
  const courseId=item.courseId || course || (kind==='marking' ? paths[0]?.course.id : '') || '';
  const snapped=kind==='marking' && !!paths.find(p=>p.course.id===courseId) && (!row || !!item.courseId);
  return {
    key:row?.key || 'draft',kind,item,courseId,snapped,anchors:[],
    points:row?.points || [],drawing:!row?.points.length,
    title:row ? titleOf(item) : kind==='sign' ? 'Attention – Course à pied' : '',
    note:row?.note || '',manager:item.manager || '',date:item.deadline || item.date || '',
    priority:item.priority || 'normal',start:item.start || '',end:item.end || '',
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

export function TerrainEditor({draft,setDraft,onSave,onCancel,busy,courses,paths,error,onDraw}) {
  const {kind,points,item}=draft;
  const shape=isShape(kind);
  const field=key=>({value:draft[key],onChange:e=>setDraft({...draft,[key]:e.target.value})});
  const restart=(changes={})=>{
    setDraft({...draft,...changes,points:[],anchors:[],drawing:true});
    onDraw();
  };
  const courseOptions=kind==='marking' ? paths.map(p=>p.course) : courses;
  const note=kind==='aid'?'Informations publiques':'Consigne';
  const tone=colors[statusOf(kind,statusPatch(kind,draft.stage))];
  let validGeometry=false;
  try { geometryPatch(kind,points); validGeometry=true; } catch {}
  const finish=()=>setDraft({...draft,drawing:false});
  return <form className="tf-form" onSubmit={onSave} aria-label="Fiche terrain">
    <div className="tf-heading">
      <div className="tf-editor-title"><img className="tf-type-icon" src={terrainIcon(kind)} alt=""/><h2>{item.id?'Modifier':'Ajouter'} · {types[kind][0]}</h2></div>
      <button type="button" onClick={onCancel} disabled={busy}>Annuler</button>
    </div>
    <fieldset disabled={busy}>
      <section className="tf-form-section">
      <h3>1. Emplacement</h3>
      {kind==='marking' && <label>Tracé à suivre
        <select value={draft.snapped?draft.courseId:''} onChange={e=>restart({courseId:e.target.value,snapped:!!e.target.value})}>
          {courseOptions.map(course=><option key={course.id} value={course.id}>{course.name}</option>)}
          <option value="">Dessin libre</option>
        </select>
      </label>}
      <div className="tf-location">
        <div><Icon name="pin" small/><strong>{drawHint(draft)}</strong></div>
        {!!points.length && <div>
          <span>{shape ? measure(kind,points) : points[0].slice(0,2).reverse().map(v=>v.toFixed(5)).join(', ')}</span>
          {draft.drawing && shape && <button type="button" onClick={()=>setDraft({...draft,points:points.slice(0,-1),anchors:draft.anchors.slice(0,-1)})}>Retirer le dernier point</button>}
          {draft.drawing && shape && validGeometry && !draft.snapped && <button type="button" onClick={finish}>Terminer le dessin</button>}
          {!draft.drawing && <button type="button" onClick={()=>restart()}>{shape?'Redessiner':'Déplacer'}</button>}
        </div>}
      </div>
      </section>
      <section className="tf-form-section">
      <h3>2. Intervention</h3>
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
      <h3>3. Organisation</h3>
      <label>Responsable<input {...field('manager')} placeholder="Nom ou équipe"/></label>
      {kind==='aid' ? <div className="tf-fields">
        <label>Ouverture<input type="time" {...field('start')}/></label>
        <label>Fermeture<input type="time" {...field('end')}/></label>
      </div> : <label>{kind==='brush'?'Échéance':'Date prévue'}<input type="date" {...field('date')}/></label>}
      <div className="tf-fields">
        <label>Statut<select {...field('stage')} className="tf-status-field" style={{'--tone':tone}}>
          {Object.entries(kind==='marking'?stages:states).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        {kind==='brush' && <label>Priorité<select {...field('priority')}>
          <option value="high">Haute</option><option value="normal">Normale</option><option value="low">Basse</option>
        </select></label>}
      </div>
      </section>
      {!operations[kind] && !item.id && <small>Ce repère restera privé à la création.</small>}
    </fieldset>
    {error && <p role="alert" className="org-error">{error}</p>}
    {!validGeometry && <p className="tf-help">Indiquez un emplacement valide pour enregistrer.</p>}
    <button className="primary-button tf-save" disabled={busy || !validGeometry}>{busy?'Enregistrement…':'Enregistrer'}</button>
  </form>;
}
