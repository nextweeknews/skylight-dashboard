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
  const rows = tracked(data, station, now)
  if (!rows) return { message: 'Arrival times unavailable' }
  const shown = everyDirection(rows, station.slots).map(r => decorate(r, now))
  return shown.length ? { rows: shown } : { message: station.empty }
}

/**
 * The full-screen board: every direction a station serves, each with its own soonest rows. Trains list Loop-bound
 * service first; bus corners list their sides alphabetically (eastbound before westbound, northbound before southbound).
 */
export function byDirection(data, station, now, perSide) {
  const rows = tracked(data, station, now)
  if (!rows) return { message: 'Arrival times unavailable' }
  const sides = station.stops ? [...new Set(Object.values(station.stops))].sort() : ['inbound', 'outbound']
  return { groups: sides.map(dir => ({ dir, label: sideLabel(dir), rows: rows.filter(r => heading(r) === dir).slice(0, perSide).map(r => decorate(r, now)) })) }
}

const sideLabel = dir => dir === 'inbound' ? 'Toward the Loop' : dir === 'outbound' ? 'Toward Kimball & Linden' : dir[0].toUpperCase() + dir.slice(1)
const decorate = (r, now) => ({ ...r, line: lines[r.route], time: countdown(r, now) })

/** A station's live rows, soonest first and one per vehicle, or null when the feed is missing or stale. */
function tracked(data, station, now) {
  const feed = data?.[station.feed]
  if (!feed || !Array.isArray(feed.rows) || now - feed.at > STALE_AFTER) return null
  const seen = new Set()
  return feed.rows
    .filter(r => station.routes.includes(r.route) && r.due > now - 30000)
    .map(r => ({ ...r, dir: direction(r, station) }))
    // Each side of the street serves one direction: a bus Bus Tracker lists at the opposite side's stop is dropped
    // there and shown once, at its own side.
    .filter(r => r.dir !== null && (!r.dir || !r.heading || r.heading === r.dir))
    // One row per vehicle. Without a vehicle ID, an identical prediction listed at both stops counts once.
    .filter(r => { const id = r.vehicle || [r.route, r.dest, r.due].join('|'); return !seen.has(id) && seen.add(id) })
    .sort((a, b) => a.due - b.due)
}

/** Trains head to the Loop or away from it; buses carry the direction of the stop they were listed at. */
const heading = r => r.dir || (/\bloop\b/i.test(r.dest) ? 'inbound' : 'outbound')

/**
 * The soonest rows, but never all one way: when a direction with a tracked vehicle would be crowded out, its soonest
 * vehicle replaces the latest row of a direction that still keeps at least one, and sorts in by time (usually last).
 */
export function everyDirection(rows, slots) {
  const chosen = rows.slice(0, slots)
  for (const missing of new Set(rows.map(heading))) {
    if (chosen.some(r => heading(r) === missing)) continue
    const drop = chosen.findLastIndex(r => chosen.filter(o => heading(o) === heading(r)).length > 1)
    if (drop < 0) break
    chosen[drop] = rows.find(r => heading(r) === missing)
  }
  return chosen.sort((a, b) => a.due - b.due)
}

/** CTA tracker wording: "Due", "Delayed", or a whole number of minutes. */
export function countdown(row, now) {
  if (row.delayed) return { big: 'Delayed', unit: '' }
  const minutes = Math.round((row.due - now) / 60000)
  if (row.approaching || minutes <= 1) return { big: 'Due', unit: '' }
  return { big: String(minutes), unit: 'min' }
}
