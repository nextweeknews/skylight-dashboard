import React, { useEffect, useRef, useState } from 'react'
import { CalendarDays, Clock, Thermometer, X } from 'lucide-react'
import WeatherIcon from './WeatherIcon'
import WeatherScene from './WeatherScene'
import { zone } from './agenda-data'
import { NWS_FORECAST, NWS_HOURLY, buildDays, clockTime, currentFrom, hoursFrom, periodsFor, sky, sunTimes, tempColor } from './weather-data'

const hourlyKey = 'lakeview-board.nws-hourly.v1'
const forecastKey = 'lakeview-board.nws-forecast.v1'
const IDLE = 2 * 60000
const fmt = (ms, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(ms)
const deg = v => Number.isFinite(v) ? Math.round(v) + '°' : '—'
const hasPeriods = j => j?.properties?.periods?.length > 0

function readStored(key, valid) {
  try { const v = JSON.parse(localStorage.getItem(key)); return valid(v) ? v : null } catch { return null }
}

/** Fetches JSON now and on an interval; returns [value, failed]. */
function usePolled(url, every, { headers, accept = () => true, initial = null, store } = {}) {
  const [value, setValue] = useState(initial)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    const abort = new AbortController()
    const load = async () => {
      try {
        const res = await fetch(url, { headers, signal: abort.signal, cache: 'no-store' })
        if (!res.ok) throw Error()
        const json = await res.json()
        if (!accept(json)) throw Error()
        if (!live) return
        const fresh = { ...json, saved: Date.now() }
        setValue(fresh); setFailed(false)
        if (store) try { localStorage.setItem(store, JSON.stringify(fresh)) } catch { /* cache is optional */ }
      } catch { if (live) setFailed(true) }
    }
    load()
    const timer = setInterval(load, every)
    return () => { live = false; clearInterval(timer); abort.abort() }
  }, [url])
  return [value, failed]
}

