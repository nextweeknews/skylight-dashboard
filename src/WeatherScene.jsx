import React from 'react'

/**
 * Original animated sky scenes in the spirit of Apple Weather's condition backgrounds. Everything here moves with
 * transform or opacity only, so the Skylight's GPU composites it without repainting the panel.
 */
export default function WeatherScene({ kind, isDay }) {
  const wet = kind === 'rain' || kind === 'drizzle' || kind === 'thunder' || kind === 'sleet'
  const clouds = kind === 'clear' ? 0 : kind === 'partly' ? 2 : kind === 'fog' ? 1 : 4
  return <div className={`wx-scene ${kind} ${isDay ? 'day' : 'night'}`} aria-hidden="true" data-morph-stay>
    {(kind === 'clear' || kind === 'partly') && <div className="wx-glow"/>}
    {!isDay && (kind === 'clear' || kind === 'partly') && <><div className="wx-stars"/><div className="wx-stars late"/></>}
    {Array.from({ length: clouds }, (_, i) => <div key={i} className={'wx-cloud c' + i}/>)}
    {kind === 'fog' && <><div className="wx-mist m0"/><div className="wx-mist m1"/></>}
    {wet && <div className={'wx-fall wx-rain' + (kind === 'drizzle' ? ' light' : '')}/>}
    {(kind === 'snow' || kind === 'sleet') && <div className="wx-fall wx-snow"/>}
    {kind === 'thunder' && <div className="wx-flash"/>}
  </div>
}
