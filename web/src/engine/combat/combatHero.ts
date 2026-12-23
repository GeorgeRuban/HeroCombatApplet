/** A character in combat. Port of hero/combat/CombatHero.java. */
import { Hero } from '../hero'
import { IndexOutOfBoundsError, IllegalArgumentError, MAX_INT, charAt, f32, idiv, int, jround } from '../java'
import { dieRoll, random } from '../rng'
import { Action, Attack, Damage, Move, TARGET_ECV } from './actions'
import {
  ENERGY_DEFENSE, FLASH_DEFENSE, NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, POWER_DEFENSE,
  RESISTANT_PHYSICAL_DEFENSE, isResistant, nonResistant, perDefense,
} from './defense'
import type { Narration } from './narration'
import {
  ActionPower, AttackPower, DamageReduction, DefensePower, MovementPower, type ParsedPower, SkillLevels,
  DCV as DCV_LEVELS, OCV as OCV_LEVELS,
} from './powers'
import { optimalAttack } from './optimal'
import { identifyPowers } from './powersParser'
import { phasesFor } from './speedChart'
import type { Combat } from './combat'

/** Special action choices. */
export const RANDOM_ACTION = new Action('Random Action', -1)
export const RANDOM_ATTACK = new Action('Random Attack', -1)
export const BIGGEST_ATTACK = new Action('Biggest Attack', -1)
/** The attack and skill levels with the best expected outcome (see optimal.ts). */
export const OPTIMAL_ATTACK = new Action('Optimal Attack', -1)
/** The strategy choices listed ahead of a hero's own actions, in order. */
export const SPECIAL_ACTIONS = [RANDOM_ATTACK, BIGGEST_ATTACK, OPTIMAL_ATTACK, RANDOM_ACTION] as const

/** Adds an attack to a list of possible actions unless another attack in it
 * is at least as good (Attack.compareTo < 0), removing any attacks the new
 * one matches or beats. Since the list never holds an attack beaten by
 * another, the new attack can't both beat one and be beaten by another, so
 * the order of these checks doesn't matter. (The original compared the new
 * attack with all but the last action in the list.) */
function addUndominated(actions: Action[], attack: Attack): void {
  if (actions.some((a) => a instanceof Attack && attack.compareTo(a) < 0)) return
  const kept = actions.filter((a) => !(a instanceof Attack && attack.compareTo(a) > 0))
  actions.length = 0
  actions.push(...kept, attack)
}

/** The ASCII "comic frame" for an action, e.g. "____B*))))H____". */
class CharBuf {
  chars: string[] = []
  setCharAt(i: number, c: string): void {
    if (i < 0 || i >= this.chars.length) throw new IndexOutOfBoundsError(`index ${i}, length ${this.chars.length}`)
    this.chars[i] = c
  }
  get length(): number {
    return this.chars.length
  }
  toString(): string {
    return this.chars.join('')
  }
}

/** How a ranged attack is drawn: energy, mental, flash and power attacks are
 * rays; physical and No Normal Defense attacks are missiles. */
function projectileOf(attack: Attack): 'ray' | 'missile' {
  const d = attack.defense
  return d === PHYSICAL_DEFENSE || d === RESISTANT_PHYSICAL_DEFENSE || d === NO_NORMAL_DEFENSE ? 'missile' : 'ray'
}

export function attackRoll(): number {
  return dieRoll() + dieRoll() + dieRoll()
}

