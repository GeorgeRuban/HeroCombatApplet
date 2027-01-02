import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Combat } from '../engine/combat/combat'
import type { CombatHero } from '../engine/combat/combatHero'
import type { ActionEvent, ActionStep, HexPosition } from '../engine/combat/narration'
import { stepMs } from '../app/pacing'
import { sounds } from '../app/sound'

/** Hexes shown either side of the action. */
const MARGIN = 3
const MIN_WIDTH = 13
/** The largest a hex is drawn, in pixels: in a wide strip the camera shows
 * more hexes rather than zooming in further, so figures stay a sensible size. */
const MAX_HEX_PX = 36

/** Where a ranged attack's ray or missile stops: at the target on a hit,
 * further on past it on a miss. */
function shotEnd(s: Extract<ActionStep, { kind: 'attack' }>): number {
  if (s.hit) return s.to
  return s.to + Math.sign(s.to - s.from) * s.overshoot
}

type View = { lo: number; width: number }

/** How long the camera takes to pan or zoom to a new view, at 1×. */
const CAMERA_MS = 500

/** The hexes to show: every position the action touched, plus a margin.
 * The camera holds still while everything is still comfortably in view (and
 * it isn't zoomed far out), so it moves only when it has to. */
function viewOf(event: ActionEvent | null, now: HexPosition[], previous: View | null, minWidth: number): View {
  const xs = now.map((p) => p.x)
  if (event) {
    xs.push(...event.start.map((p) => p.x), ...event.end.map((p) => p.x))
    for (const s of event.steps) {
      if (s.kind === 'move' || s.kind === 'knockback') xs.push(s.from, s.to)
      else if (s.kind === 'attack') xs.push(s.from, s.ranged ? shotEnd(s) : s.to)
    }
  }
  // no fight yet: nothing to frame
  if (xs.length === 0) return previous ?? { lo: -Math.floor(minWidth / 2), width: minWidth }
  const [min, max] = [Math.min(...xs), Math.max(...xs)]
  let lo = min - MARGIN
  let width = max + MARGIN - lo + 1
  if (previous) {
    const fits = previous.lo <= min - 1 && previous.lo + previous.width - 1 >= max + 1
    const notTooWide = previous.width <= Math.max(minWidth, width * 1.6)
    if (fits && notTooWide && previous.width >= minWidth) return previous
  }
  if (width < minWidth) {
    lo -= Math.floor((minWidth - width) / 2)
    width = minWidth
  }
  return { lo, width }
}

/** A compact STUN / BODY / END meter, coloured like the Combat Stats ones. */
function MiniBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <span className="mini-bar" title={`${label} ${value}/${max}`}>
      <span className="mini-bar-label">{label}</span>
      <span className="mini-bar-track"><span className="mini-bar-fill" style={{ width: `${pct}%` }} data-low={pct < 34} /></span>
    </span>
  )
}

/** How much larger to draw someone with Growth. Their true size (15 levels is
 * 32 hexes tall) wouldn't fit, so it's only a hint: up to 1.7 times. */
const growScale = (levels: number) => 1 + 0.7 * Math.min(1, levels / 15)

const BODY_LINES = (
  <>
    <path d="M12 10.5 L12 22" />
    <path d="M12 22 L6.5 34 M12 22 L17.5 34" />
    <path d="M12 13.5 L6 19.5 M12 13.5 L21 12.5" />
  </>
)

/** A hero in a fighting stance, facing right (1) or left (-1), drawn in the
 * side's colour, with a faint outline while a Force Field protects them. */
