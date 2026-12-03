import React, { useEffect, useState } from 'react'
import { ArrowUpRight, BusFront, Maximize2, Minimize2, Radio, TrainFront } from 'lucide-react'
import { stops, lines, boardUrl } from './stops'

export default function Transit({ expanded, setExpanded, now }) {
  const [id, setId] = useState(() => { try { return localStorage.getItem('lakeview-board.stop') } catch { return null } })
  const [status, setStatus] = useState(null)
  const stop = stops.find(s => s.id === id) || stops[0]
  const [frameWidth, setFrameWidth] = useState(0)
  const [frameHeight, setFrameHeight] = useState(0)
  const [host, setHost] = useState(null)
  useEffect(() => {
    if (!host) return
    const obs = new ResizeObserver(([entry]) => { setFrameWidth(entry.contentRect.width); setFrameHeight(entry.contentRect.height) })
    obs.observe(host); return () => obs.disconnect()
  }, [host])
  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const res = await fetch(import.meta.env.BASE_URL + 'data/status.json', {cache:'no-store'})
        if (res.ok) { const value = await res.json(); if (active) setStatus(value) }
      } catch { /* local status snapshot is optional */ }
    }
    load(); const timer = setInterval(load, 5 * 60000)
    return () => { active = false; clearInterval(timer) }
  }, [])
  function select(id) {
    setId(id)
    try { localStorage.setItem('lakeview-board.stop', id) } catch { /* optional */ }
  }
  const fresh = status && +now - Date.parse(status.fetchedAt) < 2 * 3600000
  const scale = Math.min(1, frameWidth / 760)
  const wide = frameWidth > 0 && frameHeight > 0
  return <section className="transit" aria-label="Transit departures">
    <header className="transit-head"><div className="brand"><i aria-hidden="true"><b/><b/><b/></i>Lakeview Board</div>
      <button className="icon-btn dark" title={expanded ? 'Return to dashboard' : 'Full-screen transit'} aria-label={expanded ? 'Return to dashboard' : 'Full-screen transit'} onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2/> : <Maximize2/>}</button></header>
    <div className="transit-title"><div className="eyebrow"><span className="signal"/> Chicago Transit Authority</div><h1>Departures</h1></div>
    <nav className="stop-tabs" aria-label="Transit stop">{stops.map(s => {
      const Icon = s.kind === 'rail' ? TrainFront : BusFront
      return <button key={s.id} aria-pressed={s.id === stop.id} onClick={() => select(s.id)}><Icon size={17}/>{s.tab}</button>
    })}</nav>
    <div className="station"><span className="station-label">{stop.kind === 'rail' ? 'Rail station' : 'Bus stop'}</span><h2>{stop.name}</h2>
      <div className="routes">{stop.lines.map(id => <span className={'route route-' + id} key={id}><i/>{lines[id].short}</span>)}</div></div>
    <div className="board-label"><span><Radio size={15}/> Live arrivals</span><a href={boardUrl(stop)} target="_blank" rel="noreferrer" aria-label="Open official CTA board"><ArrowUpRight size={17}/></a></div>
    <div className="board-frame" ref={setHost}>{wide && <iframe title={stop.name + ' live CTA predictions'} key={stop.id} src={boardUrl(stop)} referrerPolicy="no-referrer" style={{width:frameWidth / scale, height:frameHeight / scale, transform:'scale(' + scale + ')'}}/>}</div>
    <div className="transit-bottom"><div className="status-list">{stop.lines.map(id => <a key={id} href={lines[id].url} target="_blank" rel="noreferrer"><span><i className={'line-mark line-' + id}/>{lines[id].short}</span><span>{fresh && status.routes[id] ? status.routes[id] : 'Route status'} <ArrowUpRight size={12}/></span></a>)}</div>
      {stop.note && <p>{stop.note}</p>}
      <div className="cta-links">{stop.links.map(([title, url]) => <a href={url} key={url} target="_blank" rel="noreferrer">{title} <ArrowUpRight size={11}/></a>)}</div>
    </div>
  </section>
}
