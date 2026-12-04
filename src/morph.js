/**
 * Shared-element transitions between a card's dashboard and full-screen layouts.
 *
 * Elements that appear in both layouts carry the same `data-morph` key. For the length of the transition both real cards
 * are hidden and an overlay draws a copy of each piece instead. A keyed piece flies from where it sits in one layout to
 * where it sits in the other, its outgoing copy fading under the incoming one. A keyed element that holds other keyed
 * elements (a card around its rows) flies once, as an empty surface beneath them. Everything without a partner (the
 * clock, the radar, the calendar's sidebar) fades out or in where it stands, clipped as it was on screen.
 * `[data-morph-stay]` children (the weather card's sky) travel with the card's own surface. The card roots always pair.
 *
 * Smoothness comes first, so nearly everything moves by transform and opacity alone, which the GPU animates without the
 * page: surfaces stretch from one box to the other, and pieces of text and icons map what they show (not their boxes,
 * which can differ in shape) from one layout onto the other at one scale. Only pieces with a fill of their own (a train
 * row, a calendar event) resize their boxes as they go, so their colored bars stretch without smearing their words.
 *
 * Nothing is measured or copied at the moment of a tap: `keepReady` builds each possible transition in idle time, keeps
 * its copies laid out but hidden, and builds it again whenever either card changes.
 *
 * The copies are wrapped in stand-ins for their ancestors (same tags and classes, display: contents) so the stylesheet's
 * descendant selectors and inherited fonts still apply to them outside the card.
 */

const SVG = 'http://www.w3.org/2000/svg'
const STAY = '[data-morph-stay]'
// Regions that change continually while shown (the playing radar): copied when the transition starts, and their changes
// don't count as the card changing.
const LIVE = '[data-morph-live]'
const STEPS = 16

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Plays an animation and resolves when it ends, or shortly after it should have (a hidden page pauses animations). */
export function run(el, frames, opts) {
  const animation = el.animate(frames, still() ? { ...opts, duration: 0, delay: 0 } : opts)
  const late = new Promise(resolve => setTimeout(resolve, (opts.duration || 0) + (opts.delay || 0) + 250))
  return Promise.race([animation.finished, late]).then(() => { if (animation.playState !== 'finished') animation.finish() }, () => {})
}

// Opacity over the transition's linear time. A piece that reads the same in both layouts arrives over its partner and
// covers it before the partner fades, so it never dims mid-flight. One whose words change (a narrative that rewraps, a
// row that drops "southbound") swaps quickly instead, so the two texts barely overlap. Unpartnered pieces leave early
// and arrive late.
const ARRIVE = [{ opacity: 0 }, { opacity: 1, offset: .45 }, { opacity: 1 }]
const LEAVE = [{ opacity: 1 }, { opacity: 1, offset: .3 }, { opacity: 0, offset: .7 }, { opacity: 0 }]
const SWAP_IN = [{ opacity: 0 }, { opacity: 0, offset: .08 }, { opacity: 1, offset: .32 }, { opacity: 1 }]
const SWAP_OUT = [{ opacity: 1 }, { opacity: 1, offset: .08 }, { opacity: 0, offset: .3 }, { opacity: 0 }]
const APPEAR = [{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1, offset: .8 }, { opacity: 1 }]
const VANISH = [{ opacity: 1 }, { opacity: 0, offset: .25 }, { opacity: 0 }]

/**
 * Keeps the transition from card `from` to card `to` built ahead of time. It's built when the page is idle and `idle()`
 * agrees (no transition running), and dropped and built again after either card changes, scrolls or resizes.
 * `take()` hands over the current one, building it there and then only if a change has just made it stale.
 */
export function keepReady(from, to, idle) {
  let ready = null, timer = 0, dead = false
  const later = typeof requestIdleCallback === 'function' ? fn => requestIdleCallback(fn, { timeout: 2000 }) : fn => setTimeout(fn, 50)
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => later(build), 300) }
  const build = () => {
    if (dead || ready) return
    if (!idle() || !from.isConnected || !to.isConnected) return schedule()
    ready = plan(from, to)
  }
  const stale = () => { ready?.drop(); ready = null; if (!dead) schedule() }
  const changes = new MutationObserver(records => { if (records.some(r => !(r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest(LIVE))) stale() })
  const sizes = new ResizeObserver(stale)
  for (const root of [from, to]) {
    changes.observe(root, { subtree: true, childList: true, attributes: true, characterData: true })
    sizes.observe(root)
  }
  const scrolled = e => { if (e.target.nodeType === 1 && (from.contains(e.target) || to.contains(e.target))) stale() }
  document.addEventListener('scroll', scrolled, true)
  addEventListener('resize', stale)
  document.fonts?.addEventListener?.('loadingdone', stale)
  schedule()
  return {
    take() { const p = ready || plan(from, to); ready = null; schedule(); return p },
    stop() {
      dead = true; clearTimeout(timer); changes.disconnect(); sizes.disconnect()
      document.removeEventListener('scroll', scrolled, true); removeEventListener('resize', stale)
      document.fonts?.removeEventListener?.('loadingdone', stale)
      ready?.drop(); ready = null
    },
  }
}

