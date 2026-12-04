import test from 'node:test'
import assert from 'node:assert/strict'
import { bearing, buildDays, currentFrom, feelsLike, hoursFrom, nwsLook, periodsFor, sunPath, sunTimes, tempColor, windMph, HORIZON } from '../src/weather-data.js'

const now = Date.parse('2026-12-03T14:05:00-06:00')
const ICON = 'https://api.weather.gov/icons/land/'

test('reads NWS icons, preferring the most significant condition', () => {
  assert.deepEqual(nwsLook(ICON + 'night/bkn?size=small', 'Mostly Cloudy'), { kind: 'cloud', icon: 'cloud', isDay: false, label: 'Mostly Cloudy' })
  assert.equal(nwsLook(ICON + 'night/bkn/rain,100?size=medium', 'Mostly Cloudy then Rain').kind, 'rain')
  assert.equal(nwsLook(ICON + 'day/skc', 'Sunny').icon, 'sun')
  assert.equal(nwsLook(ICON + 'night/sct', 'Partly Cloudy').icon, 'moon-cloud')
  assert.equal(nwsLook(ICON + 'day/tsra_sct,40/rain,60', 'Chance T-storms').kind, 'thunder')
  assert.equal(nwsLook(ICON + 'day/rain_showers', 'Drizzle').kind, 'drizzle')
  assert.equal(nwsLook(ICON + 'night/rain,40', 'Chance Light Rain').kind, 'drizzle')
  assert.equal(nwsLook(ICON + 'day/rain,80', 'Rain').kind, 'rain')
  // Observations sometimes arrive without an icon; fall back to the text.
  assert.deepEqual(nwsLook(null, 'Light Snow', false), { kind: 'snow', icon: 'snow', isDay: false, label: 'Light Snow' })
})

test('builds seven days from NWS hourly temperatures and day/night periods', () => {
  const hour = (iso, temperature, p = 0) => ({ startTime: iso, endTime: new Date(Date.parse(iso) + 3600000).toISOString(), temperature, icon: ICON + 'day/bkn', shortForecast: 'Mostly Cloudy', probabilityOfPrecipitation: { value: p } })
  const hourly = [hour('2026-12-03T15:00:00-06:00', 57), hour('2026-12-03T23:00:00-06:00', 49, 40), hour('2026-12-04T09:00:00-06:00', 52)]
  const periods = [
    { name: 'This Afternoon', startTime: '2026-12-03T14:00:00-06:00', isDaytime: true, temperature: 57, icon: ICON + 'day/bkn', shortForecast: 'Mostly Cloudy', probabilityOfPrecipitation: { value: 10 } },
    { name: 'Tonight', startTime: '2026-12-03T18:00:00-06:00', isDaytime: false, temperature: 48, icon: ICON + 'night/rain,100', shortForecast: 'Rain', probabilityOfPrecipitation: { value: 99 } },
    { name: 'Tuesday', startTime: '2026-12-08T06:00:00-06:00', isDaytime: true, temperature: 41, icon: ICON + 'day/snow', shortForecast: 'Snow', probabilityOfPrecipitation: { value: 70 } },
  ]
  const days = buildDays(hourly, periods, now)
  assert.deepEqual([days[0].label, days[0].hi, days[0].lo, days[0].chance], ['Today', 57, 49, 99])
  assert.equal(days[1].hi, 52)
  const tuesday = days.find(d => d.key === '2026-12-08')
  assert.deepEqual([tuesday.label, tuesday.hi, tuesday.look.kind], ['Tue', 41, 'snow'])
})

test('computes Lakeview sunrise and sunset within a couple of minutes', () => {
  const { sunrise, sunset } = sunTimes('2026-12-03')
  assert.ok(Math.abs(sunrise - Date.parse('2026-12-03T07:01:00-06:00')) < 3 * 60000, new Date(sunrise).toISOString())
  assert.ok(Math.abs(sunset - Date.parse('2026-12-03T16:19:00-06:00')) < 3 * 60000, new Date(sunset).toISOString())
  const june = sunTimes('2026-06-21')
  assert.ok(Math.abs(june.sunrise - Date.parse('2026-06-21T05:15:00-05:00')) < 4 * 60000, new Date(june.sunrise).toISOString())
})