export class CombatHero extends Hero {
  /** Starting values: combat damages the copy, not this. */
  original: Hero
  /** Punch, Haymaker...: STR as an attack power. */
  strength!: AttackPower
  DCV = 0
  ECV = 0
  OCV = 0
  /** Total defenses by type (see defense.ts). */
  defenses: number[] = perDefense()
  stunReductions: number[] = perDefense()
  bodyReductions: number[] = perDefense()
  OCVOnlyLevels = 0
  DCVOnlyLevels = 0
  OCVLevels = 0
  DCVLevels = 0
  damageLevels = 0
  /** Levels usable with the current action, not yet assigned. */
  freeLevels = 0
  stunned = false
  /** Whether the hero has acted in this fight. Until then `action` and the
   * skill levels are only plans, and don't count towards OCV and DCV. */
  hasActed = false
  /** Hex position on the 1D battle line. */
  x = 0
  /** +1 facing right, -1 left, 0 unset. */
  direction = 0
  /** Max range of any attack. */
  range = 0
  /** Direct hand-to-hand knockback straight down. */
  useKnockdown = false
  /** Every action the hero could ever take (specials first). */
  actionsVector: (Action | null)[] = []
  /** Actions possible right now. */
  currentActionsVector: Action[] = []
  /** Action being / last taken. */
  action: Action | null = null
  /** What the player chose: a real action or one of the specials. */
  actionChoice: Action = RANDOM_ACTION
  commentStream: Narration | null = null
  combat: Combat | null = null
  target: CombatHero | null = null
  /** Only parsed powers matter in combat. */
  parsedPowers: ParsedPower[] = []
  /** Unspent copies of parsedPowers, index for index: the charges a new fight starts with. */
  origPowers: ParsedPower[] = []

  actionBuf = new CharBuf()
  actionBuf0 = 0
  /** Index of the letter that tells this hero apart from the opponent. */
  idOffset = 0

  constructor(h: Hero) {
    super()
    this.original = h
    this.copy(h)
    identifyPowers(this)
    this.reinitialize()
  }

  override toString(): string {
    let buf = `${this.name}\n`
    buf += `Location: ${this.x}\tFacing: ${this.direction}\n`
    this.characteristics.forEach((c, i) => {
      buf += `${c.name} ${c.value}`
      if (c.value !== this.original.characteristics[i].value) buf += `/${this.original.characteristics[i].value}`
      buf += i % 4 === 3 ? '\n' : '\t'
    })
    if (!buf.endsWith('\n')) buf += '\n'
    buf += `OCV: ${this.OCV}\tDCV: ${this.DCV}\tECV: ${this.ECV}\t${this.status()}\n`
    this.parsedPowers.forEach((p, i) => {
      buf += p.shortForm() + '\n'
      if (p.charges >= 0) {
        const orig = this.origPowers[i]
        if (p.charges !== orig.charges) {
          const at = buf.lastIndexOf(' charges')
          buf = buf.substring(0, at) + `/${orig.charges}` + buf.substring(at)
        }
      }
    })
    return buf
  }

  /** Back to full strength for a new fight, spent charges included. */
  reinitialize(): void {
    this.copy(this.original)
    // restore charges in place: actions, strength and moves refer to these power objects
    this.parsedPowers.forEach((p, i) => (p.charges = this.origPowers[i].charges))
    this.target = null
    this.actionsVector = [...SPECIAL_ACTIONS, this.strength.getAction()]
    for (const p of this.parsedPowers) {
      // a "1/2 END STR" power is the strength itself (see parseStrength), already added above
      if (p instanceof ActionPower && !(p instanceof MovementPower) && p !== this.strength) {
        this.actionsVector.push(p.getAction())
      }
    }
    this.actionsVector.splice(SPECIAL_ACTIONS.length, 0, this.getMove(1))
    this.actionsVector.splice(SPECIAL_ACTIONS.length, 0, this.getMove(-1))
    this.currentActionsVector = []
    this.stunned = false
    this.hasActed = false
    this.x = 0
    this.action = null
    this.calculateOCV()
    this.calculateDCV()
    this.calculateECV()
    this.calculateDefenses()
    this.calculateRange()
    this.findActions()
  }

  calculateStrength(): AttackPower {
    this.strength = new AttackPower('strike')
    this.strength.damageClass = f32(this.STR.value / 5)
    this.strength.enduranceCost = idiv(this.STR.value + 4, 10)
    return this.strength
  }

  calculateRange(): number {
    this.range = 0
    for (const a of this.actionsVector) if (a instanceof Attack && this.range < a.range) this.range = a.range
    return this.range
  }