/**
 * Measures both cards and builds every copy for the transition from `from` to `to`, laid out in a hidden overlay.
 * `start()` plays it (see below); `drop()` discards it unplayed.
 */
export function plan(from, to) {
  const clips = new Map()
  const a = keyed(from), b = keyed(to)
  const pairs = []
  for (const [key, x] of a) {
    const y = b.get(key), vx = y && view(x, from, clips), vy = y && view(y, to, clips)
    if (vx && vy && (key === '' || mostly(vx) && mostly(vy))) pairs.push({ x, y, vx, vy })
  }
  const one = parts(from, new Set(pairs.map(p => p.x)), clips), other = parts(to, new Set(pairs.map(p => p.y)), clips)

  const layer = document.createElement('div')
  layer.className = 'morph-layer waiting'
  document.body.append(layer)
  const moves = [], scenes = [], deferred = []
  const motion = (el, frames, kind) => moves.push([el, frames, kind])

  const fly = ({ x, y, vx, vy }) => {
    const ex = one.holders.has(x), ey = other.holders.has(y)
    // A surface in both layouts (a card behind its pieces) is drawn once, by its incoming copy, stretched from one box
    // to the other. Two copies cross-fading would stack translucent fills and the weather sky's clouds.
    if (ex && ey) return motion(ghost(y, vy.box, true, layer, scenes), stretch(vx.box, vy.box), 'travel')
    const same = ex || ey || words(x) === words(y)
    const gx = ghost(x, vx.box, ex, layer, scenes), gy = ghost(y, vy.box, ey, layer, scenes)
    let fx, fy
    if (ex || ey || filled(x) || filled(y)) [fx, fy] = reflow(vx.box, vy.box, ex || ey ? 1 : scale(x, y, vx.box, vy.box))
    else {
      const ia = ink(x, vx.box), ib = ink(y, vy.box)
      ;[fx, fy] = carry(vx.box, vy.box, ia, ib, scale(x, y, ia, ib))
    }
    motion(gx, fx, 'travel'); motion(gx, same ? LEAVE : SWAP_OUT, 'fade')
    motion(gy, fy, 'travel'); motion(gy, same ? ARRIVE : SWAP_IN, 'fade')
  }
  const stay = (el, v, emptied, frames) => {
    const clip = document.createElement('div')
    clip.className = 'morph-clip'
    Object.assign(clip.style, px(v.seen))
    layer.append(clip)
    const make = () => {
      const g = ghost(el, v.box, emptied, clip, scenes)
      g.style.transform = `translate(${v.box.left - v.seen.left}px,${v.box.top - v.seen.top}px)`
    }
    if (el.matches(LIVE) || el.closest(LIVE) || el.querySelector(LIVE)) deferred.push(make)
    else make()
    motion(clip, frames, 'fade')
  }

  // Bottom to top: surfaces, the painted boxes around partnered pieces, unpartnered pieces, then the partnered pieces.
  const surfaces = pairs.filter(p => one.holders.has(p.x) || other.holders.has(p.y))
  surfaces.forEach(fly)
  for (const [side, frames] of [[one, VANISH], [other, APPEAR]]) {
    side.painted.forEach(({ el, v }) => stay(el, v, true, frames))
    side.loose.forEach(({ el, v }) => stay(el, v, false, frames))
  }
  pairs.filter(p => !surfaces.includes(p)).forEach(fly)

  return {
    drop() { layer.remove() },
    /**
     * Plays the transition and resolves, when the motion ends, to `release`. That shows the destination card beneath
     * the copies, lets it paint for a couple of frames, then removes the copies and shows the source card again: call
     * it once the source card is out of sight (behind the dashboard, or with the full view put away).
     */
    async start({ duration, easing }) {
      deferred.forEach(make => make())
      // The incoming card's sky may have been made long after the outgoing one's; set its clouds to where those have
      // got to, so the sky carries straight on through the transition and after it. Then the copies' skies to match.
      const skies = root => [...root.children].filter(c => c.matches(STAY))
      skies(to).forEach((sky, i) => { if (skies(from)[i]) align(skies(from)[i], sky) })
      layer.classList.remove('waiting')
      scenes.forEach(([real, copy]) => align(real, copy))
      const shown = [from.style.visibility, to.style.visibility]
      from.style.visibility = to.style.visibility = 'hidden'
      const travel = { duration, easing, fill: 'forwards' }, fade = { duration, easing: 'linear', fill: 'forwards' }
      await Promise.all(moves.map(([el, frames, kind]) => run(el, frames, kind === 'travel' ? travel : fade)))
      return () => {
        to.style.visibility = shown[1]
        settle().then(() => { layer.remove(); from.style.visibility = shown[0] })
      }
    },
  }
}

