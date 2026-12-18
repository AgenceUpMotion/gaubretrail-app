import React, { useEffect, useMemo, useRef, useState } from 'react';
import { normalize, scoped, uid } from '../../domain.js';
import { participates } from '../../lib/participation.mjs';
import { terrainParcels, terrainWarnings, terrainNext, terrainStates, terrainMaterialTotals, agreementColors, agreementNames } from '../../lib/terrain-work.mjs';
import { printTerrain, downloadTerrain } from './terrain-document.mjs';
import { Icon, Button, IconTile } from './overview/Primitives';
import { PageFeedback, Search, Select, usePageAction } from './PagePrimitives';
import { EmptyList, RowButton, WorkActions, HeaderButton } from './WorkList';
import TerrainMap from './TerrainMap';
import { TerrainEditor, drawHint, makeDraft, placePoint } from './TerrainEditor';
import {
  colors, dateOf, fmt, geometryPatch, operations, pathsOf, stages, states,
  statusPatch, terrainRows, terrainIcon, titleOf, types, sectorKm,
} from './terrain-model.mjs';

const empty=[];
const keyOf=kind=>kind==='aid'?'aidStations':'mapElements';
const stageOf=row=>row.kind==='marking' && row.status!=='progress' ? row.item.status || 'to_mark' : row.status;
const dateLabel=item=>dateOf(item).split('-').reverse().join('/');
const scrollTo=ref=>ref.current?.scrollIntoView?.({behavior:'smooth',block:'nearest'});
const smallScreen=()=>window.matchMedia?.('(max-width: 900px)')?.matches;
const nextNumber=items=>{
  const numbers=new Set(items.map(item=>String(item.number)));
  let i=1;
  while (numbers.has(String(i))) i++;
  return String(i);
};

function usePaths(courses,loadTrace) {
  const [result,setResult]=useState({paths:[],loading:true,failed:[]});
  useEffect(()=>{
    let live=true;
    const available=courses.filter(c=>c.geojson || c.source);
    Promise.all(available.map(async course=>{
      try {
        const lines=pathsOf(course.geojson || await loadTrace(course));
        return {course,lines};
      } catch {return {course,lines:[]};}
    })).then(all=>{
      if (live) setResult({paths:all.filter(p=>p.lines.length),loading:false,
        failed:all.filter(p=>!p.lines.length).map(p=>p.course.name)});
    });
    return ()=>{live=false;};
  },[courses,loadTrace]);
  return result;
}

const typeHints = {
  sign: 'Installer ou contrôler un panneau',
  brush: 'Délimiter une zone à entretenir',
  marking: 'Tracer un secteur à baliser ou débaliser',
  aid: 'Positionner un ravitaillement',
  danger: 'Signaler un passage à sécuriser',
  barrier: 'Positionner une barrière',
};

