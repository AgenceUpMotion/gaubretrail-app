import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coordinates } from '../../domain.js';
import { loadBaseStyle } from '../../map/base-style.mjs';
import { mountMapTheme } from '../../map/night-style.mjs';
import { colors, isShape, titleOf, terrainIcon, validPoint } from './terrain-model.mjs';
import { Button } from './overview/Primitives';

const collection = features => ({ type:'FeatureCollection', features });
const feature = (type,coordinates,properties) => ({type:'Feature',geometry:{type,coordinates},properties});
const color = ['get','color'];
const layers = [
  ['plots','fill',{'fill-color':['get','color'],'fill-opacity':0.25}],
  ['plots','line',{'line-color':['get','color'],'line-width':2,'line-dasharray':[4,2]}],
  ['routes','line',{'line-color':'#ffffff','line-width':6}],
  ['routes','line',{'line-color':color,'line-width':3.5}],
  ['areas','fill',{'fill-color':color,'fill-opacity':['case',['get','active'],0.48,0.24]}],
  ['areas','line',{'line-color':'#151515','line-width':2,'line-dasharray':[3,2]}],
  ['sections','line',{'line-color':'#151515','line-width':['case',['get','active'],11,7]}],
  ['sections','line',{'line-color':color,'line-width':['case',['get','active'],8,5]}],
  ['handles','circle',{'circle-radius':6,'circle-color':'#151515','circle-stroke-width':2,'circle-stroke-color':'white'}],
  ['posts','circle',{'circle-radius':5,'circle-color':'#3661ba','circle-stroke-color':'white','circle-stroke-width':2}],
];
const sources = [...new Set(layers.map(([source])=>source))];
const selectable = layers.flatMap(([source],i)=>['areas','sections'].includes(source)?['field-'+i]:[]);

function dataFor(paths,rows,draft,active,posts,plots) {
  const data=Object.fromEntries(sources.map(key=>[key,[]]));
  for (const {course,lines} of paths) {
    for (const line of lines) data.routes.push(feature('LineString',line,{color:course.color || '#27886f'}));
  }
  for (const {geometry,agreementColor} of plots) {
    if (['Polygon','MultiPolygon'].includes(geometry?.type)) data.plots.push({type:'Feature',geometry,properties:{color:agreementColor||'#FA65A5'}});
  }
  for (const post of posts) if (coordinates(post)) data.posts.push(feature('Point',[post.lng,post.lat],{}));
  for (const row of draft ? [...rows,draft] : rows) {
    const {kind,key,points,status}=row;
    const props={key,active:key===active || row===draft,color:row===draft?'#151515':colors[status]};
    if (kind==='brush' && points.length>=3) data.areas.push(feature('Polygon',[[...points,points[0]]],props));
    else if (isShape(kind) && points.length>=2) data.sections.push(feature('LineString',points,props));
    if (row===draft && isShape(kind)) {
      const handles=kind==='marking' && row.snapped && points.length>1 ? [points[0],points.at(-1)] : points;
      for (const point of handles) data.handles.push(feature('Point',point,{}));
    }
  }
  return data;
}

function frame(view,points,animate=true) {
  if (!points.length) return;
  const bounds=new view.Bounds();
  for (const p of points) if (validPoint(p)) bounds.extend(p);
  if (!bounds.isEmpty()) view.map.fitBounds(bounds,{padding:50,maxZoom:16,duration:animate?300:0});
}

function Pin({view,row,active,select,disabled}) {
  const [node]=useState(()=>document.createElement('div'));
  const [lng,lat]=row.points[0];
  useEffect(()=>{
    const marker=new view.Marker({element:node,anchor:'bottom'}).setLngLat([lng,lat]).addTo(view.map);
    return ()=>marker.remove();
  },[node,view,lng,lat]);
  useEffect(()=>{
    node.style.pointerEvents=disabled?'none':'auto';
    node.style.zIndex=active?'4':'1';
  },[node,active,disabled]);
  const name=titleOf(row.item);
  return createPortal(
    <button type="button" className="tf-pin" aria-label={'Localiser '+name} title={name}
      style={{'--tone':colors[row.status] || '#D8C8F2'}} disabled={disabled} aria-pressed={active}
      onClick={event=>{event.stopPropagation();select(row.key);}}>
      <img src={terrainIcon(row.kind)} alt=""/>
    </button>,node);
}

