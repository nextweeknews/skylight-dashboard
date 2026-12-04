import React, { useEffect, useState } from 'react'
import { stations } from './stops'
import { board, byDirection } from './arrivals'

// The last arrivals fetched, so a newly opened view (the full screen) starts with the rows already on the board.
let latest = null

export default function Transit({ now, full = false }) {
  const [data, setData] = useState(latest)
  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const res = await fetch('/data/arrivals.json', { cache: 'no-store' })
        if (res.ok) { const value = await res.json(); latest = value; if (active) setData(value) }
      } catch { /* Keep the last result; rows age out on their own. */ }
    }
    load(); const timer = setInterval(load, 5000)
    return () => { active = false; clearInterval(timer) }
  }, [])
  return <section className={'transit' + (full ? ' full' : '')} data-app="transit" aria-label="CTA arrivals">
    <header className="cta-head" data-morph="cta-head"><CtaLogo/><h1>Train &amp; Bus Tracker</h1></header>
    <div className="cta-stations">{stations.map(station => {
      const title = <h2 data-morph={'st:' + station.id}>{station.badge && <RouteCell route={station.badge}/>}{station.name}</h2>
      if (full) {
        const { groups, message } = byDirection(data, station, +now, FULL_SLOTS[station.feed])
        return <div className={'tracker ' + station.feed} key={station.id}>
          {title}
          {groups ? groups.map(g => <div className="ea-side" key={g.dir}>
            <h3>{g.label}</h3>
            <Rows id={station.id} rows={g.rows} message={station.empty} sided/>
          </div>) : <Rows id={station.id} message={message}/>}
        </div>
      }
      const { rows, message } = board(data, station, +now)
      return <div className={'tracker ' + station.feed} key={station.id} style={{ '--slots': station.slots }}>
        {title}
        <Rows id={station.id} rows={rows} message={message}/>
      </div>
    })}</div>
  </section>
}

const FULL_SLOTS = { trains: 6, buses: 5 } // per direction in the full-screen view

function Rows({ id, rows, message, sided }) {
  // Keys must be unique: two buses due the same minute at one stop once shared a key, and React then left stale rows
  // behind on every refresh.
  // Each arrival keeps one key in both views, so it travels to its own row when the full screen opens.
  return <ol>{rows?.length ? rows.map((r, i) => <li key={i} className={'line-' + r.route} data-morph={[id, r.line, r.run, r.dest, r.time.big].join(':')}>
    <span className="ea-title"><span>{r.line}{r.run ? ' #' + r.run : ''}{r.dir && !sided ? ' ' + r.dir : ''} to</span><b>{r.dest}</b></span>
    <span className="ea-time"><b>{r.time.big}</b>{r.time.unit && ' ' + r.time.unit}</span>
    <LiveIcon/>
  </li>) : <li className="ea-message" data-morph={id + ':message'}>{message}</li>}</ol>
}

// CTA's "real-time arrival" mark from transitchicago.com's Train Tracker.
const LiveIcon = () => <svg className="ea-live" viewBox="0 0 20 20" aria-label="Tracked" role="img">
  <path d="M7.7,18c0-3.1-2.5-5.6-5.6-5.7c-0.2,0-0.4,0-0.6-0.2c-0.3-0.3-0.3-0.7,0-1C1.6,11,1.7,11,1.9,10.9c0,0,0.1,0,0.1,0c3.9,0,7.1,3.2,7.1,7.1c0,0.4-0.3,0.7-0.7,0.7C8,18.7,7.7,18.4,7.7,18z M17.9,18C17.9,9.2,10.8,2.1,2,2.1c-0.4,0-0.7-0.3-0.7-0.7C1.3,1,1.6,0.7,2,0.7c9.5,0,17.3,7.7,17.3,17.3c0,0.4-0.3,0.7-0.7,0.7C18.2,18.7,17.9,18.4,17.9,18z"/>
  <path d="M12.8,18C12.8,12.1,8,7.3,2.1,7.2c-0.3,0-0.6-0.1-0.7-0.4c-0.2-0.4,0-0.8,0.3-1c0,0-0.1,0,0.3-0.1c6.7,0,12.2,5.4,12.2,12.2c0,0.4-0.3,0.7-0.7,0.7C13.1,18.7,12.8,18.4,12.8,18z"/>
</svg>

