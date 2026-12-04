// Sample feeds for the local dev server (vite.config.js) when the Skylight is unreachable or `npm run dev:mock` is
// used. Everything is made up and placed relative to the current time, so the board always looks populated.
import { dayKey, dayStart } from '../src/agenda-data.js'
import { weekDays } from '../src/week-layout.js'

const MIN = 60000

export function mockArrivals(now) {
  const m = n => now + n * MIN
  const train = (route, run, dest, n) => ({ route, run, dest, due: m(n), approaching: n <= 1, delayed: false })
  const bus = (route, stop, dest, n, vehicle) => ({ route, stop, dest, due: m(n), vehicle, delayed: false })
  return {
    trains: { at: now, rows: [
      train('Brn', '412', 'Loop', 1), train('Brn', '415', 'Kimball', 4), train('P', '508', 'Loop', 7), train('Brn', '418', 'Loop', 11),
      train('Brn', '421', 'Kimball', 16), train('Brn', '424', 'Loop', 22), train('Brn', '427', 'Kimball', 27), train('P', '511', 'Linden', 31),
      train('Brn', '430', 'Loop', 34),
    ] },
    buses: { at: now, rows: [
      bus('8', '5765', '79th', 2, '1'), bus('8', '5963', 'Waveland/Broadway', 6, '2'), bus('8', '5765', '79th', 14, '3'),
      bus('8', '5963', 'Waveland/Broadway', 19, '4'), bus('8', '5765', '79th', 26, '9'), bus('8', '5963', 'Waveland/Broadway', 33, '10'),
      bus('76', '11029', 'Nature Museum', 3, '5'), bus('76', '14896', 'Harlem', 9, '6'), bus('76', '11029', 'Nature Museum', 15, '7'),
      bus('76', '14896', 'Harlem', 27, '8'), bus('76', '11029', 'Nature Museum', 29, '11'),
    ] },
  }
}

export function mockCalendar(now) {
  const days = weekDays(dayKey(now))
  const at = (d, hhmm) => { const [h, mm] = hhmm.split(':').map(Number); return dayStart(days[d]) + (h * 60 + mm) * MIN }
  const ev = (title, calendar, color, d, a, b, extra = {}) =>
    ({ calendar, ...(color ? { color } : {}), title, start: at(d, a), end: at(d, b), day: days[d], allDay: false, ...extra })
  const allDay = (title, calendar, color, from, to) =>
    ({ calendar, ...(color ? { color } : {}), title, start: at(from, '00:00'), end: dayStart(days[to]) + 1440 * MIN, day: days[from], allDay: true })
  const rows = [
    ev('Brunch', 'Family', null, 0, '11:00', '12:30'),
    ev('Dentist', 'Home', '#1BADF8', 1, '09:00', '10:00'), ev('Standup', 'Work', '#CC73E1', 1, '09:30', '09:45'),
    ev('Trash pickup', 'Home', '#1BADF8', 2, '07:00', '07:30'), ev('Standup', 'Work', '#CC73E1', 2, '09:30', '09:45'),
    ev('Standup', 'Work', '#CC73E1', 3, '09:30', '09:45'), ev('Yoga', 'Home', '#1BADF8', 3, '18:00', '19:00'),
    ev('Appt - in person', 'Work', '#CC73E1', 4, '10:00', '11:00'), ev('Appt - virtual', 'Work', '#CC73E1', 4, '10:30', '11:30'),
    ev('Staff Meeting', 'Work', '#CC73E1', 4, '12:15', '13:30'), ev('Lunch with Sam', 'Family', null, 4, '12:30', '13:30'),
    ev('Late flight', 'Home', '#1BADF8', 5, '22:30', '23:59', { end: at(6, '01:15') }),
    ev('Soccer', 'Family', null, 6, '10:00', '11:30'), ev('Dinner with friends', 'Family', null, 6, '17:30', '20:00'),
    allDay('Grandparents visiting', 'Family', null, 2, 4), allDay('Recycling week', 'Home', '#1BADF8', 4, 4),
  ].sort((a, b) => a.start - b.start)
  return { configured: true, calendarCount: 3, delayed: false, fetchedAt: new Date(now).toISOString(), rows }
}
