import React, { useEffect, useRef, useState } from 'react'
import { CalendarDays, Clock3, TriangleAlert, Umbrella, X } from 'lucide-react'
import WeatherIcon from './WeatherIcon'
import { dayKey, zone } from './agenda-data'
import { NWS_ALERTS, NWS_FORECAST, clockTime, compass, describe, forecastQuery, nextHour, periodsFor, readAlerts, sky, tempColor } from './weather-data'

const cacheKey = 'lakeview-board.weather.v2'
const forecastKey = 'lakeview-board.nws-forecast.v1'
const IDLE = 2 * 60000
const ALERTS_STALE = 10 * 60000
const fmt = (ms, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(ms)
const deg = v => Number.isFinite(v) ? Math.round(v) + '°' : '—'
const compact = ms => clockTime(ms).replace(' ', '')
const severityColor = s => s === 'Extreme' || s === 'Severe' ? '#FF453A' : s === 'Moderate' ? '#FF9F0A' : '#FFD60A'

function readStored(key, valid) {
  try { const v = JSON.parse(localStorage.getItem(key)); return valid(v) ? v : null } catch { return null }
}
const validForecast = v => Number.isFinite(v?.current?.temperature_2m) && v?.hourly?.time?.length > 0 && v?.daily?.time?.length >= 7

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
  const [data, failed] = usePolled('https://api.open-meteo.com/v1/forecast?' + forecastQuery, 10 * 60000,
    { accept: validForecast, initial: readStored(cacheKey, validForecast), store: cacheKey })
  const [nws] = usePolled(NWS_FORECAST, 30 * 60000,
    { headers: geo, accept: j => j?.properties?.periods?.length > 0, initial: readStored(forecastKey, v => v?.properties?.periods), store: forecastKey })
  const [alertFeed, alertsFailed] = usePolled(NWS_ALERTS, 2 * 60000, { headers: geo, accept: j => Array.isArray(j?.features) })
  const [detail, setDetail] = useState(null)
  const [alertOpen, setAlertOpen] = useState(null)
  const touched = useRef(0)
  useEffect(() => {
    if (Date.now() - touched.current >= IDLE) { setDetail(null); setAlertOpen(null) }
  }, [+now])

  const t = +now
  const cur = data?.current
  const look = describe(cur?.weather_code, cur?.is_day ?? 1)
  const periods = nws?.properties?.periods || []
  const alerts = alertFeed && t - alertFeed.saved < ALERTS_STALE ? readAlerts(alertFeed) : null
  const next = data && nextHour(data.minutely_15, t)
  const stale = data && t - cur.time * 1000 > 90 * 60000

  const days = data ? data.daily.time.slice(0, 7).map((d, i) => ({
    i, key: dayKey(d * 1000), label: i === 0 ? 'Today' : fmt(d * 1000, { weekday: 'short' }),
    look: describe(data.daily.weather_code[i], 1), hi: data.daily.temperature_2m_max[i], lo: data.daily.temperature_2m_min[i],
    chance: data.daily.precipitation_probability_max[i],
  })) : []
  const low = Math.min(...days.map(d => d.lo)), high = Math.max(...days.map(d => d.hi))
  const pos = v => `${(v - low) / Math.max(1, high - low) * 100}%`

  const hours = []
  if (data) {
    const { hourly, daily } = data
    hourly.time.forEach((h, i) => {
      const ms = h * 1000
      if (ms <= t - 3600000 || ms > t + 24 * 3600000) return
      hours.push({ ms, now: hours.length === 0, look: describe(hourly.weather_code[i], hourly.is_day[i]), temp: hourly.temperature_2m[i], chance: hourly.precipitation_probability[i] })
    })
    const last = hours.at(-1)?.ms ?? t
    daily.sunrise.forEach((s, i) => {
      for (const [ms, kind] of [[s * 1000, 'sunrise'], [daily.sunset[i] * 1000, 'sunset']])
        if (ms > t && ms < last) hours.push({ ms, kind })
    })
    hours.sort((a, b) => a.ms - b.ms)
  }
  const nowPeriod = periods.find(p => Date.parse(p.endTime) > t)
  const nudge = () => { touched.current = Date.now() }

  return <section className="weather" aria-label="Lakeview weather" style={{ background: sky(cur?.weather_code, cur?.is_day ?? 1) }} onPointerDown={nudge}>
    <div className="wx-card wx-days">
      <h3><CalendarDays/>7-Day Forecast</h3>
      <ol>{days.map(d => <li key={d.key}><button onClick={() => { nudge(); setDetail(d.i) }} aria-label={'Forecast for ' + fmt(data.daily.time[d.i] * 1000, { weekday: 'long' })}>
        <span className="wx-dname">{d.label}</span>
        <span className="wx-dicon"><WeatherIcon name={d.look.icon} label={d.look.label}/>{d.chance >= 20 && <em>{d.chance}%</em>}</span>
        <span className="wx-lo">{deg(d.lo)}</span>
        <span className="wx-range"><i style={{ left: pos(d.lo), width: `calc(${pos(d.hi)} - ${pos(d.lo)})`, background: `linear-gradient(90deg, ${tempColor(d.lo)}, ${tempColor(d.hi)})` }}/>
          {d.i === 0 && cur && <b style={{ left: pos(Math.min(d.hi, Math.max(d.lo, cur.temperature_2m))) }}/>}</span>
        <span className="wx-hi">{deg(d.hi)}</span>
      </button></li>)}</ol>
    </div>

    <div className="wx-main">
      <div className="wx-now">
        <time>{fmt(now, { hour: 'numeric', minute: '2-digit' })}</time>
        <div className="wx-temp">{deg(cur?.temperature_2m)}</div>
        <div className="wx-cond">{data ? look.label : failed ? 'Weather unavailable' : 'Loading weather…'}</div>
        {data && <div className="wx-hl">H:{deg(days[0].hi)}&ensp;L:{deg(days[0].lo)}</div>}
        {data && <div className="wx-more">{stale ? 'Updated ' + fmt(cur.time * 1000, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
          : `Feels like ${deg(cur.apparent_temperature)} · Wind ${compass(cur.wind_direction_10m)} ${Math.round(cur.wind_speed_10m)} mph · Humidity ${cur.relative_humidity_2m}%`}</div>}
      </div>

      <button className={'wx-card wx-alert' + (alerts?.length ? ' active' : '')} disabled={!alerts?.length} onClick={() => { nudge(); setAlertOpen(alerts[0]) }}>
        <h3 style={alerts?.length ? { color: severityColor(alerts[0].severity) } : undefined}><TriangleAlert/>{alerts?.length ? 'Severe Weather' : 'Weather Alerts'}</h3>
        {alerts?.length ? <>
          <strong>{alerts[0].event}</strong>
          {alerts[0].ends && <span>Until {clockTime(alerts[0].ends)}{dayKey(alerts[0].ends) !== dayKey(t) ? ' ' + fmt(alerts[0].ends, { weekday: 'short' }) : ''}</span>}
          <small>{alerts.length > 1 ? `+${alerts.length - 1} more · ` : ''}{alerts[0].sender}</small>
        </> : <><span className="wx-quiet">{alerts ? 'No active alerts' : alertsFailed ? 'Alerts unavailable' : 'Checking for alerts…'}</span><small>National Weather Service</small></>}
      </button>

      <div className="wx-card wx-next">
        <h3><Umbrella/>Next-Hour Precipitation</h3>
        <p>{next ? next.summary : 'Next-hour precipitation unavailable.'}</p>
        {next && <div className="wx-chart">
          <svg viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
            {[20, 40].map(y => <line key={y} x1="0" x2="400" y1={y} y2={y} className="wx-level"/>)}
            <path className="wx-area" d={`M0 60 ${next.points.map((p, i) => `L${i * 100} ${60 - p.level * 56}`).join(' ')} L400 60 Z`}/>
            <line x1="0" x2="400" y1="59.5" y2="59.5" className="wx-base"/>
          </svg>
          <div className="wx-axis"><span>Now</span><span>15m</span><span>30m</span><span>45m</span><span>60m</span></div>
        </div>}
      </div>

      <div className="wx-card wx-hourly">
        <h3><Clock3/><span>{nowPeriod ? nowPeriod.detailedForecast.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.') : 'Hourly Forecast'}</span></h3>
        <ol>{hours.map(h => h.kind ? <li key={h.kind + h.ms}><span>{compact(h.ms)}</span><div><WeatherIcon name={h.kind} label={h.kind === 'sunrise' ? 'Sunrise' : 'Sunset'}/></div><b>{h.kind === 'sunrise' ? 'Sunrise' : 'Sunset'}</b></li>
          : <li key={h.ms}><span>{h.now ? 'Now' : compact(h.ms).replace(':00', '')}</span>
            <div><WeatherIcon name={h.look.icon} label={h.look.label}/>{h.chance >= 20 && <em>{h.chance}%</em>}</div><b>{deg(h.temp)}</b></li>)}</ol>
      </div>

      {detail !== null && data && <DayDetail day={days[detail]} daily={data.daily} index={detail} periods={periodsFor(days[detail].key, periods)} close={() => setDetail(null)}/>}
      {alertOpen && <AlertDetail alert={alertOpen} close={() => setAlertOpen(null)}/>}
    </div>
  </section>
}

function DayDetail({ day, daily, index, periods, close }) {
  const ms = daily.time[index] * 1000
  const snow = daily.snowfall_sum[index]
  const tiles = [
    ['Chance of Precipitation', daily.precipitation_probability_max[index] + '%'],
    ['Precipitation', snow > 0 ? `${snow.toFixed(1)}″ snow` : `${daily.precipitation_sum[index].toFixed(2)}″`],
    ['Wind', `${compass(daily.wind_direction_10m_dominant[index])} ${Math.round(daily.wind_speed_10m_max[index])} mph`, `Gusts ${Math.round(daily.wind_gusts_10m_max[index])} mph`],
    ['UV Index', Math.round(daily.uv_index_max[index])],
    ['Sunrise', clockTime(daily.sunrise[index] * 1000)],
    ['Sunset', clockTime(daily.sunset[index] * 1000)],
  ]
  const text = [periods.day, periods.night].filter(Boolean)
  return <div className="wx-sheet" onPointerDown={e => e.stopPropagation()}>
    <header><h3>{fmt(ms, { weekday: 'long', month: 'long', day: 'numeric' })}</h3><button aria-label="Close" onClick={close}><X/></button></header>
    <div className="wx-sheet-body">
      <div className="wx-sheet-top"><WeatherIcon name={day.look.icon} label={day.look.label}/><div><b>{day.look.label}</b><span>H:{deg(day.hi)}&ensp;L:{deg(day.lo)}</span></div></div>
      {text.length ? text.map(p => <p key={p.name}><strong>{p.name}</strong>{p.detailedForecast}</p>) : <p className="wx-quiet">The National Weather Service hasn't written a forecast for this day yet.</p>}
      <dl>{tiles.map(([label, value, sub]) => <div key={label}><dt>{label}</dt><dd>{value}{sub && <small>{sub}</small>}</dd></div>)}</dl>
    </div>
  </div>
}

function AlertDetail({ alert, close }) {
  return <div className="wx-sheet" onPointerDown={e => e.stopPropagation()}>
    <header><h3 style={{ color: severityColor(alert.severity) }}><TriangleAlert/>{alert.event}</h3><button aria-label="Close" onClick={close}><X/></button></header>
    <div className="wx-sheet-body">
      <p className="wx-quiet">{alert.sender}{alert.ends ? ' · Until ' + fmt(alert.ends, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''}</p>
      {alert.headline && <p><strong>{alert.headline}</strong></p>}
      <p className="wx-pre">{alert.description}</p>
      {alert.instruction && <p className="wx-pre"><strong>What to do</strong>{alert.instruction}</p>}
    </div>
  </div>
}
