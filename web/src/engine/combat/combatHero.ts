/** A character in combat. Port of hero/combat/CombatHero.java. */
import type { Hero } from '../hero'
import { IndexOutOfBoundsError, MAX_INT, charAt, idiv, int } from '../java'
import { attackRoll, random } from '../rng'
import { Action, Attack, type Damage, Move, RECOVER, TARGET_ECV, diceString } from './actions'
import { NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, RESISTANT_PHYSICAL_DEFENSE } from './defense'
import { Fighter } from './fighter'
import { Knowledge } from './knowledge'
import { isDown } from './narration'
import { optimalAttack } from './optimal'
import { look } from './perception'
import { MovementPower } from './powers'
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

/** Adds an attack to a list of possible actions unless another attack in it
 * is at least as good (Attack.compareTo < 0), removing any attacks the new
 * one matches or beats. Since the list never holds an attack beaten by
 * another, the new attack can't both beat one and be beaten by another, so
 * the order of these checks doesn't matter. (The original compared the new
 * attack with all but the last action in the list.) */
export function addUndominated(actions: Action[], attack: Attack): void {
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
export function projectileOf(attack: Attack): 'ray' | 'missile' {
  const d = attack.defense
  return d === PHYSICAL_DEFENSE || d === RESISTANT_PHYSICAL_DEFENSE || d === NO_NORMAL_DEFENSE ? 'missile' : 'ray'
}

export class CombatHero extends Fighter {
  OCVOnlyLevels = 0
  DCVOnlyLevels = 0
  OCVLevels = 0
  DCVLevels = 0
  damageLevels = 0
  /** Levels usable with the current action, not yet assigned. */
  freeLevels = 0
  /** Until they have noticed the opponent, the farthest off they would notice
   * them (see perception.ts). An attack from beyond that is a surprise. */
  noticesWithin = Infinity
  /** Ranged attacks that have missed the hero while they were unaware: each
   * makes the next Perception roll to notice the opponent easier. */
  shotsMissed = 0
  /** Taking a Recovery until their next phase, at half DCV: their STUN and
   * BODY when they began, and whether it is still to come. */
  recovering: { STUN: number; BODY: number; due: boolean } | null = null
  /** What the hero has worked out about the opponent, for Learned Attack. */
  knowledge = new Knowledge()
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
  combat: Combat | null = null
  target: CombatHero | null = null

  actionBuf = new CharBuf()
  actionBuf0 = 0
  /** Index of the letter that tells this hero apart from the opponent. */
  idOffset = 0

  constructor(h: Hero) {
    super(h)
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

  /** Back to full strength for a new fight. */
  reinitialize(): void {
    this.restore()
    this.target = null
    this.actionsVector = [...SPECIAL_ACTIONS, this.getMove(-1)!, this.getMove(1)!, ...this.ownActions()]
    this.currentActionsVector = []
    this.noticesWithin = Infinity
    this.shotsMissed = 0
    this.recovering = null
    this.knowledge = new Knowledge()
    this.x = 0
    this.action = null
    this.calculateRange()
    this.findActions()
  }

  calculateRange(): number {
    this.range = 0
    for (const a of this.actionsVector) if (a instanceof Attack && this.range < a.range) this.range = a.range
    return this.range
  }

  /** Whether there is anything to regain, and a whole phase to do it in. (One
   * lying down can Recover without getting up.) */
  get canRecover(): boolean {
    return !this.gotUp && (this.STUN.value < this.original.STUN.value || this.END.value < this.original.END.value)
  }

  /** Recomputes the actions possible at the current distance. A Recovery is
   * possible only at the start of a phase, before paying for a Force Field. */
  findActions(phaseBegun = false): Action[] {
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
    if (this.canRecover && !phaseBegun) v.push(RECOVER)
    // the player's own choice stays available even if another attack beats it
    if (chosen != null && !v.includes(chosen)) v.push(chosen)
    return v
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
    return this.DCVIf(this.prone || this.recovering != null, distance > this.noticesWithin)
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
      this.setAction(best.attack ?? best.dodge ?? best.recover ?? best.move!)
      this.assignSkillLevels(best.OCVLevels, best.DCVLevels, best.damageLevels)
    } else if (choice === RANDOM_ACTION || choice === RANDOM_ATTACK || choice === BIGGEST_ATTACK) {
      const from = choice === RANDOM_ATTACK ? attacks : cav.slice(SPECIAL_ACTIONS.length).filter((a) => a !== RECOVER)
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
    const levels = action === RECOVER ? { free: 0, OCVOnly: 0, DCVOnly: 0 } : this.levelsFor(action)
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

  /** Whether the hero will spend this phase on a Recovery. */
  private plansRecovery(): boolean {
    if (!this.canRecover) return false
    if (this.actionChoice !== OPTIMAL_ATTACK && this.actionChoice !== LEARNED_ATTACK) return RECOVER.equals(this.actionChoice)
    this.findActions()
    return this.selectAction(this.actionChoice) === RECOVER
  }

  /** Starts a Recovery. Doing nothing else includes getting up, and keeping
   * up a Force Field. */
  private startRecovery(): void {
    this.setAction(RECOVER)
    this.assignSkillLevels(0, 0, 0)
    this.stance = { OCV: 0, DCV: 0 }
    this.commentln(`${this.name} takes a Recovery.`)
    this.setForceField(false)
    this.recovering = { STUN: this.STUN.value, BODY: this.BODY.value, due: true }
    const event = this.commentStream?.current
    if (event) event.action = { name: RECOVER.name, isMove: false, dice: null, levels: { OCV: 0, DCV: 0, damage: 0 } }
    this.frame()
  }

  /** At the end of a segment: any Recovery begun in it comes through, unless
   * the hero has taken damage since. */
  finishRecovery(): void {
    const r = this.recovering
    if (!r?.due) return
    r.due = false
    const { STUN, END } = this
    if (STUN.value < r.STUN || this.BODY.value < r.BODY) {
      const line = `${this.name}'s Recovery is spoiled.`
      this.commentln(line)
      if (this.isActive()) this.commentStream?.current?.insights.push(line)
      return
    }
    const before = { STUN: STUN.value, END: END.value }
    this.recover()
    this.commentStream?.step({ kind: 'recover', who: this.name, STUN: STUN.value - before.STUN, END: END.value - before.END })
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

    this.recovering = null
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
    if (this.plansRecovery()) {
      this.startRecovery()
      return
    }
    this.keepForceFieldUp()
    if (this.prone) this.getUp()
    this.findActions(true)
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
    this.movedBy(m.name)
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

  protected override knockBack(damage: Damage): number {
    this.move(damage.knockback, damage.direction, null)
    return idiv(damage.knockback, 2)
  }

  override payForUse(action: Action): void {
    super.payForUse(action)
    if (action.chargesLeft() === 0 && this.actionChoice === action) this.actionChoice = RANDOM_ACTION
  }
}
