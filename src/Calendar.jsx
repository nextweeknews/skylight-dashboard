import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FileUp, Settings2, X } from 'lucide-react'
import { dayKey, dayStart, minutesOfDay, readAgenda, zone } from './agenda-data'
import { allDayBars, colorFor, darkShades, timedBlocks, weekDays } from './week-layout'

const prefix = 'lakeview-board.'
const IDLE = 2 * 60000 // after this long untouched, the view returns to this week and the current time
const MAX_LANES = 3
const dateFormat = (d, opts) => new Intl.DateTimeFormat('en-US', {timeZone:zone, ...opts}).format(d)
const noonOf = key => Date.parse(key + 'T12:00:00Z')
const hourLabel = h => h === 12 ? 'Noon' : (h % 12) + (h < 12 ? ' AM' : ' PM')
// Apple Calendar's small clock symbol before an event's times.
const ClockGlyph = () => <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4"/><path d="M8 4.4V8l2.5 1.5"/></svg>

function timeLabel(ms) {
  const text = dateFormat(ms, {hour:'numeric', minute:'2-digit'})
  return text.endsWith(':00 AM') || text.endsWith(':00 PM') ? text.replace(':00', '') : text
}
function readLocal() {
  try { return JSON.parse(localStorage.getItem(prefix + 'agenda')) } catch { return null }
}

// The last calendar feed fetched, so a newly opened view (the full screen) starts with the events already on the board.
const feed = { remote: null, delayed: false }