test('traces the sun peaking at solar noon, low in winter and high in summer', () => {
  const dec = sunPath('2026-12-03'), june = sunPath('2026-06-21')
  // Solar noon in Lakeview: about 11:41 CST in early December (the sun runs about 10 minutes fast then), 12:51 CDT at the June solstice.
  assert.ok(Math.abs(dec.noon - Date.parse('2026-12-03T11:41:00-06:00')) < 3 * 60000, new Date(dec.noon).toISOString())
  assert.ok(Math.abs(june.noon - Date.parse('2026-06-21T12:51:00-05:00')) < 3 * 60000, new Date(june.noon).toISOString())
  // Peak elevation is 90° − latitude + declination: about 26° now, 72° at midsummer.
  assert.ok(Math.abs(dec.elevation(dec.noon) - 26) < 1.5, String(dec.elevation(dec.noon)))
  assert.ok(Math.abs(june.elevation(june.noon) - 71.6) < 1, String(june.elevation(june.noon)))
  assert.ok(dec.elevation(dec.noon) > dec.elevation(dec.noon - 1800000) && dec.elevation(dec.noon) > dec.elevation(dec.noon + 1800000))
  // The curve meets the horizon line exactly at the computed sunrise and sunset.
  const { sunrise, sunset } = sunTimes('2026-12-03')
  assert.ok(Math.abs(dec.elevation(sunrise) - HORIZON) < .05 && Math.abs(dec.elevation(sunset) - HORIZON) < .05)
})

test('colors temperatures from cold blue to hot red', () => {
  assert.equal(tempColor(55), 'rgb(48,209,88)')
})

test('matches NWS day and evening narratives to a date', () => {
  const periods = [
    { name: 'Overnight', startTime: '2026-12-03T01:00:00-06:00', isDaytime: false },
    { name: 'Thursday', startTime: '2026-12-03T06:00:00-06:00', isDaytime: true },
    { name: 'Thursday Night', startTime: '2026-12-03T18:00:00-06:00', isDaytime: false },
  ]
  const { day, night } = periodsFor('2026-12-03', periods)
  assert.deepEqual([day.name, night.name], ['Thursday', 'Thursday Night'])
})

test('current conditions come from the Lakeview grid forecast for this hour', () => {
  const hour = { startTime: '2026-12-03T14:00:00-06:00', endTime: '2026-12-03T15:00:00-06:00', temperature: 30, isDaytime: true,
    icon: ICON + 'day/ovc', shortForecast: 'Cloudy', windSpeed: '15 mph', windDirection: 'SW', relativeHumidity: { value: 70 } }
  const c = currentFrom([hour], now)
  assert.deepEqual([c.temp, c.look.label, c.mph, c.dir, c.humidity, Math.round(c.feels)], [30, 'Cloudy', 15, 'SW', 70, 19])
  assert.equal(c.bearing, 225)
  assert.deepEqual([bearing('N'), bearing('SSW'), bearing('calm')], [0, 202.5, null])
  assert.equal(windMph('5 to 15 mph'), 15)
  assert.equal(Math.round(feelsLike(90, 5, 60)), 100)
  assert.equal(feelsLike(65, 20, 50), 65)
})

test('lists the hourly strip from now, with sunset slotted in at its minute', () => {
  const hourly = Array.from({ length: 30 }, (_, i) => {
    const start = Date.parse('2026-12-03T14:00:00-06:00') + i * 3600000
    return { startTime: new Date(start).toISOString(), endTime: new Date(start + 3600000).toISOString(), temperature: 40 - i, isDaytime: true,
      icon: ICON + 'day/rain,30', shortForecast: 'Chance Rain', probabilityOfPrecipitation: { value: 30 } }
  })
  const items = hoursFrom(hourly, now)
  assert.equal(items.filter(h => !h.sun).length, 24)
  assert.deepEqual([items[0].label, items[0].temp, items[1].label, items[1].chance], ['Now', 40, '3PM', 30])
  const sunset = items.findIndex(h => h.sun === 'sunset')
  assert.match(items[sunset].label, /^4:\d\dPM$/)
  assert.equal(items[sunset - 1].label, '4PM')
  assert.ok(items.some(h => h.sun === 'sunrise'))
  assert.deepEqual(hoursFrom([], now), [])
})
