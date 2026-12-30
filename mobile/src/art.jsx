import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

// Common symbols use the Kelpost interface kit. Expand the touch target in controls.
const icons = {
  map: <G><Path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15"/></G>,
  pin: <G><Path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><Circle cx="12" cy="10" r="2.5"/></G>,
  clock: <G><Circle cx="12" cy="12" r="9"/><Path d="M12 7v5l3 2"/></G>,
  flag: <G><Path d="M4 22V3m0 1c5-4 10 4 16 0v11c-6 4-11-4-16 0"/></G>,
  home: <G><Path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z"/></G>,
  calendar: <G><Rect x="3" y="5" width="18" height="16" rx="2"/><Path d="M16 3v4M8 3v4M3 10h18m-12 5h2m2 0h2"/></G>,
  back: <G><Path d="M20 12H4m6-6-6 6 6 6"/></G>,
  alert: <G><Path d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3Z"/><Path d="M12 9v4m0 4h.01"/></G>,
  route: <G><Circle cx="6" cy="18" r="3"/><Circle cx="18" cy="6" r="3"/><Path d="M9 18h6a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8"/></G>,
  file: <G><Path d="M13 2H5v20h14V8zm0 0v6h6M8 13h8m-8 4h8"/></G>,
  check: <G><Path d="m5 12 4 4L19 6"/></G>,
  checksquare: <G><Rect x="4" y="4" width="16" height="16" rx="2"/><Path d="m8 12 3 3 5-6"/></G>,
  box: <G><Path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10m-5-16 9 4"/></G>,
  download: <G><Path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></G>,
  settings: <G><Path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><Path d="m9 3-.8 2.4-2.2 1L3.5 6 2 9l2 1.8v2.4L2 15l1.5 3 2.5-.4 2.2 1L9 21h6l.8-2.4 2.2-1 2.5.4 1.5-3-2-1.8v-2.4L22 9l-1.5-3-2.5.4-2.2-1L15 3Z"/></G>,
  users: <G><Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><Circle cx="9" cy="7" r="4"/></G>,
  water: <G><Path d="M12 2c-2 4-7 8-7 13a7 7 0 0 0 14 0c0-5-5-9-7-13Z"/></G>,
  message: <Path d="M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2Zm3 5h8m-8 4h5"/>,
  gps: <G><Circle cx="12" cy="12" r="8"/><Circle cx="12" cy="12" r="2.6"/><Path d="M12 1v3m0 16v3M1 12h3m16 0h3"/></G>,
  qr: <Path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zm11 0h3v3h4m-7 1v3h3m4-1v1m0-7h-.1M6.5 6.5h.1m11 0h.1m-11 11h.1"/>,
  close: <Path d="M6 6l12 12M6 18 18 6"/>,
  refresh: <Path d="M20 6v5h-5m5 0A8 8 0 0 0 5 8m-1 10v-5h5m-5 0a8 8 0 0 0 15 3"/>,
  phone: <Path d="M6 3H4Q2 3 3 8q2 10 13 13 5 1 5-2v-3l-5-2-2 2a14 14 0 0 1-6-6l2-2-2-5Z"/>,
  camera: <G><Path d="M9 4h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2h3Z"/><Circle cx="12" cy="13" r="4"/></G>,
  edit: <Path d="M15 5l4 4M3 21l5-1L21 7 17 3 4 16z"/>,
  exit: <Path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/>,
  bell: <Path d="M18 10a6 6 0 0 0-12 0c0 3-1 5-3 7h18c-2-2-3-4-3-7ZM10 20q2 3 4 0M12 2v2"/>,
  print: <Path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zm11-2h.1"/>,
  more: <Path d="M9 6l6 6-6 6"/>,
  navigation: <Path d="M3 11 21 3l-8 18-2-8Z"/>,
  lock: <Path d="M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2"/>,
  cloud: <Path d="M7 17H6a4 4 0 0 1-1-8 7 7 0 0 1 14 1 4 4 0 0 1 0 8h-2m-5-6v10m-3-3 3 3 3-3"/>,
};

export function Icon({ name, size = 22, color = '#151515', stroke = 2 }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
    strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" accessible={false}>{icons[name]}</Svg>;
}

