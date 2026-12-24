import { useEffect, useRef } from 'react'
import type { Combat } from '../engine/combat/combat'
import type { FrameMarker } from '../engine/combat/narration'
import { ActionSummary } from './ActionSummary'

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
    return <div className="log empty">What happens in the fight is written here.</div>
  }
  const [first, second] = [combat.hero1, combat.hero2].sort((a, b) => sideOf(a.name) - sideOf(b.name))
  // one header per segment, even when both heroes act in it
  const headers = combat.narration.entries.filter((e) => e.kind === 'header')
  const repeats = new Set(headers.filter((h, i) => h.round === headers[i - 1]?.round && h.phase === headers[i - 1]?.phase))
  const entries = combat.narration.entries.filter((e) => e.kind !== 'header' || !repeats.has(e))
  return (
    <div className="log" aria-live="polite" ref={box}>
      <p className="versus">
        <span className={`side-${sideOf(first.name)}`}>{first.name}</span> vs.{' '}
        <span className={`side-${sideOf(second.name)}`}>{second.name}</span>
      </p>
      {entries.map((e, i) => {
        if (e.kind === 'header') return <h5 key={i} className="log-header">Round {e.round}, segment {e.phase}</h5>
        if (e.kind === 'frame') return <HexStrip key={i} frame={e.frame} markers={e.markers} sideOf={sideOf} />
        if (e.kind === 'action') return <ActionSummary key={i} event={e} />
        // the result has its own line below
        const text = e.text.replace(/(^|\n)(.* wins!|It's a draw!)\n$/, '').replace(/\n$/, '')
        return text && <p key={i} className="log-text">{text}</p>
      })}
      {combat.victor && (
        <p className={`winner side-${sideOf(combat.victor.name)}`}>{combat.victor.name} wins!</p>
      )}
      {combat.draw && <p className="winner">It's a draw!</p>}
    </div>
  )
}
