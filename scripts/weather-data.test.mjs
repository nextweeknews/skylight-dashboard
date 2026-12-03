import test from 'node:test'
import assert from 'node:assert/strict'
import { compass, describe, intensity, nextHour, periodsFor, readAlerts, tempColor } from '../src/weather-data.js'

const now = Date.parse('2026-12-03T14:05:00-06:00')
const slot = m => Math.floor((now + m * 60000) / 1000)
const minutely = amounts => ({ time: [0, 15, 30, 45, 60].map(slot), precipitation: amounts, snowfall: [0, 0, 0, 0, 0], precipitation_probability: [0, 0, 0, 0, 0] })

test('uses Apple Weather wording for conditions, day and night', () => {
  assert.deepEqual(describe(0, 1), { label: 'Sunny', icon: 'sun' })
  assert.deepEqual(describe(0, 0), { label: 'Clear', icon: 'moon' })
  assert.equal(describe(3, 0).label, 'Cloudy')
  assert.equal(describe(75, 1).label, 'Heavy Snow')
  assert.equal(describe(96, 1).icon, 'thunder')
})

test('summarizes the next hour of precipitation', () => {
  assert.equal(nextHour(minutely([0, 0, 0, 0, 0]), now).summary, 'No precipitation expected in the next hour.')
  assert.equal(nextHour(minutely([0, 0, 0.01, 0.02, 0.02]), now).summary, 'Rain likely starting around 2:20 PM.')
  assert.equal(nextHour(minutely([0.01, 0.01, 0, 0, 0]), now).summary, 'Rain stopping around 2:20 PM.')
  assert.equal(nextHour(minutely([0.01, 0.01, 0.01, 0.01, 0.01]), now).summary, 'Rain for the next hour.')
  const snowy = { ...minutely([0, 0.01, 0.01, 0.01, 0.01]), snowfall: [0, 0.1, 0.1, 0.1, 0.1] }
  assert.match(nextHour(snowy, now).summary, /^Snow likely starting/)
})

test('scales precipitation onto light, moderate and heavy bands', () => {
  assert.equal(intensity(0), 0)
  assert.equal(intensity(0.1), 1 / 3)
  assert.equal(intensity(0.3), 2 / 3)
  assert.equal(intensity(5), 1)
})

test('colors temperatures from cold blue to hot red', () => {
  assert.equal(tempColor(-10), 'rgb(94,92,230)')
  assert.equal(tempColor(55), 'rgb(48,209,88)')
  assert.equal(tempColor(100), 'rgb(255,69,58)')
})

test('matches NWS day and evening narratives to a date', () => {
  const periods = [
    { name: 'Overnight', startTime: '2026-12-03T01:00:00-06:00', isDaytime: false },
    { name: 'Thursday', startTime: '2026-12-03T06:00:00-06:00', isDaytime: true },
    { name: 'Thursday Night', startTime: '2026-12-03T18:00:00-06:00', isDaytime: false },
    { name: 'Friday', startTime: '2026-12-04T06:00:00-06:00', isDaytime: true },
  ]
  const { day, night } = periodsFor('2026-12-03', periods)
  assert.deepEqual([day.name, night.name], ['Thursday', 'Thursday Night'])
  assert.equal(periodsFor('2026-12-04', periods).night, undefined)
})

test('reads active alerts, most severe first, skipping tests', () => {
  const alerts = readAlerts({ features: [
    { properties: { id: 'a', status: 'Actual', event: 'Wind Advisory', severity: 'Moderate', ends: '2026-12-03T18:00:00-06:00', senderName: 'NWS Chicago IL' } },
    { properties: { id: 'b', status: 'Actual', event: 'Tornado Warning', severity: 'Extreme', expires: '2026-12-03T15:00:00-06:00' } },
    { properties: { id: 'c', status: 'Test', event: 'Test Message', severity: 'Minor' } },
  ] })
  assert.deepEqual(alerts.map(a => a.event), ['Tornado Warning', 'Wind Advisory'])
  assert.equal(alerts[0].ends, Date.parse('2026-12-03T15:00:00-06:00'))
  assert.equal(alerts[1].sender, 'NWS Chicago IL')
  assert.deepEqual([compass(201), compass(0), compass(350)], ['S', 'N', 'N'])
})
