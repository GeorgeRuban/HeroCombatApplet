/** The street from above, on a canvas. */
import { useEffect, useRef, useState } from 'react'
import { sounds } from '../app/sound'
import type { Figure } from './figure'
import { type Hex, ROW, apart, hexAt, middleOf } from './hex'
import { type Encounter, type Pace, type Step, sentence, wayName } from './encounter'
import { HouseFire, Wreck } from './rescues'
import { type Session, stepTime } from './session'
import { HEIGHT, Street, type Tile, WIDTH } from './street'

/** Width of a hex in pixels: whatever fits, but never too small to tap. */
const SMALLEST = 22
const LARGEST = 34
const POP = 1300

const COLORS: Record<Tile, string> = { road: '#4a4f5c', walk: '#8b8f98', alley: '#666a74', building: '#23262f', car: '#4a4f5c', floor: '#8a7a66', door: '#b59a74', wall: '#3d3430' }
const SIDES = { hero: '#2b7de0', thug: '#d2402f', victim: '#2c9a5c' }
const CARS = ['#b7bcc6', '#7d93b8', '#a9b89a', '#c2a878', '#9b8fb0']

/** Someone going somewhere: from when, for how long, and through where. */
interface Trip {
  points: Hex[]
  since: number
  time: number
  /** Over someone's shoulder. */
  carried?: boolean
}

interface Effect {
  step: Step
  since: number
  at?: Hex
}

interface Playing {
  of: Encounter | null
  /** How much of the log has been put on screen. */
  shown: number
  until: number
  trips: Map<number, Trip[]>
  effects: Effect[]
  /** When those who had to be found were, by id. */
  found: Map<number, number>
  /** How far off the ground people are drawn, from 0 to 1, by id, and as of when. */
  lifts: Map<number, number>
  liftedAt: number
}

const WORLD = { w: WIDTH + 0.5, h: (HEIGHT - 1) * ROW + 2 / Math.sqrt(3) }

export default function StreetMap({ session }: { session: Session }) {
  const m = session.encounter!
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const playing = useRef<Playing>({ of: null, shown: 0, until: 0, trips: new Map(), effects: [], found: new Map(), lifts: new Map(), liftedAt: 0 })
  const [size, setSize] = useState({ w: 900, h: 480 })
  const [hover, setHover] = useState<Hex | null>(null)
  const cell = Math.max(SMALLEST, Math.min(LARGEST, size.w / WORLD.w))

  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      setSize({ w: Math.floor(entry.contentRect.width), h: Math.floor(entry.contentRect.height) })
    })
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  // Draw after every change, and keep drawing while anything is moving.
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    const scale = devicePixelRatio || 1
    el.width = size.w * scale
    el.height = size.h * scale
    const p = playing.current
    if (p.of !== m) Object.assign(p, { of: m, shown: m.log.length, until: 0, trips: new Map(), effects: [], found: new Map(), lifts: new Map(), liftedAt: 0 })
    schedule(p, m, session.sound)

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    // The same until the next change, so there's no need to work them out for every frame.
    let moves: ReturnType<Encounter['moves']> | null = null
    let frame = 0
    let nap: ReturnType<typeof setTimeout> | undefined
    const paint = () => {
      const now = performance.now()
      p.effects = p.effects.filter((e) => now < e.since + (e.step.kind === 'pop' ? POP : stepTime(e.step)))
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const settled = rise(p, m, still, now)
      // Wait for everything to have been shown before offering moves.
      if (now >= p.until) moves ??= m.moves()
      draw(ctx, session, size, cell, p, hover, moves, now)
      if (p.effects.length || now < p.until || !settled) frame = requestAnimationFrame(paint)
      // Just bobbing, which is too slow to need every frame.
      else if ((m.figures.some(offGround) || m.fires.size) && !still) nap = setTimeout(() => { frame = requestAnimationFrame(paint) }, 40)
    }
    paint()
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(nap)
    }
  })

  const hexUnder = (e: React.PointerEvent | React.MouseEvent): Hex | null => {
    const rect = canvas.current!.getBoundingClientRect()
    const cam = camera(m, playing.current, size, cell, performance.now())
    const h = hexAt({ x: (e.clientX - rect.left + cam.x) / cell, y: (e.clientY - rect.top + cam.y) / cell })
    return Street.inside(h) ? h : null
  }

  const label = `Map of the street. ${m.figures.filter((f) => !f.gone && f !== m.hero && !m.hidden(f))
    .map((f) => `${describe(f)}, ${apart(f, m.hero)} inches away`).join('; ')}.`

  return (
    <div className="street" ref={box} style={{ height: `min(${Math.ceil(WORLD.h * cell)}px, 66vh)` }}>
      <canvas
        ref={canvas} style={{ width: size.w, height: size.h }} role="img" aria-label={label}
        onClick={(e) => {
          const h = hexUnder(e)
          if (h) session.click(h)
        }}
        onPointerMove={(e) => {
          const h = e.pointerType === 'mouse' ? hexUnder(e) : null
          if (h?.x !== hover?.x || h?.y !== hover?.y) setHover(h)
        }}
        onPointerLeave={() => setHover(null)}
      />
      <p className="street-note">{hint(m, hover)}</p>
    </div>
  )
}

