/** Powers understood by the combat engine. Port of ParsedPower, ActionPower,
 * AttackPower, MovementPower, DefensePower, DamageReduction and SkillLevels. */
import { Power } from '../hero'
import { StringTokenizer, f32, idiv, int, isSpace, jround } from '../java'
import { Action, Attack, Move, TARGET_DCV } from './actions'
import type { IndexOf } from '../indexOf'
import { DEFENSES, PHYSICAL_DEFENSE, type Defense, defenseName, perDefense, reductionName, resistant } from './defense'

/** A power whose name, END cost and charges have been worked out. */
export class ParsedPower extends Power {
  name: string | null = null
  /** END per use. 0 (not -1) for charge-only powers. */
  enduranceCost = 0
  /** Charges remaining, -1 if the power doesn't use charges. */
  charges = -1
  /** Charges at the start of a fight. */
  fullCharges = -1

  shortForm(): string {
    let buf = `${this.name}`
    if (this.charges >= 0) buf += `, ${this.charges} charges`
    if (this.charges < 0 || this.enduranceCost !== 0) buf += `, ${this.enduranceCost} END`
    return buf
  }

  /** Parsed form, then the original text in braces on the next line. */
  override toString(): string {
    return `${this.cost}${this.multipowerSlot}\t${this.shortForm()}\n\t{${this.text}}`
  }
}

export class ActionPower extends ParsedPower {
  DCV = 0
  OCV = 0
  isMartial = false

  constructor() {
    super()
    this.enduranceCost = 1
  }

  getAction(): Action {
    return this.setUp(new Action(this.name as string, this.enduranceCost))
  }

  /** Fills in what every action takes from its power. */
  protected setUp<T extends Action>(a: T): T {
    a.original = this
    a.isMartial = this.isMartial
    a.baseOCV = this.OCV
    a.DCV = this.DCV
    return a
  }

  override shortForm(): string {
    return this.getAction().toString()
  }
}

export class AttackPower extends ActionPower {
  /** Normal dice of damage (float). */
  damageClass = 0
  defense: Defense = PHYSICAL_DEFENSE
  target = TARGET_DCV
  isKilling = false
  isStunOnly = false
  noKnockback = false
  targetFalls = false
  selfFalls = false
  range = 0
  noRangeMod = false

  constructor(name: string | null) {
    super()
    this.name = name
  }

  override getAction(): Action {
    const { damageClass, defense, target, isKilling, isStunOnly, range, noRangeMod, noKnockback, targetFalls, selfFalls } = this
    const a = this.setUp(new Attack(this.name as string, damageClass, this.enduranceCost))
    return Object.assign(a, { defense, target, isKilling, isStunOnly, range, noRangeMod, noKnockback, targetFalls, selfFalls })
  }
}

export class MovementPower extends ActionPower {
  /** Maximum hexes per full move. */
  distance = 0

  constructor(name: string, distance?: number) {
    super()
    this.name = name
    if (distance !== undefined) {
      this.distance = distance
      this.enduranceCost = idiv(distance + 2, 5)
    }
  }

  override getAction(): Action {
    return this.getMove(this.distance, 0)
  }

  private makeMove(distance: number, direction: number): Move {
    const m = this.setUp(new Move(this.name as string, distance, direction))
    // END in proportion to the distance moved (float math, Java rounding)
    m.enduranceCost = jround(f32(f32(m.distance / this.distance) * this.enduranceCost))
    return m
  }

  getMove(distance: number, direction: number): Move {
    if (distance > this.distance) distance = this.distance
    return this.makeMove(distance, direction)
  }

  getHalfMove(distance: number, direction: number): Move {
    const half = idiv(this.distance + 1, 2)
    if (distance > half) distance = half
    return this.makeMove(distance, direction)
  }
}

/** Breakfall: land on your feet, or get up without losing time, on this roll or less. */
export class Breakfall extends ParsedPower {
  readonly roll: number

  constructor(p: Power, roll: number) {
    super()
    this.copyPower(p)
    this.name = 'Breakfall'
    this.roll = roll
  }

  override shortForm(): string {
    return `Breakfall ${this.roll}-`
  }
}

export class DefensePower extends ParsedPower {
  /** Points of each defense type, indexed by the constants in defense.ts. */
  defenses: number[] = perDefense()
  hardened: number[] = perDefense()

