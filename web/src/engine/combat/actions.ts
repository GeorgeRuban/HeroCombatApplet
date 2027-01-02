/** Combat actions and damage. Port of Action.java, Attack.java, Move.java
 * and Damage.java. */
import { IllegalArgumentError, f32, idiv, int, substr } from '../java'
import { dieRoll } from '../rng'
import {
  type Defense, ENERGY_DEFENSE, PHYSICAL_DEFENSE, RESISTANT_PHYSICAL_DEFENSE, defenseName,
} from './defense'
import type { ActionPower } from './powers'

/** Something a character can do on a phase: attack, dodge, move. */
export class Action {
  name: string
  /** Power this was made from; null for the special "Random Action" etc. */
  original: ActionPower | null = null
  enduranceCost: number
  DCV = 0
  /** OCV modifier before any range penalty: see OCV. */
  baseOCV = 0
  isMartial = false
  /** Half move made before the action, if any. (The original charged -1 OCV
   * for one; the rules don't.) */
  halfMove: Move | null = null

  constructor(name: string, enduranceCost = 1) {
    this.name = name
    this.enduranceCost = enduranceCost
  }

  /** OCV modifier as things stand. */
  get OCV(): number {
    return this.baseOCV
  }

  spendCharge(): void {
    if (this.original != null && this.original.charges > 0) this.original.charges--
  }

  /** Charges left, -1 if the power doesn't use charges. */
  chargesLeft(): number {
    return this.original != null ? this.original.charges : -1
  }

  equals(o: unknown): boolean {
    if (!(o instanceof Action)) return false
    return this.name === o.name
      && this.enduranceCost === o.enduranceCost
      && this.DCV === o.DCV
      && this.baseOCV === o.baseOCV
      && this.isMartial === o.isMartial
  }

  toString(): string {
    let buf = ''
    if (this.halfMove != null) buf += `${this.halfMove.toString()}, and `
    buf += this.name
    if (this.isMartial || this.OCV !== 0 || this.DCV !== 0) {
      buf += '\t' + (this.OCV >= 0 ? '+' : '') + this.OCV + '/' + (this.DCV >= 0 ? '+' : '') + this.DCV
    }
    if (this.chargesLeft() >= 0) buf += `, ${this.chargesLeft()} charges`
    if (this.enduranceCost > 0 || (this.enduranceCost === 0 && this.chargesLeft() < 0)) {
      buf += `, ${this.enduranceCost} END`
    }
    return buf
  }
}

/** Taking a Recovery (5th Edition Revised, p. 424): the whole phase, doing
 * nothing else, at half DCV. It comes at the end of the segment, unless the
 * hero takes damage first. */
export const RECOVER = new Action('Recover', 0)

/** To-hit targets. */
export const TARGET_DCV = 0
export const TARGET_ECV = 1

/** Damage dice text for a damage class, e.g. "8 1/2d6" or "2d6+1K". */
export function diceString(dice: number, isKilling = false): string {
  if (isKilling) dice = f32(dice / 3)
  const intDice = int(dice)
  const remainder = f32(dice - intDice)
  const half = remainder >= 0.5
  const pip = remainder >= f32(0.33)
  let s: string
  if (intDice === 0) s = half ? '1/2d6' : pip ? '1 pip' : '0'
  else s = half ? `${intDice} 1/2d6` : pip ? `${intDice}d6+1` : `${intDice}d6`
  if (isKilling) s += 'K'
  return s
}

/** "To hit" range penalty for a distance in hexes. */
export function rangeMod(range: number): number {
  let rMod = 0
  let doubler = 4
  while (doubler < range) {
    doubler *= 2
    rMod -= 2
  }
  return rMod
}

export class Attack extends Action {
  /** Damage classes (float): normal dice, or 3 per killing die. */
  damageClass: number
  isKilling = false
  isStunOnly = false
  noKnockback = false
  /** A maneuver that leaves the target, or the attacker, lying down. */
  targetFalls = false
  selfFalls = false
  /** Max range in hexes; MAX_INT for line of sight. */
  range = 0
  /** The range is only a grown hero's long reach: still hand to hand. */
  isReach = false
  /** Distance the attack is being used at, after any half move. */
  distance = 0
  noRangeMod = false
  defense: Defense = PHYSICAL_DEFENSE
  target = TARGET_DCV

