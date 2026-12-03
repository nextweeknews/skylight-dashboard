import { mkdir, writeFile } from 'node:fs/promises'
import { readAgenda } from '../src/agenda-data.js'
import { importPassphrase, deriveKey, encode } from '../src/calendar-crypto.js'

const destination = new URL('../dist/data/', import.meta.url)
await mkdir(destination, { recursive: true })
async function save(name, data) {
  await writeFile(new URL(name, destination), JSON.stringify(data))
}
const fetchedAt = new Date().toISOString()
try {
  const getRoutes = async (filter) => {
    const url = 'https://lapi.transitchicago.com/api/1.0/routes.aspx?' + filter + '&outputType=JSON'
    const response = await fetch(url, { signal: AbortSignal.timeout(16000) })
    if (!response.ok) throw Error('CTA unavailable')
    const data = await response.json()
    const entries = data.CTARoutes?.RouteInfo
    if (!entries) throw Error('CTA data missing')
    return Array.isArray(entries) ? entries : [entries]
  }
  const groups = await Promise.all([getRoutes('type=rail'), getRoutes('routeid=8,76')])
  const routes = Object.fromEntries(groups.flat().filter(r => ['Brn','P','8','76'].includes(r.ServiceId))
    .map(r => [r.ServiceId, String(r.RouteStatus)]))
  await save('status.json', { fetchedAt, routes })
} catch {
  console.warn('CTA status snapshot unavailable. The live CTA board still works independently.')
  await save('status.json', { fetchedAt, routes: {} })
}

const feed = process.env.ICLOUD_ICS_URL
const pass = process.env.CALENDAR_PASSPHRASE
if (!feed && !pass) {
  await save('calendar.json', { configured: false })
} else {
  try {
    if (!feed || !pass || pass.length < 20) throw Error()
    const url = new URL(feed.replace(/^webcal:/i, 'https:'))
    if (url.protocol !== 'https:' || !/(^|\.)icloud\.com$/i.test(url.hostname) || url.username || url.password) throw Error()
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw Error()
    const rows = readAgenda(await res.text(), new Date(fetchedAt), 21)
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const key = await deriveKey(await importPassphrase(pass), salt)
    const clear = new TextEncoder().encode(JSON.stringify({ rows, fetchedAt }))
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, clear)
    await save('calendar.json', { configured: true, version: 1, fetchedAt, salt: encode(salt), iv: encode(iv), data: encode(ciphertext) })
  } catch {
    // Failing before deployment preserves the last successful encrypted snapshot.
    console.error('iCloud refresh failed. Check the calendar secrets, feed availability and format. No calendar data was logged.')
    process.exitCode = 1
  }
}
