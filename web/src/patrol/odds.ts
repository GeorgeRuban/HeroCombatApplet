/** How hard to hit someone: hard enough to take them out, but not to maim them. */
import type { Attack } from '../engine/combat/actions'
import type { Fighter } from '../engine/combat/fighter'
import { type Dist, KEY, WHOLE_DIE, afterDefenses, convolve, hitChance, rolled } from '../engine/combat/optimal'

/** How much of an attack is used. */
export interface Force {
  /** Damage classes: dice, or thirds of a killing die. */
  power: number
  /** Pulling the punch: half BODY, unless the roll to hit is exactly what was needed. */
  pull: boolean
}

export interface Outlook {
  /** Chance that a hit takes the target out of the fight. */
  out: number
  /** Chance that a hit leaves them dying, not counting what they're knocked into. */
  grave: number
  /** How much of the way to unconscious a hit takes them, on average. */
  harm: number
}

export const canPull = (a: Attack): boolean => !a.isKilling && !a.isStunOnly

// Each number of dice is worked out from the one before.
const DICE: Dist[] = [new Map([[0, 1]])]
function dice(n: number): Dist {
  while (DICE.length <= n) DICE.push(convolve(DICE[DICE.length - 1], WHOLE_DIE, 1 / 6))
  return DICE[n]
}

/** What a hit is likely to do, `needs` being the roll needed to land it. */
export function outlook(a: Attack, { power, pull }: Force, target: Fighter, needs: number): Outlook {
  const dist = canPull(a) && Number.isInteger(power) ? dice(power) : rolled(power, a.isKilling, a.isStunOnly)
  // How many hits aren't held back after all.
  const exact = !pull ? 1 : needs <= 3 ? 1 : needs >= 18 ? 0 : (hitChance(needs) - hitChance(needs - 1)) / hitChance(needs)
  const result = { out: 0, grave: 0, harm: 0 }
  const count = (p: number, STUN: number, BODY: number) => {
    if (p === 0) return
    const [stun, body] = afterDefenses(target, STUN, BODY, a.defense, a.isKilling)
    result.harm += p * Math.min(1, stun / Math.max(1, target.STUN.value))
    const grave = body >= target.BODY.value
    if (grave) result.grave += p
    if (grave || stun >= target.STUN.value) result.out += p
  }
  for (const [key, p] of dist) {
    const [STUN, BODY] = [Math.floor(key / KEY), key % KEY]
    count(p * exact, STUN, BODY)
    if (pull) count(p * (1 - exact), STUN, Math.floor(BODY / 2))
  }
  return result
}

/** The greatest acceptable chance of leaving someone dying. */
const RISK = 0.01

/** The most effective way to use an attack that's safe for whoever it hits.
 * If none is, the gentlest. */
export function careful(a: Attack, target: Fighter, needs: number): Force {
  const step = a.isKilling ? 3 : 1
  let best: Force = { power: Math.min(step, a.damageClass), pull: canPull(a) }
  let most = -1
  for (const pull of canPull(a) ? [false, true] : [false]) {
    for (let power = step; ; power += step) {
      const force = { power: Math.min(power, a.damageClass), pull }
      const { out, grave, harm } = outlook(a, force, target, needs)
      if (grave > RISK) break
      // Harder is only better if it makes a difference.
      if (out + harm / 4 > most + 0.005) {
        most = out + harm / 4
        best = force
      }
      if (out > 0.995 || force.power === a.damageClass) break
    }
  }
  return best
}
