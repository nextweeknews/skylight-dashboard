import ICAL from 'ical.js'

export const zone = 'America/Chicago'
const dayFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
})
export const dayKey = (date) => {
  const parts = Object.fromEntries(dayFormat.formatToParts(date).map(p => [p.type, p.value]))
  return [parts.year, parts.month, parts.day].join('-')
}
const clockFormat = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
/** Chicago wall-clock minutes since midnight for an instant. */
export const minutesOfDay = (ms) => {
  const parts = Object.fromEntries(clockFormat.formatToParts(ms).map(p => [p.type, p.value]))
  return (Number(parts.hour) % 24) * 60 + Number(parts.minute)
}
/** The instant a Chicago calendar day (YYYY-MM-DD) begins. */
export const dayStart = (key) => {
  const [year, month, day] = key.split('-').map(Number)
  return wallTime({ year, month, day, hour: 0, minute: 0, second: 0 }, zone)
}
/** Apple stores a calendar's color as #RRGGBB or #RRGGBBAA. */
export const calendarColor = (value) => {
  const match = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(value || '').trim())
  return match ? '#' + match[1].toUpperCase() : undefined
}
const pad = (n) => String(n).padStart(2, '0')
const datePart = (t) => [t.year, pad(t.month), pad(t.day)].join('-')

// Floating ICS times use Chicago wall time, even when a build runner is in UTC.
function wallTime(t, tz) {
  const utc = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second)
  const format = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
  let value = utc
  for (let i = 0; i < 3; i++) {
    const offset = format.formatToParts(value).find(p => p.type === 'timeZoneName')?.value || 'GMT'
    const parts = /GMT([+-])(\d{2}):(\d{2})/.exec(offset)
    const minutes = parts ? (parts[1] === '+' ? 1 : -1) * (60 * Number(parts[2]) + Number(parts[3])) : 0
    const next = utc - minutes * 60000
    if (next === value) break
    value = next
  }
  return value
}

function millis(t, prop) {
  if (!t.isDate && t.zone && t.zone.tzid !== 'floating') return t.toUnixTime() * 1000
  const declared = prop?.getParameter('tzid')
  try { return wallTime(t, declared || zone) } catch { return wallTime(t, zone) }
}

export function readAgenda(text, now = new Date(), days = 45, fallbackCalendar) {
  if (!/BEGIN:VCALENDAR/i.test(text) || text.length > 5_000_000) throw Error('Choose an iCalendar file under 5 MB.')
  const data = new ICAL.Component(ICAL.parse(text))
  if (data.name !== 'vcalendar') throw Error('This file does not contain an iCalendar calendar.')
  ICAL.TimezoneService.reset()
  const calendar = fallbackCalendar && String(data.getFirstPropertyValue('x-wr-calname') || data.getFirstPropertyValue('name') || fallbackCalendar).slice(0, 100)
  const color = calendarColor(data.getFirstPropertyValue('x-apple-calendar-color'))
  for (const component of data.getAllSubcomponents('vtimezone')) {
    const tz = new ICAL.Timezone(component)
    ICAL.TimezoneService.register(tz)
  }
  const overrides = new Map()
  const primary = []
  for (const component of data.getAllSubcomponents('vevent')) {
    if (!component.hasProperty('dtstart')) continue
    const e = new ICAL.Event(component)
    if (!e.isRecurrenceException()) primary.push(e)
    else {
      if (!overrides.has(e.uid)) overrides.set(e.uid, [])
      overrides.get(e.uid).push(e)
    }
  }
  const min = now.getTime() - 86400000
  const max = now.getTime() + days * 86400000
  const rows = new Map()
  const add = (e, start, end) => {
    if (String(e.component.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED') return
    const a = millis(start, e.component.getFirstProperty('dtstart'))
    const b = millis(end, e.component.getFirstProperty('dtend') || e.component.getFirstProperty('dtstart'))
    if (a >= max || Math.max(a, b) < min) return
    const key = e.uid + '|' + a
    rows.set(key, { ...(calendar ? { calendar } : {}), ...(color ? { color } : {}), title: String(e.summary || 'Untitled event').slice(0, 240), start: a, end: Math.max(a, b),
      day: start.isDate ? datePart(start) : dayKey(a), allDay: Boolean(start.isDate) })
  }
  for (const e of primary) {
    const exceptions = overrides.get(e.uid) || []
    if (!e.isRecurring()) { add(e, e.startDate, e.endDate); continue }
    for (const exception of exceptions) e.relateException(exception)
    const iterator = e.iterator()
    let count = 0
    for (let occurrence = iterator.next(); occurrence; occurrence = iterator.next()) {
      if (++count > 150000) throw Error('This calendar has too many recurrences to import.')
      const instant = millis(occurrence, e.component.getFirstProperty('dtstart'))
      if (instant > max) break
      const detail = e.getOccurrenceDetails(occurrence)
      add(detail.item, detail.startDate, detail.endDate)
    }
  }
  for (const exceptions of overrides.values()) for (const e of exceptions) add(e, e.startDate, e.endDate)
  return [...rows.values()].sort((a, b) => a.start - b.start || a.title.localeCompare(b.title))
}
