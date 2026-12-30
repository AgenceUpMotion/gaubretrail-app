import React from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Plan, { bounds } from './Plan';

export default function FieldMap(props) {
  const { pins, lines, selected, select, position, demo } = props;
  if (demo) return <Plan {...props}/>;
  const b = bounds([...pins.map(i => i.point), ...lines.flatMap(line => line.coordinates), ...(position ? [position] : [])]);
  const region = { latitude: (b.north + b.south) / 2, longitude: (b.west + b.east) / 2,
    latitudeDelta: Math.max(0.006, (b.north - b.south) * 1.55), longitudeDelta: Math.max(0.006, (b.east - b.west) * 1.4) };
  return <MapView key={JSON.stringify(region)} style={{ width: '100%', height: 330 }} initialRegion={region} showsUserLocation={false}>
    {lines.map((l, i) => <Polyline key={'line' + i} coordinates={l.coordinates} strokeWidth={4} strokeColor={l.color}/>)}
    {pins.map((i, index) => <Marker key={i.key} coordinate={i.point} title={(index + 1) + '. ' + i.title}
      onPress={() => select(i.key)} pinColor={selected === i.key ? '#DA2467' : '#187357'}/>)}
    {position && <Marker coordinate={position} title="Ma position" pinColor="#2265C9"/>}
  </MapView>;
}
