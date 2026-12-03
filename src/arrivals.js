import { lines } from './stops.js'

export const STALE_AFTER = 3 * 60000

/** Direction a bus row is heading at this station, or null when the row belongs to another stop. */
function direction(row, station) {
  if (!station.stops) return ''
  const stop = String(row.stop ?? '').toLowerCase()
  if (station.stops[stop]) return station.stops[stop]
  return Object.values(station.stops).includes(stop) ? stop : null
}

/** Rows to draw for one station, or a status message when there is nothing to list. */
export function board(data, station, now) {
  if (!data) return { message: 'Arrival times unavailable' }
  const feed = data[station.feed]
  if (!feed || !Array.isArray(feed.rows) || now - feed.at > STALE_AFTER) return { message: 'Arrival times unavailable' }
  const seen = new Set()
  const rows = feed.rows
    .filter(r => station.routes.includes(r.route) && r.due > now - 30000)
    .map(r => ({ ...r, dir: direction(r, station) }))
    // Each side of the street serves one direction: a bus Bus Tracker lists at the opposite side's stop is dropped
    // there and shown once, at its own side.
    .filter(r => r.dir !== null && (!r.dir || !r.heading || r.heading === r.dir))
    // One row per vehicle. Without a vehicle ID, an identical prediction listed at both stops counts once.
    .filter(r => { const id = r.vehicle || [r.route, r.dest, r.due].join('|'); return !seen.has(id) && seen.add(id) })
    .sort((a, b) => a.due - b.due)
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
