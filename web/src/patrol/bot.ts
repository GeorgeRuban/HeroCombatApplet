/** Plays the hero, for tests and for finding a fair villain: goes for the nearest foe and hits them. */
import { apart } from './hex'
import type { Encounter } from './encounter'
import { Showdown } from './showdown'
import { Street } from './street'

export function botPhase(m: Encounter, allOut = false): void {
  const { hero } = m
  const foes = m.thugs.filter((t) => t.up).sort((a, b) => apart(a, hero) - apart(b, hero))
  for (const foe of foes) {
    const best = m.attacksOn(foe)[0]
    if (best && best.careful.END > hero.END.value && m.canRecover) return m.rest()
    if (best && best.chance > 0.3) return m.attack(foe, best, allOut ? best.full : best.careful)
  }
  if (hero.STUN.value < hero.original.STUN.value / 3 && m.canRecover) return m.rest()
  // As near as possible, with time left to act if it can be done.
  const goal = foes[0]
  const steps = m.street.walk(goal)
  let to = -1
  let least = steps.get(Street.index(hero))?.steps ?? Infinity
  for (const [i, { pace }] of m.moves()) {
    // Half DCV doesn't matter much against a mugger, but it does against a villain.
    if (pace === 'non-combat' && m instanceof Showdown) continue
    const cost = (steps.get(i)?.steps ?? Infinity) - (pace === 'half' ? 0.5 : 0)
    if (cost < least) [to, least] = [i, cost]
  }
  if (to < 0) m.wait()
  else m.move(Street.at(to))
}

/** Plays to the end. */
export function play(m: Encounter, allOut = false): void {
  for (let i = 0; i < 2000 && !m.over; i++) {
    if (m.yours) botPhase(m, allOut)
    else m.advance()
  }
  if (!m.over) throw new Error('Never ends')
}