  constructor(name: string, damageClass: number, enduranceCost: number) {
    super(name, enduranceCost)
    this.damageClass = damageClass
  }

  override toString(): string {
    const actionString = super.toString()
    let buf: string
    let backEnd: string
    if (this.isMartial || this.OCV !== 0 || this.DCV !== 0) {
      const slashIndex = actionString.indexOf('/')
      const endMartial = actionString.indexOf(',', slashIndex)
      buf = substr(actionString, 0, endMartial)
      backEnd = substr(actionString, endMartial)
      buf += '\t' + diceString(this.damageClass, this.isKilling)
      if (!this.isMartial || (this.defense !== PHYSICAL_DEFENSE && this.defense !== RESISTANT_PHYSICAL_DEFENSE)) {
        buf += ' vs. ' + defenseName(this.defense)
      }
    } else {
      const nameIndex = actionString.indexOf(this.name)
      buf = substr(actionString, 0, nameIndex)
      backEnd = substr(actionString, nameIndex + this.name.length)
      buf += diceString(this.damageClass, this.isKilling)
      buf += ' ' + this.name + ' vs. ' + defenseName(this.defense)
    }
    if (this.defense <= ENERGY_DEFENSE && this.isStunOnly) buf += ', STUN Only'
    if (this.defense > ENERGY_DEFENSE && !this.isStunOnly && !this.isKilling) buf += ', Does BODY'
    if (this.isReach) buf += `, ${this.range}" Reach`
    else if (this.range <= 0 && !this.isMartial && !this.noRangeMod && !this.name.startsWith('Hand')) buf += ', No Range'
    else if (this.noRangeMod && this.range > 0 && this.target !== TARGET_ECV) buf += ', No Range Mod'
    if (this.noKnockback) buf += ', No Knockback'
    if (this.targetFalls) buf += ', Target Falls'
    if (this.selfFalls) buf += ', You Fall'
    return buf + backEnd
  }

  get isRanged(): boolean {
    return this.range > 0 && !this.isReach
  }

  override get OCV(): number {
    return super.OCV + (this.noRangeMod ? 0 : rangeMod(this.distance))
  }

  /** Aims at a target this far away, after a half move if one is needed (or
   * one away from the target, if `retreating`). Throws if out of range. */
  aim(distance: number, halfMove: Move | null, retreating = false): void {
    if (halfMove != null) distance += retreating ? halfMove.distance : -halfMove.distance
    if (distance > this.range) throw new IllegalArgumentError(`range ${distance} > maximum ${this.range}`)
    this.halfMove = halfMove
    this.distance = distance
  }

  /** Rolls damage for a successful hit; each skill level used for damage adds 1/2 die. */
  damage(levels = 0): Damage {
    const d = new Damage(f32(this.damageClass + f32(levels / 2)), this.defense, this.isKilling)
    if (this.isStunOnly) d.BODY = 0
    if (this.isStunOnly || this.noKnockback) d.setKnockback(-1)
    else if (this.isMartial) d.setKnockback(d.knockback - dieRoll())
    return d
  }

  /** >0 if at least as good as a, <0 if worse, 0 if undecided. */
  compareTo(a: Attack): number {
    if (this.defense !== a.defense) return 0
    if (this.target !== a.target) return 0
    if (this.isKilling !== a.isKilling) return 0
    if (this.isStunOnly !== a.isStunOnly) return 0
    if (this.OCV >= a.OCV && this.DCV >= a.DCV && this.damageClass >= a.damageClass
      && this.enduranceCost <= a.enduranceCost
      && this.targetFalls >= a.targetFalls && this.selfFalls <= a.selfFalls) return 1
    if (this.OCV <= a.OCV && this.DCV <= a.DCV && this.damageClass <= a.damageClass
      && this.enduranceCost >= a.enduranceCost
      && this.targetFalls <= a.targetFalls && this.selfFalls >= a.selfFalls) return -1
    return 0
  }

