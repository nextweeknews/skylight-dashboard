import React, { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, FileUp, Settings2, X } from 'lucide-react'
import { dayKey, readAgenda, zone } from './agenda-data'

const prefix = 'lakeview-board.'
const dateFormat = (d, opts) => new Intl.DateTimeFormat('en-US', {timeZone:zone, ...opts}).format(d)
function readLocal() {
  try { return JSON.parse(localStorage.getItem(prefix + 'agenda')) } catch { return null }
}
export default function Calendar({ now }) {
  const today = dayKey(now)
  const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState(false)
  const [local, setLocal] = useState(readLocal)
  const [remote, setRemote] = useState(null)
  const [message, setMessage] = useState('')
  const [syncIssue, setSyncIssue] = useState(false)
  const input = useRef(null)
  const dialog = useRef(null)
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const response = await fetch(import.meta.env.BASE_URL + 'data/calendar.json', {cache:'no-store'})
        if (!response.ok) throw Error()
        const value = await response.json()
        if (live) {
          setRemote(value.configured ? value : null)
          setSyncIssue(Boolean(value.delayed))
        }
      } catch { if (live) { setRemote(null); setSyncIssue(true) } }
    }
    load()
    const timer = setInterval(load, 60_000)
    return () => {live = false; clearInterval(timer)}
  }, [])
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
  function forget() {
    localStorage.removeItem(prefix + 'agenda')
    setLocal(null)
    setMessage('Imported events removed from this browser.')
  }
  // Noon UTC keeps the Chicago date stable when stepping across DST changes.
  const noon = Date.parse(today + 'T12:00:00Z')
  const shift = Math.floor(offset / 7) * 7
  const days = Array.from({length:7}, (_,i) => new Date(noon + (shift + i) * 86400000))
  const selected = dayKey(noon + offset * 86400000)
  const agenda = remote || local
  const rows = (agenda?.rows || []).filter(e => e.day <= selected && (e.day === selected || dayKey(Math.max(e.start, e.end - 1)) >= selected))
  const upcoming = (agenda?.rows || []).find(e => e.day > selected)
  const lastUpdated = agenda?.fetchedAt && dateFormat(new Date(agenda.fetchedAt), {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  return <section className="calendar" aria-label="Household calendar">
    <header className="cal-head"><div><span className="eyebrow">iCloud agenda</span><h2>Calendar</h2></div>
      <div className="cal-controls"><button className="today" onClick={() => setOffset(0)}>Today</button>
        <button className="icon-btn" aria-label="Previous week" disabled={shift <= -7} onClick={() => setOffset(shift - 7)}><ChevronLeft/></button>
        <button className="icon-btn" aria-label="Next week" disabled={shift >= 35} onClick={() => setOffset(shift + 7)}><ChevronRight/></button>
        <button className="icon-btn" aria-label="Calendar settings" onClick={showSettings}><Settings2/></button></div></header>
    <div className="week" aria-label="Select day">{days.map((d,i) => <button key={dayKey(d)} onClick={() => setOffset(shift+i)} aria-pressed={offset === shift+i} aria-label={dateFormat(d,{weekday:'long', month:'long',day:'numeric'})}><span>{dateFormat(d,{weekday:'short'})}</span><b>{dateFormat(d,{day:'numeric'})}</b></button>)}</div>
    <div className="agenda-body">{!agenda ? <div className="empty"><div className="cal-icon"><CalendarDays/></div><div><strong>Connect your calendars</strong><p>Add your iCloud calendars to the Skylight.</p></div><button className="quiet" onClick={showSettings}>Set up</button></div> :
      rows.length ? <ul className="events">{rows.map((e,i) => <li key={i}><time>{e.allDay ? 'All day' : e.day < selected ? 'Continues' : dateFormat(e.start,{hour:'numeric',minute:'2-digit'})}</time><span>{e.title}{e.calendar && <small className="event-calendar">{e.calendar}</small>}</span></li>)}</ul> :
      <div className="empty"><CalendarDays size={24}/><div><strong>No events for this day</strong><p>{upcoming ? 'Next · ' + dateFormat(upcoming.start,{weekday:'short',month:'short',day:'numeric'}) + ' · ' + upcoming.title : 'No upcoming events in this snapshot.'}</p></div></div>}
    </div>
    {agenda && <div className="agenda-source">{remote ? 'iCloud sync' : 'Imported snapshot'}{lastUpdated && ' · ' + lastUpdated}{syncIssue || (remote && +now - Date.parse(remote.fetchedAt) > 7200000) ? ' · Update delayed' : ''}</div>}
    <dialog ref={dialog} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}><header><h2>Calendar settings</h2><button className="icon-btn" aria-label="Close settings" onClick={() => setOpen(false)}><X/></button></header>
      <div className="import-block"><h3>Synced iCloud calendars</h3><p>Connect the Skylight to your Mac over USB and open the calendar setup tool to add or remove read-only iCloud links. The Skylight refreshes them over Wi-Fi every 15 minutes.</p></div>
      <div className="import-block"><h3>Import an iCloud snapshot</h3><p>In Apple Calendar on your Mac, select a calendar and choose File → Export → Export. Open the .ics file on this display. Imported events stay in this browser and can be refreshed by importing again.</p>
        <input ref={input} type="file" accept=".ics,text/calendar" hidden onChange={importFile}/><button className="primary" onClick={() => input.current?.click()}><FileUp size={16}/>Choose .ics file</button></div>
      {message && <p role="status">{message}</p>}
      {local && <button className="quiet forget" onClick={forget}>Remove imported events</button>}
    </dialog>
  </section>
}
