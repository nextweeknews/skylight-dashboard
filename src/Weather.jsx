import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Droplets, Map as MapIcon, Minus, Navigation, Pause, Play, Plus, Sun, Sunrise, Sunset, Thermometer, Umbrella, Wind, X } from 'lucide-react'
import WeatherIcon from './WeatherIcon'
import WeatherScene from './WeatherScene'
import { dayKey, dayStart, zone } from './agenda-data'
import { LATITUDE, LONGITUDE, NWS_FORECAST, NWS_HOURLY, NWS_WARNINGS, HORIZON, bearing, buildDays, clockTime, currentFrom, dayChances, hoursFrom, mercator, metresPerPixel, periodsFor, sky, sunPath, sunTimes, tempColor, windMph } from './weather-data'

const hourlyKey = 'lakeview-board.nws-hourly.v1'
const forecastKey = 'lakeview-board.nws-forecast.v1'
const IDLE = 2 * 60000
const fmt = (ms, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(ms)
const deg = v => Number.isFinite(v) ? Math.round(v) + '°' : '—'
const hasPeriods = j => j?.properties?.periods?.length > 0

function readStored(key, valid) {
  try { const v = JSON.parse(localStorage.getItem(key)); return valid(v) ? v : null } catch { return null }
}

/** Fetches JSON now and on an interval (not at all while `url` is null); returns [value, failed]. */
function usePolled(url, every, { headers, accept = () => true, initial = null, store } = {}) {
  const [value, setValue] = useState(initial)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!url) return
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

export default function Weather({ now, full = false, shown = false }) {
  const geo = { Accept: 'application/geo+json' }
  const [hourlyFeed, hourlyFailed] = usePolled(NWS_HOURLY, 15 * 60000, { headers: geo, accept: hasPeriods, initial: readStored(hourlyKey, hasPeriods), store: hourlyKey })
  const [dailyFeed] = usePolled(NWS_FORECAST, 30 * 60000, { headers: geo, accept: hasPeriods, initial: readStored(forecastKey, hasPeriods), store: forecastKey })
  const [detail, setDetail] = useState(null)
  const [radarOpen, setRadarOpen] = useState(null)
  // Which corner of the radar card holds its time slider. The full view is a fresh Weather each time it opens, so a
  // corner chosen by dragging lasts until the view is left, and it opens again in the upper right.
  const [scrubCorner, setScrubCorner] = useState('tr')
  // The full view stays mounted while hidden: its radar plays only while it's on screen, and leaving it puts it back
  // as it opens, so it's ready (and already laid out) for the next visit.
  const radarLoop = useRadarLoop(full && shown)
  useEffect(() => {
    if (!full || shown) return
    setScrubCorner('tr'); setDetail(null); setRadarOpen(null)
    if (strip.current) strip.current.scrollLeft = 0
  }, [shown])
  // Storm-based warnings, the ones the National Weather Service draws as polygons, for the radar map while it's on screen.
  const [alertFeed] = usePolled(full ? NWS_WARNINGS : null, 2 * 60000, { headers: geo, accept: j => Array.isArray(j?.features) })
  const warnings = warningsFrom(alertFeed?.features, +now)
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

  const summary = periods.find(p => Date.parse(p.endTime) > t)?.detailedForecast
  const hourlyCard = <div className="wx-card wx-hours" data-morph="hours">
    <h3 data-morph="hours-title"><Clock/>Hourly Forecast</h3>
    {full && summary && <p className="wx-summary" data-morph="outlook">{summary}</p>}
    <ol ref={strip}>{hours.map(h => <li key={h.at + (h.sun || '')} className={h.sun ? 'wx-sun' : ''} data-morph={'hour:' + h.at + (h.sun || '')}>
      <HourLabel text={h.label}/>
      <span className="wx-dicon"><WeatherIcon name={h.sun || h.look.icon} label={h.sun ? (h.sun === 'sunrise' ? 'Sunrise' : 'Sunset') : h.look.label}/>{!h.sun && h.chance >= 20 && <em>{h.chance}%</em>}</span>
      <b>{h.sun ? (h.sun === 'sunrise' ? 'Sunrise' : 'Sunset') : deg(h.temp)}</b>
    </li>)}
      {!hours.length && <li className="wx-empty">{hourlyFailed ? 'Forecast unavailable' : 'Loading…'}</li>}</ol>
  </div>

  // A tap outside an open day forecast closes it, rather than opening the full-screen view.
  const dismiss = e => { if (detail && !e.target.closest('button, .wx-sheet')) { setDetail(null); e.preventDefault() } }
  return <section className={'weather' + (full ? ' full' : '')} data-app="weather" aria-label="Lakeview weather" style={{ background: sky(look.kind, look.isDay) }} onPointerDown={nudge} onWheel={nudge} onClick={dismiss}>
    <WeatherScene kind={look.kind} isDay={look.isDay}/>

    <div className="wx-card wx-days" data-morph="days">
      <h3 data-morph="days-title"><CalendarDays/>7-Day Forecast</h3>
      <ol>{days.map(d => { // Apple keeps the dot inside today's colored span, so at the day's high or low it caps the end of the bar.
        const dot = d.i === 0 && cur && Number.isFinite(d.lo) ? `clamp(calc(${pos(d.lo)} + .15em), ${pos(cur.temp)}, calc(${pos(d.hi)} - .15em))` : null
        // Each column travels on its own: the bar takes up the row's slack, so a full-view row isn't a scaled-up dashboard
        // row, and moved whole the two would part mid-transition and the row would show twice.
        const piece = part => `day:${d.key}:${part}`
        return <li key={d.key} data-morph={'day:' + d.key}><button onClick={() => { nudge(); setDetail(d) }} aria-label={'Forecast for ' + fmt(Date.parse(d.key + 'T12:00:00Z'), { weekday: 'long' })}>
        <span className="wx-dname" data-morph={piece('name')}>{d.label}</span>
        <span className="wx-dicon" data-morph={piece('icon')}><WeatherIcon name={d.look.icon} label={d.look.label}/>{d.chance >= 20 && <em>{d.chance}%</em>}</span>
        <span className="wx-lo" data-morph={piece('lo')}>{deg(d.lo)}</span>
        <span className={'wx-range' + (dot ? ' now' : '')} data-morph={piece('range')} style={dot ? { '--dot': dot } : null}>{Number.isFinite(d.lo) && <i style={{ left: pos(d.lo), width: `calc(${pos(d.hi)} - ${pos(d.lo)})`, background: `linear-gradient(90deg, ${tempColor(d.lo)}, ${tempColor(d.hi)})` }}/>}
          {dot && <b/>}</span>
        <span className="wx-hi" data-morph={piece('hi')}>{deg(d.hi)}</span>
      </button></li> })}
        {!days.length && <li className="wx-empty">{hourlyFailed ? 'Forecast unavailable' : 'Loading forecast…'}</li>}</ol>
    </div>

    <div className="wx-current">
      <div className="wx-hero">
        <div className="wx-cond" data-morph="cond">{cur && <WeatherIcon name={look.icon} label={look.label}/>}<span>{cur ? look.label : hourlyFailed ? 'Weather unavailable' : 'Loading weather…'}</span></div>
        <div className="wx-temp" data-morph="temp">{deg(cur?.temp)}</div>
        {days[0] && <div className="wx-hl" data-morph="hilo">H:{deg(days[0].hi)}&ensp;L:{deg(days[0].lo)}</div>}
        {stale && <div className="wx-stale">Forecast from {fmt(hourlyFeed.saved, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div>}
      </div>
      {full ? <RadarCard loop={radarLoop} times={radarTimes(t)} warnings={warnings} open={setRadarOpen} corner={scrubCorner} place={setScrubCorner}/> : <time className="wx-clock">{clock}<small>{meridiem}</small></time>}

      {full ? <>
        {hourlyCard}
        {cur && <Tiles cur={cur} hours={hours} now={t}/>}
      </> : <>{summary && <Outlook key={summary} text={summary}/>}<div className="wx-row">
        <div className="wx-card wx-now">
          <h3><Thermometer/>Current Conditions</h3>
          <div className="wx-now-body">
            <dl>
              <div><dt data-morph="feels-title">Feels Like</dt><dd data-morph="feels">{deg(cur?.feels)}</dd></div>
              <div><dt data-morph="humidity-title">Humidity</dt><dd data-morph="humidity">{cur?.humidity != null ? cur.humidity + '%' : '—'}</dd></div>
            </dl>
            <Compass from={cur?.mph ? cur.bearing : null} mph={cur?.mph ?? 0} morph="wind"/>
          </div>
        </div>
        {hourlyCard}
      </div></>}
    </div>

    {full && radarOpen && <RadarFull from={radarOpen} loop={radarLoop} times={radarTimes(t)} warnings={warnings} close={() => setRadarOpen(null)}/>}
    {detail && <DayDetail day={detail} days={days} pick={d => { nudge(); setDetail(d) }} periods={periods} hourly={hourly} now={t} close={() => setDetail(null)}/>}
  </section>
}

/** The forecast narrative in whole sentences: trailing ones drop away until it fits its three lines. */
function Outlook({ text }) {
  const sentences = text.split(/(?<=\.)\s+/)
  const [count, setCount] = useState(sentences.length)
  const [pass, setPass] = useState(0)
  const el = useRef(null)
  useLayoutEffect(() => {
    const p = el.current
    if (count > 1 && p.scrollHeight > p.clientHeight + 1) setCount(count - 1)
  }, [count, pass])
  // Measure again once the web font arrives (the fallback face sets narrower) and whenever the screen resizes.
  useEffect(() => {
    let live = true
    const refit = () => { if (live) { setCount(sentences.length); setPass(n => n + 1) } }
    document.fonts?.ready.then(refit)
    addEventListener('resize', refit)
    return () => { live = false; removeEventListener('resize', refit) }
  }, [])
  return <p className="wx-outlook" ref={el} data-morph="outlook">{sentences.slice(0, count).join(' ')}</p>
}

/** Apple Weather's condition tiles for the full-screen view. */
function Tiles({ cur, hours, now }) {
  const ahead = hours.filter(h => !h.sun).slice(0, 12)
  const wettest = ahead.reduce((a, h) => h.chance > (a?.chance ?? -1) ? h : a, null)
  const feels = Math.round(cur.feels) - Math.round(cur.temp)
  return <div className="wx-tiles">
    <Tile icon={<Thermometer/>} title="Feels Like" value={deg(cur.feels)} morph="feels"
      note={!feels ? 'Similar to the actual temperature.' : feels < 0 ? 'Wind is making it feel colder.' : 'Humidity is making it feel warmer.'}/>
    <Tile icon={<Droplets/>} title="Humidity" value={cur.humidity != null ? cur.humidity + '%' : '—'} morph="humidity"
      note={cur.dew != null ? `The dew point is ${deg(cur.dew)} right now.` : null}/>
    <div className="wx-card wx-tile wx-wind"><h3><Wind/>Wind</h3><Compass from={cur.mph ? cur.bearing : null} mph={cur.mph} morph="wind"/></div>
    <Tile icon={<Umbrella/>} title="Precipitation" value={(wettest?.chance ?? 0) + '%'}
      note={wettest?.chance >= 20 ? `Most likely around ${wettest.label === 'Now' ? 'now' : wettest.label.replace(/(AM|PM)$/, ' $1')}.` : 'None expected in the next 12 hours.'}/>
    <SunTile now={now}/>
  </div>
}

/** `morph` names the dashboard value this tile's value (and its title) travels from when the full view opens. */
function Tile({ icon, title, value, note, morph, children }) {
  return <div className="wx-card wx-tile"><h3 data-morph={morph && morph + '-title'}>{icon}{title}</h3><b data-morph={morph}>{value}</b>{children}{note && <p>{note}</p>}</div>
}

/**
 * Sunrise and sunset in one tile, as Apple shows them: the next event large, the sun's path across the day below it,
 * and the other event underneath.
 */
function SunTile({ now }) {
  const { sunrise, sunset } = sunTimes(dayKey(now))
  const next = now < sunrise ? ['Sunrise', sunrise] : now < sunset ? ['Sunset', sunset] : ['Sunrise', sunTimes(dayKey(now + 86400000)).sunrise]
  const other = next[0] === 'Sunrise' ? ['Sunset', sunset] : ['Sunrise', sunrise]
  return <Tile icon={next[0] === 'Sunrise' ? <Sunrise/> : <Sunset/>} title={next[0]} value={short(next[1])} note={`${other[0]}: ${short(other[1])}`}>
    <SunArc now={now} day={dayKey(now)}/>
  </Tile>
}

/** A forecast day's sunrise and sunset side by side, at equal weight, under the sun's path across that day. */
function DaySunTile({ now, day }) {
  const { sunrise, sunset } = sunTimes(day)
  return <div className="wx-card wx-tile wx-daysun"><h3><Sun/>Sunrise &amp; Sunset</h3>
    <SunArc now={now} day={day}/>
    <dl><div><dt>Sunrise</dt><dd>{short(sunrise)}</dd></div><div><dt>Sunset</dt><dd>{short(sunset)}</dd></div></dl>
  </div>
}

const short = ms => clockTime(ms).replace(' ', '')

/**
 * The sun's path across a day, true to the clock: left to right is midnight to midnight, and the height is the sun's real
 * elevation, so the curve crosses the horizon at sunrise and sunset, peaks at solar noon, and stands taller in summer
 * than in winter (about 25° at Lakeview in December, 72° in June) on one fixed scale. Bright above the horizon, faint
 * below it, with the sun's place drawn only for today.
 */
function SunArc({ now, day }) {
  const { elevation } = sunPath(day)
  const start = dayStart(day), length = dayStart(dayKey(start + 36 * 3600000)) - start // 23 or 25 hours when the clocks change
  const y = ms => 22 - elevation(ms) * 20 / 75
  const at = x => start + x * length
  const points = Array.from({ length: 97 }, (_, i) => [i * 100 / 96, y(at(i / 96))])
  const line = pts => pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(2)} ${py.toFixed(2)}`).join('')
  const horizon = 22 - HORIZON * 20 / 75
  // The daylight stretch of the curve, ending exactly where it meets the horizon. Drawn as its own path rather than
  // clipped: a clip shape stops clipping while its element is hidden, as the copy of a view behind a transition is.
  const light = []
  points.forEach(([px, py], i) => {
    const prev = points[i - 1]
    if (prev && (prev[1] < horizon) !== (py < horizon)) {
      const t = (horizon - prev[1]) / (py - prev[1])
      light.push([prev[0] + t * (px - prev[0]), horizon])
    }
    if (py < horizon) light.push([px, py])
  })
  const sun = clamp((now - start) / length, 0, 1)
  return <svg className="wx-sunpath" viewBox="0 0 100 44" aria-hidden="true">
    <path d={line(points)} className="night"/>{light.length > 1 && <path d={line(light)}/>}
    <line x1="0" x2="100" y1={horizon} y2={horizon}/>
    {day === dayKey(now) && <circle cx={sun * 100} cy={y(now)} r="3.2"/>}
  </svg>
}

/** Apple's hour labels: "NOW", "3PM", "4:20PM" with figures (or the first letter) full size and the rest in small capitals. */
function HourLabel({ text }) {
  const [, lead, rest] = /^([\d:]+|.)(.*)$/.exec(text.toUpperCase())
  return <span className="wx-hr">{lead}{rest && <small>{rest}</small>}</span>
}

/** Apple Weather's wind dial: compass ticks, an arrow pointing where the wind is headed, speed in the middle. */
function Compass({ from, mph, morph }) {
  const rad = Math.PI / 180
  return <svg className="wx-compass" data-morph={morph} viewBox="0 0 100 100" role="img" aria-label={from == null ? 'Calm' : `Wind from ${Math.round(from)} degrees`}>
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

/** Text that takes the largest size, between `max` and `min` em, at which it still fits its box. */
function useFit(ref, max, min, deps) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      for (let size = max; size >= min; size -= .05) {
        el.style.fontSize = size + 'em'
        if (el.scrollHeight <= el.clientHeight + 1) break
      }
    }
    fit()
    let live = true
    document.fonts?.ready.then(() => live && fit())
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => { live = false; watch.disconnect() }
  }, deps)
}

const hourName = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM')

/**
 * A day's forecast over the weather card: the summary on top, the National Weather Service's day and night
 * narratives in the middle, and tiles for precipitation, wind, and sunrise and sunset along the bottom. The sheet stays
 * put while moving between days; its contents slide across, the old day out one side as the new one comes in the other.
 */
function DayDetail({ day, days, pick, periods, hourly, now, close }) {
  const [pages, setPages] = useState([{ day, dir: 0 }])
  const shown = pages[pages.length - 1]
  if (shown.day.key !== day.key) {
    const index = d => days.findIndex(x => x.key === d.key)
    const dir = index(day) > index(shown.day) ? 1 : -1
    setPages([{ ...shown, dir, leaving: true }, { day, dir }])
  }
  const done = key => setPages(ps => ps.filter(p => !(p.leaving && p.day.key === key)))
  const at = days.findIndex(d => d.key === day.key)
  const step = n => days[at + n] && <button className="wx-step" aria-label={n < 0 ? 'Previous day' : 'Next day'} onClick={() => pick(days[at + n])}>{n < 0 ? <ChevronLeft/> : <ChevronRight/>}</button>
  return <div className="wx-sheet" data-own-tap onPointerDown={e => e.stopPropagation()} role="dialog" aria-label={'Forecast for ' + day.label}>
    <header>
      <span className="wx-sheet-nav">{step(-1) || <i/>}<h3 key={day.key}>{fmt(Date.parse(day.key + 'T12:00:00Z'), { weekday: 'long', month: 'long', day: 'numeric' })}</h3>{step(1) || <i/>}</span>
      <button className="wx-close" aria-label="Close" onClick={close}><X/></button>
    </header>
    <div className="wx-pages">{pages.map(p =>
      <DayPage key={p.day.key + (p.leaving ? '-out' : '')} day={p.day} dir={p.dir} leaving={p.leaving} now={now}
        periods={periodsFor(p.day.key, periods)} chances={dayChances(hourly, p.day.key)} done={() => done(p.day.key)}/>)}
    </div>
  </div>
}

function DayPage({ day, dir, leaving, periods, chances, now, done }) {
  const text = [periods.day, periods.night].filter(Boolean)
  const story = useRef(null)
  useFit(story, 1.75, .8, [day.key])
  return <div className={'wx-page' + (leaving ? ' leaving' : dir ? ' entering' : '')} style={{ '--dir': dir }} aria-hidden={leaving || undefined}
    onAnimationEnd={e => { if (leaving && e.target === e.currentTarget) done() }}>
    <div className="wx-sheet-top">
      <WeatherIcon name={day.look.icon} label={day.look.label}/>
      <b>{day.look.label}</b>
      <span>H:{deg(day.hi)}&ensp;L:{deg(day.lo)}</span>
    </div>
    <div className={'wx-story' + (text.length > 1 ? ' two' : '')} ref={story}>
      {text.length ? text.map(p => <p key={p.name}><strong>{p.name}</strong>{p.detailedForecast}</p>)
        : <p className="wx-quiet">The National Weather Service hasn't written a forecast for this day yet.</p>}
    </div>
    <div className="wx-sheet-tiles">
      <ChanceTile day={day} periods={periods} chances={chances}/>
      <WindTile periods={periods}/>
      <DaySunTile now={now} day={day.key}/>
    </div>
  </div>
}

/** The day's chance of precipitation, hour by hour where the hourly forecast reaches, otherwise by day and night. */
function ChanceTile({ day, periods, chances }) {
  const pop = p => p?.probabilityOfPrecipitation?.value ?? 0
  const bars = chances.length >= 6 ? chances
    : Array.from({ length: 24 }, (_, hour) => ({ hour, chance: hour >= 6 && hour < 18 ? pop(periods.day) : pop(periods.night) }))
  const peak = bars.reduce((a, b) => b.chance > a.chance ? b : a, { chance: 0 })
  // Today's hours stop at midnight, but tonight's forecast period (and so the day's chance) runs on into tomorrow morning.
  const note = peak.chance >= 20 ? (chances.length >= 6 ? `Most likely around ${hourName(peak.hour)}.` : `Most likely ${peak.hour >= 6 && peak.hour < 18 ? 'during the day' : 'overnight'}.`)
    : day.chance < 20 ? 'None expected.' : pop(periods.night) >= pop(periods.day) ? 'Most likely overnight.' : 'Most likely later in the day.'
  return <Tile icon={<Umbrella/>} title="Precipitation" value={day.chance + '%'} note={note}>
    <div className="wx-chances" role="img" aria-label="Chance of precipitation by hour">
      <div>{Array.from({ length: 24 }, (_, hour) => {
        const bar = bars.find(b => b.hour === hour)
        return <i key={hour} className={bar ? '' : 'gone'} style={{ height: Math.max(3, bar?.chance ?? 0) + '%' }}/>
      })}</div>
      <small><span>12A</span><span>6A</span><span>12P</span><span>6P</span></small>
    </div>
  </Tile>
}

/** Wind for the day and night periods: the day's on Apple's dial, both written out beside it. */
function WindTile({ periods }) {
  const lead = periods.day || periods.night
  const rows = [periods.day, periods.night].filter(Boolean)
  const mph = windMph(lead?.windSpeed)
  return <div className="wx-card wx-tile wx-wind wx-daywind"><h3><Wind/>Wind</h3>
    <div>
      <Compass from={mph ? bearing(lead?.windDirection) : null} mph={mph}/>
      <dl>{rows.map(p => <div key={p.name}><dt>{p.isDaytime ? 'Day' : 'Night'}</dt><dd>{p.windDirection} {p.windSpeed.replace(/ to /, '–')}</dd></div>)}</dl>
    </div>
  </div>
}

const RADAR = 'https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows'
const BASEMAP = 'https://server.arcgisonline.com/ArcGIS/rest/services'
/** Esri's satellite imagery (no key needed), dimmed so the radar's colors read over it the way Apple's do, with its place names and borders on top. */
const GROUND = 'World_Imagery', PLACES = 'Reference/World_Boundaries_and_Places'
const FRAMES = 7, STEP = 10 * 60000, RESUME = 20000
const EARTH = 20037508.34, SPAN = 600000, MIN_Z = 3, MAX_Z = 12
const HOME = mercator(LATITUDE, LONGITUDE)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
/** The zoom at which `width` pixels span about 600 km of ground at Lakeview: the card's view, and where the full map opens. */
const fitZoom = width => clamp(Math.log2(2 * EARTH * Math.cos(LATITUDE * Math.PI / 180) * width / (256 * SPAN)), MIN_Z, MAX_Z)
/** The radar mosaic covers the lower 48 only, so the map keeps to it. */
const within = v => ({ x: clamp(v.x, -14.5e6, -7.0e6), y: clamp(v.y, 2.4e6, 6.9e6), z: clamp(v.z, MIN_Z, MAX_Z) })

/** The mosaic posts a few minutes behind; frames step back an hour from the newest 5-minute mark, refreshing every 5 minutes. */
function radarTimes(now) {
  const newest = Math.floor((now - 4 * 60000) / 300000) * 300000
  return Array.from({ length: FRAMES }, (_, i) => newest - (FRAMES - 1 - i) * STEP)
}

/**
 * The radar loop, shared by the card and the full map so opening one carries on from the other: plays the hour forward
 * and holds on the newest frame. Scrubbing pauses on the chosen frame; play resumes, and so does leaving it alone for a
 * while, so the wall display never sits stuck on an old frame.
 */
function useRadarLoop(active) {
  const [frame, setFrame] = useState(FRAMES - 1)
  const [playing, setPlaying] = useState(() => !reduced())
  const shown = useRef(frame)
  // Put away, the loop goes back to the newest frame and to playing.
  useEffect(() => {
    if (active) return
    shown.current = FRAMES - 1; setFrame(FRAMES - 1); setPlaying(!reduced())
  }, [active])
  useEffect(() => {
    if (!active || !playing) return
    let timer
    const tick = () => {
      shown.current = (shown.current + 1) % FRAMES
      setFrame(shown.current)
      timer = setTimeout(tick, shown.current === FRAMES - 1 ? 2200 : 500)
    }
    timer = setTimeout(tick, shown.current === FRAMES - 1 ? 2200 : 500)
    return () => clearTimeout(timer)
  }, [active, playing])
  useEffect(() => {
    if (!active || playing || reduced()) return
    const timer = setTimeout(() => setPlaying(true), RESUME)
    return () => clearTimeout(timer)
  }, [active, playing, frame])
  return { frame, playing, toggle: () => setPlaying(p => !p), pause: () => setPlaying(false), scrub: n => { shown.current = n; setFrame(n); setPlaying(false) } }
}

/**
 * Play or pause, then drag through the last hour; the newest frame reads "Now". On the radar card (given `corner` and
 * `place`) the control itself can be moved: a drag that starts anywhere but the slider carries it freely over the map,
 * and on release it glides to the nearest corner, where it stays.
 */
function Scrubber({ loop, times, corner, place }) {
  const { frame, playing } = loop
  const label = frame === FRAMES - 1 ? 'Now' : fmt(times[frame], { hour: 'numeric', minute: '2-digit' })
  const el = useRef(null), landed = useRef(null)
  const [held, setHeld] = useState(null) // where a drag holds it, in pixels from the map's top left

  // Gliding into the corner: the control is already laid out there, so it eases in from where it was let go.
  useLayoutEffect(() => {
    const from = landed.current
    if (!from || !el.current) return
    landed.current = null
    const dx = from.x - el.current.offsetLeft, dy = from.y - el.current.offsetTop
    if (dx || dy) el.current.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: reduced() ? 0 : 420, easing: 'cubic-bezier(.32,.72,0,1)' })
  }, [corner, held])

  // Followed on the window, so a quick drag keeps up even once the pointer leaves the control. (Capturing the pointer on
  // the control instead would take the click from its play button.)
  const start = e => {
    if (e.target.closest('input') || e.button) return
    const me = el.current, g = { id: e.pointerId, x: e.clientX, y: e.clientY, left: me.offsetLeft, top: me.offsetTop, moved: false }
    const move = ev => {
      if (ev.pointerId !== g.id) return
      const dx = ev.clientX - g.x, dy = ev.clientY - g.y
      if (!g.moved && Math.hypot(dx, dy) < 8) return
      g.moved = true
      const map = me.offsetParent
      setHeld({ x: clamp(g.left + dx, 0, map.clientWidth - me.offsetWidth), y: clamp(g.top + dy, 0, map.clientHeight - me.offsetHeight) })
    }
    const end = ev => {
      if (ev.pointerId !== g.id) return
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
      if (!g.moved) return
      // A drag that began on the play button isn't also a tap on it.
      const swallow = c => { c.stopPropagation(); c.preventDefault() }
      me.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => me.removeEventListener('click', swallow, { capture: true }), 300)
      const map = me.offsetParent, x = me.offsetLeft + me.offsetWidth / 2, y = me.offsetTop + me.offsetHeight / 2
      landed.current = { x: me.offsetLeft, y: me.offsetTop }
      setHeld(null)
      place((y < map.clientHeight / 2 ? 't' : 'b') + (x < map.clientWidth / 2 ? 'l' : 'r'))
    }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }

  return <div ref={el} className={'wx-scrub' + (corner ? ' at-' + corner : '') + (held ? ' held' : '')} onPointerDown={place && start}
    style={held ? { left: held.x, top: held.y, right: 'auto', bottom: 'auto' } : undefined}>
    <button aria-label={playing ? 'Pause radar' : 'Play radar'} onClick={loop.toggle}>{playing ? <Pause/> : <Play/>}</button>
    <input type="range" min="0" max={FRAMES - 1} step="1" value={frame} aria-label="Radar time" aria-valuetext={label}
      style={{ '--p': frame / (FRAMES - 1) }} onChange={e => loop.scrub(Number(e.target.value))} onPointerDown={loop.pause}/>
    <span>{label}</span>
  </div>
}

/**
 * NOAA's MRMS radar mosaic over Esri's satellite imagery, with the National Weather Service's warning polygons and
 * Lakeview as a blue dot. The card's copy
 * holds still at about 600 km across; the full map pans with a drag, zooms with a pinch, the wheel or its buttons, and
 * fetches radar for a wider area than it shows so short moves don't wait on new images. Images only: the board's host
 * must allow both sites (host app 1.6).
 */
/** Decodes a map image as soon as it arrives, so a hidden map is ready to show (or to be copied for a transition). */
const decode = e => e.currentTarget.decode?.().catch(() => {})

function RadarMap({ times, frame, warnings = [], interactive = false, zoom, children }) {
  const el = useRef(null)
  const [size, setSize] = useState(null)
  const [broken, setBroken] = useState(false)
  const [moved, setMoved] = useState(null)
  const [radar, setRadar] = useState(null), [prev, setPrev] = useState(null)
  const [picked, setPicked] = useState(null)
  const latest = useRef({}), touches = useRef(new Map()), start = useRef(null), glide = useRef(0), tap = useRef(null)
  // A tapped warning closes once it expires or drops out of the feed.
  useEffect(() => { if (picked && !warnings.some(a => a.id === picked.id)) setPicked(null) }, [warnings])
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height)
      setSize(s => s && s.w === w && s.h === h ? s : w && h ? { w, h } : null)
    })
    watch.observe(el.current)
    return () => { watch.disconnect(); cancelAnimationFrame(glide.current) }
  }, [])
  const home = size && { ...HOME, z: zoom ?? fitZoom(size.w) }
  const view = interactive ? moved || home : home
  latest.current = { view, size, radar }

  // Radar for the settled view, fetched again only once the map rests somewhere its images don't cover.
  useEffect(() => {
    if (!view) return
    const timer = setTimeout(() => {
      const { view: v, size: { w, h }, radar: r } = latest.current
      const m = metresPerPixel(v.z), shown = [v.x - w / 2 * m, v.y - h / 2 * m, v.x + w / 2 * m, v.y + h / 2 * m]
      if (r && Math.abs(r.z - v.z) < .6 && r.bbox[0] <= shown[0] && r.bbox[1] <= shown[1] && r.bbox[2] >= shown[2] && r.bbox[3] >= shown[3]) return
      // The mosaic is about 1 km a pixel, so finer images add nothing; capping each frame near 2 megapixels keeps the
      // seven of them light enough for the display's memory.
      const grow = interactive ? 1.5 : 1, scale = Math.min(devicePixelRatio || 1, Math.sqrt(2e6 / (w * h * grow * grow)))
      setPrev(r)
      setRadar({ z: v.z, bbox: [v.x - w / 2 * m * grow, v.y - h / 2 * m * grow, v.x + w / 2 * m * grow, v.y + h / 2 * m * grow], w: Math.round(w * grow * scale), h: Math.round(h * grow * scale) })
    }, interactive ? 250 : 0)
    return () => clearTimeout(timer)
  }, [size?.w, size?.h, view?.x, view?.y, view?.z])

  // Gestures: one finger pans, two pinch about their midpoint; both measured from where the gesture began.
  const mpp = z => metresPerPixel(z)
  const point = e => { const r = el.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const worldAt = (v, p) => ({ x: v.x + (p.x - size.w / 2) * mpp(v.z), y: v.y - (p.y - size.h / 2) * mpp(v.z) })
  const place = (world, p, z) => within({ x: world.x - (p.x - size.w / 2) * mpp(z), y: world.y + (p.y - size.h / 2) * mpp(z), z })
  const begin = () => {
    const pts = [...touches.current.values()]
    start.current = pts.length ? { view: latest.current.view, pts } : null
  }
  const gestures = interactive && size ? {
    onPointerDown: e => {
      if (e.target.closest('button, input, .wx-warning')) return
      cancelAnimationFrame(glide.current)
      try { el.current.setPointerCapture(e.pointerId) } catch { /* the pointer already ended */ }
      const p = point(e)
      tap.current = touches.current.size ? null : { id: e.pointerId, ...p }
      touches.current.set(e.pointerId, p); begin()
    },
    onPointerMove: e => {
      if (!touches.current.has(e.pointerId) || !start.current) return
      const p = point(e)
      if (tap.current && Math.hypot(p.x - tap.current.x, p.y - tap.current.y) > 8) tap.current = null
      touches.current.set(e.pointerId, p)
      const { view: v0, pts: p0 } = start.current, p1 = [...touches.current.values()]
      if (p0.length === 1 || p1.length === 1) return setMoved(place(worldAt(v0, p0[0]), p1[0], v0.z))
      const mid = ps => ({ x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 }), span = ps => Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1
      setMoved(place(worldAt(v0, mid(p0)), mid(p1), clamp(v0.z + Math.log2(span(p1) / span(p0)), MIN_Z, MAX_Z)))
    },
    onPointerUp: e => {
      touches.current.delete(e.pointerId); begin()
      // A tap without a drag picks the warning under it (the smallest, where they overlap), or clears the one shown.
      if (tap.current?.id !== e.pointerId) return
      const at = worldAt(latest.current.view, point(e)), under = warnings.filter(a => a.rings.some(ring => inside(at, ring)))
      setPicked(under.sort((a, b) => a.area - b.area)[0] || null)
      tap.current = null
    },
    onPointerCancel: e => { touches.current.delete(e.pointerId); begin() },
    onWheel: e => { const p = point(e), v = latest.current.view; setMoved(place(worldAt(v, p), p, clamp(v.z - e.deltaY / (e.ctrlKey ? 100 : 300), MIN_Z, MAX_Z))) },
  } : {}
  /** Eases the view to `target` (the zoom buttons and the return to Lakeview). */
  const glideTo = target => {
    cancelAnimationFrame(glide.current)
    const from = latest.current.view, t0 = performance.now(), to = within(target)
    const step = now => {
      const p = reduced() ? 1 : Math.min(1, (now - t0) / 320), e = 1 - (1 - p) ** 3
      setMoved({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e })
      if (p < 1) glide.current = requestAnimationFrame(step)
    }
    glide.current = requestAnimationFrame(step)
  }

  let layers = null
  if (view && !broken) {
    const { w, h } = size, tz = clamp(Math.ceil(view.z), MIN_Z, MAX_Z), m = mpp(view.z)
    const left = view.x - w / 2 * m, top = view.y + h / 2 * m
    const box = (x0, y0, x1, y1) => ({ left: (x0 - left) / m, top: (top - y1) / m, width: (x1 - x0) / m, height: (y1 - y0) / m })
    // Tiles at the next whole zoom, shrunk to fit so they stay sharp, over the zoom below so nothing flashes while they load.
    // Columns wrap past the date line, which a wide screen reaches when zoomed all the way out.
    const tiles = (service, z, cls) => {
      const n = 2 ** z, span = 2 * EARTH / n, last = n - 1, out = []
      for (let x = Math.floor((left + EARTH) / span); x <= Math.floor((left + w * m + EARTH) / span); x++)
        for (let y = clamp(Math.floor((EARTH - top) / span), 0, last); y <= clamp(Math.floor((EARTH - top + h * m) / span), 0, last); y++)
          out.push(<img key={`${service}/${z}/${x}/${y}`} className={cls} alt="" onError={() => setBroken(true)} onLoad={decode}
            src={`${BASEMAP}/${service}/MapServer/tile/${z}/${y}/${(x % n + n) % n}`} style={box(-EARTH + x * span, EARTH - (y + 1) * span, -EARTH + (x + 1) * span, EARTH - y * span)}/>)
      return out
    }
    const url = (r, ms) => `${RADAR}?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image/png&transparent=true&crs=EPSG:3857&bbox=${r.bbox.map(v => v.toFixed(1)).join(',')}&width=${r.w}&height=${r.h}&time=${new Date(ms).toISOString()}`
    const dot = box(HOME.x, HOME.y, HOME.x, HOME.y)
    layers = <>
      <div className="wx-ground">
        {interactive && tiles(GROUND, Math.max(MIN_Z, tz - 1), 'wx-base')}
        {tiles(GROUND, tz, 'wx-base')}
      </div>
      {prev && <img className="wx-echo on" alt="" src={url(prev, times[frame])} style={box(...prev.bbox)} onLoad={decode}/>}
      {radar && times.map((ms, i) => <img key={ms + ':' + radar.bbox} className={'wx-echo' + (i === frame ? ' on' : '')} alt="" src={url(radar, ms)}
        style={box(...radar.bbox)} onLoad={e => { decode(e); setPrev(null) }}/>)}
      {tiles(PLACES, tz, 'wx-labels')}
      {warnings.length > 0 && <svg className="wx-warnings" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {warnings.map(a => a.rings.map((ring, i) => <path key={a.id + i} className={a.id === picked?.id ? 'picked' : ''} style={{ '--c': a.color }}
          d={ring.map(([x, y], j) => `${j ? 'L' : 'M'}${((x - left) / m).toFixed(1)} ${((top - y) / m).toFixed(1)}`).join('') + 'Z'}/>))}
      </svg>}
      <i className="wx-here" style={{ left: dot.left, top: dot.top }} aria-label="Lakeview" role="img"/>
    </>
  }
  return <div className={'wx-map' + (interactive ? ' live' : '')} ref={el} {...gestures}>
    {layers}
    {broken ? <p className="wx-quiet">Radar unavailable</p> : <>
      {interactive && view && <div className="wx-zoom">
        <button aria-label="Zoom in" onClick={() => glideTo({ ...view, z: view.z + 1 })}><Plus/></button>
        <button aria-label="Zoom out" onClick={() => glideTo({ ...view, z: view.z - 1 })}><Minus/></button>
        <button aria-label="Back to Lakeview" onClick={() => glideTo(home)}><Navigation/></button>
      </div>}
      {children}
      {picked && <WarningCard warning={picked} close={() => setPicked(null)}/>}
    </>}
  </div>
}

/**
 * The warnings the National Weather Service draws around a storm or flood rather than issuing by county: each with its
 * outline in map metres, a colour for its kind, and its area so overlapping ones can be told apart. Expired ones drop out
 * between refreshes.
 */
const WARNING_COLORS = {
  'Tornado Warning': '#ff2d55', 'Extreme Wind Warning': '#ff6b00', 'Severe Thunderstorm Warning': '#ffcc00',
  'Flash Flood Warning': '#30d158', 'Flood Warning': '#64d2ff', 'Snow Squall Warning': '#bf5af2',
  'Dust Storm Warning': '#d2b48c', 'Special Marine Warning': '#ff9f0a',
}
function warningsFrom(features = [], now) {
  return features.filter(f => f.geometry && Date.parse(f.properties.ends || f.properties.expires) > now).map(f => {
    const polygons = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]
    const rings = polygons.map(poly => poly[0].map(([lon, lat]) => { const p = mercator(lat, lon); return [p.x, p.y] }))
    const area = rings.reduce((sum, r) => sum + Math.abs(r.reduce((a, [x, y], i) => { const [nx, ny] = r[(i + 1) % r.length]; return a + x * ny - nx * y }, 0)) / 2, 0)
    const p = f.properties
    return { id: f.id, rings, area, event: p.event, color: WARNING_COLORS[p.event] || '#ff453a', until: Date.parse(p.ends || p.expires), headline: p.parameters?.NWSheadline?.[0] || p.headline, areas: p.areaDesc }
  })
}
/** Ray casting: whether a map point falls inside a polygon ring. */
function inside({ x, y }, ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** A tapped warning: what it is, until when, and where. */
function WarningCard({ warning: a, close }) {
  return <div className="wx-warning" style={{ '--c': a.color }} role="status">
    <header><b>{a.event}</b><button aria-label="Close warning" onClick={close}><X/></button></header>
    <p className="wx-until">Until {fmt(a.until, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</p>
    {a.headline && <p>{a.headline}</p>}
    <p className="wx-areas">{a.areas}</p>
  </div>
}

/** The full weather view's precipitation card: a still map with the loop's scrubber; tapping anywhere else opens the map. */
function RadarCard({ loop, times, warnings, open, corner, place }) {
  const openFrom = card => { const map = card.querySelector('.wx-map'); open({ rect: map.getBoundingClientRect(), radius: parseFloat(getComputedStyle(map).borderTopLeftRadius) || 0 }) }
  return <div className="wx-card wx-radar" data-morph-live role="button" tabIndex={0} aria-label="Open the radar map"
    onClick={e => { if (!e.target.closest('.wx-scrub')) openFrom(e.currentTarget) }}
    onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); openFrom(e.currentTarget) } }}>
    <h3><MapIcon/>Precipitation</h3>
    <RadarMap times={times} frame={loop.frame} warnings={warnings}><Scrubber loop={loop} times={times} corner={corner} place={place}/></RadarMap>
  </div>
}

/**
 * The radar map over the whole weather panel, closed by the X always shown in its upper right. It opens out of the card: starting at the card's map size and place, at the
 * card's zoom, so the first frame is the card itself, it slides to the middle as its edges open to the panel's.
 */
function RadarFull({ from, loop, times, warnings, close }) {
  const el = useRef(null), closing = useRef(false)
  const zoom = useRef(fitZoom(from.rect.width)).current
  const frames = () => {
    const panel = el.current.getBoundingClientRect(), r = from.rect
    const top = (panel.height - r.height) / 2, side = (panel.width - r.width) / 2
    const radius = parseFloat(getComputedStyle(el.current.parentElement).borderTopLeftRadius) || 0
    return [
      { clipPath: `inset(${top}px ${side}px ${top}px ${side}px round ${from.radius}px)`, transform: `translate(${r.left - panel.left - side}px, ${r.top - panel.top - top}px)` },
      { clipPath: `inset(0px 0px 0px 0px round ${radius}px)`, transform: 'translate(0px, 0px)' },
    ]
  }
  useLayoutEffect(() => {
    if (reduced()) return
    el.current.animate(frames(), { duration: 520, easing: 'cubic-bezier(.32,.72,0,1)' })
    el.current.querySelector('.wx-rf-chrome').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 220, easing: 'ease-out', fill: 'backwards' })
  }, [])
  const shut = () => {
    if (closing.current) return
    closing.current = true
    if (reduced()) return close()
    const done = new Promise(resolve => setTimeout(resolve, 600))
    el.current.querySelector('.wx-rf-chrome').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' })
    const shrink = el.current.animate(frames().reverse(), { duration: 420, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' })
    // A map that was moved won't match the card it lands on, so it fades into the card over the last of the way.
    el.current.querySelector('.wx-map').animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: .55 }, { opacity: 0, offset: 1 }], { duration: 420, fill: 'forwards' })
    Promise.race([shrink.finished, done]).then(close, close)
  }
  useEffect(() => {
    const key = e => { if (e.key === 'Escape') shut() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return <div className="wx-radar-full" data-morph-live ref={el} role="dialog" aria-label="Radar map">
    <RadarMap times={times} frame={loop.frame} warnings={warnings} interactive zoom={zoom}>
      <div className="wx-rf-chrome">
        <Scrubber loop={loop} times={times}/>
      </div>
    </RadarMap>
    <button className="wx-rf-close" aria-label="Close the radar map" onClick={shut}><X/></button>
  </div>
}
