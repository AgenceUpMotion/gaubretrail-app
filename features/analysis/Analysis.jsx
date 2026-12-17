import React, { useMemo, useRef, useState } from 'react';
import { scoped } from '../../domain.js';
import { Button, Card, Icon, MetricCard, PageHeader, StatusBadge } from '../organization/overview/Primitives';
import MapContainer from '../organization/overview/MapContainer';
import { acceptSuggestions, isIntersection, matchesPlace, mergeSuggestions, previewBatch, reconcile, reviewRows, sortSuggestionsByCourse, validateDraft } from './model.mjs';
import { Suggestion } from './Suggestion';
import { BatchConfirmation, Filters, PointList, pointTone } from './Review';

const empty = [];
const ready = course => Boolean(course.geojson || course.source);
const toggle = (list,id) => list.includes(id) ? list.filter(v=>v!==id) : [...list,id];
const scroll = ref => globalThis.requestAnimationFrame?.(()=>ref.current?.scrollIntoView?.({block:'start'}));
const initialScope = rows => rows.some(isIntersection) ? 'crossings' : 'all';
const courseFilter = (ids,courses) => !ids || ids.length===courses.length ? '' : ids.length===1 ? ids[0] : '@analysis';

export function Analysis({ repo, state, editionId, loadTrace, onSave, onNavigate, onEdition, MapView = MapContainer }) {
  const edition=state.editions.find(e=>e.id===editionId);
  const courses=useMemo(()=>scoped(state,'courses',editionId),[state,editionId]);
  const all=state.routeSuggestions || empty;
  const rows=useMemo(()=>reviewRows(all,editionId),[all,editionId]);
  const report=state.routeReports?.find(r=>r.editionId===editionId);
  const hasResults=Boolean(report || rows.length);
  const [ids,setIds]=useState(()=>courses.filter(c=>ready(c) && (!report || report.courseIds.includes(c.id))).map(c=>c.id));
  const [roadSource,setRoadSource]=useState(report?.roadSource || (report?.useOsm===false?'offline':'auto'));
  const useOsm=roadSource==='auto';
  const [configure,setConfigure]=useState(false);
  const [filters,setFilters]=useState(()=>({status:'pending',course:courseFilter(report?.courseIds,courses)}));
  const [scope,setScope]=useState(()=>initialScope(rows));
  const [selected,setSelected]=useState([]);
  const [draft,setDraft]=useState(null);
  const [returnId,setReturnId]=useState(null);
  // A save clones the entire state. Keep MapLibre's inputs stable while reviewing
  // a sequence, even if a course loses its last visible marker.
  const [reviewMap,setReviewMap]=useState(null);
  const [moving,setMoving]=useState(false);
  const [batch,setBatch]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const top=useRef(null), notice=useRef(null), map=useRef(null);
  const original=rows.find(s=>s.id===draft?.id);
  const dirty=Boolean(draft && original!==draft);
  const locked=busy || dirty || moving;
  const ordered=useMemo(()=>{
    const matching=rows.filter(s=>!filters.course || (filters.course==='@analysis'
      ? s.courseIds.every(id=>report?.courseIds.includes(id)) : s.courseIds.includes(filters.course)));
    const courseIds=filters.course==='@analysis' ? report?.courseIds || [] :
      filters.course ? [filters.course] : courses.map(c=>c.id);
    return sortSuggestionsByCourse(matching,courseIds);
  },[rows,filters.course,report,courses]);
  const scopedRows=useMemo(()=>ordered.filter(s=>scope==='all' || isIntersection(s)===(scope==='crossings')),[ordered,scope]);
  const numbers=useMemo(()=>new Map(scopedRows.map((s,i)=>[s.id,i+1])),[scopedRows]);
  const filtered=useMemo(()=>ordered.filter(s=>
    (!filters.status || s.status===filters.status) &&
    (!filters.place || matchesPlace(s,filters.place)) &&
    (!filters.category || s.evidence.some(e=>e.category===filters.category)) &&
    (!filters.priority || s.priority===filters.priority)),[ordered,filters]);
  const visible=useMemo(()=>filtered.filter(s=>numbers.has(s.id)),[filtered,numbers]);
  const pending=visible.filter(s=>s.status==='pending');
  const selection=selected.map(id=>pending.find(s=>s.id===id)).filter(Boolean);
  const index=visible.findIndex(s=>s.id===draft?.id);
  const moved=draft?.relocated;
  const movedId=moved && draft?.id;
  const markers=useMemo(()=>visible.map(s=>({
    post:{...s,...(s.id===movedId?moved:{}),number:numbers.get(s.id),name:s.type,suggestion:true},tone:pointTone(s),
  })),[visible,numbers,movedId,moved]);
  const mapCourses=useMemo(()=>courses.filter(c=>visible.some(s=>s.courseIds.includes(c.id))),[courses,visible]);
  const created=rows.filter(s=>s.postId && state.posts.some(p=>p.id===s.postId)).length;

  function open(item) {
    if (busy || (item && draft?.id===item.id) || (dirty && !window.confirm('Abandonner les modifications non enregistrées ?'))) return;
    if (item) {
      setReturnId(item.id);
      setReviewMap(current=>current || {edition,courses:mapCourses});
    } else setReviewMap(null);
    setDraft(item);
    setMoving(false);
    setError('');
    if (item) setMessage('');
  }
  function filter(next,group=scope) {
    setFilters(next);
    setScope(group);
    setSelected([]);
    open(null);
  }
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (failure) {
      setError(failure.message);
      if (!draft && !batch) scroll(notice);
    }
    finally { setBusy(false); }
  }
  async function request(courseIds,position) {
    const revision=repo.revision;
    const result=await repo.request('route-analysis','POST',{revision,editionId,courseIds,position,useOsm,roadSource});
    if (revision!==repo.revision || repo.state!==state) throw Error('Les données ont changé. Relancez l’opération.');
    return result;
  }
  async function save(next,text,focusId) {
    await onSave(next);
    setSelected([]);
    setMoving(false);
    setBatch(null);
    setMessage(text);
    const focus=repo.state.routeSuggestions.find(s=>s.editionId===editionId && s.id===focusId) || null;
    if (focus) setReturnId(focus.id);
    else setReviewMap(null);
    setDraft(focus);
  }
  function analyze() {
    run(async()=>{
      const {suggestions,warnings,sources}=await request(ids);
      const routeSuggestions=reconcile(all,suggestions,editionId,ids,sources);
      const routeReports=[...(state.routeReports || []).filter(r=>r.editionId!==editionId),
        {editionId,courseIds:ids,warnings,sources,useOsm,roadSource,date:new Date().toISOString()}];
      const count=suggestions.filter(isIntersection).length;
      await save({...state,routeSuggestions,routeReports},'Analyse terminée · '+count+' intersection'+(count===1?' détectée':'s détectées')+
        (sources.length?' avec la voirie.':' sur les traces seules.'));
      setFilters({status:'pending',course:courseFilter(ids,courses)});
      setScope(initialScope(suggestions));
      setConfigure(false);
      scroll(top);
    });
  }
  async function reposition(location) {
    const timing=await request(draft.courseIds,{lat:location.lat,lng:location.lng});
    setDraft({...draft,...timing,lat:location.lat,lng:location.lng,origin:draft.origin || {lat:original.lat,lng:original.lng},checks:[],relocated:{lat:location.lat,lng:location.lng}});
    setMoving(false);
  }
  function review(status) {
    run(async()=>{
      const location=draft.relocated || original;
      if (draft.lat!==location.lat || draft.lng!==location.lng) {
        await reposition(draft);
        return;
      }
      validateDraft(draft);
      const routeSuggestions=all.map(s=>s.id===draft.id ? {...draft,edited:true,status:status==='accepted'?'pending':status} : s);
      const next={...state,routeSuggestions};
      if (status==='pending') return save(next,'Modifications enregistrées.',draft.id);

      // Both decisions advance in filtered course order only after a successful save.
      const cursor=pending.findIndex(s=>s.id===draft.id);
      const following=cursor>=0 && pending.length>1 ? pending[(cursor+1)%pending.length] : null;
      if (status==='accepted') {
        await save(acceptSuggestions(next,editionId,[draft.id]),'Poste créé. Il reste privé.',following?.id);
      } else {
        await save(next,following ? 'Point '+numbers.get(draft.id)+' refusé.' : 'Suggestion refusée.',following?.id);
      }
    });
  }
  function merge() {
    run(async()=>{
      const courseIds=[...new Set(selection.flatMap(s=>s.courseIds))];
      const first=selection[0];
      const timing=await request(courseIds,{lat:first.lat,lng:first.lng});
      await save({...state,routeSuggestions:mergeSuggestions(all,selection,timing)},'Suggestions fusionnées. Vérifiez les créneaux et l’effectif.',first.id);
    });
  }
  function preview(items) {
    setError('');
    setBatch(previewBatch(state,editionId,items.map(s=>s.id)));
  }
  function accept() {
    const ids=batch.eligible.map(s=>s.id);
    run(()=>save(acceptSuggestions(state,editionId,ids),ids.length+(ids.length===1?' poste privé créé.':' postes privés créés.')+
      (batch.skipped.length?' À revoir séparément · '+batch.skipped.length+'.':'')));
  }
  const button=<Button icon="search" className={hasResults && !configure?'':'kp-primary'} disabled={locked || !ids.length} onClick={analyze}>
    {busy?'Traitement en cours…':hasResults?'Relancer l’analyse':'Lancer l’analyse'}</Button>;
  const detail=draft && !moving;
  return <section ref={top} className={'kp-planning kp-analysis kp-anchor'+(hasResults?' kp-has-results':'')}>
    <PageHeader title={hasResults?'Analyse des parcours':'Analyse intelligente des parcours'}
      description={hasResults?edition.name+' · '+created+(created===1?' poste créé':' postes créés')+
        (report?.sources.length?' · Voirie · '+report.sources.join(' + '):''):'Du tracé importé à des suggestions de postes justifiées.'}>
      {hasResults ? <Button icon="route" disabled={locked} aria-expanded={configure} onClick={()=>setConfigure(!configure)}>Parcours ({ids.length})</Button>
        : <Button icon="route" onClick={()=>onNavigate('courses')}>Mes parcours</Button>}
      {button}
    </PageHeader>
    {!hasResults && <>
      <div className="kp-plan-hero kp-mint"><span className="kp-eyebrow">Kelpost Analyse</span>
        <h2>Où faut-il des bénévoles ?</h2>
        <p>Kelpost propose des signaleurs aux intersections de routes, de chemins ou de parcours. Les autres besoins sont regroupés à part.</p>
      </div>
      <div className="kp-plan-metrics">
        <MetricCard title="Intersections" value={0} description="À examiner" icon="pin" color="yellow"/>
        <MetricCard title="Prioritaires" value={0} description="À reconnaître sur place" icon="alert" color="pink"/>
        <MetricCard title="Postes créés" value={created} description="Validés manuellement" icon="checksquare"/>
      </div>
    </>}
    {(!hasResults || configure) && <Card className="kp-plan-section">
      <header className="kp-row kp-between kp-wrap"><div><h2>{hasResults?'Parcours à analyser':'Prêt à analyser ?'}</h2><p>Choisissez les traces de l’édition à comparer.</p></div>
        {hasResults && <Button className="kp-sm" onClick={()=>onNavigate('courses')}>Mes parcours</Button>}
        <select aria-label="Édition à analyser" disabled={locked} value={editionId} onChange={e=>onEdition(e.target.value)}>
          {state.editions.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></header>
      <div className="kp-grid2">{courses.map(c=><label className="kp-course-choice" key={c.id}>
        <span className="kp-row kp-between"><b>{c.name}</b><input type="checkbox" disabled={!ready(c)||locked} checked={ids.includes(c.id)} onChange={()=>setIds(toggle(ids,c.id))}/></span>
        {c.distance} km · {c.traceFile || (ready(c)?'Trace GeoJSON':'Trace à importer')}
        <StatusBadge tone={ready(c)?'full':'warn'}>{ready(c)?'Disponible':'Indisponible'}</StatusBadge>
      </label>)}</div>
      {!courses.some(ready) && <p>Importez une trace GPX ou KML dans « Mes parcours » pour commencer.</p>}
      <div className="kp-plan-note kp-road-source">
        <label>Voirie
          <select aria-label="Voirie" value={roadSource} disabled={locked} onChange={e=>setRoadSource(e.target.value)}>
            <option value="auto">Automatique · OpenStreetMap puis IGN</option>
            <option value="ign">IGN BD TOPO</option>
            <option value="offline">Sans requête externe</option>
          </select>
        </label>
        <span>{roadSource==='offline'?'Seuls les tracés et un éventuel extrait IGN local seront analysés.':
          'Seule la zone arrondie est envoyée au fournisseur. Les traces restent sur le serveur. La voirie IGN en ligne couvre la France métropolitaine.'}</span>
      </div>
      {button}
    </Card>}
    <div ref={notice} className="kp-anchor">
      {!detail && !batch && error && <p role="alert">{error}</p>}
      {!detail && message && <p role="status" className="kp-review-feedback"><Icon name="check" small/>{message}</p>}
      {report && !report.sources.length && <div role="alert" className="kp-road-warning">
        <Icon name="alert" small/><span><b>Voirie non analysée.</b> Les routes et ronds-points visibles sur la carte n’ont pas été vérifiés.
          {' '}{report.useOsm?'Dans « Parcours », essayez « IGN BD TOPO » ou relancez l’analyse.':
            report.roadSource==='ign'?'Essayez le mode automatique dans « Parcours ».':'Activez la voirie dans « Parcours » puis relancez l’analyse.'}</span>
      </div>}
      {rows.some(s=>s.needsAnalysis && s.courseIds.every(id=>ids.includes(id))) && <p className="kp-plan-note">Les anciens croisements non vérifiés sont dans « Ancienne analyse ». Relancez l’analyse pour vérifier les intersections.</p>}
    </div>
    {hasResults && <>
      <Card className="kp-review">
        <Filters {...{filters,courses,filtered,scope}} subset={courseFilter(report?.courseIds,courses)==='@analysis'}
          disabled={locked} change={filter} setScope={group=>filter(filters,group)}>
          <div className="kp-row kp-wrap kp-bulk-actions">
            {selection.length>=2 && <Button className="kp-sm" disabled={locked} onClick={merge}>Fusionner au premier point</Button>}
            {selection.length>0 && <Button disabled={locked} onClick={()=>preview(selection)}>Valider la sélection ({selection.length})</Button>}
            <Button icon="checksquare" className="kp-primary" disabled={locked || !pending.length} onClick={()=>preview(pending)}>Tout valider ({pending.length})</Button>
          </div>
        </Filters>
        {visible.length>0 ? <>
          <div className="kp-review-layout kp-anchor" ref={map}>
            <div className={'kp-review-map'+(moving?' kp-moving':'')}>
              <MapView analysis edition={reviewMap?.edition ?? edition} courses={reviewMap?.courses ?? mapCourses} posts={markers} aidStations={empty} loadTrace={loadTrace}
                activeId={draft?.id} onPoint={item=>!moving && open(visible.find(s=>s.id===item.id))}
                onMapClick={moving ? location=>run(()=>reposition(location)) : undefined}/>
              {moving && <div className="kp-move-message">Cliquez sur le nouvel emplacement.
                <Button className="kp-sm" disabled={busy} onClick={()=>{setMoving(false);setError('');}}>Annuler</Button></div>}
            </div>
            <PointList {...{visible,pending,selected,setSelected,open,returnId,numbers}} posts={state.posts} busy={busy || moving} hidden={Boolean(detail)}/>
            {detail && <Suggestion {...{draft,setDraft,busy,index,dirty,message}} number={numbers.get(draft.id)} error={batch?'':error}
              count={visible.length} posts={state.posts} onClose={()=>open(null)} onStep={step=>open(visible[index+step])}
              onMove={()=>{setMoving(true);setError('');scroll(map);}} onSave={review}
              onReopen={()=>run(()=>save({...state,routeSuggestions:all.map(s=>s.id===draft.id?{...s,status:'pending'}:s)},'Suggestion à réexaminer.'))}/>}
          </div>
          <div className="kp-review-key"><span><Icon name="pin" small/>Cliquez sur un repère pour voir le détail.</span>
            <span>Priorité <b className="kp-point-high">Haute</b><b className="kp-point-normal">Normale</b><b className="kp-point-low">Basse</b></span>
          </div>
        </> : <div className="kp-review-empty">
          <h3>{scope==='crossings'?'Aucune intersection pour ces filtres':'Aucune suggestion pour ces filtres'}</h3>
          <Button className="kp-sm" onClick={()=>filter({status:''},'all')}>Voir toutes les décisions</Button>
        </div>}
      </Card>
      {report && <details className="kp-source-report">
        <summary>Analyse du {new Date(report.date).toLocaleString('fr-FR')} · {report.sources.join(' + ') || 'Traces seules'}
          {report.warnings.length>0 && ' · '+report.warnings.length+' avertissement'+(report.warnings.length>1?'s':'')}</summary>
        {report.sources.includes('OpenStreetMap') && <a href="https://www.openstreetmap.org/copyright">© les contributeurs OpenStreetMap</a>}
        {report.sources.includes('IGN BD TOPO') && <p>Source · IGN BD TOPO®</p>}
        {report.warnings.map(w=><p key={w}>{w}</p>)}
      </details>}
      {batch && <BatchConfirmation {...{batch,busy,error}} onClose={()=>{setBatch(null);setError('');}} onConfirm={accept}/>}
    </>}
    <div className="kp-plan-note"><Icon name="shield" small/><span><b>Validation terrain indispensable.</b> L’absence de suggestion ne signifie pas l’absence de danger. Les effectifs indicatifs ne garantissent ni la sécurité ni la conformité réglementaire.</span></div>
  </section>;
}
