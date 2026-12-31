import React, { useEffect, useRef } from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { regionFor } from './geo.js';

export default function FieldMap({ pins, lines, selected, select, position, camera, stale, positionTitle }) {
  const map = useRef(null);
  const focus = camera?.mode === 'me' ? position : camera?.mode === 'post' ? pins.find(p => p.key === selected)?.point : null;
  const region = regionFor(pins, lines, position, focus);
  // Reframe on an explicit request, a new course or the first fix only.
  // Updating the marker must not discard a manual pinch or pan.
  const signature = lines.map(l => l.name + l.coordinates.length).join('|');
  const latest = useRef(region);
  latest.current = region;
  useEffect(() => {
    map.current?.animateToRegion(latest.current, 300);
  }, [camera, signature, !!position]);

  return <MapView ref={map} style={{ width:'100%', height:340 }} initialRegion={region}
    showsUserLocation={false} showsMyLocationButton={false} rotateEnabled={false}>
    {lines.map((l,i) => <Polyline key={'line'+i} coordinates={l.coordinates} strokeWidth={4} strokeColor={l.color}/>)}
    {pins.map((i,index) => <Marker key={i.key} coordinate={i.point} title={(index + 1)+'. '+i.title}
      onPress={() => select(i.key)} pinColor={selected === i.key ? '#DA2467' : '#187357'}/>)}
    {position && <Marker key="current" coordinate={position} title={positionTitle}
      pinColor={stale ? '#AD5119' : '#2265C9'} zIndex={20}/>}
  </MapView>;
}
