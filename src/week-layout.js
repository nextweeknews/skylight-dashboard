import { dayKey, dayStart, minutesOfDay } from './agenda-data.js'

const DAY = 86400000
// Apple Calendar's default calendar colors, used when a feed doesn't publish its own.
export const PALETTE = ['#1BADF8', '#63DA38', '#FF2968', '#FF9500', '#CC73E1', '#FFCC00', '#A2845E']
export const MIN_BLOCK = 25 // minutes: the shortest block drawn, so brief events stay tappable

/** The seven Chicago day keys (Sunday first) of the week `offset` weeks from the one containing `today`. */
export function weekDays(today, offset = 0) {
  const noon = Date.parse(today + 'T12:00:00Z')
  const sunday = noon - new Date(noon).getUTCDay() * DAY + offset * 7 * DAY
  return Array.from({ length: 7 }, (_, i) => dayKey(sunday + i * DAY))
}

/** Gives every calendar a color: its own Apple color when published, otherwise the next default. */
export function colorFor(rows) {
  const published = new Map(rows.filter(r => r.color).map(r => [r.calendar || '', r.color]))
  const free = PALETTE.filter(c => ![...published.values()].includes(c))
  const pool = free.length ? free : PALETTE
  const others = [...new Set(rows.map(r => r.calendar || ''))].filter(n => !published.has(n)).sort()
  return row => row.color || published.get(row.calendar || '') || pool[Math.max(0, others.indexOf(row.calendar || '')) % pool.length]
}

/** All-day events as bars across the week, stacked into lanes like Apple Calendar's all-day row. */
export function allDayBars(rows, days) {
  const bars = []
  const lanes = []
  for (const event of rows.filter(r => r.allDay)) {
    const last = dayKey(Math.max(event.start, event.end - 1))
    if (last < days[0] || event.day > days[6]) continue
    const from = Math.max(0, days.indexOf(event.day) < 0 ? 0 : days.indexOf(event.day))
    const to = days.indexOf(last) < 0 ? 6 : days.indexOf(last)
    let lane = lanes.findIndex(end => end < from)
    if (lane < 0) { lane = lanes.length; lanes.push(-1) }
    lanes[lane] = to
    bars.push({ event, from, to, lane })
  }
  return bars
}

/** Timed events per day, clipped to that day, with side-by-side columns where they overlap. */
export function timedBlocks(rows, days) {
  return days.map((key, i) => {
    const open = dayStart(key)
    const close = i < 6 ? dayStart(days[i + 1]) : dayStart(dayKey(open + 36 * 3600000))
    const blocks = rows.filter(r => !r.allDay && r.start < close && Math.max(r.end, r.start + 1) > open).map(event => {
      const top = event.start <= open ? 0 : minutesOfDay(event.start)
      const end = event.end >= close ? 1440 : minutesOfDay(event.end)
      return { event, top, bottom: Math.max(end, top + MIN_BLOCK), continues: event.end > close, continued: event.start < open }
    }).sort((a, b) => a.top - b.top || b.bottom - a.bottom)
    let cluster = [], reach = -1
    const settle = () => { const cols = Math.max(...cluster.map(b => b.col)) + 1; cluster.forEach(b => { b.cols = cols }) }
    for (const block of blocks) {
      if (block.top >= reach && cluster.length) { settle(); cluster = [] }
      const ends = []
      for (const other of cluster) ends[other.col] = Math.max(ends[other.col] ?? -1, other.bottom)
      let col = ends.findIndex(end => end <= block.top)
      if (col < 0) col = ends.length
      block.col = col
      cluster.push(block)
      reach = Math.max(reach, block.bottom)
    }
    if (cluster.length) settle()
    return blocks
  })
}

/** Light text and translucent fill for an event color on Apple Calendar's dark background. */
export function darkShades(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const lift = c => Math.round(c + (255 - c) * 0.45)
  return { fill: `rgba(${r},${g},${b},0.32)`, bar: hex, text: `rgb(${lift(r)},${lift(g)},${lift(b)})` }
}
