import test from 'node:test'
import assert from 'node:assert/strict'
import { readAgenda } from '../src/agenda-data.js'
import { allDayBars, colorFor, darkShades, PALETTE, timedBlocks, weekDays } from '../src/week-layout.js'

// Thursday, Dec 3 2026 in Chicago (UTC-6).
const at = (day, time) => Date.parse(`2026-12-${day}T${time}:00-06:00`)
const timed = (title, day, from, to, extra = {}) => ({ title, day: `2026-12-${day}`, start: at(day, from), end: at(day, to), allDay: false, ...extra })
const days = weekDays('2026-12-03')

test('weeks run Sunday to Saturday, like Apple Calendar', () => {
  assert.deepEqual(days, ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
  assert.equal(weekDays('2026-11-29')[0], '2026-11-29')
  assert.equal(weekDays('2026-12-03', 1)[0], '2026-12-06')
})

test('overlapping events share the day side by side; later ones reuse free columns', () => {
  const thursday = timedBlocks([
    timed('A', '03', '10:00', '11:00'), timed('B', '03', '10:30', '12:00'),
    timed('C', '03', '11:00', '11:30'), timed('D', '03', '14:00', '15:00'),
  ], days)[4]
  const by = Object.fromEntries(thursday.map(b => [b.event.title, b]))
  assert.deepEqual([by.A.top, by.A.bottom], [600, 660])
  assert.deepEqual([by.A.col, by.B.col, by.C.col], [0, 1, 0])
  assert.equal(by.A.cols, 2)
  assert.deepEqual([by.D.col, by.D.cols], [0, 1])
})

test('an overnight event is split across both days', () => {
  const blocks = timedBlocks([timed('Late', '03', '22:00', '23:59', { end: at('04', '02:00') })], days)
  assert.deepEqual([blocks[4][0].top, blocks[4][0].bottom, blocks[4][0].continues], [1320, 1440, true])
  assert.deepEqual([blocks[5][0].top, blocks[5][0].bottom, blocks[5][0].continued], [0, 120, true])
})

test('very short events still get a tappable block', () => {
  assert.equal(timedBlocks([timed('Ping', '03', '09:00', '09:00')], days)[4][0].bottom, 565)
})

test('all-day events span their days and stack into lanes', () => {
  const allDay = (title, from, to) => ({ title, day: `2026-12-${from}`, start: at(from, '00:00'), end: at(to, '00:00'), allDay: true })
  const bars = allDayBars([allDay('Trip', '01', '04'), allDay('Holiday', '03', '04'), allDay('Next', '05', '06')], days)
  assert.deepEqual(bars.map(b => [b.event.title, b.from, b.to, b.lane]), [['Trip', 2, 4, 0], ['Holiday', 4, 4, 1], ['Next', 6, 6, 0]])
})

test('calendars keep Apple colors from the feed, with defaults otherwise', () => {
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Family', 'X-APPLE-CALENDAR-COLOR:#ff2968ff', 'BEGIN:VEVENT', 'UID:a',
    'DTSTART:20261204T160000Z', 'DTEND:20261204T170000Z', 'SUMMARY:Dinner', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const [row] = readAgenda(ics, new Date('2026-12-03T06:00:00Z'), 21, 'Calendar')
  assert.equal(row.color, '#FF2968')
  const color = colorFor([row, { calendar: 'Work' }, { calendar: 'Home' }, { calendar: 'Blue', color: PALETTE[0] }])
  assert.equal(color({ calendar: 'Family' }), '#FF2968')
  // Defaults skip colors other calendars already publish.
  assert.deepEqual([color({ calendar: 'Home' }), color({ calendar: 'Work' })], [PALETTE[1], PALETTE[3]])
  assert.deepEqual(darkShades('#FF2968'), { fill: 'rgba(255,41,104,0.32)', bar: '#FF2968', text: 'rgb(255,137,172)' })
})
