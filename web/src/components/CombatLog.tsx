import { useEffect, useRef } from 'react'
import type { Combat } from '../engine/combat/combat'
import type { FrameMarker } from '../engine/combat/narration'

/** Draws one ASCII "comic frame" (e.g. "___B*))))H___") as a strip of hexes. */
export function HexStrip({ frame, markers, sideOf }: { frame: string; markers: FrameMarker[]; sideOf: (name: string) => number }) {
  const who = new Map(markers.map((m) => [m.letter, m]))
  return (
    <div className="hexstrip" role="img" aria-label={frame}>
      {[...frame].map((c, i) => {
        const m = who.get(c)
        if (m) {
          return <span key={i} className={`hex hero side-${sideOf(m.name)}`} title={m.name}>{c}</span>
        }
        const cls = c === ')' || c === '(' ? 'move' : c === '-' ? 'zap' : c === '*' ? 'hit' : c === '.' ? 'mid' : ''
        const glyph = c === ')' ? '›' : c === '(' ? '‹' : c === '*' ? '✶' : ''
        return <span key={i} className={`hex ${cls}`}>{glyph}</span>
      })}
    </div>
  )
}

/** Commentary with the name of whoever takes damage ("X takes 12 STUN") in bold. */
function withHits(text: string, names: string[]) {
  // longest first, so "Flash II" wins over "Flash"
  const alts = [...names].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = text.split(new RegExp(`(${alts.join('|')})(?= takes )`))
  return parts.map((part, i) => (i % 2 === 1 ? <b key={i} className="took-hit">{part}</b> : part))
}

/** The running commentary for the current fight. */
export function CombatLog({ combat, sideOf }: { combat: Combat | null; sideOf: (name: string) => number }) {
  const box = useRef<HTMLDivElement>(null)
  const size = combat ? combat.narration.text.length : 0
  // keep the newest narration in view, scrolling only the log itself
  useEffect(() => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [combat, size])

  if (!combat) {
    return <div className="log empty">Pick a hero on each side, then press a Fight button.</div>
  }
  const { hero1, hero2 } = combat
  return (
    <div className="log" aria-live="polite" ref={box}>
      <p className="versus">
        <span className={`side-${sideOf(hero1.name)}`}>{hero1.name}</span> vs.{' '}
        <span className={`side-${sideOf(hero2.name)}`}>{hero2.name}</span>
      </p>
      {combat.narration.entries.map((e, i) => {
        if (e.kind === 'header') return <h5 key={i} className="log-header">Round {e.round}, segment {e.phase}</h5>
        if (e.kind === 'frame') return <HexStrip key={i} frame={e.frame} markers={e.markers} sideOf={sideOf} />
        if (e.kind === 'action') return null
        return <p key={i} className="log-text">{withHits(e.text.replace(/\n$/, ''), [hero1.name, hero2.name])}</p>
      })}
      {combat.victor && (
        <p className={`winner side-${sideOf(combat.victor.name)}`}>{combat.victor.name} wins!</p>
      )}
      {combat.draw && <p className="winner">It's a draw!</p>}
    </div>
  )
}
