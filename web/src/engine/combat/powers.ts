/** Powers understood by the combat engine. Port of ParsedPower, ActionPower,
 * AttackPower, MovementPower, DefensePower, DamageReduction and SkillLevels. */
import { Power } from '../hero'
import { StringTokenizer, f32, idiv, int, isSpace, jround } from '../java'
import { Action, Attack, Move, TARGET_DCV } from './actions'
import { TOTAL_DEFENSES, RESISTANT_DEFENSE, defenseName, reductionName } from './defense'

/** A power whose name, END cost and charges have been worked out. */
export class ParsedPower extends Power {
  name: string | null = null
  /** END per use. 0 (not -1) for charge-only powers. */
  enduranceCost = 0
  /** Charges remaining, -1 if the power doesn't use charges. */
  charges = -1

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

  override clone(): ParsedPower {
    const p = new ParsedPower()
    p.copyParsed(this)
    return p
  }

  copyParsed(p: ParsedPower): void {
    this.copyPower(p)
    this.name = p.name
    this.enduranceCost = p.enduranceCost
    this.charges = p.charges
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
    return this.baseAction()
  }

  /** ActionPower.getAction(), callable non-virtually like Java's super.getAction(). */
  protected baseAction(): Action {
    const a = new Action(this.name as string, this.enduranceCost)
    a.original = this
    a.isMartial = this.isMartial
    a.OCV = this.OCV
    a.DCV = this.DCV
    return a
  }

  override shortForm(): string {
    return this.getAction().toString()
  }

  override clone(): ActionPower {
    const p = new ActionPower()
    p.copyActionPower(this)
    return p
  }

  copyActionPower(p: ActionPower): void {
    this.copyParsed(p)
    this.OCV = p.OCV
    this.DCV = p.DCV
    this.isMartial = p.isMartial
  }
}

export class AttackPower extends ActionPower {
  /** Normal dice of damage (float). */
  damageClass = 0
  defense = 0
  target = TARGET_DCV
  isKilling = false
  isStunOnly = false
  noKnockback = false
  range = 0
  noRangeMod = false

  constructor(name: string | null) {
    super()
    this.name = name
  }

  override getAction(): Action {
    const a = new Attack(this.name as string, this.damageClass, this.enduranceCost)
    a.copy(this.baseAction())
    a.defense = this.defense
    a.target = this.target
    a.isKilling = this.isKilling
    a.isStunOnly = this.isStunOnly
    a.range = this.range
    a.noRangeMod = this.noRangeMod
    a.noKnockback = this.noKnockback
    return a
  }

  override clone(): AttackPower {
    const p = new AttackPower(this.name)
    p.copyAttackPower(this)
    return p
  }

  copyAttackPower(p: AttackPower): void {
    this.copyActionPower(p)
    this.damageClass = p.damageClass
    this.defense = p.defense
    this.target = p.target
    this.isKilling = p.isKilling
    this.isStunOnly = p.isStunOnly
    this.range = p.range
    this.noRangeMod = p.noRangeMod
    this.noKnockback = p.noKnockback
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
    const m = new Move(this.name as string, distance, direction)
    m.copy(this.baseAction())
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

  override clone(): MovementPower {
    const m = new MovementPower(this.name as string)
    m.copyActionPower(this)
    m.distance = this.distance
    return m
  }
}

export class DefensePower extends ParsedPower {
  /** Points of each defense type, indexed by the constants in defense.ts. */
  defenses: number[] = new Array(TOTAL_DEFENSES).fill(0)
  hardened: number[] = new Array(TOTAL_DEFENSES).fill(0)

  constructor(name: string | null, p?: Power) {
    super()
    if (p) this.copyPower(p)
    this.name = name
  }

  override shortForm(): string {
    let buf = this.name != null ? `${this.name}: ` : ''
    let count = 0
    for (let i = 0; i < TOTAL_DEFENSES; ++i) {
      if (i < TOTAL_DEFENSES - RESISTANT_DEFENSE && this.defenses[i] === this.defenses[i + RESISTANT_DEFENSE]) {
        // don't list redundant resistant/non-resistant pairs
      } else if (this.defenses[i] !== 0) {
        if (count++ > 0) buf += ', '
        buf += `${this.defenses[i]} pts ${defenseName(i)}`
        if (this.hardened[i] !== 0) buf += `${this.hardened[i]}x hardened`
      }
    }
    return buf
  }