function Fir({ x, y, s = 1, fill = '#297B61' }) {
  return <G transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}>
    <Path d="M0 -3v-14" strokeWidth="3" />
    <Path d="M-12 -10l6 -11h-4l6-11h-3l7-16 8 16h-4l7 11H7l6 11Z" fill={fill}/>
    <Path d="M0 -11v-14l-3 -3m3 10 4-5" fill="none" strokeWidth="1.5"/>
  </G>;
}

// Landscape made from the flag, trail and field colours of the original pin.
export function Trail({ height = 129 }) {
  return <Svg width="100%" height={height} viewBox="0 0 360 142" preserveAspectRatio="xMidYMax slice" accessible={false}>
    <Rect width="360" height="142" fill="#BAE2FA"/>
    <G stroke="#151515" strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round">
      <Circle cx="278" cy="53" r="29" fill="#FCFE47"/>
      <Path d="M272 14l-1-6m22 9 2-5m14 17 6-4m-3 17 6-1m-70-15-5-5m15-3-2-5" fill="none"/>
      <Path d="M28 52q-1-7 8-7 4-15 18-7 11-2 12 8 8-1 9 6Zm133-24q0-6 7-6 5-14 17-3 9-3 11 4 8-1 8 5Z" fill="#FFFDF5" strokeWidth="1.7"/>
      <Path d="M127 41q5 0 8 4 3-6 9-7m4-9q4 0 6 3 2-4 6-4m57 13q4 0 6 3 2-4 6-4" fill="none" strokeWidth="1.7"/>
      <Path d="M-4 91 40 65 61 74 105 33 137 62 160 53 198 79 238 48 261 68 280 60 313 78 365 57V145H-4Z" fill="#A2B0E8"/>
      <Path d="M77 59 105 33 131 57 112 51 108 57 96 50ZM216 65l22-17 19 17-13-5-5 5-8-5Z" fill="#FFFCF1" strokeWidth="1.8"/>
      <Path d="M-4 74Q41 64 105 84T212 81Q281 56 366 81V148H-4Z" fill="#91E0C3"/>
      <Path d="M-4 100Q60 76 129 93T235 90Q289 72 364 98V148H-4Z" fill="#57B790"/>
      <Path d="M-6 123Q41 99 118 107T213 102Q285 83 365 113V149H-6Z" fill="#D7F38D"/>
      <Path d="M110 145Q119 131 186 120Q205 116 171 112Q130 109 155 102Q176 96 195 94L201 96Q175 101 182 103Q184 104 212 106Q260 111 226 123L175 145Z" fill="#FFF2CD"/>
      <Path d="M197 96V49" fill="none" strokeWidth="3.3"/>
      <Path d="M197 50q11-6 20 0t20 0l-2 22q-9 5-18 0t-20 1z" fill="#FA65A5"/>
      <Circle cx="197" cy="48" r="4" fill="#FFF7E8"/>
      <Path d="M210 59l3 4 8-6" fill="none" strokeWidth="2.5"/>
      <Fir x={39} y={109} s={1.28}/><Fir x={15} y={112} s={0.9} fill="#91E0C3"/>
      <Fir x={62} y={104} s={0.66}/><Fir x={91} y={106} s={0.82} fill="#57B790"/>
      <Fir x={299} y={99} s={0.78}/><Fir x={321} y={108} s={1.4} fill="#57B790"/>
      <Fir x={346} y={116} s={1.05}/><Fir x={273} y={103} s={0.58} fill="#91E0C3"/>
      <Path d="M-5 131q8-16 19-9 8-17 22-4 12-4 14 11 15-1 15 17H-5ZM305 147q-1-15 15-16 0-12 14-9 8-13 18-3 9-7 14 3v23Z" fill="#398E6F"/>
      <Path d="M74 122l-3-5m7 4 2-6m29 15 2-4m-6 4-2-3m173-5-3-6m8 5 3-6m-24 18 3-4m-8 3-2-5M110 98l3-4m-7 3-2-3m135 1 1-4m5 3 2-3" fill="none" strokeWidth="1.6"/>
    </G>
  </Svg>;
}