  constructor(name: string | null, p?: Power) {
    super()
    if (p) this.copyPower(p)
    this.name = name
  }

  override shortForm(): string {
    let buf = this.name != null ? `${this.name}: ` : ''
    let count = 0
    for (const i of DEFENSES) {
      if (resistant(i) !== i && this.defenses[i] === this.defenses[resistant(i)]) {
        // don't list redundant resistant/non-resistant pairs
      } else if (this.defenses[i] !== 0) {
        if (count++ > 0) buf += ', '
        buf += `${this.defenses[i]} pts ${defenseName(i)}`
        if (this.hardened[i] !== 0) buf += `${this.hardened[i]}x hardened`
      }
    }
    return buf
  }

  equals(p: DefensePower): boolean {
    for (const i of DEFENSES) {
      if (p.defenses[i] !== this.defenses[i] || p.hardened[i] !== this.hardened[i]) return false
    }
    return true
  }
}

/** A defense that has to be kept up: it costs END each phase, and drops when
 * the hero is stunned. */
export class ForceField extends DefensePower {
  up = true

  override shortForm(): string {
    return super.shortForm() + (this.enduranceCost > 0 ? `, ${this.enduranceCost} END` : '')
  }
}

export class DamageReduction extends ParsedPower {
  /** Fraction (float) of damage removed, per defense type. */
  reductions: number[] = perDefense()
  bodyOnly = false

  constructor(name: string, p?: Power) {
    super()
    if (p) this.copyPower(p)
    this.name = name
  }

  override shortForm(): string {
    let buf = this.name != null ? `${this.name}: ` : ''
    let count = 0
    for (const i of DEFENSES) {
      if (resistant(i) !== i && this.reductions[i] === this.reductions[resistant(i)]) {
        // redundant
      } else if (this.reductions[i] !== 0) {
        if (count++ > 0) buf += ', '
        buf += `${int(f32(this.reductions[i] * 100))}% ${reductionName(i)}`
      }
    }
    if (this.bodyOnly) buf += ', Only vs Body'
    return buf
  }
}

/** Skill level types: the indexes of LEVEL_NAMES. */
export const OVERALL = 0
export const COMBAT = 1
export const HAND_TO_HAND = 2
export const MELEE = 3
export const RANGED = 4
export const DCV = 5
export const WEAPON = 6
export const OCV = 7

const LEVEL_NAMES = ['Overall', 'Combat', 'Hand to Hand', 'Melee', 'Ranged', 'DCV', '', 'OCV'] as const

/** A skill level type: 0 (OVERALL) through 7 (OCV). */
export type SkillLevelType = IndexOf<typeof LEVEL_NAMES>

export class SkillLevels extends ParsedPower {
  value = 0
  type: SkillLevelType = OVERALL
  /** What the levels are "with", e.g. "Multipower" or "Swords". */
  with: string | null = null
  private firstWord: string | null = null

  /** Whether these levels apply to a power (brute string matching, as originally). */
  applyPower(a: ActionPower | null): boolean {
    if (a == null) return false
    if (this.with != null) {
      if (this.with.toLowerCase() === 'multipower') return a.multipowerSlot !== ''
      if (this.with === 'HTH') return a instanceof AttackPower ? a.range === 0 : true
      if (this.firstWord == null) this.firstWord = new StringTokenizer(this.with).nextToken()
      return a.toString().indexOf(this.firstWord) >= 0
    }
    switch (this.type) {
      case OVERALL:
      case DCV:
      case COMBAT:
      case OCV:
        return true
      case HAND_TO_HAND:
      case MELEE:
        return a instanceof AttackPower ? a.range === 0 : true
      case RANGED:
        return a instanceof AttackPower ? a.range > 0 : false
      case WEAPON:
        throw new Error(`No w/ specified with type: ${this.type}`)
    }
  }

  applyAction(a: Action): boolean {
    return this.applyPower(a.original)
  }

  static typeName(type: SkillLevelType): string {
    return LEVEL_NAMES[type]
  }

  override shortForm(): string {
    let buf = `${this.value} ${SkillLevels.typeName(this.type)}`
    if (!isSpace(buf[buf.length - 1])) buf += ' '
    buf += 'levels'
    if (this.with != null) buf += ` w/${this.with}`
    return buf
  }
}