function Figure({ facing, shielded }: { facing: number; shielded: boolean }) {
  return (
    <svg className="figure" viewBox="0 0 24 36" aria-hidden="true"
      style={{ transform: facing < 0 ? 'scaleX(-1)' : undefined }}>
      <g className="bob">
        <g className="force-field" data-up={shielded} stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="12" cy="5" r="2.6" />
          {BODY_LINES}
        </g>
        <circle cx="12" cy="5" r="4.2" fill="currentColor" />
        <g stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          {BODY_LINES}
        </g>
      </g>
    </svg>
  )
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** The fight as it stands, with the latest action animated: moves and
 * knockback slide, rays and missiles fly (stopping at the target on a hit,
 * flying on past on a miss), and whoever is hit flashes. */
export function CombatStrip({ combat, waiting, sideOf, speed, sound }: {
  combat: Combat | null
  /** Shown until there is a fight. */
  waiting: string
  sideOf: (name: string) => number
  /** Animation speed: 1 is normal, 2 twice as fast. */
  speed: number
  /** Play sound effects with the animation. */
  sound: boolean
}) {
  const track = useRef<HTMLDivElement>(null)
  const shot = useRef<HTMLDivElement>(null)
  const event = combat?.narration.lastAction() ?? null
  const heroes: CombatHero[] = combat ? [combat.hero1, combat.hero2] : []
  const now = combat ? combat.positions() : []
  // the camera: remembered between renders so it can hold still
  const [camera, setCamera] = useState<View | null>(null)
  const [stripPx, setStripPx] = useState(0)
  const minWidth = Math.max(MIN_WIDTH, Math.ceil(stripPx / MAX_HEX_PX))
  const { lo, width } = viewOf(event, now, camera, minWidth)
  if (camera?.lo !== lo || camera.width !== width) setCamera({ lo, width })
  // hexes drawn: the view plus a view's width either side, so the edges are
  // already there when the camera pans or zooms out
  const cellsFrom = lo - width
  const cellCount = width * 3

  // Whoever the action hits keeps their earlier look (status and bars) until
  // the blow lands, rather than showing the result while the ray is in flight.
  const animates = !(reducedMotion() && !sound)
  const [landed, setLanded] = useState<{ event: ActionEvent | null; names: string[] }>({ event: null, names: [] })
  const held = new Set<string>()
  if (event && animates) {
    for (const s of event.steps) if (['hit', 'knockdown', 'fall', 'stand', 'recover'].includes(s.kind) && 'who' in s) held.add(s.who)
    if (landed.event === event) landed.names.forEach((n) => held.delete(n))
  }
  const shown = (h: CombatHero) => {
    const before = held.has(h.name) ? event?.start.find((p) => p.name === h.name) : undefined
    return before ?? { status: h.status(), STUN: h.STUN.value, BODY: h.BODY.value, END: h.END.value, shielded: h.shielded, prone: h.prone, hovering: h.hovering, swinging: h.swinging }
  }

  // Keep each name-and-bars label inside the strip: near an edge it would
  // otherwise trail off the side. Runs after every render and on resize.
  useLayoutEffect(() => {
    const root = track.current
    if (!root) return
    const fit = () => {
      const pad = 4
      const px = root.clientWidth
      root.querySelectorAll<HTMLElement>('.token').forEach((token) => {
        const label = token.querySelector<HTMLElement>('.token-label')
        if (!label) return
        // where the label sits once the hero is at rest on their hex, measured
        // from layout, so a running animation doesn't skew it
        const tokenLeft = ((Number(token.dataset.x) - lo + 0.5) / width) * root.clientWidth - token.offsetWidth / 2
        const left = tokenLeft + label.offsetLeft
        const right = left + label.offsetWidth
        const dx = left < pad ? pad - left : right > px - pad ? px - pad - right : 0
        label.style.translate = dx ? `${dx}px 0` : ''
      })
    }
    fit()
    const observer = new ResizeObserver(() => {
      fit()
      setStripPx(root.clientWidth)
    })
    observer.observe(root)
    return () => observer.disconnect()
  })

  useLayoutEffect(() => {
    const root = track.current
    if (!root || !event) return
    // with reduced motion the steps keep their timing (for the sounds) but
    // nothing moves
    const still = reducedMotion()
    if (still && !sound) return
    const tokens = new Map<string, HTMLElement>()
    root.querySelectorAll<HTMLElement>('[data-hero]').forEach((el) => tokens.set(el.dataset.hero!, el))
    const running: Animation[] = []
    let cancelled = false
    const timers: ReturnType<typeof setTimeout>[] = []
    const play = (el: HTMLElement | null | undefined, frames: Keyframe[], ms: number, fill: FillMode = 'none') => {
      if (cancelled) return Promise.resolve()
      if (still) return new Promise<void>((done) => { timers.push(setTimeout(done, ms)) })
      if (!el) return Promise.resolve()
      const a = el.animate(frames, { duration: ms, fill, easing: 'ease-in-out' })
      running.push(a)
      return a.finished.then(() => undefined, () => undefined)
    }

    // stereo position of a hex in the current view, -1 (left) to 1 (right)
    const pan = (x: number) => (((x - lo + 0.5) / width) * 2 - 1) * 0.8
    const at = (who: string) => event!.end.find((p) => p.name === who)?.x ?? 0
    const sfx = (f: () => void) => {
      if (sound && !cancelled) f()
    }
    // the blow has landed: show the target as they are now
    const land = (who: string) => {
      if (!cancelled) setLanded((l) => ({ event, names: [...(l.event === event ? l.names : []), who] }))
    }

    async function run() {
      // start from where everyone was before the action
      for (const p of event!.start) play(tokens.get(p.name), [{ '--x': p.x }, { '--x': p.x }], 0, 'forwards')
      for (const s of event!.steps) {
        if (cancelled) return
        const ms = stepMs(s, speed)
        const el = 'who' in s ? tokens.get(s.who) : undefined
        if (s.kind === 'move' || s.kind === 'knockback') {
          sfx(() => s.kind === 'move'
            ? sounds.move(s.by, ms, pan(s.from), pan(s.to))
            : sounds.knockback(ms, pan(s.from), pan(s.to)))
          await play(el, [{ '--x': s.from }, { '--x': s.to }], ms, 'forwards')
        } else if (s.kind === 'attack' && s.ranged) {
          const sh = shot.current
          if (sh) {
            sh.className = `shot ${s.projectile} side-${sideOf(s.who)}${s.hit ? ' hit' : ''}`
            sh.style.setProperty('--s', String(s.from))
          }
          sfx(() => sounds[s.projectile](ms * 0.8, pan(s.from)))
          // the head of the ray or the missile, from the shooter to its end
          // point; a ray is drawn from the shooter to its head
          await play(sh, [{ '--e': s.from, opacity: 1 }, { '--e': shotEnd(s), opacity: 1 }], ms * 0.8, 'forwards')
          await play(sh, [{ opacity: 1 }, { opacity: 0 }], ms * 0.2, 'forwards')
        } else if (s.kind === 'attack') {
          // hand to hand: lunge at the target and back
          const dir = Math.sign(s.to - s.from) || 1
          sfx(() => sounds.swing(ms, pan(s.from)))
          const arm = shot.current
          if (arm && Math.abs(s.to - s.from) > 1) {
            // a giant reaches out to them instead
            arm.className = `shot reach side-${sideOf(s.who)}`
            arm.style.setProperty('--s', String(s.from))
            await play(arm, [{ '--e': s.from, opacity: 1 }, { '--e': s.to, opacity: 1 }], ms * 0.6, 'forwards')
            void play(arm, [{ '--e': s.to, opacity: 1 }, { '--e': s.from, opacity: 0 }], ms * 0.4, 'forwards')
            continue
          }
          await play(el, [{ transform: 'translateX(0)' }, { transform: `translateX(${dir * 70}%)` }, { transform: 'translateX(0)' }], ms)
        } else if (s.kind === 'hit') {
          land(s.who)
          sfx(() => sounds.hit(pan(at(s.who)), s.stunned))
          await play(el, [
            { opacity: 1, filter: 'brightness(1)' }, { opacity: 0.2, filter: 'brightness(2.2)' },
            { opacity: 1, filter: 'brightness(1)' }, { opacity: 0.2, filter: 'brightness(2.2)' },
            { opacity: 1, filter: 'brightness(1)' },
          ], ms)
        } else if (s.kind === 'knockdown' || s.kind === 'fall') {
          // they fall as they are drawn prone, and stay there
          land(s.who)
          sfx(() => sounds.knockdown(pan(at(s.who))))
          await play(el, [], ms)
        } else if (s.kind === 'breakfall') {
          if (!s.success || event!.end.find((p) => p.name === s.who)?.prone) continue
          // a somersault onto their feet
          sfx(() => sounds.breakfall(ms, pan(at(s.who))))
          await play(el, [{ transform: 'rotate(0)' }, { transform: 'translateY(-30%) rotate(180deg)' }, { transform: 'rotate(360deg)' }], ms)
        } else if (s.kind === 'stand') {
          land(s.who)
          sfx(() => sounds.stand(ms, pan(at(s.who))))
          await play(el, [], ms)
        } else if (s.kind === 'dodge') {
          sfx(() => sounds.dodge(ms, pan(at(s.who))))
          await play(el, ['0) rotate(0', '-25%) rotate(-14deg', '20%) rotate(11deg', '0) rotate(0']
            .map((t) => ({ transform: `translateX(${t})` })), ms)
        } else if (s.kind === 'recover') {
          // a deep breath, as the bars fill
          land(s.who)
          sfx(() => sounds.recover(ms, pan(at(s.who))))
          await play(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', filter: 'brightness(1.4)' }, { transform: 'scale(1)' }], ms)
        } else if (s.kind === 'unstun') {
          sfx(() => sounds.unstun(pan(at(s.who))))
          await play(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], ms)
        }
      }
      // hand back to the rendered (final) positions
      if (!cancelled) running.forEach((a) => a.cancel())
      if (combat?.victor) sfx(() => sounds.victory())
    }
    void run()
    return () => {
      cancelled = true
      running.forEach((a) => a.cancel())
      timers.forEach(clearTimeout)
    }
    // replay only when a new action arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event])

  if (!combat) return <div className="strip empty">{waiting}</div>
  const cameraStyle = { '--lo': lo, '--span': width, '--camera-ms': `${CAMERA_MS / speed}ms` } as CSSProperties
  return (
    <div className="strip" ref={track} role="img" style={cameraStyle}
      aria-label={heroes.map((h) => `${h.name} at hex ${h.x}${h.status() ? `, ${h.status()}` : ''}${h.prone ? ', prone' : ''}`).join('; ')}>
      <div className="strip-hexes"
        style={{ '--from': cellsFrom, '--count': cellCount, gridTemplateColumns: `repeat(${cellCount}, 1fr)` } as CSSProperties}>
        {Array.from({ length: cellCount }, (_, i) => <span key={cellsFrom + i} className={cellsFrom + i === 0 ? 'cell origin' : 'cell'} />)}
      </div>
      <div className="shot" ref={shot} />
      {heroes.map((h, i) => {
        const look = shown(h)
        return (
        <div key={h.name} data-hero={h.name} data-x={h.x}
          // the name trails away from the opponent, so adjacent names don't overlap
          className={`token side-${sideOf(h.name)} ${look.status}${look.prone ? ' prone' : ''}${look.hovering ? ' hovering' : look.swinging ? ' swinging' : ''} ${h.x <= heroes[1 - i].x ? 'name-left' : 'name-right'}`}
          style={{ '--x': h.x, '--grow': growScale(h.growth) } as CSSProperties}>
          <div className="token-label">
            <span className="token-name">{h.name}</span>
            <MiniBar label="STUN" value={look.STUN} max={h.original.STUN.value} />
            <MiniBar label="BODY" value={look.BODY} max={h.original.BODY.value} />
            <MiniBar label="END" value={look.END} max={h.original.END.value} />
          </div>
          <Figure facing={h.direction} shielded={look.shielded} />
        </div>
        )
      })}
    </div>
  )
}
