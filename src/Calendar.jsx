import React, { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, FileUp, KeyRound, Settings2, X } from 'lucide-react'
import { dayKey, readAgenda, zone } from './agenda-data'
import { importPassphrase, unlockAgenda } from './calendar-crypto'

const prefix = 'lakeview-board.'
const dateFormat = (d, opts) => new Intl.DateTimeFormat('en-US', {timeZone:zone, ...opts}).format(d)
function keyStore(action, value) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('lakeview-board-device', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('keys')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('keys', action === 'get' ? 'readonly' : 'readwrite')
      const store = tx.objectStore('keys')
      const op = action === 'get' ? store.get('calendar') : action === 'delete' ? store.delete('calendar') : store.put(value, 'calendar')
      tx.oncomplete = () => { db.close(); resolve(op.result) }
      tx.onabort = tx.onerror = () => { db.close(); reject(tx.error) }
    }
  })
}
function readLocal() {
  try { return JSON.parse(localStorage.getItem(prefix + 'agenda')) } catch { return null }
}
export default function Calendar({ now }) {
  const today = dayKey(now)
  const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState(false)
  const [local, setLocal] = useState(readLocal)
  const [remote, setRemote] = useState(null)
  const [snapshot, setSnapshot] = useState(null)
  const [key, setKey] = useState(null)
  const [pass, setPass] = useState('')
  const [message, setMessage] = useState('')
  const [remember, setRemember] = useState(true)
  const [working, setWorking] = useState(false)
  const [syncIssue, setSyncIssue] = useState(false)
  const input = useRef(null)
  const dialog = useRef(null)
  useEffect(() => { keyStore('get').then(k => { if (k) setKey(k) }).catch(() => {}) }, [])
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const r = await fetch(import.meta.env.BASE_URL + 'data/calendar.json', {cache:'no-store'})
        if (!r.ok) return
        const value = await r.json()
        if (live) {
          setSyncIssue(false)
          setSnapshot(old => value.configured && old?.fetchedAt === value.fetchedAt ? old : value)
          if (!value.configured) setRemote(null)
        }
      } catch { if (live) setSyncIssue(true) }
    }
    load(); const id = setInterval(load, 5 * 60000)
    return () => { live = false; clearInterval(id) }
  }, [])
  useEffect(() => {
    let live = true
    if (key && snapshot?.configured) unlockAgenda(snapshot, key).then(v => {
      if (live) { setRemote(v); setSyncIssue(false) }
    }).catch(() => { if (live) { setRemote(null); setSyncIssue(true) } })
    return () => { live = false }
  }, [key, snapshot])
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  function showSettings() { setMessage(''); setOpen(true) }
  async function importFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > 5000000) throw Error('Choose a file under 5 MB.')
      const rows = readAgenda(await file.text())
      const value = { rows, fetchedAt:new Date().toISOString() }
      localStorage.setItem(prefix + 'agenda', JSON.stringify(value)); setLocal(value); setOffset(0)
      setMessage('Imported ' + rows.length + ' upcoming event' + (rows.length === 1 ? '.' : 's.'))
    } catch { setMessage('Import failed. Choose a valid .ics file under 5 MB and allow device storage.') }
  }
  async function unlock(e) {
    e.preventDefault(); setWorking(true)
    try {
      const newKey = await importPassphrase(pass)
      const result = await unlockAgenda(snapshot, newKey)
      if (remember) await keyStore('put', newKey)
      else await keyStore('delete')
      setRemote(result); setKey(newKey); setPass(''); setMessage('Calendar unlocked on this display.'); setSyncIssue(false)
    } catch { setMessage('Could not unlock this calendar. Check the passphrase and try again.') }
    finally { setWorking(false) }
  }
  async function forget() {
    try {
      await keyStore('delete'); localStorage.removeItem(prefix + 'agenda')
      setLocal(null); setKey(null); setRemote(null); setPass(''); setMessage('Calendar removed from this display.')
    } catch { setMessage('Device storage could not be updated.') }
  }
  // Noon UTC keeps the Chicago date stable when stepping across DST changes.
  const noon = Date.parse(today + 'T12:00:00Z')
  const shift = Math.floor(offset / 7) * 7
  const days = Array.from({length:7}, (_,i) => new Date(noon + (shift + i) * 86400000))
  const selected = dayKey(noon + offset * 86400000)
  const agenda = remote || local
  const rows = (agenda?.rows || []).filter(e => e.day <= selected && (e.day === selected || dayKey(Math.max(e.start, e.end - 1)) >= selected))
  const upcoming = (agenda?.rows || []).find(e => e.day > selected)
  const lastUpdated = agenda && dateFormat(new Date(agenda.fetchedAt), {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  return <section className="calendar" aria-label="Household calendar">
    <header className="cal-head"><div><span className="eyebrow">iCloud agenda</span><h2>Calendar</h2></div>
      <div className="cal-controls"><button className="today" onClick={() => setOffset(0)}>Today</button>
        <button className="icon-btn" aria-label="Previous week" disabled={shift <= -7} onClick={() => setOffset(shift - 7)}><ChevronLeft/></button>
        <button className="icon-btn" aria-label="Next week" disabled={shift >= 35} onClick={() => setOffset(shift + 7)}><ChevronRight/></button>
        <button className="icon-btn" aria-label="Calendar settings" onClick={showSettings}><Settings2/></button></div></header>
    <div className="week" aria-label="Select day">{days.map((d,i) => <button key={dayKey(d)} onClick={() => setOffset(shift+i)} aria-pressed={offset === shift+i} aria-label={dateFormat(d,{weekday:'long', month:'long',day:'numeric'})}><span>{dateFormat(d,{weekday:'short'})}</span><b>{dateFormat(d,{day:'numeric'})}</b></button>)}</div>
    <div className="agenda-body">{!agenda ? <div className="empty"><div className="cal-icon"><CalendarDays/></div><div><strong>{snapshot?.configured ? 'Unlock your calendar' : 'Connect your calendar'}</strong><p>{snapshot?.configured ? 'Use your display passphrase to view upcoming events.' : 'Bring your iCloud events onto this display.'}</p></div><button className="quiet" onClick={showSettings}>{snapshot?.configured ? 'Unlock' : 'Set up'}</button></div> :
      rows.length ? <ul className="events">{rows.map((e,i) => <li key={i}><time>{e.allDay ? 'All day' : e.day < selected ? 'Continues' : dateFormat(e.start,{hour:'numeric',minute:'2-digit'})}</time><span>{e.title}</span></li>)}</ul> :
      <div className="empty"><CalendarDays size={24}/><div><strong>No events for this day</strong><p>{upcoming ? 'Next · ' + dateFormat(upcoming.start,{weekday:'short',month:'short',day:'numeric'}) + ' · ' + upcoming.title : 'No upcoming events in this snapshot.'}</p></div></div>}
    </div>
    {agenda && <div className="agenda-source">{remote ? 'iCloud sync' : 'Imported snapshot'} · {lastUpdated}{syncIssue || (remote && +now - Date.parse(remote.fetchedAt) > 7200000) ? ' · Update delayed' : ''}</div>}
    <dialog ref={dialog} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}><header><h2>Calendar settings</h2><button className="icon-btn" aria-label="Close settings" onClick={() => setOpen(false)}><X/></button></header>
      {snapshot?.configured && <form onSubmit={unlock}><h3>Synced iCloud calendar</h3><label>Display passphrase<input type="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="off" required /></label><label className="remember"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Remember on this display</label><button className="primary" disabled={working}><KeyRound size={16}/>{working ? 'Unlocking…' : 'Unlock calendar'}</button></form>}
      <div className="import-block"><h3>Import an iCloud snapshot</h3><p>In Apple Calendar on your Mac, select a calendar and choose File → Export → Export. Open the .ics file on this display. Imported events stay in this browser and can be refreshed by importing again.</p>
        <input ref={input} type="file" accept=".ics,text/calendar" hidden onChange={importFile}/><button className="primary" onClick={() => input.current?.click()}><FileUp size={16}/>Choose .ics file</button></div>
      {!snapshot?.configured && <p className="sync-help">For automatic updates, configure the encrypted iCloud feed in the <a href="https://github.com/nextweeknews/skylight-dashboard#automatic-icloud-updates" target="_blank" rel="noreferrer">repository setup guide</a>.</p>}
      {message && <p role="status">{message}</p>}
      {(local || key) && <button className="quiet forget" onClick={forget}>Remove calendar from this display</button>}
    </dialog>
  </section>
}
