import { dayKey, zone } from './agenda-data.js'

export const LATITUDE = '41.936', LONGITUDE = '-87.650'
// National Weather Service Chicago office grid cell for Lakeview (from api.weather.gov/points/41.936,-87.65).
export const NWS_FORECAST = 'https://api.weather.gov/gridpoints/LOT/75,76/forecast'
export const NWS_ALERTS = 'https://api.weather.gov/alerts/active?point=41.936,-87.65'

export const forecastQuery = new URLSearchParams({
  latitude: LATITUDE, longitude: LONGITUDE, timezone: zone, timeformat: 'unixtime',
  temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', precipitation_unit: 'inch',
  current: 'temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
  minutely_15: 'precipitation,snowfall,precipitation_probability', forecast_minutely_15: '6',
  hourly: 'temperature_2m,weather_code,is_day,precipitation_probability',
  daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,' +
    'wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,uv_index_max,sunrise,sunset',
  forecast_days: '8',
})

const at = (ms, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(ms)
/** "2:15 PM", or "2 PM" on the hour, as Apple Weather writes times. */
export const clockTime = ms => at(ms, { hour: 'numeric', minute: '2-digit' }).replace(':00 ', ' ')

/** Apple Weather's wording and icon for a WMO weather code. */
export function describe(code, isDay = true) {
  const day = Boolean(isDay)
  if (code === 0) return { label: day ? 'Sunny' : 'Clear', icon: day ? 'sun' : 'moon' }
  if (code === 1) return { label: day ? 'Mostly Sunny' : 'Mostly Clear', icon: day ? 'sun-cloud' : 'moon-cloud' }
  if (code === 2) return { label: 'Partly Cloudy', icon: day ? 'sun-cloud' : 'moon-cloud' }
  if (code === 3) return { label: 'Cloudy', icon: 'cloud' }
  if (code === 45 || code === 48) return { label: 'Foggy', icon: 'fog' }
  if (code >= 51 && code <= 55) return { label: 'Drizzle', icon: 'drizzle' }
  if (code === 56 || code === 57) return { label: 'Freezing Drizzle', icon: 'sleet' }
  if (code === 61 || code === 63) return { label: 'Rain', icon: 'rain' }
  if (code === 65) return { label: 'Heavy Rain', icon: 'rain' }
  if (code === 66 || code === 67) return { label: 'Freezing Rain', icon: 'sleet' }
  if (code === 71) return { label: 'Flurries', icon: 'snow' }
  if (code === 73 || code === 77) return { label: 'Snow', icon: 'snow' }
  if (code === 75) return { label: 'Heavy Snow', icon: 'snow' }
  if (code >= 80 && code <= 82) return { label: code === 82 ? 'Heavy Showers' : 'Showers', icon: 'rain' }
  if (code === 85 || code === 86) return { label: 'Snow Showers', icon: 'snow' }
  if (code >= 95) return { label: 'Thunderstorms', icon: 'thunder' }
  return { label: 'Unavailable', icon: 'cloud' }
}

/** Sky gradient behind the panel, following Apple Weather's condition backgrounds. */
export function sky(code, isDay) {
  const { icon } = describe(code, isDay)
  const day = Boolean(isDay)
  const pick = {
    sun: ['#2A6FC9', '#5E9BE0'], moon: ['#0B1330', '#283764'],
    'sun-cloud': ['#3F78BC', '#7FA6D3'], 'moon-cloud': ['#161E33', '#38425E'],
    cloud: day ? ['#56636F', '#7F8B96'] : ['#22272F', '#3A414B'],
    fog: day ? ['#6E7780', '#9AA2A9'] : ['#2A2E33', '#474C52'],
    snow: day ? ['#57677D', '#8794A6'] : ['#262E3A', '#454E5D'],
  }[icon] || (day ? ['#45505C', '#69737E'] : ['#1C2128', '#323943'])
  return `linear-gradient(180deg, ${pick[0]} 0%, ${pick[1]} 100%)`
}

const STOPS = [[0, [94, 92, 230]], [25, [10, 132, 255]], [40, [100, 210, 255]], [55, [48, 209, 88]], [65, [255, 214, 10]], [75, [255, 159, 10]], [90, [255, 69, 58]]]
/** Color for a temperature (°F) on the 7-day range bars. */
export function tempColor(t) {
  if (t <= STOPS[0][0]) return `rgb(${STOPS[0][1]})`
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i], [a, ca] = STOPS[i - 1]
    if (t <= b) { const f = (t - a) / (b - a); return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * f))})` }
  }
  return `rgb(${STOPS[STOPS.length - 1][1]})`
}

/** Height (0–1) on Apple's light / moderate / heavy precipitation chart for a rate in inches per hour. */
export function intensity(rate) {
  if (rate <= 0) return 0
  if (rate <= 0.1) return rate / 0.1 / 3
  if (rate <= 0.3) return 1 / 3 + (rate - 0.1) / 0.2 / 3
  return Math.min(1, 2 / 3 + (rate - 0.3) / 0.7 / 3)
}

const WET = 0.002 // inches in 15 minutes
/** The next hour of 15-minute precipitation and Apple-style wording for it. */
export function nextHour(minutely, now) {
  if (!minutely?.time?.length) return null
  const points = minutely.time.map((t, i) => ({ t: t * 1000, amount: minutely.precipitation[i] || 0, snow: (minutely.snowfall?.[i] || 0) > 0, chance: minutely.precipitation_probability?.[i] }))
    .filter(p => p.t > now - 15 * 60000).slice(0, 5)
  if (points.length < 2) return null
  const wet = points.map(p => p.amount >= WET)
  const kind = points.some((p, i) => wet[i] && p.snow) ? 'Snow' : 'Rain'
  const start = p => Math.max(now, p.t - 15 * 60000)
  let summary
  if (!wet.some(Boolean)) summary = 'No precipitation expected in the next hour.'
  else if (wet.every(Boolean)) summary = `${kind} for the next hour.`
  else if (wet[0]) summary = `${kind} stopping around ${clockTime(start(points[wet.indexOf(false)]))}.`
  else summary = `${kind} likely starting around ${clockTime(start(points[wet.indexOf(true)]))}.`
  return { summary, points: points.map(p => ({ ...p, level: intensity(p.amount * 4) })), wet: wet.some(Boolean) }
}

/** The NWS day and night narratives for a Chicago date. */
export function periodsFor(day, periods = []) {
  const on = periods.filter(p => dayKey(Date.parse(p.startTime)) === day)
  const nights = on.filter(p => !p.isDaytime)
  return {
    day: on.find(p => p.isDaytime),
    night: nights.find(p => Number(at(Date.parse(p.startTime), { hour: 'numeric', hourCycle: 'h23' })) >= 12) || nights[0],
  }
}

const RANK = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 }
/** Active NWS alerts, most severe first. */
export function readAlerts(json) {
  return (json?.features || []).map(f => f.properties).filter(p => p && p.status === 'Actual')
    .map(p => ({ id: p.id, event: p.event, headline: p.headline, severity: p.severity || 'Unknown', ends: Date.parse(p.ends || p.expires) || null,
      description: p.description || '', instruction: p.instruction || '', sender: p.senderName || 'National Weather Service' }))
    .sort((a, b) => (RANK[a.severity] ?? 4) - (RANK[b.severity] ?? 4))
}

/** Compass point for a wind direction in degrees. */
export const compass = deg => Number.isFinite(deg) ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8] : ''
