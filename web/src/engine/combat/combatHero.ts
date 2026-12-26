/** A character in combat. Port of hero/combat/CombatHero.java. */
import { Hero } from '../hero'
import { IndexOutOfBoundsError, IllegalArgumentError, MAX_INT, charAt, f32, idiv, int, jround } from '../java'
import { attackRoll, random } from '../rng'
import { Action, Attack, Damage, Move, TARGET_ECV, diceString } from './actions'
import {
  ENERGY_DEFENSE, FLASH_DEFENSE, NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, POWER_DEFENSE,
  RESISTANT_PHYSICAL_DEFENSE, isResistant, nonResistant, perDefense,
} from './defense'
import { grown, growthLevels, reachOf, sizePenalty } from './growth'
import { Knowledge } from './knowledge'
import { look } from './perception'
import { type Narration, isDown } from './narration'
import {
  ActionPower, AttackPower, Breakfall, DamageReduction, DefensePower, ForceField, MovementPower, type ParsedPower, SkillLevels,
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
/** Optimal Attack from what the hero has learned of the opponent (see knowledge.ts). */
export const LEARNED_ATTACK = new Action('Learned Attack', -1)
export const SPECIAL_ACTIONS = [RANDOM_ATTACK, BIGGEST_ATTACK, OPTIMAL_ATTACK, LEARNED_ATTACK, RANDOM_ACTION] as const

/** What each shot that has missed an unaware hero adds to their next Perception roll. */
const SHOT_BONUS = 2

/** The Dodge any character can make: +3 DCV, 1 END (5th Edition Revised, p. 386 and 425). */
const DODGE = Object.assign(new ActionPower(), { name: 'Dodge', DCV: 3 })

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

export class CombatHero extends Hero {
  /** The hero as written up. */
  written: Hero
  /** Starting values (at full size, with Growth): combat damages the copy, not this. */
  original: Hero
  /** Levels of Growth. */
  growth: number
  /** Punch, Haymaker...: STR as an attack power. */
  strength!: AttackPower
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
  /** Lying on the ground: at half DCV until they get up in their next phase. */
  prone = false
  /** Spent half of this phase getting up, so can't also half-move and act. */
  private gotUp = false
  /** Until they have noticed the opponent, the farthest off they would notice
   * them (see perception.ts). An attack from beyond that is a surprise. */
  noticesWithin = Infinity
  /** Ranged attacks that have missed the hero while they were unaware: each
   * makes the next Perception roll to notice the opponent easier. */
  shotsMissed = 0
  /** What the hero has worked out about the opponent, for Learned Attack. */
  knowledge = new Knowledge()
  /** What the last action taken, and the skill levels used with it, add to
   * OCV and DCV. (`action` and the level fields may already hold plans for
   * the next one.) */
  stance = { OCV: 0, DCV: 0 }
  /** Hex position on the 1D battle line. */
  x = 0
  /** +1 facing right, -1 left, 0 unset. */
  direction = 0
  /** Max range of any attack. */
  range = 0
  /** Direct hand-to-hand knockback straight down. */
  useKnockdown = false
  /** Every action the hero could ever take (specials first). */
  actionsVector: Action[] = []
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

  actionBuf = new CharBuf()
  actionBuf0 = 0
  /** Index of the letter that tells this hero apart from the opponent. */
  idOffset = 0

  constructor(h: Hero) {
    super()
    this.written = h
    this.original = grown(h)
    this.growth = growthLevels(h)
    this.copy(this.original)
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
    for (const p of this.parsedPowers) {
      buf += p.shortForm() + '\n'
      if (p.charges >= 0 && p.charges !== p.fullCharges) {
        const at = buf.lastIndexOf(' charges')
        buf = buf.substring(0, at) + `/${p.fullCharges}` + buf.substring(at)
      }
    }
    return buf
  }

  /** Back to full strength for a new fight, spent charges included. */
  reinitialize(): void {
    this.copy(this.original)
    // restore charges in place: actions, strength and moves refer to these power objects
    for (const p of this.parsedPowers) p.charges = p.fullCharges
    this.target = null
    this.actionsVector = [...SPECIAL_ACTIONS, this.strength.getAction()]
    for (const p of this.parsedPowers) {
      // a "1/2 END STR" power is the strength itself (see parseStrength), already added above
      if (p instanceof ActionPower && !(p instanceof MovementPower) && p !== this.strength) {
        this.actionsVector.push(p.getAction())
      }
    }
    const reach = reachOf(this.growth)
    if (reach > 0) {
      for (const a of this.actionsVector) if (a instanceof Attack && a.range === 0) Object.assign(a, { range: reach, isReach: true })
    }
    // everyone can Dodge, though a martial artist's own Dodge is better
    const own = this.actionsVector.slice(SPECIAL_ACTIONS.length)
    if (!own.some((a) => !(a instanceof Attack) && a.DCV >= DODGE.DCV)) this.actionsVector.push(DODGE.getAction())
    this.actionsVector.splice(SPECIAL_ACTIONS.length, 0, this.getMove(-1)!, this.getMove(1)!)
    this.currentActionsVector = []
    this.stunned = false
    this.prone = this.gotUp = false
    this.noticesWithin = Infinity
    this.shotsMissed = 0
    this.knowledge = new Knowledge()
    this.stance = { OCV: 0, DCV: 0 }
    this.x = 0
    this.action = null
    for (const f of this.forceFields()) f.up = true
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
      if (p instanceof ForceField && !p.up) continue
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
      if (a instanceof Move && (a.chargesLeft() === 0 || this.halfPhase)) a = this.getMove(a.direction) ?? a
      if (i < SPECIAL_ACTIONS.length) {
        v.push(a)
      } else if (a.chargesLeft() === 0) {
        continue
      } else if (a instanceof Move) {
        if (a.direction === this.direction) {
          // towards the target
          if (this.halfPhase ? distance > 0 : halfMove != null && halfMove.distance < distance) v.push(this.getMove(this.direction)!)
        } else if (distance + a.distance <= this.range) {
          // away, but never beyond our longest attack
          v.push(a)
        } else if (distance < this.range) {
          v.push((a.original as MovementPower).getMove(this.range - distance, a.direction))
        }
      } else if (!(a instanceof Attack)) {
        // probably a dodge: close in with the half move while at it
        a.halfMove = halfMove
        v.push(a)
      } else {
        if (a.range >= distance) a.aim(distance, null)
        else if (halfMove != null && a.range + halfMove.distance >= distance) a.aim(distance, halfMove)
        else continue
        addUndominated(v, a)
        if (this.actionChoice.equals(a)) chosen = a
      }
    }
    // the player's own choice stays available even if another attack beats it
    if (chosen != null && !v.includes(chosen)) v.push(chosen)
    return v
  }

  /** Whether getting up leaves only half a phase to act in. Someone still
   * lying down might make a Breakfall roll and have it all, but can't plan on it. */
  get halfPhase(): boolean {
    return this.prone || this.gotUp
  }

  /** Best full move towards (+direction) or away, no farther than `limit`;
   * null if already adjacent. Only a half move if getting up took the rest. */
  getMove(direction: number, limit = MAX_INT): Move | null {
    return this.bestMove(direction, this.halfPhase, limit)
  }

  /** Best half move to go with an action, likewise; null if there's no time for one. */
  getHalfMove(direction: number, limit = MAX_INT): Move | null {
    return this.halfPhase ? null : this.bestMove(direction, true, limit)
  }

  protected bestMove(direction: number, halfMove: boolean, limit = MAX_INT): Move | null {
    if (direction === 0) return null
    let distance: number
    if (direction === this.direction && this.target != null) {
      // only need to get adjacent
      distance = Math.abs(this.target.x - this.x) - 1
      if (distance <= 0) return null
      distance = Math.min(distance, limit)
    } else distance = limit

    let move: Move | null = null
    for (const p of this.parsedPowers) {
      if (!(p instanceof MovementPower) || p.charges === 0) continue
      const m = halfMove ? p.getHalfMove(distance, direction) : p.getMove(distance, direction)
      if (move == null || m.compareTo(move) > 0) move = m
    }
    return move
  }

  get DCV(): number {
    return this.DCVFrom(this.target == null ? 0 : Math.abs(this.x - this.target.x) - 1)
  }

  /** Whether the hero has yet to notice the opponent. Until they do, they
   * take no action. */
  get unaware(): boolean {
    return this.noticesWithin < Infinity
  }

  /** Another Perception roll to notice the opponent, +2 for each shot that
   * has missed them. Returns the line for the log. */
  lookAgain(): string {
    const target = this.target!
    const gap = Math.abs(this.x - target.x) - 1
    const seen = look(this, target, SHOT_BONUS * this.shotsMissed)
    if (seen.distance >= gap) {
      this.noticesWithin = Infinity
      return `${this.name} (${seen.rolls}) notices ${target.name}, ${gap}" away.`
    }
    this.noticesWithin = Math.max(this.noticesWithin, seen.distance)
    return `${this.name} (${seen.rolls}) still hasn't noticed ${target.name}.`
  }

  /** DCV against an attack from this many hexes away: halved if it is a surprise (p. 380). */
  DCVFrom(distance: number): number {
    return this.DCVIf(this.prone, distance > this.noticesWithin)
  }

  /** DCV if they were, or weren't, lying down or surprised. It is halved only once. */
  DCVIf(prone: boolean, surprised = false): number {
    const DCV = Math.max(0, jround(f32(this.DEX.value / 3)) - sizePenalty(this.growth) + this.stance.DCV)
    return this.stunned || prone || surprised ? idiv(DCV + 1, 2) : DCV
  }

  get OCV(): number {
    return this.stunned ? 0 : jround(f32(this.DEX.value / 3)) + this.stance.OCV
  }

  get ECV(): number {
    const ECV = jround(f32(this.EGO.value / 3))
    return this.stunned ? idiv(ECV + 1, 2) : ECV
  }

  /** The skill levels usable with an action. */
  levelsFor(action: Action): { free: number; OCVOnly: number; DCVOnly: number } {
    const levels = { free: 0, OCVOnly: 0, DCVOnly: 0 }
    for (const p of this.parsedPowers) {
      if (p instanceof SkillLevels && p.applyAction(action)) {
        if (p.type === DCV_LEVELS) levels.DCVOnly += p.value
        else if (p.type === OCV_LEVELS) levels.OCVOnly += p.value
        else levels.free += p.value
      }
    }
    return levels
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

    const attacks = cav.filter((a) => a instanceof Attack)
    const usesAttack = choice === RANDOM_ATTACK || choice === BIGGEST_ATTACK
    // nothing in reach: close in, if possible
    const closeIn = current != null && usesAttack && attacks.length === 0
    if (current == null || closeIn) choice = RANDOM_ACTION
    // Optimal Attack may dodge or move instead, or back off before attacking
    const thinks = choice === OPTIMAL_ATTACK || choice === LEARNED_ATTACK
    const best = thinks ? optimalAttack(this, cav, choice === LEARNED_ATTACK ? this.knowledge : null) : null
    if (thinks && best == null) choice = RANDOM_ACTION

    if (best != null) {
      if (best.attack != null && this.target != null) {
        const distance = Math.abs(this.x - this.target.x) - 1
        if (best.move != null) best.attack.aim(distance, best.move, true)
        else best.attack.aim(distance, best.attack.range >= distance ? null : this.getHalfMove(this.direction))
      }
      if (best.dodge != null) best.dodge.halfMove = best.move
      this.setAction(best.attack ?? best.dodge ?? best.move!)
      this.assignSkillLevels(best.OCVLevels, best.DCVLevels, best.damageLevels)
    } else if (choice === RANDOM_ACTION || choice === RANDOM_ATTACK || choice === BIGGEST_ATTACK) {
      const from = choice === RANDOM_ATTACK ? attacks : cav.slice(SPECIAL_ACTIONS.length)
      this.setAction(choice === BIGGEST_ATTACK
        ? attacks.reduce((best, a) => (a.damageClass > best.damageClass ? a : best))
        : from[int(random() * from.length)])
      const towards = closeIn && cav.find((a) => a instanceof Move && a.direction === this.direction)
      if (towards) this.setAction(towards)
      if (random() > 0.5) this.useKnockdown = !this.useKnockdown
      this.assignRandomSkillLevels(this.freeLevels)
    } else {
      // a specific, currently legal action: keep the old level assignment if possible
      this.setAction(choice)
      this.assignSkillLevels(this.OCVLevels, this.DCVLevels, this.damageLevels)
    }
    return this.action!
  }

  /** Plans an action, and finds the skill levels usable with it. */
  private setAction(action: Action): void {
    this.action = action
    const levels = this.levelsFor(action)
    this.freeLevels = levels.free
    this.OCVOnlyLevels = levels.OCVOnly
    this.DCVOnlyLevels = levels.DCVOnly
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

    if (this.unaware) {
      // nobody to fight, as far as they know
      this.action = null
      this.commentln(`${this.name}, unaware of ${target.name}, does nothing.`)
      const event = this.commentStream?.current
      if (event) event.unaware = true
      this.frame()
      return
    }
    if (this.stunned) {
      this.stunned = false
      this.action = null
      this.stance = { OCV: 0, DCV: 0 } // being stunned switched skill levels off
      this.commentln(`${this.name} unstuns.`)
      this.commentStream?.step({ kind: 'unstun', who: this.name })
      this.frame()
      return
    }
    this.keepForceFieldUp()
    if (this.prone) this.getUp()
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
    this.stance = {
      OCV: action.OCV + this.OCVLevels + this.OCVOnlyLevels,
      DCV: action.DCV + this.DCVLevels + this.DCVOnlyLevels,
    }

    const event = this.commentStream?.current
    if (event) {
      event.action = {
        name: action.name,
        isMove: action instanceof Move,
        dice: action instanceof Attack ? diceString(action.damageClass, action.isKilling) : null,
        levels: {
          OCV: this.OCVLevels + this.OCVOnlyLevels,
          DCV: this.DCVLevels + this.DCVOnlyLevels,
          damage: this.damageLevels,
        },
      }
    }

    if (action.halfMove != null) {
      this.comment(`${this.name} half-moves`)
      this.moveBy(action.halfMove)
      this.payForUse(action.halfMove)
    }
    if (action instanceof Attack) this.attack(action, target)
    else if (/dodge/i.test(action.name)) this.commentStream?.step({ kind: 'dodge', who: this.name })
    this.payForUse(action)
    this.gotUp = false
    this.frame()
  }

  /** Makes a Move, with commentary. */
  moveBy(m: Move): void {
    this.move(m.distance, m.direction, m.name)
    this.commentln('.')
    // an opponent using Learned Attack now knows this way of moving
    const watcher = this.target
    if (watcher?.actionChoice !== LEARNED_ATTACK || watcher.unaware) return
    const line = watcher.knowledge.sawMove(watcher, this, m)
    if (!line) return
    this.commentln(line)
    this.commentStream?.current?.insights.push(line)
  }

  /** Moves, drawing the path into the frame. `by` names the power used; null
   * if knocked back. */
  move(distance: number, direction: number, by: string | null): void {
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
    const path = { who: this.name, from, to: this.x }
    this.commentStream?.step(by == null ? { kind: 'knockback', ...path } : { kind: 'move', ...path, by })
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
    const surprise = attack.target !== TARGET_ECV && Math.abs(this.x - target.x) - 1 > target.noticesWithin
    if (surprise) this.commentln(`${target.name} is surprised.`)
    this.comment(`${this.name} needs ${toHit}- to hit ${target.name}; `)
    const roll = attackRoll()
    this.comment(`rolls ${roll}`)
    const buf = this.actionBuf
    if (this.direction === -1) for (let i = this.x - 1; i > target.x; --i) buf.setCharAt(i + this.actionBuf0, '-')
    else for (let i = this.x + 1; i < target.x; ++i) buf.setCharAt(i + this.actionBuf0, '-')

    // 3 always hits, 18 always misses
    const hit = (roll <= toHit || roll === 3) && roll < 18
    const damage = hit ? attack.damage(this.damageLevels) : null
    this.commentStream?.step({
      kind: 'attack', who: this.name, target: target.name, from: this.x, to: target.x,
      ranged: attack.isRanged, hit, projectile: projectileOf(attack), overshoot: int(attack.damageClass) + 1,
      needs: toHit, roll, surprise, rolled: damage && { STUN: damage.STUN, BODY: damage.BODY },
    })
    if (damage) {
      this.commentln('; hits!')
      const hitloc = target.x
      if (attack.isRanged || !this.useKnockdown) damage.direction = this.direction
      this.comment(`${this.name} does ${damage.toString()}; `)
      target.actionBuf = buf
      target.actionBuf0 = this.actionBuf0
      target.takeDamage(damage)
      if (attack.targetFalls) target.fallInManeuver()
      this.actionBuf0 = target.actionBuf0
      buf.setCharAt(hitloc + this.actionBuf0, '*')
    } else {
      this.commentln('; misses.')
      if (attack.isRanged) {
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
    if (attack.selfFalls) this.fallInManeuver()
    if (isDown(target.status())) return
    // A target who hadn't noticed the attacker does now, if hit, or swung at
    // from close by. A shot that misses gives them another Perception roll.
    let noticing: string | null = null
    if (target.unaware) {
      if (hit || !attack.isRanged) {
        target.noticesWithin = Infinity
        noticing = `${target.name} now knows ${this.name} is there.`
      } else {
        target.shotsMissed++
        noticing = target.lookAgain()
      }
    }
    // Those using Learned Attack take in what the attack showed (unless it
    // put the target out of the fight, when there is nobody left to learn,
    // and nothing more worth learning about them).
    for (const line of [
      noticing,
      this.actionChoice === LEARNED_ATTACK && this.knowledge.afterAttacking(this, target, attack, hit),
      target.actionChoice === LEARNED_ATTACK && !target.unaware && target.knowledge.afterBeingAttacked(target, this, attack),
    ]) {
      if (!line) continue
      this.commentln(line)
      this.commentStream?.current?.insights.push(line)
    }
  }

  /** Thrown or tripped. (Breakfall doesn't prevent it.) */
  private fallInManeuver(): void {
    if (!this.prone) this.commentStream?.step({ kind: 'fall', who: this.name, cause: 'maneuver' })
    this.fall()
  }

  payForUse(action: Action): void {
    this.spendEndurance(action.enduranceCost)
    if (action.chargesLeft() > 0) {
      action.spendCharge()
      if (this.commentStream?.current) this.commentStream.current.charges = action.chargesLeft()
      this.commentln(`${this.name}'s ${action.name} is down to ${action.chargesLeft()} charges.`)
      if (action.chargesLeft() === 0 && this.actionChoice === action) this.actionChoice = RANDOM_ACTION
    }
  }

  /** The best Breakfall roll, 0 without the skill. */
  get breakfall(): number {
    return Math.max(0, ...this.parsedPowers.map((p) => (p instanceof Breakfall ? p.roll : 0)))
  }

  /** Rolls Breakfall, with commentary; null if they don't have it. */
  private rollBreakfall(penalty: number): { needs: number; roll: number; success: boolean } | null {
    if (this.breakfall === 0) return null
    const needs = this.breakfall - penalty
    const roll = attackRoll()
    this.commentln(`${this.name} needs ${needs}- to breakfall; rolls ${roll}.`)
    return { needs, roll, success: roll <= needs }
  }

  /** Whether they keep their feet when knocked back this far, or down. They
   * can't try if the blow stunned them or put them out. */
  private landsOnFeet(distance: number): boolean {
    const tried = this.status() === '' ? this.rollBreakfall(idiv(distance, 2)) : null
    if (tried) this.commentStream?.step({ kind: 'breakfall', who: this.name, ...tried })
    if (tried?.success) this.prone = false
    return tried?.success ?? false
  }

  private fall(): void {
    if (this.prone) return
    this.prone = true
    this.commentln(`${this.name} is prone.`)
  }

  private getUp(): void {
    const breakfall = this.rollBreakfall(0)
    this.prone = false
    this.gotUp = !breakfall?.success
    this.commentln(`${this.name} gets up${this.gotUp ? ', taking a half phase' : ''}.`)
    this.commentStream?.step({ kind: 'stand', who: this.name, breakfall })
  }

  /** Spends END; overspending causes STUN damage. */
  spendEndurance(spent: number): void {
    if (spent <= 0) return
    this.comment(`${this.name} spends ${spent} END`)
    this.END.value -= spent
    const event = this.commentStream?.current
    if (event) {
      event.END.spent += spent
      event.END.over += Math.max(0, -this.END.value)
      if (this.END.value <= 0 && this.END.value + spent > 0) event.END.exhausted = true
    }
    if (this.END.value <= 0) {
      if (this.END.value + spent > 0) this.comment(`; ${this.name} is exhausted`)
      const over = -this.END.value
      if (over > 0) {
        this.comment(`; ${this.name} overspends ${over} END; `)
        const damage = new Damage(f32(over / 2))
        // no defense against this, so undo damage reduction in advance
        damage.STUN = int(f32(damage.STUN / f32(1 - this.stunReductions[damage.defense])) + 0.5)
        damage.BODY = 0
        damage.setKnockback(-1)
        this.takeDamageAfterDefenses(damage, 'END')
      } else this.commentln('.')
      this.END.value = 0 // Sam Bell's requested fix
    } else this.commentln('.')
  }

  private forceFields(): ForceField[] {
    return this.parsedPowers.filter((p) => p instanceof ForceField)
  }

  /** Whether a Force Field is up. (It fails if they are knocked out, too.) */
  get shielded(): boolean {
    return !isDown(this.status()) && this.forceFields().some((f) => f.up)
  }

  private setForceField(up: boolean): void {
    for (const f of this.forceFields()) {
      if (f.up === up) continue
      f.up = up
      this.commentln(`${this.name}'s ${f.name} ${up ? 'is back up' : 'drops'}.`)
    }
    this.calculateDefenses()
  }

  /** Pays this phase's END for any Force Field, or lets it drop. */
  private keepForceFieldUp(): void {
    const cost = this.forceFields().reduce((sum, f) => sum + f.enduranceCost, 0)
    const canPay = this.END.value >= cost
    this.setForceField(canPay)
    if (canPay) this.spendEndurance(cost)
  }

  /** Takes damage before defenses. */
  takeDamage(damage: Damage, cause: 'attack' | 'knockback' = 'attack'): void {
    if (this.growth > 0 && (damage.knockback > 0 || damage.knocksDown)) damage.setKnockback(damage.knockback - this.growth)
    damage.BODY -= this.defenses[damage.defense]
    // killing attack vs any resistant defense: the whole defense counts vs STUN
    if (damage.isKilling && isResistant(damage.defense) && this.defenses[damage.defense] > 0) {
      damage.STUN -= this.defenses[nonResistant(damage.defense)]
    } else {
      damage.STUN -= this.defenses[damage.defense]
    }
    if (damage.BODY < 0) damage.BODY = 0
    if (damage.STUN < damage.BODY) damage.STUN = damage.BODY
    this.takeDamageAfterDefenses(damage, cause)
  }

  /** Takes damage that defenses don't apply to (damage reduction still does). */
  takeDamageAfterDefenses(damage: Damage, cause: 'attack' | 'knockback' | 'END' = 'attack'): void {
    const r = (x: number, red: number) => int(f32(f32(x * f32(1 - red)) + f32(0.49)))
    damage.BODY = r(damage.BODY, this.bodyReductions[damage.defense])
    damage.STUN = r(damage.STUN, this.stunReductions[damage.defense])
    if (damage.BODY < 0) damage.BODY = 0
    if (damage.STUN < damage.BODY) damage.STUN = damage.BODY

    this.STUN.value -= damage.STUN
    this.BODY.value -= damage.BODY
    this.comment(`${this.name} takes ${damage.toString()}`)

    if (damage.STUN > this.CON.value) {
      this.comment(`; ${this.name} is stunned`)
      this.stunned = true
    }
    this.commentln('.')
    this.commentStream?.step({
      kind: 'hit', who: this.name, cause, STUN: damage.STUN, BODY: damage.BODY,
      stuns: damage.STUN > this.CON.value, stunned: this.stunned,
      dropsField: this.stunned && this.forceFields().some((f) => f.up),
    })
    if (damage.knocksDown && !this.prone) {
      this.commentln(`${this.name} is knocked down.`)
      if (!this.landsOnFeet(0)) {
        this.commentStream?.step({ kind: 'fall', who: this.name, cause: 'knockback' })
        this.fall()
      }
    }
    if (damage.knockback !== 0) {
      if (damage.direction !== 0) {
        this.comment('The knockback')
        this.move(damage.knockback, damage.direction, null)
      } else {
        this.comment('The knockdown')
      }
      this.commentln('.')
      if (!this.landsOnFeet(damage.knockback)) {
        if (damage.direction === 0) this.commentStream?.step({ kind: 'knockdown', who: this.name })
        const kb = new Damage(idiv(damage.knockback, 2))
        kb.setKnockback(-1)
        this.comment(`The landing does ${kb.toString()}; `)
        this.takeDamage(kb, 'knockback')
        this.fall()
      }
    }
    if (this.stunned) this.setForceField(false)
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
    const status = this.status()
    if (!isDown(status)) return true
    const cause = status === 'unconscious' ? this.STUN : this.BODY
    this.commentStream?.printlnTextOnly(`${this.name} is ${status}; ${cause.name} ${cause.value}.`)
    return false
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
