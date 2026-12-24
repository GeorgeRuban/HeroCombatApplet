/** Who notices whom, and from how far away, when a fight starts apart. The
 * rules (5th Edition Revised) give no encounter distances; these come from
 * turning the Range Modifier around: how far away could this roll have
 * succeeded? */
import { f32, jround } from '../java'
import { attackRoll } from '../rng'
import type { CombatHero } from './combatHero'

/** The farthest anyone notices anyone, in hexes. */
export const FARTHEST = 64
/** Not noticed even from the next hex. */
export const UNNOTICED = -1

/** A Perception roll: 9 + INT/5. */
export const perceptionOf = (hero: CombatHero) => 9 + jround(f32(hero.INT.value / 5))

/** The best Stealth roll, 0 without the skill: "Breakfall, Climbing, Stealth
 * 14-". The roll is 9 + DEX/5 if not given. */
export function stealthOf(hero: CombatHero): number {
  let best = 0
  for (const p of hero.written.powers) {
    const m = /stealth(?:.*?(\d+)-)?/i.exec(p.text)
    if (m) best = Math.max(best, m[1] ? Number(m[1]) : 9 + jround(f32(hero.DEX.value / 5)))
  }
  return best
}

/** How far away (in hexes between the two) a Perception roll made by this
 * much notices someone: 4", doubling for every 2 points, as the Range
 * Modifier does. */
export function noticedAt(madeBy: number): number {
  return madeBy < 0 ? UNNOTICED : Math.min(FARTHEST, 4 * 2 ** Math.floor(madeBy / 2))
}

export interface Look {
  distance: number
  /** The rolls, for the log. */
  rolls: string
}

/** Rolls Perception against the other's Stealth, if they have it: whatever
 * Stealth is made by comes off the Perception roll (p. 353). */
export function look(viewer: CombatHero, other: CombatHero): Look {
  const needs = perceptionOf(viewer)
  const roll = attackRoll()
  let rolls = `Perception ${needs}-, rolls ${roll}`
  let hidden = 0
  const stealth = stealthOf(other)
  if (stealth > 0) {
    const stealthRoll = attackRoll()
    hidden = Math.max(0, stealth - stealthRoll)
    rolls += `; ${other.name}'s Stealth ${stealth}-, rolls ${stealthRoll}`
  }
  return { distance: noticedAt(needs - roll - hidden), rolls }
}