  override clone(): DefensePower {
    const p = new DefensePower(this.name)
    p.copyParsed(this)
    p.defenses = [...this.defenses]
    p.hardened = [...this.hardened]
    return p
  }

  equals(p: DefensePower): boolean {
    for (let i = 0; i < TOTAL_DEFENSES; ++i) {
      if (p.defenses[i] !== this.defenses[i] || p.hardened[i] !== this.hardened[i]) return false
    }
    return true
  }
}

export class DamageReduction extends ParsedPower {
  /** Fraction (float) of damage removed, per defense type. */
  reductions: number[] = new Array(TOTAL_DEFENSES).fill(0)
  bodyOnly = false

  constructor(name: string, p?: Power) {
    super()
    if (p) this.copyPower(p)
    this.name = name
  }

  override shortForm(): string {
    let buf = this.name != null ? `${this.name}: ` : ''
    let count = 0
    for (let i = 0; i < TOTAL_DEFENSES; ++i) {
      if (i < TOTAL_DEFENSES - RESISTANT_DEFENSE && this.reductions[i] === this.reductions[i + RESISTANT_DEFENSE]) {
        // redundant
      } else if (this.reductions[i] !== 0) {
        if (count++ > 0) buf += ', '
        buf += `${int(f32(this.reductions[i] * 100))}% ${reductionName(i)}`
      }
    }
    if (this.bodyOnly) buf += ', Only vs Body'
    return buf
  }

  override clone(): DamageReduction {
    const p = new DamageReduction(this.name as string)
    p.copyParsed(this)
    p.reductions = [...this.reductions]
    p.bodyOnly = this.bodyOnly
    return p
  }
}

/** Skill level types. */
export const OVERALL = 0
export const COMBAT = 1
export const HAND_TO_HAND = 2
export const MELEE = 3
export const RANGED = 4
export const DCV = 5
export const WEAPON = 6
export const OCV = 7

const LEVEL_NAMES = ['Overall', 'Combat', 'Hand to Hand', 'Melee', 'Ranged', 'DCV', '', 'OCV']

export class SkillLevels extends ParsedPower {
  value = 0
  type = 0
  /** What the levels are "with", e.g. "Multipower" or "Swords". */
  with: string | null = null
  private firstWord: string | null = null

  /** Whether these levels apply to a power (brute string matching, as originally). */
  applyPower(a: ActionPower | null): boolean {
    if (a == null) return false
    if (this.with != null) {
      if (this.with.toLowerCase() === 'multipower') return a.multipowerSlot !== ''
      if (this.firstWord == null) this.firstWord = new StringTokenizer(this.with).nextToken()
      return a.toString().indexOf(this.firstWord) >= 0
    }
    switch (this.type) {
      case OVERALL:
      case DCV:
      case COMBAT:
        return true
      case HAND_TO_HAND:
      case MELEE:
        return a instanceof AttackPower ? a.range === 0 : true
      case RANGED:
        return a instanceof AttackPower ? a.range > 0 : false
      case WEAPON:
      case OCV:
        throw new Error(`No w/ specified with type: ${this.type}`)
      default:
        throw new Error(`Unknown type: ${this.type}`)
    }
  }

  applyAction(a: Action): boolean {
    return this.applyPower(a.original)
  }

  static typeName(type: number): string {
    const n = LEVEL_NAMES[type]
    if (n === undefined) throw new Error(`Unknown type: ${type}`)
    return n
  }

  override shortForm(): string {
    let buf = `${this.value} ${SkillLevels.typeName(this.type)}`
    if (!isSpace(buf[buf.length - 1])) buf += ' '
    buf += 'levels'
    if (this.with != null) buf += ` w/${this.with}`
    return buf
  }

  override clone(): SkillLevels {
    const sl = new SkillLevels()
    sl.copyParsed(this)
    sl.value = this.value
    sl.type = this.type
    sl.with = this.with
    sl.firstWord = this.firstWord
    return sl
  }
}