  /** PD, ED, armor, damage reduction and special defenses. */
  calculateDefenses(): void {
    this.defenses = perDefense()
    this.stunReductions = perDefense()
    this.bodyReductions = perDefense()
    this.defenses[PHYSICAL_DEFENSE] = this.PD.value
    this.defenses[ENERGY_DEFENSE] = this.ED.value
    for (const p of this.parsedPowers) {
      if (p instanceof DefensePower) {
        for (let j = 0; j < this.defenses.length; ++j) this.defenses[j] += p.defenses[j]
      } else if (p instanceof DamageReduction) {
        for (let j = 0; j < p.reductions.length; ++j) {
          if (this.bodyReductions[j] < p.reductions[j]) this.bodyReductions[j] = p.reductions[j]
          if (!p.bodyOnly && this.stunReductions[j] < p.reductions[j]) this.stunReductions[j] = p.reductions[j]
        }
      }
    }
    // "... Damage Reduction acts against ... NND and AVLD attacks ..."
    const maxBody = Math.max(0, ...this.bodyReductions)
    const maxStun = Math.max(0, ...this.stunReductions)
    for (const d of [FLASH_DEFENSE, POWER_DEFENSE, NO_NORMAL_DEFENSE]) {
      this.bodyReductions[d] = maxBody
      this.stunReductions[d] = maxStun
    }
  }

  /** Recomputes the actions possible at the current distance. */
  findActions(): Action[] {
    const v = this.currentActionsVector
    v.length = 0
    const distance = this.target == null ? 0 : Math.abs(this.x - this.target.x) - 1
    const halfMove = this.getHalfMove(this.direction)
    let chosen: Attack | null = null

    for (let i = 0; i < this.actionsVector.length; ++i) {
      let a = this.actionsVector[i]
      // out of charges for the fastest movement: use the next fastest
      if (a instanceof Move && a.chargesLeft() === 0) a = this.getMove(a.direction) ?? a
      if (a == null) {
        console.error(`null action, i=${i}/${this.actionsVector.length}`)
      } else if (i < SPECIAL_ACTIONS.length) {
        v.push(a)
      } else if (a.chargesLeft() === 0) {
        continue
      } else if (a instanceof Move) {
        if (a.direction === this.direction) {
          // towards the target
          if (halfMove != null && halfMove.distance < distance) v.push(this.getMove(this.direction)!)
        } else if (distance + a.distance <= this.range) {
          // away, but never beyond our longest attack
          v.push(a)
        } else if (distance < this.range) {
          v.push((a.original as MovementPower).getMove(this.range - distance, a.direction))
        }
      } else if (!(a instanceof Attack)) {
        // probably a dodge: close in with the half move while at it
        a.setHalfMove(halfMove)
        v.push(a)
      } else {
        let at: Attack | null = a
        if (at.range >= distance) {
          at.setHalfMove(null)
          at.setDistance(distance)
        } else if (at.range + halfMove!.distance >= distance) {
          at.setHalfMove(halfMove)
          at.setDistance(distance)
        } else at = null
        if (at != null) {
          addUndominated(v, at)
          if (this.actionChoice.equals(at)) chosen = at
        }
      }
    }
    // the player's own choice stays available even if another attack beats it
    if (chosen != null && !v.includes(chosen)) v.push(chosen)
    return v
  }

  /** Best full move towards (+direction) or away; null if already adjacent. */
  getMove(direction: number): Move | null {
    return this.bestMove(direction, false)
  }

  getHalfMove(direction: number): Move | null {
    return this.bestMove(direction, true)
  }

  protected bestMove(direction: number, halfMove: boolean): Move | null {
    if (direction === 0) return null
    let distance: number
    if (direction === this.direction && this.target != null) {
      // only need to get adjacent
      distance = Math.abs(this.target.x - this.x) - 1
      if (distance <= 0) return null
    } else distance = MAX_INT

    let move: Move | null = null
    for (const p of this.parsedPowers) {
      if (!(p instanceof MovementPower) || p.charges === 0) continue
      const m = halfMove ? p.getHalfMove(distance, direction) : p.getMove(distance, direction)
      if (move == null || m.compareTo(move) > 0) move = m
    }
    return move
  }

