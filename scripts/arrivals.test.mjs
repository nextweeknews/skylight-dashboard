import test from 'node:test'
import assert from 'node:assert/strict'
import { board, byDirection, countdown } from '../src/arrivals.js'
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

test('combines both sides of a corner, soonest first, at most four buses with their direction', () => {
  const bus = (stop, m, vehicle, dest) => ({ route: '8', stop, dest, due: min(m), vehicle, delayed: false })
  const rows = [
    bus('5963', 9, '1301', 'Waveland/Broadway'), bus('5765', 2, '1402', '79th'), bus('5963', 17, '1303', 'Waveland/Broadway'),
    bus('5765', 8, '1404', '79th'), bus('5765', 8, '1405', '79th'), bus('5963', 23, '1306', 'Waveland/Broadway'),
    bus('9999', 3, '1407', 'Elsewhere'), bus('5765', 8, '1404', '79th'),
  ]
  const shown = board({ buses: { at: now, rows } }, george, now).rows
  assert.deepEqual(shown.map(r => [r.dir, r.time.big]), [['southbound', '2'], ['southbound', '8'], ['southbound', '8'], ['northbound', '9']])
})

test('keeps the first train the other way, last, when one direction fills the board', () => {
  const rows = [1, 3, 5, 7, 9, 11, 13, 15].map((m, i) => train(String(420 + i), m, { dest: 'Loop' }))
  rows.push(train('411', 18), train('513', 25, { route: 'P', dest: 'Linden' }))
  const shown = board(data(rows), wellington, now).rows
  assert.deepEqual(shown.map(r => r.dest), ['Loop', 'Loop', 'Loop', 'Loop', 'Loop', 'Kimball'])
  assert.deepEqual(shown.map(r => r.time.big), ['Due', '3', '5', '7', '9', '18'])
})

test('lists Purple Line trains alongside the Brown Line', () => {
  const shown = board(data([train('512', 4, { route: 'P', dest: 'Loop' }), train('411', 6)]), wellington, now).rows
  assert.deepEqual(shown.map(r => r.line), ['Purple Line', 'Brown Line'])
})

test('keeps a bus the other way when one direction fills the corner', () => {
  const bus = (stop, m) => ({ route: '76', stop, dest: stop === '11029' ? 'Nature Museum' : 'Harlem', due: min(m) })
  const shown = board({ buses: { at: now, rows: [bus('11029', 2), bus('11029', 5), bus('11029', 9), bus('11029', 12), bus('14896', 20)] } }, mildred, now).rows
  assert.deepEqual(shown.map(r => [r.dir, r.time.big]), [['eastbound', '2'], ['eastbound', '5'], ['eastbound', '9'], ['westbound', '20']])
  // Nothing tracked the other way: the soonest four, all one direction.
  assert.equal(board({ buses: { at: now, rows: [2, 5, 9, 12, 15].map(m => bus('11029', m)) } }, mildred, now).rows.length, 4)
})

test('shows a bus listed at both sides of the street once, on the side matching its direction', () => {
  const rows = [
    { route: '8', stop: '5765', dest: 'Waveland/Broadway', due: min(5), vehicle: '1301', heading: 'northbound' },
    { route: '8', stop: '5963', dest: 'Waveland/Broadway', due: min(5), vehicle: '1301', heading: 'northbound' },
    { route: '8', stop: '5765', dest: '79th', due: min(7) },
    { route: '8', stop: '5963', dest: '79th', due: min(7) },
  ]
  const shown = board({ buses: { at: now, rows } }, george, now).rows
  assert.deepEqual(shown.map(r => [r.dir, r.dest]), [['northbound', 'Waveland/Broadway'], ['southbound', '79th']])
})

test('places page-fallback buses by their direction word', () => {
  const rows = [{ route: '76', stop: 'westbound', dest: 'Harlem', due: min(10) }, { route: '76', stop: 'eastbound', dest: 'Nature Museum', due: min(4) }]
  assert.deepEqual(board({ buses: { at: now, rows } }, mildred, now).rows.map(r => r.dir), ['eastbound', 'westbound'])
})

test('full-screen board lists each direction separately, soonest first', () => {
  const rows = [1, 3, 5, 7, 9, 11, 13, 15].map((m, i) => train(String(420 + i), m, { dest: 'Loop' }))
  rows.push(train('411', 18), train('513', 25, { route: 'P', dest: 'Linden' }))
  const { groups } = byDirection(data(rows), wellington, now, 6)
  assert.deepEqual(groups.map(g => [g.label, g.rows.length]), [['Toward the Loop', 6], ['Toward Kimball & Linden', 2]])
  assert.deepEqual(groups[1].rows.map(r => r.time.big), ['18', '25'])
  const buses = byDirection(data([]), george, now, 5).groups
  assert.deepEqual(buses.map(g => [g.label, g.rows.map(r => r.dest)]), [['Northbound', []], ['Southbound', ['79th']]])
  assert.deepEqual(byDirection(null, george, now, 5), { message: 'Arrival times unavailable' })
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