export default function Calendar({ now, full = false, shown = false }) {
  const today = dayKey(now)
  const [week, setWeek] = useState(0)
  const [picked, setPicked] = useState(null)
  const [open, setOpen] = useState(false)
  const [local, setLocal] = useState(readLocal)
  const [remote, setRemote] = useState(feed.remote)
  const [message, setMessage] = useState('')
  const [syncIssue, setSyncIssue] = useState(feed.delayed)
  const input = useRef(null)
  const dialog = useRef(null)
  const section = useRef(null)
  const scroller = useRef(null)
  const touched = useRef(0)
  const dismissed = useRef(false)
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const response = await fetch(import.meta.env.BASE_URL + 'data/calendar.json', {cache:'no-store'})
        if (!response.ok) throw Error()
        const value = await response.json()
        feed.remote = value.configured ? value : null; feed.delayed = Boolean(value.delayed)
        if (live) { setRemote(feed.remote); setSyncIssue(feed.delayed) }
      } catch { feed.remote = null; feed.delayed = true; if (live) { setRemote(null); setSyncIssue(true) } }
    }
    load()
    const timer = setInterval(load, 60_000)
    return () => {live = false; clearInterval(timer)}
  }, [])
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])

  const nowMinutes = minutesOfDay(now)
  function scrollToNow(smooth) {
    const el = scroller.current
    if (el) el.scrollTo({ top: Math.max(0, (nowMinutes / 60 - 1.5) * el.scrollHeight / 24), behavior: smooth ? 'smooth' : 'auto' })
  }
  useLayoutEffect(() => scrollToNow(false), [])
  // The full view stays mounted while hidden; leaving it puts it back at this week and the current time for next time.
  useEffect(() => {
    if (!full || shown) return
    setWeek(0); setPicked(null); setOpen(false); scrollToNow(false)
  }, [shown])
  useEffect(() => {
    if (Date.now() - touched.current < IDLE) return
    setWeek(0); setPicked(null); setOpen(false); scrollToNow(true)
  }, [+now])

  function showSettings() { setMessage(''); setOpen(true) }
  async function importFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > 5000000) throw Error('Choose a file under 5 MB.')
      const rows = readAgenda(await file.text())
      const value = { rows, fetchedAt:new Date().toISOString() }
      localStorage.setItem(prefix + 'agenda', JSON.stringify(value)); setLocal(value); setWeek(0)
      setMessage('Imported ' + rows.length + ' upcoming event' + (rows.length === 1 ? '.' : 's.'))
    } catch { setMessage('Import failed. Choose a valid .ics file under 5 MB and allow device storage.') }
  }
  function forget() {
    localStorage.removeItem(prefix + 'agenda')
    setLocal(null)
    setMessage('Imported events removed from this browser.')
  }
  function pick(event, e) {
    e.stopPropagation()
    const box = section.current.getBoundingClientRect(), hit = e.currentTarget.getBoundingClientRect()
    const right = hit.right + 8 + 260 < box.right
    setPicked({ event, top: Math.min(hit.top - box.top, box.height - 150), left: right ? hit.right - box.left + 8 : undefined, right: right ? undefined : box.right - hit.left + 8 })
  }

  const agenda = remote || local
  const rows = agenda?.rows || []
  const days = weekDays(today, week)
  const color = colorFor(rows)
  const bars = allDayBars(rows, days)
  const blocks = timedBlocks(rows, days)
  const lanes = Math.min(MAX_LANES, Math.max(1, ...bars.map(b => b.lane + 1)))
  const hidden = days.map((_, i) => bars.filter(b => b.lane >= MAX_LANES && b.from <= i && b.to >= i).length)
  const todayCol = days.indexOf(today)
  const first = noonOf(days[0]), last = noonOf(days[6])
  const sameMonth = dateFormat(first, {month:'long'}) === dateFormat(last, {month:'long'})
  const delayed = syncIssue || (remote && +now - Date.parse(remote.fetchedAt) > 7200000)
  const shade = event => darkShades(color(event))
  const nudge = () => { touched.current = Date.now() }

  // A tap that closes an event's details does only that, rather than also opening the full-screen view.
  return <section className={'calendar' + (full ? ' full' : '')} data-app="calendar" aria-label="Household calendar" ref={section}
    onPointerDown={() => { nudge(); dismissed.current = Boolean(picked); setPicked(null) }} onWheel={nudge}
    onClick={e => { if (dismissed.current) e.preventDefault() }}>
    {full && <CalendarSide today={today} days={days} setWeek={setWeek} rows={rows} color={color} now={+now}/>}
    <div className="cal-main">
    <header className="cal-head">
      <h2 data-morph="title">{sameMonth ? <><b>{dateFormat(first, {month:'long'})}</b> {dateFormat(first, {year:'numeric'})}</>
        : <><b>{dateFormat(first, {month:'short'})} – {dateFormat(last, {month:'short'})}</b> {dateFormat(last, {year:'numeric'})}</>}</h2>
      <div className="cal-tools" data-morph="tools">
        {delayed && <span className="cal-note">Update delayed</span>}
        {!remote && <button className="cal-icon" aria-label="Calendar settings" onClick={showSettings}><Settings2/></button>}
        <div className="cal-nav">
          <button aria-label="Previous week" disabled={week <= -1} onClick={() => setWeek(week - 1)}><ChevronLeft/></button>
          <button onClick={() => { setWeek(0); scrollToNow(true) }}>Today</button>
          <button aria-label="Next week" disabled={week >= 3} onClick={() => setWeek(week + 1)}><ChevronRight/></button>
        </div>
      </div>
    </header>
    <div className="wk-days">
      <span/>
      {days.map((key, i) => <div key={key} className={'wk-day' + (i === 0 || i === 6 ? ' weekend' : '') + (key === today ? ' today' : '')} data-morph={'day:' + key}>
        {dateFormat(noonOf(key), {weekday:'short'})} <b>{dateFormat(noonOf(key), {day:'numeric'})}</b>
      </div>)}
    </div>
    <div className="wk-allday" style={{'--lanes': lanes}}>
      <span data-morph="all-day">all-day</span>
      {days.map((key, i) => <div key={key} className={'wk-col' + (i === 0 || i === 6 ? ' weekend' : '')} style={{gridColumn: i + 2}}>
        {hidden[i] > 0 && <em>{hidden[i]} more</em>}
      </div>)}
      {bars.filter(b => b.lane < MAX_LANES).map((b, n) => { const s = shade(b.event)
        return <button key={n} className="wk-bar" data-morph={`bar:${b.event.title}:${b.event.start}:${b.from}`} onClick={e => pick(b.event, e)}
          style={{gridColumn: `${b.from + 2} / ${b.to + 3}`, gridRow: b.lane + 1, background: s.fill, color: s.text, '--bar': s.bar}}>{b.event.title}</button>
      })}
      {!agenda && <p className="wk-empty">No calendars connected</p>}
    </div>
    <div className="wk-scroll" ref={scroller}>
      <div className="wk-grid">
        <div className="wk-hours">{Array.from({length:23}, (_, i) => i + 1).map(h =>
          <span key={h} data-morph={'hour:' + h} style={{top: `${h / 24 * 100}%`}} hidden={todayCol >= 0 && Math.abs(h * 60 - nowMinutes) < 14}>{hourLabel(h)}</span>)}
          {todayCol >= 0 && <span className="wk-now-label" data-morph="now-label" style={{top: `${nowMinutes / 1440 * 100}%`}}>{timeLabel(now)}</span>}
        </div>
        {blocks.map((list, i) => <div key={days[i]} className={'wk-col' + (i === 0 || i === 6 ? ' weekend' : '')}>
          {list.map((b, n) => { const s = shade(b.event), tall = b.bottom - b.top >= 40
            return <button key={n} className={'wk-event' + (tall ? '' : ' short')} data-morph={`event:${days[i]}:${b.event.title}:${b.event.start}`} onClick={e => pick(b.event, e)}
              style={{top: `${b.top / 1440 * 100}%`, height: `${(b.bottom - b.top) / 1440 * 100}%`, left: `${b.col / b.cols * 100}%`, width: `${100 / b.cols}%`, background: s.fill, color: s.text, '--bar': s.bar}}>
              <b>{b.event.title}</b>{!b.continued && <span className="wk-time"><ClockGlyph/><i>{timeLabel(b.event.start)} – {timeLabel(b.event.end)}</i></span>}
            </button>
          })}
          {i === todayCol && <div className="wk-now" data-morph="now-line" style={{top: `${nowMinutes / 1440 * 100}%`}}/>}
        </div>)}
      </div>
    </div>
    </div>
    {picked && <div className="wk-pop" data-own-tap style={{top: picked.top, left: picked.left, right: picked.right}} onPointerDown={e => e.stopPropagation()}>
      <h3>{picked.event.title}</h3>
      {picked.event.calendar && <p className="wk-pop-cal"><i style={{background: color(picked.event)}}/>{picked.event.calendar}</p>}
      <p>{picked.event.allDay
        ? (picked.event.day === dayKey(picked.event.end - 1) ? dateFormat(picked.event.start, {weekday:'long', month:'long', day:'numeric'}) + ' · All day'
          : dateFormat(picked.event.start, {month:'short', day:'numeric'}) + ' – ' + dateFormat(picked.event.end - 1, {month:'short', day:'numeric'}) + ' · All day')
        : dateFormat(picked.event.start, {weekday:'long', month:'long', day:'numeric'})}</p>
      {!picked.event.allDay && <p>{timeLabel(picked.event.start)} to {dayKey(picked.event.start) === dayKey(picked.event.end) ? timeLabel(picked.event.end)
        : dateFormat(picked.event.end, {month:'short', day:'numeric'}) + ', ' + timeLabel(picked.event.end)}</p>}
    </div>}
    <dialog ref={dialog} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}><header><h2>Calendar settings</h2><button className="icon-btn" aria-label="Close settings" onClick={() => setOpen(false)}><X/></button></header>
      <div className="import-block"><h3>Synced iCloud calendars</h3><p>Connect the Skylight to your Mac over USB and open the calendar setup tool to add or remove read-only iCloud links. The Skylight refreshes them over Wi-Fi every 15 minutes.</p></div>
      <div className="import-block"><h3>Import an iCloud snapshot</h3><p>In Apple Calendar on your Mac, select a calendar and choose File → Export → Export. Open the .ics file on this display. Imported events stay in this browser and can be refreshed by importing again.</p>
        <input ref={input} type="file" accept=".ics,text/calendar" hidden onChange={importFile}/><button className="primary" onClick={() => input.current?.click()}><FileUp size={16}/>Choose .ics file</button></div>
      {message && <p role="status">{message}</p>}
      {local && <button className="quiet forget" onClick={forget}>Remove imported events</button>}
    </dialog>
  </section>
}