/** Puts whatever is new in the log on screen, one thing after another. */
function schedule(p: Playing, m: Encounter, sound: boolean): void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const pan = (h: Hex) => (h.x / WIDTH) * 1.4 - 0.7
  for (const { steps } of m.log.slice(p.shown)) {
    let since = Math.max(performance.now(), p.until)
    for (const step of steps) {
      const time = stepTime(step)
      if (step.kind === 'move' || step.kind === 'push') {
        const carried = step.kind === 'move' ? step.carrying ?? [] : []
        for (const id of [step.id, ...carried]) {
          const trips = p.trips.get(id) ?? []
          // Where they set out from is where the last trip ended.
          const from = trips.at(-1)?.points.at(-1) ?? step.path[0]
          trips.push({ points: [from, ...step.path], since: still ? 0 : since, time, carried: carried.includes(id) })
          p.trips.set(id, trips.slice(-4))
        }
      }
      if (step.kind === 'found') {
        p.trips.set(step.id, [{ points: [step.at], since: 0, time: 0 }])
        p.found.set(step.id, since)
      }
      if (sound) play(step, since - performance.now(), time, pan, m)
      p.effects.push({ step, since })
      since += time
    }
    p.until = since
  }
  p.shown = m.log.length
  // Those who have never moved are where they are.
  for (const f of m.figures) if (!p.trips.has(f.id)) p.trips.set(f.id, [{ points: [{ x: f.x, y: f.y }], since: 0, time: 0 }])
}

function play(step: Step, wait: number, ms: number, pan: (h: Hex) => number, m: Encounter): void {
  const at = 'id' in step ? pan(m.figures.find((f) => f.id === step.id)!) : 0
  setTimeout(() => {
    if (step.kind === 'move') {
      // Nobody hears those being carried.
      if (step.by) sounds.move(step.by, ms, pan(step.path[0]), pan(step.path.at(-1)!))
    }
    else if (step.kind === 'push') sounds.knockback(ms, pan(step.path[0]), pan(step.path.at(-1)!))
    else if (step.kind === 'shot') sounds[step.projectile](ms, pan(step.from))
    else if (step.kind === 'swing') sounds.swing(ms, pan(step.at))
    else if (step.kind === 'blast') sounds.blast(pan(step.at))
    else if (step.kind === 'pop' && step.hit) sounds.hit(at, step.text === 'Stunned')
  }, Math.max(0, wait))
}

/** How long taking off or landing takes, and bobbing up and down once. */
const TAKEOFF = 250
const BOB = 1600
/** How long swaying from side to side and back takes, and how far, in radians. */
const SWAY = 2200
const TILT = 0.14

const offGround = (f: Figure): boolean => f.hovering || f.swinging

/** Brings everyone a little nearer to hovering, or to the ground. Returns whether they're there. */
function rise(p: Playing, m: Encounter, still: boolean, now: number): boolean {
  // No more than a little at once, however long it is since the last time this was drawn.
  const step = still ? 1 : Math.min(0.1, (now - p.liftedAt) / TAKEOFF)
  p.liftedAt = now
  for (const f of m.figures) p.lifts.set(f.id, Math.max(0, Math.min(1, (p.lifts.get(f.id) ?? 0) + (offGround(f) ? step : -step))))
  return m.figures.every((f) => p.lifts.get(f.id) === (offGround(f) ? 1 : 0))
}