  calculateDCV(): number {
    this.DCV = jround(f32(this.DEX.value / 3))
    if (this.hasActed) {
      if (this.action != null) this.DCV += this.action.DCV
      this.DCV += this.DCVLevels + this.DCVOnlyLevels
    }
    if (this.stunned) this.DCV = idiv(this.DCV + 1, 2)
    return this.DCV
  }

  calculateOCV(): number {
    if (this.stunned) this.OCV = 0
    else {
      this.OCV = jround(f32(this.DEX.value / 3))
      if (this.hasActed) {
        if (this.action != null) this.OCV += this.action.OCV
        this.OCV += this.OCVLevels + this.OCVOnlyLevels
      }
    }
    return this.OCV
  }

  calculateECV(): number {
    this.ECV = jround(f32(this.EGO.value / 3))
    if (this.stunned) this.ECV = idiv(this.ECV + 1, 2)
    return this.ECV
  }

  /** Sets free/OCV-only/DCV-only levels usable with the current action. */
  calculateSkillLevels(): number {
    this.DCVOnlyLevels = this.OCVOnlyLevels = this.freeLevels = 0
    for (const p of this.parsedPowers) {
      if (p instanceof SkillLevels && p.applyAction(this.action!)) {
        if (p.type === DCV_LEVELS) this.DCVOnlyLevels += p.value
        else if (p.type === OCV_LEVELS) this.OCVOnlyLevels += p.value
        else this.freeLevels += p.value
      }
    }
    return this.freeLevels
  }

  /** Assigns free levels; on invalid input assigns them randomly and returns false. */
  assignSkillLevels(OCVLevels: number, DCVLevels: number, damageLevels: number): boolean {
    if (OCVLevels < 0 || DCVLevels < 0 || damageLevels < 0 || OCVLevels + DCVLevels + damageLevels > this.freeLevels) {
      this.assignRandomSkillLevels(this.freeLevels)
      return false
    }
    this.OCVLevels = OCVLevels
    this.DCVLevels = DCVLevels
    this.damageLevels = damageLevels
    return true
  }

  assignRandomSkillLevels(levels: number): void {
    this.OCVLevels = this.DCVLevels = this.damageLevels = 0
    if (this.action != null && this.action instanceof Attack) {
      for (let i = 0; i < levels; ++i) {
        switch (int(random() * 3)) {
          case 0: this.OCVLevels++; break
          case 1: this.DCVLevels++; break
          case 2: this.damageLevels++; break
        }
      }
    } else this.DCVLevels = levels // only attacks can use OCV/damage levels
  }

  selectActionAt(index: number): Action {
    return this.selectAction(this.currentActionsVector[index])
  }

  /** Chooses the next action (may change before acting); also assigns levels. */
  selectAction(choice: Action): Action {
    this.actionChoice = choice
    const cav = this.currentActionsVector

    if (choice instanceof Move) choice = this.getMove(choice.direction) ?? RANDOM_ACTION

    const current = cav.find((el) => choice.equals(el))
    // use the listed attack: after a rematch, the choice is a copy from the last fight
    if (current instanceof Attack) this.actionChoice = choice = current

    if (current == null) choice = RANDOM_ACTION
    else if (choice === RANDOM_ATTACK || choice === BIGGEST_ATTACK || choice === OPTIMAL_ATTACK) {
      this.action = cav.find((a) => a instanceof Attack) ?? null
      if (this.action == null) choice = RANDOM_ACTION
    }

    if (choice === RANDOM_ACTION) {
      this.action = cav[SPECIAL_ACTIONS.length + int(random() * (cav.length - SPECIAL_ACTIONS.length))]
      if (random() > 0.5) this.useKnockdown = !this.useKnockdown
      this.calculateSkillLevels()
      this.assignRandomSkillLevels(this.freeLevels)
    } else if (choice === RANDOM_ATTACK) {
      do {
        this.action = cav[int(random() * cav.length)]
      } while (!(this.action instanceof Attack))
      if (random() > 0.5) this.useKnockdown = !this.useKnockdown
      this.calculateSkillLevels()
      this.assignRandomSkillLevels(this.freeLevels)
    } else if (choice === OPTIMAL_ATTACK) {
      const best = optimalAttack(this, cav)!
      this.action = best.attack
      this.calculateSkillLevels()
      this.assignSkillLevels(best.OCVLevels, best.DCVLevels, best.damageLevels)
    } else if (choice === BIGGEST_ATTACK) {
      for (const a of cav) {
        if (a instanceof Attack && a.damageClass > (this.action as Attack).damageClass) this.action = a
      }
      if (random() > 0.5) this.useKnockdown = !this.useKnockdown
      this.calculateSkillLevels()
      this.assignRandomSkillLevels(this.freeLevels)
    } else {
      // a specific, currently legal action: keep the old level assignment if possible
      this.action = choice
      this.calculateSkillLevels()
      this.assignSkillLevels(this.OCVLevels, this.DCVLevels, this.damageLevels)
    }
    return this.action!
  }

