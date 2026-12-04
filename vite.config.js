import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { mockArrivals, mockCalendar } from './scripts/mock-data.mjs'

const FEEDS = { '/data/arrivals.json': mockArrivals, '/data/calendar.json': mockCalendar }

/**
 * `npm run dev` serves the working tree with the Skylight's live feeds, read from the display on the LAN at
 * SKYLIGHT_HOST (set in .env.local, which stays out of git). With no address, `npm run dev:mock`, or the display
 * unreachable, it serves made-up sample feeds instead.
 */
function boardData(host) {
  let warned = false
  return {
    name: 'board-data',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url.split('?')[0]
        if (!FEEDS[path]) return next()
        let body = null
        if (host) {
          try {
            const live = await fetch(`http://${host}:8787${path}`, { signal: AbortSignal.timeout(3000) })
            if (live.ok) body = await live.text()
          } catch { /* fall through to sample data */ }
          if (!body && !warned) server.config.logger.warn(`Skylight at ${host} unreachable; serving sample data`, { timestamp: true })
          warned = !body
        }
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(body ?? JSON.stringify(FEEDS[path](Date.now())))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), boardData(mode === 'mock' ? null : env.SKYLIGHT_HOST)],
    base: '/',
    build: { target: 'chrome109' },
    server: { port: 5179, strictPort: true },
  }
})