export default function TerrainMap({edition,paths,rows,draft,active,focus,onSelect,onPlace,drawing,posts,plots,frameKey}) {
  const host=useRef(null), handlers=useRef({}), lastFrame=useRef(null);
  const [view,setView]=useState(null), [error,setError]=useState('');
  const data=useMemo(()=>dataFor(paths,rows,draft,active,posts,plots),[paths,rows,draft,active,posts,plots]);
  const bounds=useMemo(()=>[...paths.flatMap(p=>p.lines.flat()),...rows.flatMap(row=>row.points),...(draft?.points || [])],[paths,rows,draft]);
  useEffect(()=>{handlers.current={onPlace,onSelect,drawing};},[onPlace,onSelect,drawing]);

  useEffect(()=>{
    let map,observer,disposed=false;
    async function init() {
      if (typeof WebGL2RenderingContext==='undefined') throw Error('Carte indisponible sur cet appareil.');
      const [lib,style]=await Promise.all([import('maplibre-gl'),loadBaseStyle()]);
      if (disposed) return;
      lib.setWorkerUrl(new URL('/maplibre-gl-worker.mjs',location.origin).href);
      const located=coordinates(edition);
      map=new lib.Map({
        container:host.current,style,center:located?[edition.lng,edition.lat]:[2.4,46.6],zoom:located?13:5,
        cooperativeGestures:true,attributionControl:{compact:true},
        locale:{'NavigationControl.ZoomIn':'Zoom avant','NavigationControl.ZoomOut':'Zoom arrière',
          'CooperativeGesturesHandler.WindowsHelpText':'Ctrl + molette pour zoomer',
          'CooperativeGesturesHandler.MobileHelpText':'Utilisez deux doigts pour déplacer la carte'},
      });
      map.addControl(new lib.NavigationControl({showCompass:false}),'top-right');
      map.once('style.load',()=>{
        if (disposed) return;
        mountMapTheme(map,style.layers);
        for (const src of sources) map.addSource('field-'+src,{type:'geojson',data:collection([])});
        layers.forEach(([src,type,paint],index)=>map.addLayer({
          id:'field-'+index,type,source:'field-'+src,paint,
          ...(type==='line'?{layout:{'line-cap':'round','line-join':'round'}}:{}),
        }));
        setView({map,Marker:lib.Marker,Bounds:lib.LngLatBounds});
      });
      map.on('click',event=>{
        if (event.originalEvent?.target?.closest?.('.tf-pin,.maplibregl-ctrl')) return;
        const {onPlace,onSelect,drawing}=handlers.current;
        if (!drawing) {
          if (!map.getLayer(selectable[0])) return;
          const {x,y}=event.point;
          const hit=map.queryRenderedFeatures([[x-5,y-5],[x+5,y+5]],{layers:selectable})[0];
          if (hit) return onSelect(hit.properties.key);
        }
        const {lng,lat}=event.lngLat.wrap();
        const tolerance=Math.min(150,Math.max(8,156543*Math.cos(lat*Math.PI/180)*32/2**map.getZoom()));
        onPlace([lng,lat],tolerance);
      });
      if (typeof ResizeObserver!=='undefined') {
        observer=new ResizeObserver(()=>map.resize());
        observer.observe(host.current);
      }
    }
    init().catch(()=>{if (!disposed) setError('Carte indisponible. La liste reste accessible.');});
    return ()=>{disposed=true;observer?.disconnect();map?.remove();};
    // The parent is keyed by edition. Saving a task must not recreate the map.
  },[edition.id]);

  useEffect(()=>{
    if (!view) return;
    for (const src of sources) view.map.getSource('field-'+src)?.setData(collection(data[src]));
  },[view,data]);
  useEffect(()=>{
    if (!view || !bounds.length || lastFrame.current===frameKey) return;
    lastFrame.current=frameKey;
    frame(view,bounds,false);
  },[view,frameKey,bounds]);
  useEffect(()=>{if (view && focus) frame(view,focus.points);},[view,focus]);
  useEffect(()=>{
    if (!view) return;
    view.map.getCanvas().style.cursor=drawing?'crosshair':'';
    if (drawing) view.map.doubleClickZoom.disable();
    else view.map.doubleClickZoom.enable();
  },[view,drawing]);

  return <div className="tf-map">
    <div className="tf-host" ref={host} role="region" aria-label="Carte des interventions"/>
    {view && <>
      {rows.filter(row=>!isShape(row.kind) && row.points.length).map(row=>
        <Pin key={row.key} view={view} row={row} active={active===row.key} select={onSelect} disabled={!!draft}/>)}
      {draft && !isShape(draft.kind) && draft.points.length>0 &&
        <Pin view={view} row={draft} active disabled/>}
      <Button icon="map" className="kp-sm tf-center" onClick={()=>frame(view,bounds)}>Recentrer</Button>
    </>}
    {!view && <div role="status" className="tf-loading">{error || 'Chargement de la carte…'}</div>}
  </div>;
}
