import React from 'react'

// Filled, multicolor glyphs in the style of Apple Weather's symbols.
const SUN = '#FFD60A', DROP = '#3EAFFF', CLOUD = '#FFFFFF', FLAKE = '#FFFFFF'
const CLOUD_PATH = 'M9.5 26h14a6 6 0 0 0 1.2-11.88A8.5 8.5 0 0 0 8.4 15.6 5.25 5.25 0 0 0 9.5 26z'

const Sun = ({ x = 16, y = 16, r = 6 }) => <g fill={SUN} stroke={SUN} strokeWidth="2.2" strokeLinecap="round">
  <circle cx={x} cy={y} r={r} stroke="none"/>
  {[0, 45, 90, 135, 180, 225, 270, 315].map(a => {
    const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180)
    return <line key={a} x1={x + c * (r + 3)} y1={y + s * (r + 3)} x2={x + c * (r + 5.5)} y2={y + s * (r + 5.5)}/>
  })}
</g>
const Moon = ({ transform }) => <path transform={transform} fill="#F2F2F7" d="M19.5 4.5A11.5 11.5 0 1 0 27.5 22 9.5 9.5 0 0 1 19.5 4.5z"/>
const Cloud = ({ lift = 0 }) => <path fill={CLOUD} transform={`translate(0 ${-lift})`} d={CLOUD_PATH}/>
const Drops = () => <g stroke={DROP} strokeWidth="2.2" strokeLinecap="round">
  {[10, 16, 22].map(x => <line key={x} x1={x + 1} y1={24.5} x2={x - 0.8} y2={29.5}/>)}
</g>
// Light rain as Apple draws it: four short dashes at the rain's slant, alternately high and low.
const Drizzle = () => <g stroke={DROP} strokeWidth="2.2" strokeLinecap="round">
  {[8.5, 13.5, 18.5, 23.5].map((x, i) => { const y = i % 2 ? 25.9 : 23.7
    return <line key={x} x1={x + 0.6} y1={y} x2={x - 0.6} y2={y + 3.3}/> })}
</g>
const Flakes = () => <g fill={FLAKE}>{[[10, 27], [16, 29.5], [22, 27]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.7"/>)}</g>

const glyphs = {
  sun: <Sun/>,
  moon: <Moon/>,
  'sun-cloud': <><Sun x={12} y={11} r={4.5}/><g transform="translate(3 3) scale(.85)"><Cloud/></g></>,
  'moon-cloud': <><Moon transform="translate(1 -1) scale(.7)"/><g transform="translate(3 3) scale(.85)"><Cloud/></g></>,
  cloud: <Cloud/>,
  fog: <><Cloud lift={5}/><g stroke="#D1D1D6" strokeWidth="2.2" strokeLinecap="round"><line x1="7" y1="25" x2="25" y2="25"/><line x1="10" y1="29" x2="22" y2="29"/></g></>,
  drizzle: <><Cloud lift={5}/><Drizzle/></>,
  rain: <><Cloud lift={5}/><Drops/></>,
  sleet: <><Cloud lift={5}/><g stroke={DROP} strokeWidth="2.2" strokeLinecap="round"><line x1="11" y1="24.5" x2="9.2" y2="29.5"/><line x1="23" y1="24.5" x2="21.2" y2="29.5"/></g><circle cx="16" cy="28" r="1.7" fill={FLAKE}/></>,
  snow: <><Cloud lift={5}/><Flakes/></>,
  thunder: <><Cloud lift={5}/><path fill={SUN} d="M17 20.5l-4.2 6.2h3.6l-1.6 5 5.6-7.4h-3.6l2.2-3.8z"/></>,
}
// The sun half risen over the horizon, drawn outright rather than clipped: a clip needs a document-wide id, and with the
// dashboard and full view both on the page (and copies of each during a transition) that id would resolve to whichever
// copy comes first, hidden or not. An arrow under the horizon tells sunrise from sunset.
const HalfSun = ({ arrow }) => <>
  <g fill={SUN} stroke={SUN} strokeWidth="2.2" strokeLinecap="round">
    <path stroke="none" d="M10.5 21.5a5.5 5.5 0 0 1 11 0z"/>
    {[210, 240, 270, 300, 330].map(a => {
      const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180)
      return <line key={a} x1={16 + c * 8.5} y1={21.5 + s * 8.5} x2={16 + c * 11} y2={21.5 + s * 11}/>
    })}
  </g>
  <line x1="4" y1="24" x2="28" y2="24" stroke="#F2F2F7" strokeWidth="2" strokeLinecap="round"/>
  <path d={arrow} fill="none" stroke="#F2F2F7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
</>
glyphs.sunrise = <HalfSun arrow="M13.5 30l2.5-2.5 2.5 2.5"/>
glyphs.sunset = <HalfSun arrow="M13.5 27.5l2.5 2.5 2.5-2.5"/>

export default function WeatherIcon({ name, label, className = 'wx-icon', viewBox = '0 0 32 32' }) {
  return <svg className={className} viewBox={viewBox} role="img" aria-label={label || name}>{glyphs[name] || glyphs.cloud}</svg>
}