  private markers() {
    const t = this.target!
    return [
      { letter: charAt(this.name, this.idOffset), name: this.name },
      { letter: charAt(t.name, t.idOffset), name: t.name },
    ]
  }

  private frame(): void {
    this.commentStream?.frame(this.actionBuf.toString(), this.markers())
  }

  /** Takes this hero's action for the phase. */
  act(): void {
    const target = this.target!
    let buflen = Math.abs(this.x - target.x) + 1
    if (buflen < 60) buflen = 60
    this.actionBuf0 = idiv(buflen, 2)
    if (this.x + this.actionBuf0 < 0) this.actionBuf0 = -this.x
    else if (this.x + this.actionBuf0 >= buflen) this.actionBuf0 = buflen - this.x - 1
    if (target.x + this.actionBuf0 < 0) this.actionBuf0 = -target.x
    else if (target.x + this.actionBuf0 >= buflen) this.actionBuf0 = buflen - target.x - 1

    this.actionBuf.chars = new Array(buflen).fill('_')
    if (this.actionBuf0 >= 0 && this.actionBuf0 < this.actionBuf.length) this.actionBuf.setCharAt(this.actionBuf0, '.')
    this.actionBuf.setCharAt(this.x + this.actionBuf0, charAt(this.name, this.idOffset))
    this.actionBuf.setCharAt(target.x + this.actionBuf0, charAt(target.name, target.idOffset))

    if (this.stunned) {
      this.stunned = false
      this.action = null
      this.calculateDCV()
      this.calculateECV()
      this.commentln(`${this.name} unstuns.`)
      this.commentStream?.step({ kind: 'unstun', who: this.name })
      this.frame()
      return
    }
    this.findActions()
    this.selectAction(this.actionChoice)
    const action = this.action!
    this.comment(`${this.name} uses a ${action.toString()}`)

    if (action instanceof Move) this.moveBy(action)
    else this.commentln('.')

    if (this.DCVLevels !== 0 || this.OCVLevels !== 0 || this.damageLevels !== 0
      || this.DCVOnlyLevels !== 0 || this.OCVOnlyLevels !== 0) {
      this.commentln(`${this.name} uses ${this.DCVLevels + this.DCVOnlyLevels} skill levels for DCV, `
        + `${this.OCVLevels + this.OCVOnlyLevels} for OCV, ${this.damageLevels} for Damage.`)
    }
    this.hasActed = true
    this.calculateDCV()
    this.calculateECV()
    this.calculateOCV()

    if (action.halfMove != null) {
      this.comment(`${this.name} half-moves`)
      this.moveBy(action.halfMove)
      this.payForUse(action.halfMove)
    }
    if (action instanceof Attack) this.attack(action, target)
    this.payForUse(action)
    this.frame()
  }

  /** Makes a Move, with commentary. */
  moveBy(m: Move): void {
    this.move(m.distance, m.direction)
    this.commentln('.')
  }