/** Where someone is going, or last went, as far as has been shown. */
function tripOf(p: Playing, f: Figure, now: number): Trip {
  const trips = p.trips.get(f.id)!
  return trips.findLast((t) => now >= t.since) ?? trips[0]
}

/** Whoever appears to be carrying someone. */
function bearer(p: Playing, m: Encounter, f: Figure, now: number): Figure | null {
  // Just picked up, and there by now; or on the way, even if they've been put down since.
  const trip = tripOf(p, f, now)
  return trip.carried ? m.hero : f.heldBy && trip === p.trips.get(f.id)!.at(-1) && now >= trip.since + trip.time ? f.heldBy : null
}

/** Where someone appears to be. */
function place(p: Playing, f: Figure, now: number): Hex {
  const trip = tripOf(p, f, now)
  const points = trip.points.map(middleOf)
  const k = trip.time ? Math.max(0, Math.min(1, (now - trip.since) / trip.time)) * (points.length - 1) : points.length - 1
  const i = Math.min(points.length - 1, Math.floor(k))
  const next = points[Math.min(points.length - 1, i + 1)]
  return { x: points[i].x + (next.x - points[i].x) * (k - i), y: points[i].y + (next.y - points[i].y) * (k - i) }
}

/** The top left corner of the view in pixels: around the hero, but not past the edges. */
function camera(m: Encounter, p: Playing, { w, h }: { w: number; h: number }, cell: number, now: number): Hex {
  const at = p.trips.has(0) ? place(p, m.hero, now) : middleOf(m.hero)
  const along = (middle: number, view: number, whole: number) =>
    view >= whole ? (whole - view) / 2 : Math.max(0, Math.min(whole - view, middle - view / 2))
  return { x: along(at.x * cell, w, WORLD.w * cell), y: along(at.y * cell, h, WORLD.h * cell) }
}

const condition = (f: Figure): string =>
  f.surrendered ? 'gave up' : f.status() || (f.prone ? 'on the ground' : '')

function describe(f: Figure): string {
  const state = condition(f)
  return `${f.name}${f.weapon && f.up ? ` (${f.weapon.name})` : ''}${state ? `, ${state}` : ''}${f.carries && f.up ? `, with ${f.carries}` : ''}`
}

const PACE: Record<Pace, string> = {
  half: 'half a phase', full: 'the whole phase', 'non-combat': 'non-combat speed, the whole phase, half DCV',
}
/** Over rooms the hero hasn't looked into. */
const UNSEEN = '#1a1c24a0'
const TINT: Record<Pace, string> = { half: '#ffe08a66', full: '#ffe08a26', 'non-combat': '#6db3ff30' }

/** What's under the pointer. */
function hint(m: Encounter, h: Hex | null): string {
  if (!h) return m.yours ? 'Bright hexes: move and still act. Dim: the whole phase. Blue: non-combat speed.' : ''
  const who = m.knownAt(h) ?? m.figures.find((f) => f.height > 0 && f.x === h.x && f.y === h.y)
  if (who?.height) return `${sentence(who.name)}, ${who.height}" up`
  if (who) return who === m.hero ? who.name : `${sentence(describe(who))}, ${apart(who, m.hero)}" away`
  const spot = m.spots().get(Street.index(h))
  if (spot) return `${spot.name} ${spot.note}: ${Math.round(Math.min(0.99, spot.chance ?? 1) * 100)}% likely, the whole phase`
  const move = m.moves().get(Street.index(h))
  if (move) return `${wayName(move.by)[0].toUpperCase()}${wayName(move.by).slice(1)} here: ${PACE[move.pace]}, ${move.END} END${move.burns ? `, THROUGH FIRE (${move.burns}")` : ''}`
  const names: Partial<Record<Tile, string>> = { building: 'A building', car: m instanceof Wreck ? 'A car' : 'A parked car', wall: 'A wall', door: 'A door' }
  return (m.burning(h) ? 'On fire' : names[m.street.tile(h)]) ?? (m.street.isExit(h) ? 'A way out' : `${apart(m.hero, h)}" away`)
}

/** The outline of a hex, `inset` smaller all around. */
function outline(ctx: CanvasRenderingContext2D, h: Hex, cell: number, inset = 0): void {
  const c = middleOf(h)
  const r = cell / Math.sqrt(3) - inset
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6
    ctx.lineTo(c.x * cell + r * Math.cos(a), c.y * cell + r * Math.sin(a))
  }
  ctx.closePath()
}

