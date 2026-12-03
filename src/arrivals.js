import { lines } from './stops.js'

export const STALE_AFTER = 3 * 60000

/** Rows to draw for one station, or a status message when there is nothing to list. */
export function board(data, station, now) {
  if (!data) return { message: 'Arrival times unavailable' }
  const feed = data[station.feed]
  if (!feed || now - feed.at > STALE_AFTER) return { message: 'Arrival times unavailable' }
  const rows = feed.rows
    .filter(r => station.routes.includes(r.route) && r.due > now - 30000)
    .slice(0, station.slots)
    .map(r => ({ ...r, line: lines[r.route], time: countdown(r, now) }))
  return rows.length ? { rows } : { message: station.empty }
}

/** CTA tracker wording: "Due", "Delayed", or a whole number of minutes. */
export function countdown(row, now) {
  if (row.delayed) return { big: 'Delayed', unit: '' }
  const minutes = Math.round((row.due - now) / 60000)
  if (row.approaching || minutes <= 1) return { big: 'Due', unit: '' }
  return { big: String(minutes), unit: 'min' }
}