// CTA's bus glyph from transitchicago.com's icon set.
const BUS = 'M19.1,3.3c-0.2-1.2-1-1.7-2.2-2.2c-1.1-0.5-3.9-1-5.9-1.1c-2,0-4.7,0.6-5.9,1.1C4,1.6,3.2,2.1,2.9,3.3L2.1,10v9.2h1.5v1.4c0,1.8,2.6,1.8,2.6,0v-1.4h4.8h0h4.9v1.4c0,1.8,2.6,1.8,2.6,0v-1.4h1.5V10L19.1,3.3z M7.3,1.7h3.6h3.8c0.7,0,0.7,1.1,0,1.1h-3.8H7.3C6.6,2.8,6.6,1.7,7.3,1.7z M4.9,16.3c-0.7,0-1.2-0.6-1.2-1.2c0-0.7,0.6-1.2,1.2-1.2c0.7,0,1.2,0.6,1.2,1.2C6.1,15.7,5.5,16.3,4.9,16.3z M10.9,10.7H4.4c-0.6,0-0.8-0.5-0.7-0.9l0.7-4.8c0.1-0.6,0.3-1,1.1-1h5.5h5.7c0.8,0,1,0.4,1.1,1l0.7,4.8c0.1,0.5-0.1,0.9-0.7,0.9H10.9z M17.1,16.3c-0.7,0-1.2-0.6-1.2-1.2c0-0.7,0.6-1.2,1.2-1.2c0.7,0,1.2,0.6,1.2,1.2C18.4,15.7,17.8,16.3,17.1,16.3z'
const DIGIT = 7.8 // FreeSans Bold figure width at the cell's 14-unit type size

/**
 * Route cell drawn in SVG so the figures sit by their own glyph height: Android's WebView places FreeSans's line box
 * differently from desktop Chrome, which left HTML text visibly high in the cell on the Skylight.
 */
function RouteCell({ route }) {
  const width = 3.5 + 12 + 2.5 + route.length * DIGIT + 4
  return <svg className="route-cell" viewBox={`0 0 ${width} 20`} style={{ width: width / 20 + 'em' }} role="img" aria-label={'Route ' + route}>
    <rect width={width} height="20" rx="3.5"/>
    <svg x="3.5" y="4" width="12" height="12" viewBox="0 0 22 22"><path d={BUS}/></svg>
    {/* FreeSans figures rise 0.724em above the baseline, so this baseline centers them on y = 10. */}
    <text x={width - 4} y={10 + 0.724 * 14 / 2} textAnchor="end">{route}</text>
  </svg>
}

// The CTA roundel as drawn in transitchicago.com's site header.
export const CtaLogo = () => <svg className="cta-logo" viewBox="0 0 50 50" role="img" aria-label="CTA">
  <path d="M32.4,27.7c0,0.8,0.8,0.9,1.3,0.8c0.9-0.2,1.9-1,2.1-2.7c-0.7,0.4-1.3,0.5-2,0.6C33.2,26.5,32.4,26.8,32.4,27.7z"/>
  <path d="M25,3.5C13.1,3.5,3.5,13.1,3.5,25c0,11.9,9.6,21.5,21.5,21.5c11.9,0,21.5-9.6,21.5-21.5C46.5,13.1,36.9,3.5,25,3.5z M14.8,28.2c1.1,0,1.6-1,1.8-1.7h4c-0.7,3.2-2.7,4.8-5.8,4.8c-4.6,0-5.5-3.1-5.5-5.2c0-3.9,2.4-6.7,6.5-6.7c3,0,5.2,1.4,5.2,4.6h-4c0-0.5-0.1-0.9-0.3-1.1c-0.2-0.2-0.6-0.3-1-0.3c-1.8,0-2.3,2.5-2.3,3.5C13.4,27.2,13.6,28.2,14.8,28.2z M27.8,27.9L27.2,31c0,0-1,0-1.7,0.1c-0.9,0-2,0.1-2.7-0.3c-0.7-0.4-1-1.3-1-2.1c0-0.6,0.1-1,0.2-1.5l0.9-4.5h-1.8l0.6-2.6h1.8l0.7-3.3h4l-0.7,3.3h2.2l-0.6,2.6h-2l-0.7,3.5c0,0.2-0.1,0.7-0.1,1.1c0,0.3,0.4,0.6,0.7,0.6C27.6,27.9,27.9,27.9,27.8,27.9z M39.1,31h-4l0.2-1.2h0c-0.7,0.9-2.1,1.4-3.4,1.4c-1.9,0-3.5-0.9-3.5-3c0-3,2.1-4.1,5.3-4.3c1.2-0.1,3.1-0.4,3.2-1.2c0.2-0.8-0.7-0.8-1.4-0.8c-0.8,0.1-1.3,0.3-1.8,0.9h-3.9c1-2.6,2.9-3.5,5.6-3.5c2,0,5.3,0.3,5.3,3C40.7,24.1,39.1,31,39.1,31z"/>
</svg>