export default function Weather({ now }) {
  const geo = { Accept: 'application/geo+json' }
  const [hourlyFeed, hourlyFailed] = usePolled(NWS_HOURLY, 15 * 60000, { headers: geo, accept: hasPeriods, initial: readStored(hourlyKey, hasPeriods), store: hourlyKey })
  const [dailyFeed] = usePolled(NWS_FORECAST, 30 * 60000, { headers: geo, accept: hasPeriods, initial: readStored(forecastKey, hasPeriods), store: forecastKey })
  const [detail, setDetail] = useState(null)
  const touched = useRef(0)
  const strip = useRef(null)
  useEffect(() => {
    if (Date.now() - touched.current < IDLE) return
    setDetail(null)
    if (strip.current) strip.current.scrollLeft = 0
  }, [+now])
  const nudge = () => { touched.current = Date.now() }

  const t = +now
  const hourly = hourlyFeed?.properties?.periods || []
  const periods = dailyFeed?.properties?.periods || []
  const cur = currentFrom(hourly, t)
  const look = cur?.look || { kind: 'cloud', icon: 'cloud', isDay: true, label: '' }
  const days = buildDays(hourly, periods, t)
  const hours = hoursFrom(hourly, t)
  const stale = hourlyFeed && t - hourlyFeed.saved > 2 * 3600000

  const known = days.filter(d => Number.isFinite(d.lo) && Number.isFinite(d.hi))
  const low = Math.min(...known.map(d => d.lo)), high = Math.max(...known.map(d => d.hi))
  const pos = v => `${(v - low) / Math.max(1, high - low) * 100}%`
  const [clock, meridiem] = fmt(now, { hour: 'numeric', minute: '2-digit' }).split(' ')

  return <section className="weather" aria-label="Lakeview weather" style={{ background: sky(look.kind, look.isDay) }} onPointerDown={nudge} onWheel={nudge}>
    <WeatherScene kind={look.kind} isDay={look.isDay}/>

    <div className="wx-card wx-days">
      <h3><CalendarDays/>7-Day Forecast</h3>
      <ol>{days.map(d => { // Apple keeps the dot inside today's colored span, so at the day's high or low it caps the end of the bar.
        const dot = d.i === 0 && cur && Number.isFinite(d.lo) ? `clamp(calc(${pos(d.lo)} + .15em), ${pos(cur.temp)}, calc(${pos(d.hi)} - .15em))` : null
        return <li key={d.key}><button onClick={() => { nudge(); setDetail(d) }} aria-label={'Forecast for ' + fmt(Date.parse(d.key + 'T12:00:00Z'), { weekday: 'long' })}>
        <span className="wx-dname">{d.label}</span>
        <span className="wx-dicon"><WeatherIcon name={d.look.icon} label={d.look.label}/>{d.chance >= 20 && <em>{d.chance}%</em>}</span>
        <span className="wx-lo">{deg(d.lo)}</span>
        <span className={'wx-range' + (dot ? ' now' : '')} style={dot ? { '--dot': dot } : null}>{Number.isFinite(d.lo) && <i style={{ left: pos(d.lo), width: `calc(${pos(d.hi)} - ${pos(d.lo)})`, background: `linear-gradient(90deg, ${tempColor(d.lo)}, ${tempColor(d.hi)})` }}/>}
          {dot && <b/>}</span>
        <span className="wx-hi">{deg(d.hi)}</span>
      </button></li> })}
        {!days.length && <li className="wx-empty">{hourlyFailed ? 'Forecast unavailable' : 'Loading forecast…'}</li>}</ol>
    </div>

    <div className="wx-current">
      <div className="wx-hero">
        <div className="wx-cond">{cur && <WeatherIcon name={look.icon} label={look.label}/>}<span>{cur ? look.label : hourlyFailed ? 'Weather unavailable' : 'Loading weather…'}</span></div>
        <div className="wx-temp">{deg(cur?.temp)}</div>
        {days[0] && <div className="wx-hl">H:{deg(days[0].hi)}&ensp;L:{deg(days[0].lo)}</div>}
        {stale && <div className="wx-stale">Forecast from {fmt(hourlyFeed.saved, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div>}
      </div>
      <time className="wx-clock">{clock}<small>{meridiem}</small></time>

      <div className="wx-row">
        <div className="wx-card wx-now">
          <h3><Thermometer/>Current Conditions</h3>
          <div className="wx-now-body">
            <dl>
              <div><dt>Feels Like</dt><dd>{deg(cur?.feels)}</dd></div>
              <div><dt>Humidity</dt><dd>{cur?.humidity != null ? cur.humidity + '%' : '—'}</dd></div>
            </dl>
            <Compass from={cur?.mph ? cur.bearing : null} mph={cur?.mph ?? 0}/>
          </div>
        </div>
        <div className="wx-card wx-hours">
          <h3><Clock/>Hourly Forecast</h3>
          <ol ref={strip}>{hours.map(h => <li key={h.at + (h.sun || '')} className={h.sun ? 'wx-sun' : ''}>
            <HourLabel text={h.label}/>
            <span className="wx-dicon"><WeatherIcon name={h.sun || h.look.icon} label={h.sun ? (h.sun === 'sunrise' ? 'Sunrise' : 'Sunset') : h.look.label}/>{!h.sun && h.chance >= 20 && <em>{h.chance}%</em>}</span>
            <b>{h.sun ? (h.sun === 'sunrise' ? 'Sunrise' : 'Sunset') : deg(h.temp)}</b>
          </li>)}
            {!hours.length && <li className="wx-empty">{hourlyFailed ? 'Forecast unavailable' : 'Loading…'}</li>}</ol>
        </div>
      </div>
    </div>

    {detail && <DayDetail day={detail} periods={periodsFor(detail.key, periods)} close={() => setDetail(null)}/>}
  </section>
}

/** Apple's hour labels: "NOW", "3PM", "4:20PM" with figures (or the first letter) full size and the rest in small capitals. */
function HourLabel({ text }) {
  const [, lead, rest] = /^([\d:]+|.)(.*)$/.exec(text.toUpperCase())
  return <span className="wx-hr">{lead}{rest && <small>{rest}</small>}</span>
}

/** Apple Weather's wind dial: compass ticks, an arrow pointing where the wind is headed, speed in the middle. */
function Compass({ from, mph }) {
  const rad = Math.PI / 180
  return <svg className="wx-compass" viewBox="0 0 100 100" role="img" aria-label={from == null ? 'Calm' : `Wind from ${Math.round(from)} degrees`}>
    {Array.from({ length: 60 }, (_, i) => <line key={i} className={i % 5 ? '' : 'major'} x1="50" y1={i % 5 ? 6 : 4} x2="50" y2="9.5" transform={`rotate(${i * 6} 50 50)`}/>)}
    {[['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, a]) => <text key={l} className="wx-point" x={50 + 34 * Math.sin(a * rad)} y={50 - 34 * Math.cos(a * rad)} dy=".36em">{l}</text>)}
    {from != null && <g transform={`rotate(${from + 180} 50 50)`}>
      <line className="wx-arrow" x1="50" y1="86" x2="50" y2="16"/>
      <path className="wx-arrowhead" d="M50 10 L44.5 19.5 L55.5 19.5 Z"/>
      <circle className="wx-arrowhead" cx="50" cy="86" r="2.6"/>
    </g>}
    <circle className="wx-hub" cx="50" cy="50" r="16"/>
    <text className="wx-speed" x="50" y="50" dy=".1em">{mph}</text>
    <text className="wx-unit" x="50" y="50" dy="1.45em">mph</text>
  </svg>
}

function DayDetail({ day, periods, close }) {
  const { sunrise, sunset } = sunTimes(day.key)
  const wind = p => p && `${p.windDirection} ${p.windSpeed}`
  const tiles = [
    ['Chance of Precipitation', day.chance + '%'],
    ['Wind', wind(periods.day) || wind(periods.night) || '—', periods.day && periods.night ? 'Night ' + wind(periods.night) : null],
    ['Sunrise', clockTime(sunrise)],
    ['Sunset', clockTime(sunset)],
  ]
  const text = [periods.day, periods.night].filter(Boolean)
  return <div className="wx-sheet" onPointerDown={e => e.stopPropagation()}>
    <header><h3>{fmt(Date.parse(day.key + 'T12:00:00Z'), { weekday: 'long', month: 'long', day: 'numeric' })}</h3><button aria-label="Close" onClick={close}><X/></button></header>
    <div className="wx-sheet-body">
      <div className="wx-sheet-top"><WeatherIcon name={day.look.icon} label={day.look.label}/><div><b>{day.look.label}</b><span>H:{deg(day.hi)}&ensp;L:{deg(day.lo)}</span></div></div>
      {text.length ? text.map(p => <p key={p.name}><strong>{p.name}</strong>{p.detailedForecast}</p>) : <p className="wx-quiet">The National Weather Service hasn't written a forecast for this day yet.</p>}
      <dl>{tiles.map(([label, value, sub]) => <div key={label}><dt>{label}</dt><dd>{value}{sub && <small>{sub}</small>}</dd></div>)}</dl>
    </div>
  </div>
}