/** Two painted frames (or a moment, if the page is hidden and not painting). */
const settle = () => new Promise(resolve => {
  const done = setTimeout(resolve, 120)
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(done); resolve() }))
})

/** Sets the CSS animations in `b` and its subtree to the moments their counterparts in `a` have reached. */
function align(a, b) {
  const xs = [a, ...a.querySelectorAll('*')], ys = [b, ...b.querySelectorAll('*')]
  xs.forEach((el, i) => {
    const mine = el.getAnimations(), theirs = ys[i]?.getAnimations() || []
    mine.forEach((anim, j) => { if (theirs[j]) theirs[j].currentTime = anim.currentTime })
  })
}

/** The card and its keyed elements by key; a key used twice gets a count, so repeated rows pair up in order. */
function keyed(root) {
  const map = new Map([['', root]]), count = {}
  for (const el of root.querySelectorAll('[data-morph]')) {
    const key = el.dataset.morph, n = count[key] = (count[key] || 0) + 1
    map.set(n > 1 ? key + '#' + n : key, el)
  }
  return map
}

/**
 * An element's box and the part of it on screen, after scrolling and clipping ancestors within the card. `clips`
 * remembers each ancestor's clipping box (or that it has none) for the rest of the measuring.
 */
function view(el, root, clips) {
  const box = el.getBoundingClientRect()
  if (!box.width || !box.height) return null
  let { left, top, right, bottom } = box
  for (let a = el.parentElement; a && a !== root.parentElement; a = a.parentElement) {
    let c = clips.get(a)
    if (c === undefined) {
      const style = getComputedStyle(a)
      c = style.overflowX === 'visible' && style.overflowY === 'visible' ? null : a.getBoundingClientRect()
      clips.set(a, c)
    }
    if (!c) continue
    left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom)
  }
  if (right <= left || bottom <= top) return null
  return { box, seen: { left, top, width: right - left, height: bottom - top } }
}
const words = el => el.textContent.replace(/\s+/g, ' ').trim()
const mostly = v => v.seen.width * v.seen.height >= .5 * v.box.width * v.box.height

/** Where an element's contents actually show: the bounds of its text and inner elements, or its box if it has none. */
function ink(el, box) {
  if (el.namespaceURI === SVG) return box
  const range = document.createRange()
  range.selectNodeContents(el)
  const r = range.getBoundingClientRect()
  return r.width && r.height ? r : box
}

/**
 * Splits one card into what the overlay must draw besides its partnered pieces: `holders` contain partnered pieces;
 * of those, `painted` ones have a background or border of their own to fade; `loose` are the largest subtrees with no
 * partnered piece inside.
 */
function parts(root, paired, clips) {
  const holders = new Set()
  for (const el of paired) for (let a = el.parentElement; a && a !== root.parentElement && !holders.has(a); a = a.parentElement) holders.add(a)
  const painted = [], loose = []
  const walk = el => {
    for (const child of el.children) {
      if (child.matches(STAY)) continue
      if (paired.has(child)) { if (holders.has(child)) walk(child); continue }
      const v = view(child, root, clips)
      if (holders.has(child)) { if (v && paints(child)) painted.push({ el: child, v }); walk(child) }
      else if (v) loose.push({ el: child, v })
    }
  }
  walk(root)
  return { holders, painted, loose }
}

