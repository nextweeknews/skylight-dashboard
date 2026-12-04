import { dayKey, zone } from './agenda-data.js'

export const LATITUDE = 41.936, LONGITUDE = -87.65
const NWS = 'https://api.weather.gov'
// National Weather Service Chicago office 2.5 km forecast grid cell covering Lakeview.
export const NWS_FORECAST = NWS + '/gridpoints/LOT/75,76/forecast'
export const NWS_HOURLY = NWS + '/gridpoints/LOT/75,76/forecast/hourly'
/** Active warnings the National Weather Service issues as storm-based polygons (watches and advisories go by county or zone). */
export const NWS_WARNINGS = NWS + '/alerts/active?status=actual&message_type=alert,update&event=' + encodeURIComponent(['Tornado Warning', 'Extreme Wind Warning',
  'Severe Thunderstorm Warning', 'Flash Flood Warning', 'Flood Warning', 'Snow Squall Warning', 'Dust Storm Warning', 'Special Marine Warning'].join(','))

const DAY = 86400000
const at = (ms, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(ms)
/** "2:15 PM", or "2 PM" on the hour, as Apple Weather writes times. */
export const clockTime = ms => at(ms, { hour: 'numeric', minute: '2-digit' }).replace(':00 ', ' ')

const CODES = {
  skc: 'clear', few: 'clear', hot: 'clear', cold: 'clear', sct: 'partly', bkn: 'cloud', ovc: 'cloud',
  wind_skc: 'clear', wind_few: 'clear', wind_sct: 'partly', wind_bkn: 'cloud', wind_ovc: 'cloud',
  rain: 'rain', rain_showers: 'rain', rain_showers_hi: 'rain', tsra: 'thunder', tsra_sct: 'thunder', tsra_hi: 'thunder',
  tornado: 'thunder', hurricane: 'thunder', tropical_storm: 'thunder', snow: 'snow', blizzard: 'snow',
  rain_snow: 'sleet', rain_sleet: 'sleet', snow_sleet: 'sleet', sleet: 'sleet', fzra: 'sleet', rain_fzra: 'sleet', snow_fzra: 'sleet',
  fog: 'fog', haze: 'fog', smoke: 'fog', dust: 'fog',
}
const WEIGHT = { thunder: 7, snow: 6, sleet: 5, rain: 4, drizzle: 3, fog: 2, cloud: 1, partly: 0.5, clear: 0 }
function fromText(text) {
  const t = text.toLowerCase()
  if (/thunder|t-storm/.test(t)) return 'thunder'
  if (/freezing|sleet|wintry/.test(t)) return 'sleet'
  if (/snow|flurr/.test(t)) return 'snow'
  if (/drizzle|light rain/.test(t)) return 'drizzle'
  if (/rain|shower/.test(t)) return 'rain'
  if (/fog|haze|smoke|mist/.test(t)) return 'fog'
  if (/partly|mostly sunny|mostly clear/.test(t)) return 'partly'
  if (/cloud|overcast/.test(t)) return 'cloud'
  if (/sunny|clear|fair/.test(t)) return 'clear'
  return null
}

/** Condition kind, Apple-style icon name and day/night from an NWS icon URL and its forecast text. */
export function nwsLook(icon, text = '', dayFallback = true) {
  const m = /\/icons\/land\/(day|night)\/([^?]+)/.exec(icon || '')
  const isDay = m ? m[1] === 'day' : Boolean(dayFallback)
  const kinds = m ? m[2].split('/').map(s => CODES[s.split(',')[0]]).filter(Boolean) : []
  let kind = kinds.sort((a, b) => WEIGHT[b] - WEIGHT[a])[0] || fromText(text) || 'cloud'
  // Apple Weather draws light rain with its drizzle symbol.
  if (kind === 'rain' && /drizzle|light rain/i.test(text)) kind = 'drizzle'
  const icon_ = kind === 'clear' ? (isDay ? 'sun' : 'moon') : kind === 'partly' ? (isDay ? 'sun-cloud' : 'moon-cloud') : kind
  return { kind, icon: icon_, isDay, label: text || { clear: isDay ? 'Sunny' : 'Clear', partly: 'Partly Cloudy', cloud: 'Cloudy' }[kind] || '' }
}

/** Sky gradient behind the panel, following Apple Weather's condition backgrounds. */
export function sky(kind, isDay) {
  const pick = isDay ? {
    clear: ['#2A6FC9', '#6BA6E6'], partly: ['#3C75BA', '#86AEDA'], cloud: ['#5B6876', '#8792A0'], fog: ['#6E7780', '#9EA6AD'],
    snow: ['#5E6E84', '#8F9CAE'], thunder: ['#353C47', '#56606C'],
  }[kind] : {
    clear: ['#0A1230', '#26355F'], partly: ['#121A30', '#323D5A'], cloud: ['#1F242C', '#3A414B'], fog: ['#272B30', '#454A50'],
    snow: ['#232B37', '#434C5B'], thunder: ['#14171C', '#2B3038'],
  }[kind]
  const [a, b] = pick || (isDay ? ['#46515E', '#6B7581'] : ['#1A1F26', '#323942'])
  return `linear-gradient(180deg, ${a} 0%, ${b} 100%)`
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

/** The NWS day and night narratives for a Chicago date. */
export function periodsFor(day, periods = []) {
  const on = periods.filter(p => dayKey(Date.parse(p.startTime)) === day)
  const nights = on.filter(p => !p.isDaytime)
  return {
    day: on.find(p => p.isDaytime),
    night: nights.find(p => Number(at(Date.parse(p.startTime), { hour: 'numeric', hourCycle: 'h23' })) >= 12) || nights[0],
  }
}

const pop = p => p?.probabilityOfPrecipitation?.value ?? 0

/**
 * Seven days starting today. Highs and lows are the warmest and coolest NWS hourly temperatures left on each date;
 * days beyond the hourly forecast use the day and night periods.
 */
export function buildDays(hourly = [], periods = [], now) {
  const noon = Date.parse(dayKey(now) + 'T12:00:00Z')
  return Array.from({ length: 7 }, (_, i) => {
    const key = dayKey(noon + i * DAY)
    const hours = hourly.filter(h => dayKey(Date.parse(h.startTime)) === key && Date.parse(h.endTime) > now)
    const { day, night } = periodsFor(key, periods)
    const temps = hours.map(h => h.temperature)
    if (!hours.length) { if (day) temps.push(day.temperature); if (night) temps.push(night.temperature) }
    const lead = day || night
    const look = lead ? nwsLook(lead.icon, lead.shortForecast) : hours.length ? nwsLook(hours[Math.floor(hours.length / 2)].icon, hours[Math.floor(hours.length / 2)].shortForecast) : null
    return {
      i, key, look, day, night, label: i === 0 ? 'Today' : at(noon + i * DAY, { weekday: 'short' }),
      hi: temps.length ? Math.max(...temps) : null, lo: temps.length ? Math.min(...temps) : null,
      chance: Math.max(0, ...hours.map(pop), pop(day), pop(night)),
    }
  }).filter(d => d.look)
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
/** Degrees for an NWS compass direction such as "SSW" (the direction the wind comes from). */
export const bearing = dir => POINTS.includes(dir) ? POINTS.indexOf(dir) * 22.5 : null

/** Wind speed in mph from NWS text such as "10 mph" or "5 to 15 mph" (the higher figure). */
export const windMph = text => Math.max(0, ...(String(text || '').match(/\d+/g) || []).map(Number))

/** NWS "feels like": wind chill at 50°F and below with wind over 3 mph, heat index at 80°F and above. */
export function feelsLike(t, mph, rh) {
  if (t <= 50 && mph > 3) return 35.74 + 0.6215 * t - 35.75 * mph ** 0.16 + 0.4275 * t * mph ** 0.16
  if (t >= 80 && rh != null) {
    return -42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh - 0.00683783 * t * t - 0.05481717 * rh * rh +
      0.00122874 * t * t * rh + 0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh
  }
  return t
}

/** NWS dew point (reported in °C) in °F. */
const dewF = d => Number.isFinite(d?.value) ? (d.unitCode === 'wmoUnit:degF' ? d.value : d.value * 9 / 5 + 32) : null

/** Current conditions for Lakeview: the NWS grid forecast for the hour in progress. */
export function currentFrom(hourly = [], now) {
  const h = hourly.find(p => Date.parse(p.startTime) <= now && Date.parse(p.endTime) > now) || hourly.find(p => Date.parse(p.endTime) > now)
  if (!h) return null
  const mph = windMph(h.windSpeed), humidity = h.relativeHumidity?.value ?? null
  return { temp: h.temperature, look: nwsLook(h.icon, h.shortForecast, h.isDaytime), feels: feelsLike(h.temperature, mph, humidity), mph,
    dir: h.windDirection, bearing: bearing(h.windDirection), humidity, dew: dewF(h.dewpoint) }
}

const compact = text => text.replace(' ', '')

/**
 * Apple Weather's hourly strip: "Now", then the next hours from the NWS grid, with sunrise and sunset slotted in
 * at their minute.
 */
export function hoursFrom(hourly = [], now, count = 24) {
  const start = hourly.findIndex(p => Date.parse(p.endTime) > now)
  if (start < 0) return []
  const hours = hourly.slice(start, start + count)
  const items = hours.map((h, i) => {
    const t = Date.parse(h.startTime)
    return { at: i ? t : now, label: i ? compact(at(t, { hour: 'numeric' })) : 'Now', look: nwsLook(h.icon, h.shortForecast, h.isDaytime), temp: h.temperature, chance: pop(h) }
  })
  const end = Date.parse(hours[hours.length - 1].endTime)
  for (const key of [dayKey(now), dayKey(now + DAY)]) {
    for (const [sun, t] of Object.entries(sunTimes(key))) {
      if (t > now && t < end) items.push({ at: t, label: compact(at(t, { hour: 'numeric', minute: '2-digit' })), sun })
    }
  }
  return items.sort((a, b) => a.at - b.at)
}

/** NOAA's sunrise equation: sunrise and sunset (epoch ms) for a Chicago date at Lakeview. */
/** The sun's transit (as a Julian date) and declination for a calendar day: the NOAA approximation sunrise and the sun path share. */
function solar(key, lon) {
  const rad = Math.PI / 180
  const n = Date.parse(key + 'T12:00:00Z') / DAY + 2440587.5 - 2451545
  const meanNoon = n - lon / 360
  const M = (357.5291 + 0.98560028 * meanNoon) % 360
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad)
  const lambda = (M + C + 180 + 102.9372) % 360
  return { transit: 2451545 + meanNoon + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad), decl: Math.asin(Math.sin(lambda * rad) * Math.sin(23.4397 * rad)) }
}
const julianMs = jd => (jd - 2440587.5) * DAY
/** Sunrise and sunset: the sun's upper edge on the horizon, refraction included (−0.833°). */
export const HORIZON = -0.833

export function sunTimes(key, lat = LATITUDE, lon = LONGITUDE) {
  const rad = Math.PI / 180
  const { transit, decl } = solar(key, lon)
  const hour = Math.acos((Math.sin(HORIZON * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl))) / rad
  return { sunrise: julianMs(transit - hour / 360), sunset: julianMs(transit + hour / 360) }
}

/** The sun through a calendar day: solar noon, and its elevation in degrees at any moment (negative below the horizon). */
export function sunPath(key, lat = LATITUDE, lon = LONGITUDE) {
  const rad = Math.PI / 180
  const { transit, decl } = solar(key, lon), noon = julianMs(transit)
  const elevation = ms => Math.asin(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos((ms - noon) / DAY * 2 * Math.PI)) / rad
  return { noon, elevation }
}

/** Each forecast hour of a calendar day, for the day sheet's precipitation chart: [{ hour (0–23), chance }]. */
export function dayChances(hourly = [], key) {
  return hourly.filter(h => dayKey(Date.parse(h.startTime)) === key)
    .map(h => ({ hour: Number(at(Date.parse(h.startTime), { hour: 'numeric', hourCycle: 'h23' })), chance: pop(h) }))
}

/** Web Mercator, as map tiles and the radar's EPSG:3857 images use it: world pixels at a zoom level, and metres. */
const EARTH = 20037508.34
export const mercator = (lat, lon) => ({ x: lon * EARTH / 180, y: Math.log(Math.tan((90 + lat) * Math.PI / 360)) * EARTH / Math.PI })
export const metresPerPixel = zoom => 2 * EARTH / (256 * 2 ** zoom)
