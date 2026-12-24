/** The structured action events (what the combat strip animates) must agree
 * with what the engine actually did, across many seeded fights. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { type ActionEvent, isDown } from './combat/narration'
import { SamBellParser } from './parser/samBell'
import { mulberry32, setRandomSource } from './rng'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)

function fight(i: number): ActionEvent[] {
  setRandomSource(mulberry32(500 + i))
  const a = heroes[(i * 5) % heroes.length]
  const b = heroes[(i * 7 + 3) % heroes.length]
  const c = new Combat(new CombatHero(a), new CombatHero(b))
  c.run(400)
  setRandomSource(Math.random)
  return c.narration.entries.filter((e): e is ActionEvent => e.kind === 'action')
}

describe('action events', () => {
  const events = Array.from({ length: 30 }, (_, i) => fight(i)).flat()

  it('are recorded for every action', () => {
    expect(events.length).toBeGreaterThan(100)
  })

  it('chain positions: each move starts where the hero was, and ends where the event says', () => {
    for (const e of events) {
      const at = new Map(e.start.map((p) => [p.name, p.x]))
      for (const s of e.steps) {
        if (s.kind === 'move' || s.kind === 'knockback') {
          expect(s.from).toBe(at.get(s.who))
          at.set(s.who, s.to)
        } else if (s.kind === 'attack') {
          expect(s.from).toBe(at.get(s.who))
          expect(s.to).toBe(at.get(s.target))
        }
      }
      for (const p of e.end) expect(at.get(p.name)).toBe(p.x)
    }
  })

  it('follow every hit attack with the target being hit, and no miss', () => {
    for (const e of events) {
      e.steps.forEach((s, i) => {
        if (s.kind !== 'attack') return
        const next = e.steps[i + 1]
        if (s.hit) expect(next).toMatchObject({ kind: 'hit', who: s.target })
        else expect(next?.kind === 'hit' && next.who === s.target).toBe(false)
      })
    }
  })

  it('show a hit on anyone who goes down, for the log to report it with', () => {
    const downs = events.flatMap((e) => e.end.filter((p) => isDown(p.status)).map((p) => ({ e, p })))
    expect(downs.length).toBeGreaterThan(10)
    for (const { e, p } of downs) expect(e.steps.some((s) => s.kind === 'hit' && s.who === p.name)).toBe(true)
  })

  it('show a Dodge whenever one is used, and only then', () => {
    const dodges = events.filter((e) => e.action?.name.includes('Dodge'))
    expect(dodges.length).toBeGreaterThan(0)
    expect(events.filter((e) => e.steps.some((s) => s.kind === 'dodge'))).toEqual(dodges)
  })

  it('include ranged rays and missiles, hits and misses', () => {
    const attacks = events.flatMap((e) => e.steps).filter((s) => s.kind === 'attack')
    const kinds = new Set(attacks.map((s) => `${s.ranged ? s.projectile : 'hth'}:${s.hit ? 'hit' : 'miss'}`))
    for (const k of ['ray:hit', 'ray:miss', 'hth:hit', 'hth:miss']) expect(kinds.has(k), k).toBe(true)
  })
})
