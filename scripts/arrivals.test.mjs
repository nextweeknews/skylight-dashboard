import test from 'node:test'
import assert from 'node:assert/strict'
import { board, countdown } from '../src/arrivals.js'
import { stations } from '../src/stops.js'

const now = Date.UTC(2026, 11, 3, 18)
const [wellington, george, mildred] = stations
const min = m => now + m * 60000
const train = (run, m, extra = {}) => ({ route: 'Brn', run, dest: 'Kimball', due: min(m), approaching: false, delayed: false, ...extra })
const data = rows => ({ trains: { at: now, rows }, buses: { at: now, rows: [
  { route: '8', stop: '5765', dest: '79th', due: min(4), delayed: false },
  { route: '76', stop: '11029', dest: 'Diversey/Lake Shore', due: min(6), delayed: false },
] } })

test('lists at most six trains, soonest first as sent by the host', () => {
  const { rows } = board(data([1, 3, 5, 7, 9, 11, 13].map((m, i) => train(String(400 + i), m))), wellington, now)
  assert.equal(rows.length, 6)
  assert.deepEqual(rows.map(r => r.time.big), ['Due', '3', '5', '7', '9', '11'])
  assert.equal(rows[0].line, 'Brown Line')
})

test('splits buses by route for each stop header', () => {
  assert.deepEqual(board(data([]), george, now).rows.map(r => r.dest), ['79th'])
  assert.deepEqual(board(data([]), mildred, now).rows.map(r => r.line), ['#76 Diversey'])
})

test('drops trains that already left and reports empty stops', () => {
  assert.deepEqual(board(data([train('401', -2)]), wellington, now), { message: 'No tracked trains' })
})

test('explains a missing or stale feed instead of showing old times', () => {
  assert.deepEqual(board({ trains: data([]).trains }, george, now), { message: 'Arrival times unavailable' })
  assert.deepEqual(board(data([train('401', 5)]), wellington, now + 4 * 60000), { message: 'Arrival times unavailable' })
  assert.deepEqual(board(null, wellington, now), { message: 'Arrival times unavailable' })
})

test('uses CTA wording for approaching and delayed vehicles', () => {
  assert.deepEqual(countdown(train('401', 4, { approaching: true }), now), { big: 'Due', unit: '' })
  assert.deepEqual(countdown(train('401', 8, { delayed: true }), now), { big: 'Delayed', unit: '' })
  assert.deepEqual(countdown(train('401', 12), now), { big: '12', unit: 'min' })
})