const clear = color => /^(transparent|rgba\(.*,\s*0\))$/.test(color)
/** Whether an element has a fill of its own: a background color or image. */
function filled(el) {
  const s = getComputedStyle(el)
  return !clear(s.backgroundColor) || s.backgroundImage !== 'none'
}
function paints(el) {
  const s = getComputedStyle(el)
  return filled(el) || s.boxShadow !== 'none'
    || ['Top', 'Right', 'Bottom', 'Left'].some(side => parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none')
}

/**
 * How much a piece's contents grow on the way: the ratio of its font sizes, kept between the width and height ratios
 * of rects `a` and `b`, so pieces sized by the layout rather than by their text (the wind dial) still land at their size.
 */
function scale(x, y, a, b) {
  const font = parseFloat(getComputedStyle(y).fontSize) / parseFloat(getComputedStyle(x).fontSize) || 1
  const w = b.width / a.width, h = b.height / a.height
  return Math.min(Math.max(font, Math.min(w, h)), Math.max(w, h))
}

const at = (x, y, k = 1, ky = k) => `translate(${x}px,${y}px) scale(${k},${ky})`

/** A surface the size of box `b`, stretched to cover box `a` at the start and settling into `b`. */
const stretch = (a, b) => [{ transform: at(a.left, a.top, a.width / b.width, a.height / b.height) }, { transform: at(b.left, b.top) }]

/**
 * Keyframes that carry what two copies show (`ia` inside box `a`, `ib` inside box `b`) from one place to the other at
 * one scale: the outgoing copy grows from 1 to `s`, the incoming one from 1/s to 1, and the corners of their contents
 * travel in straight lines, so the two stay laid over each other the whole way. Transform only.
 */
function carry(a, b, ia, ib, s) {
  const ox = ia.left - a.left, oy = ia.top - a.top, px = ib.left - b.left, py = ib.top - b.top
  return [
    [{ transform: at(ia.left - ox, ia.top - oy) }, { transform: at(ib.left - s * ox, ib.top - s * oy, s) }],
    [{ transform: at(ia.left - px / s, ia.top - py / s, 1 / s) }, { transform: at(ib.left - px, ib.top - py) }],
  ]
}

/**
 * Keyframes for the outgoing and incoming copies of a filled piece over the same on-screen box, from rect `a` to rect
 * `b`: the contents scale smoothly from 1 to `s` (the incoming copy from 1/s to 1) and each box takes whatever size
 * keeps it covering the moving rect, so its fill stretches and its words reflow. Offsets are in eased progress.
 */
function reflow(a, b, s) {
  const resize = Math.abs(a.width * s - b.width) > .5 || Math.abs(a.height * s - b.height) > .5
  const out = [], inn = []
  for (let i = 0; i <= STEPS; i++) {
    const p = i / STEPS, k = s ** p
    const x = a.left + (b.left - a.left) * p, y = a.top + (b.top - a.top) * p
    const w = a.width + (b.width - a.width) * p, h = a.height + (b.height - a.height) * p
    out.push({ offset: p, transform: at(x, y, k), ...(resize && { width: w / k + 'px', height: h / k + 'px' }) })
    inn.push({ offset: p, transform: at(x, y, k / s), ...(resize && { width: w * s / k + 'px', height: h * s / k + 'px' }) })
  }
  return [out, inn]
}

/** A copy of `el` at its own size, placed in `parent` inside stand-ins for its ancestors. `emptied` copies only its box. */
function ghost(el, box, emptied, parent, scenes) {
  const copy = el.cloneNode(!emptied)
  if (emptied) for (const child of el.children) if (child.matches(STAY)) {
    const scene = child.cloneNode(true)
    copy.append(scene)
    scenes.push([child, scene])
  }
  copy.removeAttribute('data-app')
  copy.removeAttribute('id')
  copy.removeAttribute('inert')
  copy.setAttribute('aria-hidden', 'true')
  // Borders can come from sibling selectors (a rule between list rows) that a lone copy no longer matches.
  const look = getComputedStyle(el)
  for (const side of ['Top', 'Right', 'Bottom', 'Left']) copy.style['border' + side] = look['border' + side]
  const pin = (k, v) => copy.style.setProperty(k, v, 'important')
  pin('position', 'absolute'); pin('left', '0'); pin('top', '0'); pin('margin', '0'); pin('transform-origin', '0 0')
  pin('min-width', '0'); pin('min-height', '0'); pin('max-width', 'none'); pin('max-height', 'none')
  pin('visibility', 'inherit'); pin('pointer-events', 'none'); pin('transition', 'none'); pin('z-index', 'auto')
  copy.style.width = box.width + 'px'
  copy.style.height = box.height + 'px'
  copy.style.transform = `translate(${box.left}px,${box.top}px)`
  let node = copy
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const stand = a.namespaceURI === SVG ? document.createElementNS(SVG, a.tagName) : document.createElement(a.tagName)
    for (const name of ['class', 'style']) if (a.hasAttribute(name)) stand.setAttribute(name, a.getAttribute(name))
    // Stand-ins pass on fonts, colors and custom properties, never a hidden state (a covered dashboard, a hidden card).
    stand.style.setProperty('display', 'contents', 'important')
    stand.style.setProperty('visibility', 'inherit', 'important')
    stand.append(node)
    node = stand
  }
  parent.append(node)
  return copy
}

const px = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' })
