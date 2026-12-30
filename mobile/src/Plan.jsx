import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect, Polyline, Text as SvgText } from 'react-native-svg';

// Schematic projection for the interactive demo and for devices without a map provider.
export function bounds(points) {
  return points.reduce((b, p) => ({
    west: Math.min(b.west, p.longitude), east: Math.max(b.east, p.longitude),
    north: Math.max(b.north, p.latitude), south: Math.min(b.south, p.latitude),
  }), { west: 180, east: -180, north: -90, south: 90 });
}

export default function Plan({ pins, lines, position, selected, select, demo }) {
  const b = bounds([...pins.map(i => i.point), ...lines.flatMap(line => line.coordinates), ...(position ? [position] : [])]);
  const cosine = Math.cos((b.north + b.south) * Math.PI / 360);
  const scale = Math.min(290 / Math.max(0.001, (b.east - b.west) * cosine), 200 / Math.max(0.001, b.north - b.south));
  const xy = p => [180 + (p.longitude - (b.west + b.east) / 2) * scale * cosine, 152 - (p.latitude - (b.north + b.south) / 2) * scale];
  return <View style={{ backgroundColor: '#EFF3DF' }}>
    <Svg viewBox="0 0 360 282" width="100%" height={280}>
      <Rect width="360" height="282" fill="#EFF3DF"/>
      {demo && <G>
        <Path d="M-3 15 85 -30 138 42 110 86 31 130 -3 124ZM252 248l30-66 37-13 46 3v120h-84Z" fill="#B7DFB6"/>
        {Array.from({ length: 9 }, (_, i) => <Path key={i} d="M-40 90Q60 45 97 55T189 44T280 35T410 5"
          transform={'translate(-8 ' + i * 22 + ')'} stroke="#94B48E" opacity={0.45} fill="none" strokeWidth={0.9}/>)}
        <Path d="M153 -10q47 67 5 113t11 91q55 38 3 98" fill="none" stroke="#9BCFE6" strokeWidth={10}/>
        <Path d="M-12 193 60 163 187 162 288 125 386 134M84 298 72 201 60 163 20 130 40 77 13 -20M288 125l-22-90 18-55"
          stroke="#FFFEF9" strokeWidth={9} fill="none"/>
      </G>}
      {lines.map(({ coordinates, color }, i) => {
        const points = coordinates.map(p => xy(p).join(',')).join(' ');
        return <G key={i}><Polyline points={points} fill="none" stroke="#fff" strokeWidth={8} strokeLinejoin="round"/>
          <Polyline points={points} fill="none" stroke={color} strokeWidth={4} strokeLinejoin="round"/></G>;
      })}
      {pins.map((item, index) => {
        const [x, y] = xy(item.point);
        return <G key={item.key} transform={'translate(' + x + ' ' + y + ')'} onPress={() => select(item.key)}>
          <Path d="M0 0Q-16 -14 -16 -25a16 16 0 1 1 32 0Q16 -14 0 0Z" fill={selected === item.key ? '#FCFE47' : '#FFF'}
            stroke="#151515" strokeWidth={2.2}/>
          <SvgText x={0} y={-21} textAnchor="middle" fontSize={13} fontWeight="bold" fill="#151515">{String(index + 1)}</SvgText>
        </G>;
      })}
      {position && <G><Circle cx={xy(position)[0]} cy={xy(position)[1]} r={16} fill="#2360EB" opacity={0.18}/>
        <Circle cx={xy(position)[0]} cy={xy(position)[1]} r={7} stroke="#fff" strokeWidth={2.5} fill="#2360EB"/></G>}
    </Svg>
  </View>;
}
