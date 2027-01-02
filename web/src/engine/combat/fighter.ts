/** A character in a fight, wherever that fight is: their powers and defenses,
 * and what being hit, knocked back and worn out does to them. The duel
 * (combatHero.ts) puts them on a line, and the patrol (../../patrol) on a map. */
import { Hero } from '../hero'
import { IllegalArgumentError, f32, idiv, int, jround } from '../java'
import { attackRoll } from '../rng'
import { type Action, Attack, Damage } from './actions'
import {
  ENERGY_DEFENSE, FLASH_DEFENSE, NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, POWER_DEFENSE, isResistant, nonResistant, perDefense,
} from './defense'
import { grown, growthLevels, reachOf, sizePenalty } from './growth'
import { type Narration, isDown } from './narration'
import {
  ActionPower, AttackPower, Breakfall, DamageReduction, DefensePower, ForceField, MovementPower, type ParsedPower, SkillLevels,
  DCV as DCV_LEVELS, OCV as OCV_LEVELS,
} from './powers'
import { identifyPowers } from './powersParser'
import { phasesFor } from './speedChart'

/** The Dodge any character can make: +3 DCV, 1 END (5th Edition Revised, p. 386 and 425). */
const DODGE = Object.assign(new ActionPower(), { name: 'Dodge', DCV: 3 })

export abstract class Fighter extends Hero {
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
  stunned = false
  /** Lying on the ground: at half DCV until they get up in their next phase. */
  prone = false
  /** Flew or swung, the last time they moved, and hasn't come down since. */
  private aloft: 'flying' | 'swinging' | null = null
  /** Spent half of this phase getting up, so can't also half-move and act. */
  protected gotUp = false
  /** What the last action taken, and the skill levels used with it, add to
   * OCV and DCV. (`action` and the level fields may already hold plans for
   * the next one.) */
  stance = { OCV: 0, DCV: 0 }
  commentStream: Narration | null = null
  /** Only parsed powers matter in combat. */
  parsedPowers: ParsedPower[] = []

  constructor(h: Hero) {
    super()
    this.written = h
    this.original = grown(h)
    this.growth = growthLevels(h)
    this.copy(this.original)
    identifyPowers(this)
  }

  /** Back to full strength, spent charges included. */
  restore(): void {
    this.copy(this.original)
    // restore charges in place: actions, strength and moves refer to these power objects
    for (const p of this.parsedPowers) p.charges = p.fullCharges
    this.stunned = false
    this.prone = this.gotUp = false
    this.aloft = null
    this.stance = { OCV: 0, DCV: 0 }
    for (const f of this.forceFields()) f.up = true
    this.calculateDefenses()
  }

  /** Everything the character can do but move: attacks, and a Dodge. */
  ownActions(): Action[] {
    const actions = [this.strength.getAction()]
    for (const p of this.parsedPowers) {
      // a "1/2 END STR" power is the strength itself (see parseStrength), already added above
      if (p instanceof ActionPower && !(p instanceof MovementPower) && p !== this.strength) actions.push(p.getAction())
    }
    const reach = reachOf(this.growth)
    if (reach > 0) {
      for (const a of actions) if (a instanceof Attack && a.range === 0) Object.assign(a, { range: reach, isReach: true })
    }
    // everyone can Dodge, though a martial artist's own Dodge is better
    if (!actions.some((a) => !(a instanceof Attack) && a.DCV >= DODGE.DCV)) actions.push(DODGE.getAction())
    return actions
  }

  /** Is moved by knockback. Returns the dice of damage landing does. */
  protected abstract knockBack(damage: Damage): number

  calculateStrength(): AttackPower {
    this.strength = new AttackPower('strike')
    this.strength.damageClass = f32(this.STR.value / 5)
    this.strength.enduranceCost = idiv(this.STR.value + 4, 10)
    return this.strength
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

  /** Whether getting up leaves only half a phase to act in. Someone still
   * lying down might make a Breakfall roll and have it all, but can't plan on it. */
  get halfPhase(): boolean {
    return this.prone || this.gotUp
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

  /** Regain REC in STUN and END, at the end of a turn or by taking a Recovery. */
  recover(): void {
    const o = this.original
    if (this.END.value < o.END.value) this.END.value = Math.min(this.END.value + this.REC.value, o.END.value)
    if (this.STUN.value < o.STUN.value) this.STUN.value = Math.min(this.STUN.value + this.REC.value, o.STUN.value)
    this.commentln(`${this.name} recovers to STUN ${this.STUN.value}/${o.STUN.value} END ${this.END.value}/${o.END.value}`
      + ` BODY ${this.BODY.value}/${o.BODY.value}`)
  }

  /** Thrown or tripped. (Breakfall doesn't prevent it.) */
  fallInManeuver(): void {
    if (!this.prone) this.commentStream?.step({ kind: 'fall', who: this.name, cause: 'maneuver' })
    this.fall()
  }

  payForUse(action: Action): void {
    this.spendEndurance(action.enduranceCost)
    if (action.chargesLeft() > 0) {
      action.spendCharge()
      if (this.commentStream?.current) this.commentStream.current.charges = action.chargesLeft()
      this.commentln(`${this.name}'s ${action.name} is down to ${action.chargesLeft()} charges.`)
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

  fall(): void {
    if (this.prone) return
    this.prone = true
    this.commentln(`${this.name} is prone.`)
  }

  /** Notes a way of moving, by its name. */
  movedBy(name: string): void {
    this.aloft = /^flight/i.test(name) ? 'flying' : /^swing/i.test(name) ? 'swinging' : null
  }

  /** In the air, rather than standing or lying on the ground. (Only for show.) */
  get hovering(): boolean {
    return this.aloft === 'flying' && !this.prone && !isDown(this.status())
  }

  /** Hanging from a line, rather than standing or lying on the ground. (Only for show.) */
  get swinging(): boolean {
    return this.aloft === 'swinging' && !this.prone && !isDown(this.status())
  }

  getUp(): void {
    this.aloft = null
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

  forceFields(): ForceField[] {
    return this.parsedPowers.filter((p) => p instanceof ForceField)
  }

  /** Whether a Force Field is up. (It fails if they are knocked out, too.) */
  get shielded(): boolean {
    return !isDown(this.status()) && this.forceFields().some((f) => f.up)
  }

  protected setForceField(up: boolean): void {
    for (const f of this.forceFields()) {
      if (f.up === up) continue
      f.up = up
      this.commentln(`${this.name}'s ${f.name} ${up ? 'is back up' : 'drops'}.`)
    }
    this.calculateDefenses()
  }

  /** Pays this phase's END for any Force Field, or lets it drop. */
  keepForceFieldUp(): void {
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
    if (isDown(this.status())) this.aloft = null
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
      this.comment(damage.direction === 0 ? 'The knockdown' : 'The knockback')
      const dice = damage.direction === 0 ? idiv(damage.knockback, 2) : this.knockBack(damage)
      this.commentln('.')
      if (!this.landsOnFeet(damage.knockback)) {
        if (damage.direction === 0) this.commentStream?.step({ kind: 'knockdown', who: this.name })
        const kb = new Damage(dice)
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