function Intervention({row,active,select,edit,remove,change,busy,showOnMap,courseNames,warnings,sector}) {
  const {kind,item,status,team,note}=row;
  const title=titleOf(item);
  const measure=kind==='brush'?fmt(Math.round(item.area || 0))+' m²':kind==='marking'?fmt(item.lengthKm)+' km':'';
  const date=kind==='aid'?[item.start,item.end].filter(Boolean).join(' – '):dateLabel(item);
  return <article className="tf-row" data-active={active} style={{'--tone':colors[status]}}>
    <button type="button" className="tf-select" aria-pressed={active} onClick={select}>
      <img className="tf-type-icon" src={terrainIcon(kind)} alt=""/>
      <span className="tf-label">
        <small>{[types[kind][0],measure].filter(Boolean).join(' · ')}</small>
        <strong>{title}</strong>
        <span>{[team || 'Sans responsable',date].filter(Boolean).join(' · ')}</span>
        {!item.terrainVolunteerId&&<small>Pas de mission dans l’application bénévole</small>}
        {(courseNames||sector) && <small>{[courseNames,sector?'Km '+fmt(sector[0])+' → '+fmt(sector[1]):''].filter(Boolean).join(' · ')}</small>}
        {(warnings.length>0||!row.points.length||(kind==='brush'&&item.priority==='high'))&&<span className="tf-flags">
          {warnings.length>0&&<b className="tf-warning"><Icon name="alert" small/>Accord à vérifier ({warnings.length})</b>}
          {!row.points.length&&<b className="tf-warning">À positionner</b>}
          {kind==='brush'&&item.priority==='high'&&<b className="tf-warning">Priorité haute</b>}
        </span>}
        {(!!item.terrainEquipment?.length||!!Object.keys(item.terrainPhotos||{}).length)&&<small>{[item.terrainEquipment?.length?item.terrainEquipment.length+' réf. matériel':'',Object.keys(item.terrainPhotos||{}).length?'Photos':''].filter(Boolean).join(' · ')}</small>}
        {note && <span className="tf-note">{note}</span>}
      </span>
    </button>
    <div className="tf-row-tools">
      <div className="tf-status"><i aria-hidden="true"/><select aria-label={'État de '+title} value={stageOf(row)} disabled={busy}
        onChange={event=>change(event.target.value)}>
        {Object.entries(kind==='marking'?stages:states).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></div>
      {kind==='marking' && terrainNext(kind,item) && <button type="button" className="tf-next-stage" disabled={busy}
        onClick={()=>change(terrainNext(kind,item))}>{terrainStates[terrainNext(kind,item)]}</button>}
      {kind!=='marking' && <RowButton icon={status==='done'?'back':'check'} label={'Changer l’état de '+title}
        disabled={busy} onClick={()=>change(status==='done'?'todo':'done',true)}/>}
      <RowButton icon="pin" label={'Localiser '+title} onClick={showOnMap} disabled={busy || !row.points.length}/>
      <RowButton icon="edit" label={'Modifier '+title} onClick={()=>edit()} disabled={busy}/>
      {kind==='aid' && <RowButton icon="map" label={'Positionner '+title} onClick={()=>edit(true)} disabled={busy}/>}
      {kind!=='aid' && <RowButton icon="delete" label={'Supprimer '+title} disabled={busy} onClick={remove}/>}
    </div>
  </article>;
}

export default function TerrainPage({api,state,editionId,headingActions,MapView=TerrainMap}) {
  const [query,setQuery]=useState(''), [filter,setFilter]=useState(''), [type,setType]=useState('');
  const [course,setCourse]=useState(''), [sort,setSort]=useState('date');
  const [view,setView]=useState('map'),[advanced,setAdvanced]=useState(false);
  const [assignee,setAssignee]=useState('');
  const [picker,setPicker]=useState(null), [draft,setDraft]=useState(null);
  const [focus,setFocus]=useState(null), [layers,setLayers]=useState(()=>({posts:false,plots:state.parcels.some(p=>p.editionId===editionId&&p.geometry)}));
  const [hint,setHint]=useState(''), [feedback,setFeedback]=useState('');
  const mapRef=useRef(null), panel=useRef(null), list=useRef(null);
  const action=usePageAction();
  const edition=state.editions.find(e=>e.id===editionId);
  const courses=useMemo(()=>scoped(state,'courses',editionId),[state.courses,editionId]);
  const {paths,loading,failed}=usePaths(courses,api.loadTrace);
  const data=api.operations();
  const volunteers=useMemo(()=>state.volunteers.filter(v=>participates(v,editionId)).sort((a,b)=>(a.lastName||'').localeCompare(b.lastName||'','fr')),[state.volunteers,editionId]);
  const allPlots=useMemo(()=>terrainParcels(state,editionId),[state.parcels,state.owners,editionId]);
  const material=useMemo(()=>terrainMaterialTotals(state,editionId),[state,editionId]);
  const items=useMemo(()=>terrainRows(state,editionId,data),[data,state,editionId]);
  const warningsByKey=useMemo(()=>new Map(items.map(row=>[row.key,terrainWarnings(row.kind,row.points,allPlots)])),[items,allPlots]);
  const rows=useMemo(()=>items.filter(row=>{
    const {item,kind,team,note,status}=row;
    if (type && kind!==type) return false;
    if (assignee && item.terrainVolunteerId!==assignee) return false;
    if (course && !(item.courseId===course || item.courseIds?.includes(course))) return false;
    if (filter==='agreement' && !warningsByKey.get(row.key)?.length) return false;
    if (filter==='unpositioned' && row.points.length) return false;
    if (filter==='unassigned' && item.terrainVolunteerId) return false;
    if (filter && !['agreement','unpositioned','unassigned'].includes(filter) && (filter==='pending'?status==='done':status!==filter)) return false;
    return normalize([titleOf(item),types[kind][0],team,note,dateOf(item),stages[item.status]].join(' ')).includes(normalize(query.trim()));
  }).sort((a,b)=>{
    if (sort==='date') {
      const delta=(dateOf(a.item)||'9999').localeCompare(dateOf(b.item)||'9999');
      if (delta) return delta;
    }
    return titleOf(a.item).localeCompare(titleOf(b.item),'fr',{numeric:true})*(sort==='desc'?-1:1);
  }),[items,type,filter,course,query,sort,assignee,warningsByKey]);
  const done=items.filter(row=>row.status==='done').length;
  const progress=items.filter(row=>row.status==='progress').length;
  const unpositioned=items.filter(row=>!row.points.length).length;
  const distance=items.filter(row=>row.kind==='marking' && ['todo','progress'].includes(row.status))
    .reduce((n,row)=>n+Number(row.item.lengthKm || 0),0);
  const routeId=draft?.snapped?draft.courseId:course;
  const shownPaths=useMemo(()=>routeId?paths.filter(p=>p.course.id===routeId):paths,[paths,routeId]);
  const shownRows=useMemo(()=>draft?rows.filter(row=>row.key!==draft.key):rows,[rows,draft?.key]);
  const posts=useMemo(()=>layers.posts?scoped(state,'posts',editionId):empty,[state,editionId,layers.posts]);
  const plots=layers.plots?allPlots:empty;
  const kmToRemove=items.filter(row=>row.kind==='marking'&&row.status==='remove').reduce((n,row)=>n+Number(row.item.lengthKm||0),0);
  const editing=!!draft || !!picker;
  const selected=rows.find(row=>row.key===focus?.key);
  useEffect(()=>{
    if (!selected || editing) return;
    const target=list.current?.querySelector('[data-active="true"]');
    target?.scrollIntoView?.({block:'nearest',container:'nearest'});
  },[focus,editing,selected]);

  function select(key,fromList=false) {
    if (editing) return;
    const row=rows.find(r=>r.key===key);
    if (!row) return;
    setFocus({key,points:row.points});
    if (smallScreen() && view==='map') scrollTo(fromList?mapRef:panel);
  }
  function locate(row) {
    setView('map');
    setFocus({key:row.key,points:row.points});
    if (smallScreen()) requestAnimationFrame(()=>scrollTo(mapRef));
  }
  function showPicker() {
    setFeedback('');setHint('');setView('map');setPicker({});
    if (smallScreen()) requestAnimationFrame(()=>scrollTo(panel));
  }
  function reset() {
    setQuery('');setFilter('');setType('');setCourse('');setAssignee('');setSort('date');setFocus(null);
  }
  function close() {
    setDraft(null);setPicker(null);setHint('');
  }
  function start(kind,row=null) {
    setFeedback('');setHint('');setView('map');
    const next=makeDraft(kind,row,course,paths);
    if (row) setFocus({key:row.key,points:row.points});
    else setFocus(null);
    if (!row && picker?.point) {
      try {setDraft(placePoint(next,picker.point,paths,picker.tolerance));}
      catch (err) {setHint(err.message);setDraft(next);}
    } else setDraft(next);
    setPicker(null);
    if (smallScreen() && next.drawing && !picker?.point) requestAnimationFrame(()=>scrollTo(mapRef));
  }
  function place(point,tolerance) {
    if (action.busy) return;
    setFeedback('');setHint('');
    if (!draft) {
      setPicker({point,tolerance});
      if (smallScreen()) scrollTo(panel);
      return;
    }
    if (!draft.drawing) return;
    try {
      const next=placePoint(draft,point,paths,tolerance);
      setDraft(next);
      if (!next.drawing && smallScreen()) scrollTo(panel);
    } catch (err) {setHint(err.message);}
  }
  async function persist(kind,id,operation,changes) {
    if (operations[kind]) return api.operation(kind,id,operation,changes);
    const collection=keyOf(kind);
    return api.mutate(next=>{
      const records=next[collection];
      if (operation==='create') {
        const defaults=kind==='aid'?{number:nextNumber(scoped(next,collection,editionId)),active:true}:{kind:types[kind][0]};
        records.push({id,editionId,visible:false,...defaults,...changes});
        return;
      }
      const index=records.findIndex(item=>item.id===id && item.editionId===editionId);
      if (index<0) throw Error('Cette intervention n’est plus disponible.');
      if (operation==='delete') records.splice(index,1);
      else Object.assign(records[index],changes);
    });
  }
  async function save(event) {
    event.preventDefault();
    if (action.busy) return;
    setHint('');
    const {item,kind,points}=draft;
    const id=item.id || uid();
    const ok=await action.run(async()=>{
      if (!draft.title.trim()) throw Error('Indiquez un nom.');
      const changes={
        [kind==='sign'?'label':'name']:draft.title.trim(),manager:draft.manager.trim(),
        ...statusPatch(kind,draft.stage),...geometryPatch(kind,points),
        terrainVolunteerId:draft.volunteerId,terrainEquipment:draft.equipment.map(n=>({...n,quantity:Number(n.quantity)})),terrainPhotos:draft.photos,
      };
      if (kind==='marking') {changes.courseId=draft.courseId||'';changes.unmarkDate=draft.unmarkDate;}
      else changes.courseIds=draft.courseIds;
      if (kind==='aid') Object.assign(changes,{start:draft.start,end:draft.end,information:draft.note.trim()});
      else {
        changes[operations[kind]?'note':'notes']=draft.note.trim();
        changes[kind==='brush'?'deadline':'date']=draft.date;
        if (kind==='brush') changes.priority=draft.priority;
      }
      await persist(kind,id,item.id?'edit':'create',changes);
    });
    if (ok) {
      close();
      if (!item.id) reset();
      setFeedback(item.id?'Modifications enregistrées':'Intervention ajoutée');
      setFocus({key:kind+':'+id,points});
    }
  }
  function change(row,value,quick) {
    setFeedback('');
    action.run(()=>row.kind==='brush' && quick && value==='done' ? api.operation('brush',row.item.id,'done')
      :persist(row.kind,row.item.id,'edit',statusPatch(row.kind,value)));
  }
  function remove(row) {
    if (!window.confirm('Supprimer « '+titleOf(row.item)+' » ?')) return;
    setFeedback('');
    action.run(()=>persist(row.kind,row.item.id,'delete'));
  }
  return <section className="work-list kelpost-overview tf-page" data-react-feature="terrain">
    <WorkActions target={headingActions}>
      {!editing && <><HeaderButton icon="download" disabled={!rows.length} onClick={()=>downloadTerrain(state,editionId,rows)}>Fiches hors connexion</HeaderButton>
        <HeaderButton icon="file" disabled={!rows.length} onClick={()=>printTerrain(state,editionId,rows)}>Imprimer / PDF</HeaderButton></>}
      <HeaderButton primary icon="plus" disabled={editing || action.busy} onClick={showPicker}>Ajouter un élément</HeaderButton>
    </WorkActions>
    {!editing && <>
      <div className="tf-summary" role="group" aria-label="Suivi des interventions">
        {[
          ['',items.length,'Total','layers','cream'],
          ['pending',items.length-done,'À traiter','flag','pink'],
          ['progress',progress,'En cours','clock','yellow'],
          ['done',done,'Terminées','check','mint'],
        ].map(([id,count,label,icon,color])=><button type="button" className="tf-metric" key={id} aria-pressed={filter===id}
          onClick={()=>{setFilter(id);setFocus(null);}}>
          <span className="tf-metric-label">{label}</span><IconTile icon={icon} color={color}/><strong>{count}</strong>
        </button>)}
      </div>
      <section className="tf-controls" aria-label="Filtres du terrain">
        <div className="tf-toolbar">
          <div className="tf-view-switch" role="group" aria-label="Affichage">
            {[['map','Carte et liste','map'],['list','Liste','layers']].map(([id,label,icon])=>
              <button type="button" key={id} aria-pressed={view===id} onClick={()=>setView(id)}><Icon name={icon} small/>{label}</button>)}
          </div>
          <div className="tf-search"><Icon name="search" small/><Search placeholder="Rechercher une intervention…" value={query} onChange={setQuery}/></div>
          <Select aria-label="Type d’intervention" value={type} onChange={id=>{setType(id);setFocus(null);}}
            options={[[ '', 'Tous les types' ],...Object.entries(types).map(([id,labels])=>[id,labels[1]])]}/>
          <button type="button" className="tf-filter-toggle" aria-expanded={advanced} aria-controls="tf-extra-filters" onClick={()=>setAdvanced(v=>!v)}>
            <Icon name="layers" small/>Filtres{(course||assignee||filter||sort!=='date')?' actifs':''}<Icon name={advanced?'down':'chevron'} small/>
          </button>
        </div>
        <div id="tf-extra-filters" className="tf-extra-filters" hidden={!advanced}>
          <label>Parcours<Select aria-label="Filtrer par parcours" value={course} onChange={id=>{setCourse(id);setFocus(null);}}
            options={[[ '', 'Tous les parcours' ],...courses.map(c=>[c.id,c.name])]}/></label>
          <label>Responsable<Select aria-label="Filtrer par responsable" value={assignee} onChange={setAssignee}
            options={[[ '', 'Tous les responsables' ],...volunteers.map(v=>[v.id,[v.firstName,v.lastName].filter(Boolean).join(' ')])]}/></label>
          <label>État<Select aria-label="Filtrer les interventions" value={filter} onChange={id=>{setFilter(id);setFocus(null);}}
            options={[[ '', 'Tous les états' ],['pending','À traiter'],...Object.entries(states),['remove','À débaliser'],['unpositioned','À positionner'],['unassigned','Sans bénévole attribué'],['agreement','Accords à vérifier']]}/></label>
          <label>Tri<Select aria-label="Trier les interventions" value={sort} onChange={setSort}
            options={[['date','Échéance'],['asc','Nom A → Z'],['desc','Nom Z → A']]}/></label>
          <button type="button" onClick={reset}>Réinitialiser</button>
        </div>
        <div className="tf-overview-line">
          <span><strong>{fmt(distance)} km</strong> à baliser</span><span><strong>{fmt(kmToRemove)} km</strong> à débaliser</span><span><strong>{unpositioned}</strong> à positionner</span>
          {material.length>0&&<details className="tf-material-summary"><summary><Icon name="box" small/>Matériel prévu ({material.length})</summary>
            <div>{material.map(n=><span key={n.typeId}>{n.name} × {n.quantity}</span>)}</div></details>}
        </div>
      </section>
    </>}
    {feedback && <div className="tf-success" role="status">{feedback}</div>}
    {!draft && <PageFeedback action={action}/>}
    <div className="tf-layout" data-view={editing?'map':view}>
      <div className="tf-board" ref={mapRef} hidden={!editing && view==='list'}>
        <div className="tf-map-head">
          <h2>Carte du terrain</h2>
          <details className="tf-layers"><summary><Icon name="layers" small/>Calques<Icon name="down" small/></summary>
            <div>{[['posts','Postes bénévoles'],['plots','Parcelles']].map(([key,label])=>
              <label key={key}><input type="checkbox" checked={layers[key]} onChange={()=>setLayers({...layers,[key]:!layers[key]})}/>{label}</label>)}</div>
          </details>
        </div>
        <MapView edition={edition} paths={shownPaths} rows={shownRows} draft={draft}
          focus={focus} active={selected?.key} posts={posts} plots={plots} drawing={!!draft?.drawing}
          frameKey={routeId+':'+shownPaths.map(p=>p.course.id).join('/')} onSelect={select} onPlace={place}/>
        <div className="tf-map-foot">
          {hint ? <span role="alert">{hint}</span> : draft ? <strong>{drawHint(draft)}</strong> :
            picker?.point?'Position repérée · choisissez un type':picker?'Choisissez un type, ou cliquez sur la carte pour préparer son emplacement.':'Cliquez sur la carte pour ajouter un élément ou sélectionnez une intervention.'}
          {loading && <span>Chargement des tracés…</span>}
          {!!failed.length && <span role="alert">Tracé indisponible · {failed.join(', ')}</span>}
          <details className="tf-map-legend"><summary>Légende de la carte<Icon name="down" small/></summary>
            <div className="tf-legend"><b>Interventions</b>{Object.entries({...states,remove:'À débaliser'}).map(([id,label])=><span key={id}><i style={{background:colors[id]}}/>{label}</span>)}</div>
            {layers.plots&&<div className="tf-legend"><b>Accords de passage</b>{Object.entries(agreementNames).map(([id,label])=><span key={id}><i style={{background:agreementColors[id]}}/>{label}</span>)}</div>}
          {shownPaths.length>0 && <div className="tf-legend"><b>Parcours</b>{shownPaths.map(({course:c})=>
            <span key={c.id}><i style={{background:c.color || '#27886f'}}/>{c.name}</span>)}</div>}
          </details>
        </div>
      </div>
      <div className="tf-panel" data-editing={!!draft} ref={panel}>
        {picker ? <>
          <div className="tf-heading"><h2>Ajouter une intervention</h2><button onClick={close}>Annuler</button></div>
          <p className="tf-help">1. Choisissez le type. 2. Positionnez sur la carte. 3. Enregistrez.</p>
          <div className="tf-choices">{Object.entries(types).map(([kind,[name]])=>
            <button type="button" key={kind} aria-label={name} disabled={loading && kind==='marking'} onClick={()=>start(kind)}>
              <img src={terrainIcon(kind)} alt="" className="tf-type-icon"/>
              <span><strong>{name}</strong><small>{typeHints[kind]}</small></span><Icon name="chevron" small/>
            </button>)}</div>
        </> : draft ? <TerrainEditor {...{draft,setDraft,courses,paths,volunteers}} equipmentTypes={state.equipmentTypes}
          warnings={terrainWarnings(draft.kind,draft.points,allPlots)} busy={action.busy} error={action.error}
          onCancel={close} onSave={save} onDraw={()=>{setHint('');scrollTo(mapRef);}}/> : <>
          <div className="tf-heading"><h2>Interventions <span className="tf-result-count">{rows.length}</span></h2>
            <button type="button" className="tf-add-small" disabled={action.busy} onClick={showPicker}><Icon name="plus" small/>Ajouter</button>
          </div>
          <div ref={list} className="tf-list">
            {rows.map(row=><Intervention key={row.key} row={row} busy={action.busy} active={row.key===selected?.key}
              select={()=>view==='list'?(row.kind==='aid'?api.edit('aidStations',row.item):start(row.kind,row)):select(row.key,true)} change={(value,quick)=>change(row,value,quick)}
              courseNames={courses.filter(c=>row.item.courseId===c.id || row.item.courseIds?.includes(c.id)).map(c=>c.name).join(' · ')}
              warnings={warningsByKey.get(row.key)||empty}
              sector={row.kind==='marking'?sectorKm(row.points,paths.find(p=>p.course.id===row.item.courseId)?.lines):null}
              showOnMap={()=>locate(row)}
              edit={position=>row.kind==='aid' && position!==true ? api.edit('aidStations',row.item) : start(row.kind,row)}
              remove={()=>remove(row)}/>)}
            {!rows.length && <EmptyList filtered={!!items.length} reset={reset}>
              <strong>Aucune intervention</strong>
              <Button icon="plus" onClick={showPicker}>Ajouter une intervention</Button>
            </EmptyList>}
          </div>
        </>}
      </div>
    </div>
  </section>;
}