  /** Moves, drawing the path into the frame. */
  move(distance: number, direction: number, cause: 'move' | 'knockback' = 'move'): void {
    const from = this.x
    const delta = distance * direction
    const buf = this.actionBuf
    while (this.x + delta + this.actionBuf0 < 0) {
      buf.chars.unshift('_')
      this.actionBuf0++
    }
    while (this.x + delta + this.actionBuf0 >= buf.length) buf.chars.push('_')
    if (direction === 1) for (let i = 0; i < delta; ++i) buf.setCharAt(this.x + i + this.actionBuf0, ')')
    else for (let i = 0; i > delta; --i) buf.setCharAt(this.x + i + this.actionBuf0, '(')
    this.x += delta
    this.comment(` to hex ${this.x}`)
    this.commentStream?.step({ kind: cause, who: this.name, from, to: this.x })
    buf.setCharAt(this.x + this.actionBuf0, charAt(this.name, this.idOffset))
  }

  /** Recovery at the end of a turn: regain REC in STUN and END. */
  recover(): void {
    const o = this.original
    if (this.END.value < o.END.value) this.END.value = Math.min(this.END.value + this.REC.value, o.END.value)
    if (this.STUN.value < o.STUN.value) this.STUN.value = Math.min(this.STUN.value + this.REC.value, o.STUN.value)
    this.commentln(`${this.name} recovers to STUN ${this.STUN.value}/${o.STUN.value} END ${this.END.value}/${o.END.value}`
      + ` BODY ${this.BODY.value}/${o.BODY.value}`)
  }

  attack(attack: Attack, target: CombatHero): void {
    const toHit = attack.target === TARGET_ECV ? 11 + this.ECV - target.ECV : 11 + this.OCV - target.DCV
    this.comment(`${this.name} needs ${toHit}- to hit ${target.name}; `)
    const roll = attackRoll()
    this.comment(`rolls ${roll}`)
    const buf = this.actionBuf
    if (this.direction === -1) for (let i = this.x - 1; i > target.x; --i) buf.setCharAt(i + this.actionBuf0, '-')
    else for (let i = this.x + 1; i < target.x; ++i) buf.setCharAt(i + this.actionBuf0, '-')

    // 18 always misses
    const hit = roll <= toHit && roll < 18
    this.commentStream?.step({
      kind: 'attack', who: this.name, target: target.name, from: this.x, to: target.x,
      ranged: attack.range > 0, hit, projectile: projectileOf(attack), overshoot: int(attack.damageClass) + 1,
    })
    if (hit) {
      this.commentln('; hits!')
      const hitloc = target.x
      // damage levels: +1/2 die each (a "cheap hack" in the original)
      attack.damageClass = f32(attack.damageClass + f32(this.damageLevels / 2))
      const damage = attack.damage()
      attack.damageClass = f32(attack.damageClass - f32(this.damageLevels / 2))

      if (attack.range > 0 || !this.useKnockdown) damage.direction = this.direction
      this.comment(`${this.name} does ${damage.toString()}; `)
      target.actionBuf = buf
      target.actionBuf0 = this.actionBuf0
      target.takeDamage(damage)
      this.actionBuf0 = target.actionBuf0
      buf.setCharAt(hitloc + this.actionBuf0, '*')
    } else {
      this.commentln('; misses.')
      if (attack.range > 0) {
        // show the shot flying on past
        if (this.direction === -1) {
          const to = Math.max(0, this.actionBuf0 + target.x - int(attack.damageClass) - 1)
          for (let i = this.actionBuf0 + target.x - 1; i >= to; --i) buf.setCharAt(i, '-')
        } else {
          const to = Math.min(buf.length, this.actionBuf0 + target.x + int(attack.damageClass) + 1)
          for (let i = this.actionBuf0 + target.x + 1; i < to; ++i) buf.setCharAt(i, '-')
        }
      }
    }
  }

  payForUse(action: Action): void {
    this.spendEndurance(action.enduranceCost)
    if (action.chargesLeft() > 0) {
      action.spendCharge()
      this.commentln(`${this.name}'s ${action.name} is down to ${action.chargesLeft()} charges.`)
      if (action.chargesLeft() === 0 && this.actionChoice === action) this.actionChoice = RANDOM_ACTION
    }
  }

