import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Weather from './Weather'
import Calendar from './Calendar'
import Transit from './Transit'
import './style.css'

function App() {
  const [now, setNow] = useState(() => new Date())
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
    document.addEventListener('visibilitychange', update)
    return () => {clearInterval(versions); clearInterval(clock); document.removeEventListener('visibilitychange', update)}
  }, [])
  return <main className="dashboard">
    <Transit now={now}/>
    <Weather now={now}/>
    <Calendar now={now}/>
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)
