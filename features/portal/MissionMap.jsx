import React,{useEffect,useRef,useState} from 'react';
import {LngLatBounds,Map,NavigationControl,setWorkerUrl} from 'maplibre-gl';
import {loadBaseStyle} from '../../map/base-style.mjs';
import {mountMapTheme} from '../../map/night-style.mjs';
import {ensurePostIcon} from '../../map/operational-layers.js';

function displayData(record) {
  const routes=record.courses.flatMap(course=>course.geojson.features.map(feature=>({
    ...feature,properties:{color:/^#[0-9a-f]{6}$/i.test(course.color||'')?course.color:'#16875f'},
  })));
  const posts=record.posts.map(post=>({type:'Feature',properties:{number:post.number},geometry:{type:'Point',coordinates:[post.lng,post.lat]}}));
  return {
    routes:{type:'FeatureCollection',features:routes},
    posts:{type:'FeatureCollection',features:[...posts,...(record.terrain||[]).map(t=>({type:'Feature',properties:{number:''},geometry:{type:'Point',coordinates:t.points[0]}}))]},
  };
}

export function MapCanvas({record,position,pc=false}) {
  const container=useRef(null),mapRef=useRef(null);
  const [ready,setReady]=useState(false),[error,setError]=useState(false);

  useEffect(()=>{
    let active=true;
    loadBaseStyle().then(style=>{
      if(!active)return;
      setWorkerUrl(new URL('/maplibre-gl-worker.mjs',location.origin).href);
      const map=new Map({container:container.current,style,center:[0,0],zoom:2,cooperativeGestures:true,
        attributionControl:{compact:true},locale:{
          'NavigationControl.ZoomIn':'Zoom avant','NavigationControl.ZoomOut':'Zoom arrière',
          'AttributionControl.ToggleAttribution':'Crédits cartographiques',
        },
      });
      mapRef.current=map;
      map.addControl(new NavigationControl({showCompass:false}));
      map.once('style.load',()=>{
        mountMapTheme(map,style.layers);
        setReady(true);
      });
    }).catch(()=>{if(active)setError(true);});
    return ()=>{active=false;mapRef.current?.remove();mapRef.current=null;};
  },[]);

  useEffect(()=>{
    if(!ready)return;
    const map=mapRef.current;
    const {routes,posts}=displayData(record);
    const firstDisplay=!map.getSource('routes');
    if(firstDisplay){
      ensurePostIcon(map);
      map.addSource('routes',{type:'geojson',data:routes});
      map.addSource('posts',{type:'geojson',data:posts});
      map.addLayer({id:'route-outline',type:'line',source:'routes',paint:{'line-color':'#fff','line-width':7}});
      map.addLayer({id:'route-line',type:'line',source:'routes',paint:{'line-color':['get','color'],'line-width':4}});
      map.addLayer({id:'mission-post',type:'circle',source:'posts',paint:{'circle-radius':8,'circle-color':'#fcfe47','circle-stroke-width':2,'circle-stroke-color':'#151515'}});
      map.addLayer({id:'mission-post-icon',type:'symbol',source:'posts',layout:{'icon-image':'kelpost-benevole','icon-anchor':'bottom','icon-size':.9,'icon-allow-overlap':true}});
      if(pc)map.addLayer({id:'mission-post-name',type:'symbol',source:'posts',layout:{'text-field':['get','number'],'text-size':12,'text-offset':[0,1.3],'text-anchor':'top'},paint:{'text-color':'#151515','text-halo-color':'white','text-halo-width':2}});
    }else{
      map.getSource('routes').setData(routes);
      map.getSource('posts').setData(posts);
    }
    const bounds=new LngLatBounds();
    for(const feature of routes.features)for(const position of feature.geometry.coordinates)bounds.extend(position);
    for(const feature of posts.features)bounds.extend(feature.geometry.coordinates);
    function fit(){
      if(!bounds.isEmpty())map.fitBounds(bounds,{padding:{top:34,right:72,bottom:64,left:30},maxZoom:16,duration:0});
    }
    if(firstDisplay)fit();
    map.on('resize',fit);
    return ()=>map.off('resize',fit);
  },[ready,record,pc]);

  useEffect(()=>{
    if(!ready)return;
    const map=mapRef.current,source={type:'FeatureCollection',features:position?[{type:'Feature',properties:{},geometry:{type:'Point',coordinates:[position.lng,position.lat]}}]:[]};
    if(!map.getSource('my-location')){
      map.addSource('my-location',{type:'geojson',data:source});
      map.addLayer({id:'my-location',type:'circle',source:'my-location',paint:{'circle-radius':9,'circle-color':'#2364d2','circle-stroke-color':'white','circle-stroke-width':3}});
    }else map.getSource('my-location').setData(source);
    if(position)map.easeTo({center:[position.lng,position.lat],zoom:Math.max(map.getZoom(),14)});
  },[ready,position]);

  return <>
    {error&&<p role="alert">La carte interactive est indisponible sur cet appareil.</p>}
    <div ref={container} className="mission-map-canvas" aria-label={pc?'Positions GPS partagées avec le PC':'Tracés des parcours et emplacements de mes postes'} hidden={error}/>
  </>;
}

export default function MissionMap({repo,editionId,position}) {
  const [record,setRecord]=useState(null),[error,setError]=useState('');

  useEffect(()=>{
    let request,expiry;
    function clearMap(){
      request?.abort();
      clearTimeout(expiry);
      setRecord(null);
    }
    async function refresh(){
      if(document.hidden)return;
      request?.abort();
      const controller=new AbortController();
      request=controller;
      try {
        const result=await repo.personalMap(editionId,controller.signal);
        if(controller.signal.aborted)return;
        clearTimeout(expiry);
        const remaining=result.expires-Date.now();
        if(remaining<=0)throw Error('Ce lien privé a expiré.');
        setRecord(result);setError('');
        expiry=setTimeout(()=>{clearMap();setError('Ce lien privé a expiré.');},Math.min(remaining,2147483647));
      } catch(failure) {
        if(!controller.signal.aborted){clearMap();setError(failure.message);}
      }
    }
    function visibility(){if(document.hidden)clearMap();else void refresh();}
    const interval=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',clearMap);
    window.addEventListener('pageshow',refresh);
    void refresh();
    return ()=>{
      request?.abort();clearTimeout(expiry);clearInterval(interval);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',clearMap);
      window.removeEventListener('pageshow',refresh);
    };
  },[repo,editionId]);

  if(error)return <p role="alert">{error}</p>;
  if(!record)return <p role="status">Vérification de l’accès à la carte…</p>;
  return <><MapCanvas record={record} position={position}/>
    <ul className="mission-map-legend">{record.courses.map(course=><li key={course.id}>{course.name}</li>)}
      {record.posts.map(post=><li key={post.id}>Poste {post.number} · {post.name}</li>)}{(record.terrain||[]).map(t=><li key={t.kind+':'+t.id}>{t.name}</li>)}</ul>
  </>;
}
