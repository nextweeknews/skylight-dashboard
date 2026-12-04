import React, { memo, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import Weather from './Weather'
import Calendar from './Calendar'
import Transit, { CtaLogo } from './Transit'
import WeatherIcon from './WeatherIcon'
import { zone } from './agenda-data'
import { keepReady, run } from './morph'
import './style.css'

const APPS = { transit: 'CTA', weather: 'Weather', calendar: 'Calendar' }
// Each card re-renders only when its own props change, never just because the app opened or closed a full view: that
// keeps a tap's work to playing the transition.
const VIEWS = { transit: memo(Transit), weather: memo(Weather), calendar: memo(Calendar) }
const IDLE = 2 * 60000 // untouched this long, a full-screen app returns to the dashboard
const EASE = 'cubic-bezier(.32,.72,0,1)' // iOS-style settle
const fmt = (d, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(d)

function App() {
  const [now, setNow] = useState(() => new Date())
  const [full, setFull] = useState(null)
  const [covered, setCovered] = useState(false)
  // The full view that has finished arriving: told to its card once the motion is over, so nothing re-renders mid-move.
  const [settled, setSettled] = useState(null)
  const dash = useRef(null), backdrop = useRef(null), stage = useRef(null), rail = useRef(null)
  const busy = useRef(false), touched = useRef(0), ready = useRef({})
  useEffect(() => {
    const update = () => setNow(new Date())
    const clock = setInterval(update, 10000)
    async function checkBuild() {
      try {
        const response = await fetch('/version.json', {cache:'no-store'})
        if (response.ok && (await response.json()).version !== import.meta.env.VITE_BOARD_VERSION && import.meta.env.VITE_BOARD_VERSION) location.reload()
      } catch { /* Continue displaying the current build while offline. */ }
    }
    const versions = setInterval(checkBuild, 60_000)
    const touch = () => { touched.current = Date.now() }
    document.addEventListener('visibilitychange', update)
    document.addEventListener('pointerdown', touch, true)
    document.addEventListener('wheel', touch, { capture: true, passive: true })
    return () => {
      clearInterval(versions); clearInterval(clock); document.removeEventListener('visibilitychange', update)
      document.removeEventListener('pointerdown', touch, true); document.removeEventListener('wheel', touch, true)
    }
  }, [])
  // Started outside React's render (a timer, not this effect), so the transition's synchronous updates can apply.
  useEffect(() => {
    if (!full || Date.now() - touched.current <= IDLE) return
    const timer = setTimeout(() => go(null))
    return () => clearTimeout(timer)
  }, [+now])

  const slot = name => dash.current.querySelector(`[data-app="${name}"]`)
  const screen = name => stage.current.querySelector(`[data-view="${name}"] > section`)

  // Every transition the current view can make is kept built ahead of time (see morph.js): from the dashboard, the
  // opening of each card; from a full view, its return to the dashboard. The full views stay mounted behind the
  // dashboard, loaded and laid out, so a tap only has to play what's already there.
  useEffect(() => {
    const idle = () => !busy.current
    const plans = full ? { back: keepReady(screen(full), slot(full), idle) }
      : Object.fromEntries(Object.keys(APPS).map(name => [name, keepReady(slot(name), screen(name), idle)]))
    ready.current = plans
    return () => Object.values(plans).forEach(p => p.stop())
  }, [full])

  /**
   * Dashboard → app: each piece of the card travels from its place on the dashboard to its place in the full view
   * (see morph.js), while the rest of the dashboard falls back and the switcher slides in.
   */
  async function expand(name) {
    const transition = ready.current[name].take()
    flushSync(() => setFull(name))
    const [release] = await Promise.all([
      transition.start({ duration: 560, easing: EASE }),
      run(backdrop.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }),
      run(dash.current, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 420, easing: EASE, fill: 'forwards' }),
      run(rail.current, [{ opacity: 0, transform: 'translateX(-60%)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 80, easing: EASE, fill: 'backwards' }),
    ])
    // Hidden now, the dashboard drops its fade so it's measured at its true size for the way back.
    flushSync(() => setCovered(true))
    dash.current.getAnimations().forEach(a => a.cancel())
    release()
    setSettled(name)
  }

  /** App → dashboard: the reverse, every piece returning to its place on the dashboard as the dashboard comes back. */
  async function contract() {
    const transition = ready.current.back.take()
    flushSync(() => setCovered(false))
    const [release] = await Promise.all([
      transition.start({ duration: 520, easing: EASE }),
      run(backdrop.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: 'ease-in-out', fill: 'forwards' }),
      run(dash.current, [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 440, easing: EASE }),
      run(rail.current, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-60%)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }),
    ])
    flushSync(() => setFull(null))
    backdrop.current.getAnimations().forEach(a => a.cancel())
    rail.current.getAnimations().forEach(a => a.cancel())
    release()
    setSettled(null)
  }

  /** App → app from the switcher: the current one fades back, the next fades forward. */
  async function swap(name) {
    const card = stage.current
    await run(card, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' })
    flushSync(() => { setFull(name); setSettled(name) })
    card.getAnimations().forEach(a => a.cancel())
    await run(card, [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE })
  }

  async function go(name) {
    if (busy.current || name === full) return
    busy.current = true
    touched.current = Date.now()
    try { await (!full ? expand(name) : name ? swap(name) : contract()) } finally { busy.current = false }
  }

  // Taps on a card's own controls (and on open details) keep their behavior; anywhere else opens the card full screen.
  function tap(e) {
    if (full || e.nativeEvent.defaultPrevented || e.target.closest('button, a, input, select, textarea, label, dialog, [data-own-tap]')) return
    const name = e.target.closest('[data-app]')?.dataset.app
    if (name) go(name)
  }

  const [clock] = fmt(now, { hour: 'numeric', minute: '2-digit' }).split(' ')
  return <>
    <main className={'dashboard' + (covered ? ' covered' : '')} ref={dash} onClick={tap} aria-hidden={covered || undefined}>
      <VIEWS.transit now={now}/>
      <VIEWS.weather now={now}/>
      <VIEWS.calendar now={now}/>
    </main>
    <div className={'carplay' + (full ? ' on' : '')} aria-hidden={!full || undefined} inert={!full}>
      <i className="cp-backdrop" ref={backdrop}/>
      <nav className="cp-rail" ref={rail} aria-label="Switch view">
        <time>{clock}</time>
        <div className="cp-apps">{Object.entries(APPS).map(([name, label]) =>
          <button key={name} className={'cp-app cp-' + name + (full === name ? ' on' : '')} aria-label={label} aria-current={full === name || undefined} onClick={() => go(name)}>
            <AppIcon name={name} now={now}/>
          </button>)}</div>
        <button className="cp-home" aria-label="Dashboard" onClick={() => go(null)}><DashboardGlyph/></button>
      </nav>
      <div className="cp-stage" ref={stage}>
        {Object.entries(VIEWS).map(([name, View]) => <div key={name} className={'cp-view' + (full === name ? ' on' : '')} data-view={name} inert={full !== name}>
          <View now={now} full shown={settled === name}/>
        </div>)}
      </div>
    </div>
  </>
}

function AppIcon({ name, now }) {
  if (name === 'transit') return <i className="cp-icon"><CtaLogo/></i>
  // The sun-and-cloud drawing sits up and left of its 32-unit box's centre (its middle is near 15,13); shift the box to centre it.
  if (name === 'weather') return <i className="cp-icon"><WeatherIcon name="sun-cloud" label="" viewBox="-1 -3 32 32"/></i>
  return <i className="cp-icon"><small>{fmt(now, { weekday: 'short' })}</small><b>{fmt(now, { day: 'numeric' })}</b></i>
}

/** The dashboard's own layout in miniature: arrivals on the left, weather above the calendar on the right. */
const DashboardGlyph = () => <svg viewBox="0 0 28 22" aria-hidden="true">
  <rect x="1" y="1" width="8.5" height="20" rx="2.2"/><rect x="12" y="1" width="15" height="9" rx="2.2"/><rect x="12" y="12" width="15" height="9" rx="2.2"/>
</svg>

createRoot(document.getElementById('root')).render(<App/>)
