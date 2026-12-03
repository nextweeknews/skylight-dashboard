import assert from 'node:assert/strict'
import test from 'node:test'
import {readAgenda} from '../src/agenda-data.js'

test('each iCloud feed uses its own calendar name, including overlapping events', () => {
  const now = new Date('2026-12-03T06:00:00Z')
  function feed(name, title) {
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Calendar test//EN','X-WR-CALNAME:' + name,
      'BEGIN:VEVENT','UID:shared-id','DTSTART:20261204T160000Z','DTEND:20261204T170000Z',
      'SUMMARY:' + title,'DESCRIPTION:private notes','END:VEVENT','END:VCALENDAR'].join('\r\n')
  }
  const rows = ['North','South'].flatMap(name => readAgenda(feed(name, 'Appointment'),now,21,'Calendar'))
  assert.equal(rows.length,2)
  assert.deepEqual(rows.map(row => row.calendar),['North','South'])
  assert.equal(rows[0].start, Date.parse('2026-12-04T16:00:00Z'))
  assert.doesNotMatch(JSON.stringify(rows), /shared-id|private notes/)
  assert.equal(readAgenda(feed('North','Lunch'),now)[0].calendar,undefined)
})
