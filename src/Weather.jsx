import React, { useEffect, useState } from 'react'
import { Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSun, MapPin, Moon, Snowflake, Sun } from 'lucide-react'
import { zone } from './agenda-data'

const cacheKey = 'lakeview-board.weather.v1'
const query = new URLSearchParams({
  latitude: '41.936', longitude: '-87.650', timezone: zone, timeformat: 'unixtime', temperature_unit: 'fahrenheit',
  current: 'temperature_2m,apparent_temperature,is_day,weather_code',
  hourly: 'temperature_2m,weather_code,is_day', daily: 'temperature_2m_max,temperature_2m_min', forecast_days: '2',
})
const format = (date, options) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...options }).format(date)
function weatherInfo(code, day) {
  if (code === 0) return [day ? Sun : Moon, day ? 'Clear skies' : 'Clear night']
  if (code === 1 || code === 2) return [day ? CloudSun : CloudMoon, code === 1 ? 'Mostly clear' : 'Partly cloudy']
  if (code === 3) return [Cloud, 'Overcast']
  if (code === 45 || code === 48) return [CloudFog, 'Fog']
  if ([71,73,75,77,85,86].includes(code)) return [Snowflake, 'Snow']
  if (code >= 95) return [CloudLightning, 'Thunderstorms']
  if (code >= 51 && code <= 57) return [CloudRain, 'Drizzle']
  if (code >= 61 && code <= 82) return [CloudRain, 'Rain']
  return [Cloud, 'Conditions unavailable']
}
function readCache() {
  try { const v = JSON.parse(localStorage.getItem(cacheKey)); return v?.current && v?.hourly && v?.daily ? v : null } catch { return null }
}
export default function Weather({ now }) {
  const [data, setData] = useState(readCache)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    const abort = new AbortController()
    const load = async () => {
      try {
        const res = await fetch('https://api.open-meteo.com/v1/forecast?' + query, { signal: abort.signal })
        if (!res.ok) throw Error()
        const fresh = await res.json()
        if (!Number.isFinite(fresh.current?.temperature_2m) || !fresh.hourly?.time?.length || !fresh.daily?.time?.length) throw Error()
        if (cancelled) return
        fresh.saved = Date.now(); setData(fresh); setFailed(false)
        try { localStorage.setItem(cacheKey, JSON.stringify(fresh)) } catch { /* cache is optional */ }
      } catch { if (!cancelled) setFailed(true) }
    }
    load()
    const timer = setInterval(load, 15 * 60000)
    return () => { cancelled = true; clearInterval(timer); abort.abort() }
  }, [])
  const [Icon, condition] = weatherInfo(data?.current?.weather_code, data?.current?.is_day)
  const temp = (v) => Number.isFinite(v) ? Math.round(v) + '°' : '—'
  const hours = data ? data.hourly.time.map((t,i) => ({ t, i })).filter(h => h.t * 1000 > +now).slice(0, 5) : []
  const time = format(now, { hour: 'numeric', minute: '2-digit', hour12: true }).split(' ')
  const stale = data && (+now - data.current.time * 1000 > 90 * 60000)
  return <section className="weather" aria-label="Chicago weather and time">
    <header className="weather-head"><span className="place"><MapPin size={16}/> Lakeview, Chicago</span><span className="date-top">{format(now, {weekday:'short', month:'short', day:'numeric'})}</span></header>
    <div className="weather-main">
      <div className="clock"><div className="clock-line">{time[0]}<span>{time[1]}</span></div><div className="clock-caption">Central time</div></div>
      <div className="conditions"><div className="temp"><Icon strokeWidth={1.35}/><strong>{temp(data?.current?.temperature_2m)}</strong></div>
        <div className="condition-name">{data ? condition : failed ? 'Weather unavailable' : 'Loading weather…'}</div>
        {data && <div className="hi-lo">H {temp(data.daily.temperature_2m_max[0])} <span>·</span> L {temp(data.daily.temperature_2m_min[0])}</div>}
      </div>
    </div>
    <div className="hourly">{hours.map(({t,i}) => {
      const [Glyph, description] = weatherInfo(data.hourly.weather_code[i], data.hourly.is_day[i])
      return <div className="hour" key={t}><span>{format(t * 1000, {hour:'numeric'})}</span><div><Glyph size={19} aria-label={description}/><b>{temp(data.hourly.temperature_2m[i])}</b></div></div>
    })}</div>
    <div className="weather-source"><span>{failed || stale ? data ? 'Last available forecast · ' + format(data.current.time * 1000, {weekday:'short',hour:'numeric',minute:'2-digit'}) : 'Retrying automatically' : 'Hourly forecast'}</span><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></div>
  </section>
}