  /** Spends END; overspending causes STUN damage. */
  spendEndurance(spent: number): void {
    if (spent <= 0) return
    this.comment(`${this.name} spends ${spent} END`)
    this.END.value -= spent
    if (this.END.value <= 0) {
      if (this.END.value + spent > 0) this.comment(`; ${this.name} is exhausted`)
      let over = -this.END.value
      if (spent < over) over = spent
      if (over > 0) {
        this.comment(`; ${this.name} overspends ${over} END; `)
        const damage = new Damage(f32(over / 2))
        // no defense against this, so undo damage reduction in advance
        damage.STUN = int(f32(damage.STUN / f32(1 - this.stunReductions[damage.defense])) + 0.5)
        damage.BODY = damage.knockback = 0
        this.takeDamageAfterDefenses(damage)
      } else this.commentln('.')
      this.END.value = 0 // Sam Bell's requested fix
    } else this.commentln('.')
  }

  /** Takes damage before defenses. */
  takeDamage(damage: Damage): void {
    damage.BODY -= this.defenses[damage.defense]
    // killing attack vs any resistant defense: the whole defense counts vs STUN
    if (damage.isKilling && isResistant(damage.defense) && this.defenses[damage.defense] > 0) {
      damage.STUN -= this.defenses[nonResistant(damage.defense)]
    } else {
      damage.STUN -= this.defenses[damage.defense]
    }
    if (damage.BODY < 0) damage.BODY = 0
    if (damage.STUN < damage.BODY) damage.STUN = damage.BODY
    this.takeDamageAfterDefenses(damage)
  }

  /** Takes damage that defenses don't apply to (damage reduction still does). */
  takeDamageAfterDefenses(damage: Damage): void {
    const r = (x: number, red: number) => int(f32(f32(x * f32(1 - red)) + f32(0.49)))
    damage.BODY = r(damage.BODY, this.bodyReductions[damage.defense])
    damage.STUN = r(damage.STUN, this.stunReductions[damage.defense])
    if (damage.BODY < 0) damage.BODY = 0
    if (damage.STUN < damage.BODY) damage.STUN = damage.BODY

    this.STUN.value -= damage.STUN
    this.BODY.value -= damage.BODY
    this.comment(`${this.name} takes ${damage.toString()}`)

    if (damage.STUN >= this.CON.value) {
      this.comment(`; ${this.name} is stunned`)
      this.stunned = true
      this.calculateDCV()
      this.calculateECV()
    }
    this.commentln('.')
    this.commentStream?.step({ kind: 'hit', who: this.name, stunned: this.stunned })
    if (damage.knockback !== 0) {
      if (damage.direction !== 0) {
        this.comment('The knockback')
        this.move(damage.knockback, damage.direction, 'knockback')
      } else {
        this.comment('The knockdown')
        this.commentStream?.step({ kind: 'knockdown', who: this.name })
      }
      const kb = new Damage(idiv(damage.knockback, 2))
      kb.knockback = 0
      this.comment(` does ${kb.toString()}; `)
      this.takeDamage(kb)
    }
  }

  /** "", "stunned", "unconscious", "dying" or "dead". */
  status(): string {
    if (this.BODY.value <= -this.original.BODY.value) return 'dead'
    if (this.BODY.value <= 0) return 'dying'
    if (this.STUN.value <= 0) return 'unconscious'
    if (this.stunned) return 'stunned'
    return ''
  }

  /** False if dying, unconscious or dead (with commentary). */
  isActive(): boolean {
    if (this.BODY.value <= -this.original.BODY.value) {
      this.commentln(`${this.name} is dead; BODY ${this.BODY.value}.`)
      return false
    }
    if (this.BODY.value <= 0) {
      this.commentln(`${this.name} is dying; BODY ${this.BODY.value}.`)
      return false
    }
    if (this.STUN.value <= 0) {
      this.commentln(`${this.name} is unconscious; STUN ${this.STUN.value}.`)
      return false
    }
    return true
  }

  /** Whether this hero acts in a segment (1-12), from the SPD chart. */
  actsOnPhase(phase: number): boolean {
    if (phase < 1 || phase > 12) throw new IllegalArgumentError(`phase ${phase} not between 1 and 12`)
    return phasesFor(this.SPD.value).includes(phase)
  }

  protected comment(s: string): void {
    this.commentStream?.print(s)
  }

  protected commentln(s: string): void {
    this.commentStream?.println(s)
  }
}