function draw(
  ctx: CanvasRenderingContext2D, session: Session, size: { w: number; h: number }, cell: number,
  p: Playing, hover: Hex | null, moves: ReturnType<Encounter['moves']> | null, now: number,
): void {
  const m = session.encounter!
  const { street, hero } = m
  const cam = camera(m, p, size, cell, now)
  ctx.fillStyle = COLORS.building
  ctx.fillRect(0, 0, size.w, size.h)
  ctx.save()
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y))

  street.tiles.forEach((tile, i) => {
    const h = Street.at(i)
    if (tile === 'building') return
    outline(ctx, h, cell)
    ctx.fillStyle = COLORS[tile]
    ctx.fill()
    if (tile === 'floor' && m instanceof HouseFire && !m.searched.has(i)) {
      ctx.fillStyle = UNSEEN
      ctx.fill()
    }
    const move = moves?.get(i)
    if (move) {
      ctx.fillStyle = TINT[move.pace]
      ctx.fill()
    }
    ctx.strokeStyle = '#00000030'
    ctx.lineWidth = 1
    ctx.stroke()
  })
  drawRoofs(ctx, street, cell)
  drawCars(ctx, street, cell)
  drawFires(ctx, m.fires, cell, now)
  if (moves) {
    for (const i of m.spots().keys()) {
      outline(ctx, Street.at(i), cell, 2)
      ctx.strokeStyle = '#ffe08a99'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
  }

  if (hover && moves?.has(Street.index(hover))) {
    outline(ctx, hover, cell, 2)
    ctx.strokeStyle = '#ffe08a'
    ctx.lineWidth = 2.5
    ctx.stroke()
  }

  const { target } = session
  const here = m.figures.filter((f) => !m.hidden(f) && (p.found.get(f.id) ?? 0) <= now).filter((f) => !f.gone || (p.trips.get(f.id)!.at(-1)!.since + 700 > now && now < p.until))
  // Those lying down go under those on their feet.
  for (const f of here.sort((a, b) => Number(b.out) - Number(a.out) || Number(a === hero) - Number(b === hero))) {
    drawFigure(ctx, f, bearer(p, m, f, now), place(p, f, now), cell, f === target && !m.over, p, now)
  }

  for (const { step, since } of p.effects) {
    if (now < since) continue
    if (step.kind === 'blast') {
      const c = middleOf(step.at)
      const k = Math.min(1, (now - since) / stepTime(step))
      ctx.globalAlpha = 0.75 * (1 - k)
      ctx.fillStyle = '#ffb347'
      ctx.beginPath()
      ctx.arc(c.x * cell, c.y * cell, Math.sqrt(k) * step.radius * cell, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    if (step.kind === 'shot') {
      const [a, b] = [middleOf(step.from), middleOf(step.to)]
      const k = Math.min(1, (now - since) / (stepTime(step) * 0.7))
      const tail = step.projectile === 'ray' ? 0 : Math.max(0, k - 0.25)
      ctx.strokeStyle = step.projectile === 'ray' ? '#ffd84a' : '#ffffff'
      ctx.lineWidth = step.projectile === 'ray' ? 4 : 2.5
      ctx.beginPath()
      ctx.moveTo((a.x + (b.x - a.x) * tail) * cell, (a.y + (b.y - a.y) * tail) * cell)
      ctx.lineTo((a.x + (b.x - a.x) * k) * cell, (a.y + (b.y - a.y) * k) * cell)
      ctx.stroke()
    }
  }

  // Calls for help, from rooms where nobody has been found yet.
  if (m instanceof HouseFire && !m.over) {
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    ctx.font = `700 ${Math.max(13, cell * 0.6)}px system-ui, sans-serif`
    for (const { middle } of new Map([...m.heard.values()].map((r) => [r.name, r])).values()) {
      const c = middleOf(middle)
      ctx.strokeStyle = '#101218'
      ctx.lineWidth = 4
      ctx.strokeText('Help!', c.x * cell, c.y * cell + 5)
      ctx.fillStyle = '#8fe3b0'
      ctx.fillText('Help!', c.x * cell, c.y * cell + 5)
    }
  }

  // Words rise from whoever they're about, one above another.
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  ctx.font = `700 ${Math.max(13, cell * 0.55)}px system-ui, sans-serif`
  const stack = new Map<number, number>()
  for (const { step, since } of p.effects) {
    if (step.kind !== 'pop' || now < since) continue
    const row = stack.get(step.id) ?? 0
    stack.set(step.id, row + 1)
    const k = (now - since) / POP
    const who = m.figures.find((f) => f.id === step.id)!
    const c = place(p, who, now)
    const x = Math.max(30, Math.min(WORLD.w * cell - 30, c.x * cell))
    const y = Math.max(16, (c.y - 0.65) * cell - k * 10 - row * cell * 0.6)
    ctx.globalAlpha = Math.min(1, 3 - 3 * k)
    ctx.strokeStyle = '#101218'
    ctx.lineWidth = 4
    ctx.strokeText(step.text, x, y)
    ctx.fillStyle = step.hit ? '#ffb29f' : '#ffffff'
    ctx.fillText(step.text, x, y)
    ctx.globalAlpha = 1
  }
  ctx.restore()
}

/** A light edge where a building meets the open. */
function drawRoofs(ctx: CanvasRenderingContext2D, street: Street, cell: number): void {
  ctx.strokeStyle = '#5a6072'
  ctx.lineWidth = 2
  const r = cell / Math.sqrt(3)
  street.tiles.forEach((tile, i) => {
    if (tile !== 'building') return
    const h = Street.at(i)
    const c = middleOf(h)
    for (let side = 0; side < 6; side++) {
      const a = (Math.PI / 3) * side
      const beside = hexAt({ x: c.x + Math.cos(a), y: c.y + Math.sin(a) })
      if (!Street.inside(beside) || street.tile(beside) === 'building') continue
      ctx.beginPath()
      ctx.moveTo(c.x * cell + r * Math.cos(a - Math.PI / 6), c.y * cell + r * Math.sin(a - Math.PI / 6))
      ctx.lineTo(c.x * cell + r * Math.cos(a + Math.PI / 6), c.y * cell + r * Math.sin(a + Math.PI / 6))
      ctx.stroke()
    }
  })
}

function drawCars(ctx: CanvasRenderingContext2D, street: Street, cell: number): void {
  street.tiles.forEach((tile, i) => {
    const h = Street.at(i)
    // Each takes two hexes, and is drawn from the first.
    if (tile !== 'car') return
    let first = h.x
    while (street.tile({ x: first - 1, y: h.y }) === 'car') first--
    if ((h.x - first) % 2) return
    const c = middleOf(h)
    const [x, y, w, d] = [(c.x - 0.42) * cell, (c.y - 0.4) * cell, cell * 1.84, cell * 0.8]
    ctx.fillStyle = CARS[(h.x * 7 + h.y) % CARS.length]
    ctx.beginPath()
    ctx.roundRect(x, y, w, d, cell * 0.22)
    ctx.fill()
    ctx.fillStyle = '#2a3040'
    ctx.beginPath()
    ctx.roundRect(x + w * 0.24, y + d * 0.12, w * 0.12, d * 0.76, 2)
    ctx.roundRect(x + w * 0.7, y + d * 0.12, w * 0.09, d * 0.76, 2)
    ctx.fill()
  })
}

/** Flames, flickering out of step with each other. */
function drawFires(ctx: CanvasRenderingContext2D, fires: ReadonlyMap<number, number>, cell: number, now: number): void {
  for (const [i, level] of fires) {
    const c = middleOf(Street.at(i))
    const [x, y] = [c.x * cell, (c.y + 0.4) * cell]
    for (const [color, size] of [['#e2541b', 1], ['#ffc53d', 0.55]] as const) {
      const tall = cell * (0.35 + 0.2 * level) * size * (1 + 0.15 * Math.sin(now / 130 + i * 2.3))
      const wide = cell * (0.16 + 0.09 * level) * size
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(x, y - tall)
      ctx.quadraticCurveTo(x + wide * 1.6, y - tall * 0.3, x + wide, y)
      ctx.lineTo(x - wide, y)
      ctx.quadraticCurveTo(x - wide * 1.6, y - tall * 0.3, x, y - tall)
      ctx.fill()
    }
  }
}

function drawFigure(ctx: CanvasRenderingContext2D, f: Figure, bearer: Figure | null, at: Hex, cell: number, chosen: boolean, p: Playing, now: number): void {
  let [x, y] = [at.x * cell, at.y * cell]
  if (f.height > 0) {
    // Their shadow, and how far down it is.
    ctx.fillStyle = '#00000066'
    ctx.beginPath()
    ctx.ellipse(x, y + cell * 0.3, cell * 0.3, cell * 0.12, 0, 0, Math.PI * 2)
    ctx.fill()
    y -= cell * (0.5 + f.height * 0.06)
    ctx.font = `700 ${cell * 0.45}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#101218'
    ctx.lineWidth = 3
    ctx.strokeText(`${f.height}"`, x, y - cell * 0.5)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(`${f.height}"`, x, y - cell * 0.5)
  }
  // Those being carried hover and sway with whoever has them.
  const mover = bearer ?? f
  const lift = p.lifts.get(mover.id) ?? 0
  y -= lift * cell * (0.3 - (mover.swinging ? 0 : 0.07 * Math.cos((now / BOB) * 2 * Math.PI)))
  const swing = p.effects.find((e) => e.step.kind === 'swing' && e.step.id === f.id && now >= e.since)
  if (swing?.step.kind === 'swing') {
    const to = middleOf(swing.step.at)
    const k = Math.sin(((now - swing.since) / stepTime(swing.step)) * Math.PI) * 0.4
    x += (to.x * cell - x) * k
    y += (to.y * cell - y) * k
  }
  const color = SIDES[f.side]
  if (chosen) {
    outline(ctx, { x: f.x, y: f.y }, cell, 1.5)
    ctx.strokeStyle = '#ffe08a'
    ctx.lineWidth = 3
    ctx.stroke()
  }

  // A figure: standing, hands up, or lying down. Fainter when out of it.
  // To scale: a hex is 2 m across, and they're 1.7 m tall with the outline.
  const u = cell * 0.32
  ctx.save()
  ctx.translate(x, y)
  if (mover.swinging && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // From above the head, where the line is.
    ctx.translate(0, -u * 1.1)
    ctx.rotate(lift * TILT * Math.sin((now / SWAY) * 2 * Math.PI))
    ctx.translate(0, u * 1.1)
  }
  // Over the shoulder.
  if (bearer) ctx.translate(cell * 0.22, -cell * 0.3)
  if (f.prone || (bearer && f.out)) ctx.rotate(Math.PI / 2)
  if (!f.up) ctx.globalAlpha = 0.6
  ctx.lineCap = ctx.lineJoin = 'round'
  const hands = f.surrendered ? -u * 0.9 : u * 0.3
  const body = new Path2D()
  body.moveTo(-u * 0.75, hands)
  body.lineTo(0, -u * 0.25)
  body.lineTo(u * 0.75, hands)
  body.moveTo(0, -u * 0.4)
  body.lineTo(0, u * 0.4)
  body.lineTo(-u * 0.5, u * 1.15)
  body.moveTo(0, u * 0.4)
  body.lineTo(u * 0.5, u * 1.15)
  const thick = Math.max(2, cell * 0.1)
  // The white outline is the same figure, a little thicker, underneath.
  for (const [ink, edge] of [['#ffffff', Math.max(1, cell * 0.045)], [color, 0]] as const) {
    ctx.strokeStyle = ctx.fillStyle = ink
    ctx.lineWidth = thick + 2 * edge
    ctx.stroke(body)
    ctx.beginPath()
    ctx.arc(0, -u * 0.75, u * 0.32 + edge, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  const number = f.side === 'thug' ? /\d/.exec(f.name)?.[0] : undefined
  if (number) {
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 ${cell * 0.4}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#101218'
    ctx.lineWidth = 3
    ctx.strokeText(number, x + cell * 0.36, y - cell * 0.16)
    ctx.fillText(number, x + cell * 0.36, y - cell * 0.16)
  }
  const r = cell * 0.4
  const health = Math.max(0, f.STUN.value) / f.original.STUN.value
  if (f.up && health < 1 && !bearer) {
    ctx.fillStyle = '#101218'
    ctx.fillRect(x - r, y + cell * 0.48, r * 2, 4)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x - r, y + cell * 0.48, r * 2 * health, 4)
  }
}