const DAY = 86400000
const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/**
 * The full-screen view's sidebar, after Apple Calendar's: a month with the shown week highlighted (tap a day to jump
 * to its week, within the weeks the board can show), then today's and tomorrow's events.
 */
function CalendarSide({ today, days, setWeek, rows, color, now }) {
  const [year, month] = days[3].split('-').map(Number)
  const first = Date.UTC(year, month - 1, 1, 12)
  const lead = new Date(first).getUTCDay()
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells = Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => dayKey(first + (i - lead) * DAY))
  const sunday = noonOf(weekDays(today)[0])
  const offsetOf = key => Math.round((noonOf(weekDays(key)[0]) - sunday) / (7 * DAY))
  const tomorrow = dayKey(noonOf(today) + DAY)
  return <aside className="cal-side">
    <div className="cal-month">
      <h3><b>{dateFormat(first, { month: 'long' })}</b> {year}</h3>
      <div className="cal-mgrid">
        {WEEKDAY_LETTERS.map((d, i) => <span key={i}>{d}</span>)}
        {cells.map(key => { const offset = offsetOf(key)
          return <button key={key} disabled={offset < -1 || offset > 3} onClick={() => setWeek(offset)}
            className={[Number(key.slice(5, 7)) !== month && 'out', key === today && 'today', days.includes(key) && 'shown'].filter(Boolean).join(' ')}>
            {Number(key.slice(8))}</button> })}
      </div>
    </div>
    <DayList title="Today" day={today} rows={rows} color={color} now={now}/>
    <DayList title="Tomorrow" day={tomorrow} rows={rows} color={color} now={now}/>
  </aside>
}

function DayList({ title, day, rows, color, now }) {
  const from = dayStart(day), to = dayStart(dayKey(noonOf(day) + DAY))
  const list = rows.filter(r => r.start < to && r.end > from).sort((a, b) => b.allDay - a.allDay || a.start - b.start)
  return <div className="cal-list">
    <h3>{title}<span>{dateFormat(noonOf(day), { weekday: 'long', month: 'short', day: 'numeric' })}</span></h3>
    {list.length ? <ol>{list.map((e, i) => <li key={i} className={e.end <= now ? 'past' : ''} style={{ '--bar': color(e) }}>
      <b>{e.title}</b>
      <span>{e.allDay ? 'All day' : <><ClockGlyph/>{timeLabel(e.start)} – {timeLabel(e.end)}</>}</span>
    </li>)}</ol> : <p>No events</p>}
  </div>
}