  /** Whether this is the same attack, whatever distance each is aimed at. */
  override equals(o: unknown): boolean {
    return o instanceof Attack && super.equals(o)
      && this.damageClass === o.damageClass
      && this.isKilling === o.isKilling
      && this.isStunOnly === o.isStunOnly
      && this.noKnockback === o.noKnockback
      && this.targetFalls === o.targetFalls
      && this.selfFalls === o.selfFalls
      && this.range === o.range
      && this.noRangeMod === o.noRangeMod
      && this.defense === o.defense
      && this.target === o.target
  }
}

export class Move extends Action {
  /** Hexes (inches); 2 m each. */
  distance: number
  /** +1 right, -1 left, 0 unset. */
  direction: number

  constructor(name: string, distance: number, direction: number) {
    super(name, idiv(distance + 2, 5))
    this.distance = distance
    this.direction = direction
  }

  override toString(): string {
    let sb = ''
    if (this.direction === 1) sb += '+'
    else if (this.direction === -1) sb += '-'
    return sb + `${this.distance}" ` + super.toString()
  }

  compareTo(m: Move): number {
    if (this.distance > m.distance) return 1
    if (this.distance < m.distance) return -1
    if (this.DCV >= m.DCV && this.enduranceCost <= m.enduranceCost) return 1
    if (this.DCV <= m.DCV && this.enduranceCost >= m.enduranceCost) return -1
    return 0
  }

  override equals(o: unknown): boolean {
    if (!(o instanceof Move)) return false
    return o.direction === this.direction && super.equals(o)
  }
}

/** STUN, BODY and knockback from one hit. */
export class Damage {
  STUN = 0
  /** Also the number of penetrating pips that get through. */
  BODY = 0
  damageClass: number
  defense: Defense
  isKilling: boolean
  /** Hexes knocked back. */
  knockback = 0
  /** The knockback came to exactly 0: knocked down on the spot. */
  knocksDown = false
  /** +1 right, -1 left, 0 straight down (knockdown). */
  direction = 0

  constructor(damageClass: number, defense: Defense = PHYSICAL_DEFENSE, isKilling = false) {
    this.defense = defense
    this.damageClass = damageClass
    this.isKilling = isKilling

    let dice: number
    let remainder: number
    if (isKilling) {
      dice = int(f32(damageClass / 3))
      remainder = f32(f32(damageClass / 3) - dice)
    } else {
      dice = int(damageClass)
      remainder = f32(damageClass - dice)
    }
    for (let i = 0; i < dice; ++i) {
      const die = dieRoll()
      this.STUN += die
      if (die === 6) this.BODY += 2
      else if (die > 1) this.BODY += 1
    }
    if (remainder >= 0.5) {
      const die = dieRoll()
      this.STUN += idiv(die + 1, 2)
      if (die >= 4) this.BODY += 1
    } else if (remainder > 0.33) {
      // Known quirk: a +1 pip adds STUN but never BODY.
      this.STUN += 1
    }
    if (isKilling) {
      this.BODY = this.STUN
      let stunX = dieRoll() - 1
      if (stunX === 0) stunX = 1
      this.STUN = this.BODY * stunX
    }
    let knockback = this.BODY - dieRoll() - dieRoll()
    if (isKilling) knockback -= dieRoll()
    this.setKnockback(knockback)
  }

  /** Sets the knockback from its roll: 0 knocks down, and less does nothing. */
  setKnockback(rolled: number): void {
    this.knockback = Math.max(0, rolled)
    this.knocksDown = rolled === 0
  }

  toString(): string {
    if (this.STUN === 0 && this.BODY === 0 && this.knockback === 0) return 'no damage'
    const parts: string[] = []
    if (this.STUN > 0) parts.push(`${this.STUN} STUN`)
    if (this.BODY > 0) parts.push(`${this.BODY} BODY`)
    if (this.knockback > 0) parts.push(`${this.knockback}" ${this.direction === 0 ? 'knockdown' : 'knockback'}`)
    return parts.join(', ')
  }
}
