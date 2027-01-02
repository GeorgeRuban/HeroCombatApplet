/** A mugging: someone in an alley, one to three people robbing them, and a
 * hero coming down the street. Everyone acts in the segments their Speed
 * gives them, as in the duel, but on a map (street.ts). */
import { Action, Attack, Damage, TARGET_ECV } from '../engine/combat/actions'
import { addUndominated, projectileOf } from '../engine/combat/combatHero'
import { Narration } from '../engine/combat/narration'
import { hitChance } from '../engine/combat/optimal'
import { UNNOTICED, look } from '../engine/combat/perception'
import type { MovementPower } from '../engine/combat/powers'
import type { Hero } from '../engine/hero'
import { attackRoll, random } from '../engine/rng'
import { Figure, goesHigh, makeThug, makeVictim } from './figure'
import { type Hex, apart, between, beyond, neighbors, same } from './hex'
import { type Force, type Outlook, careful, outlook } from './odds'
import { Street, WIDTH, makeStreet } from './street'

/** What to draw and play for something that happened. */
export type Step =
  | { kind: 'move'; id: number; path: Hex[]; by: string }
  | { kind: 'push'; id: number; path: Hex[] }
  | { kind: 'shot'; from: Hex; to: Hex; projectile: 'ray' | 'missile' }
  | { kind: 'swing'; id: number; at: Hex }
  | { kind: 'pop'; id: number; text: string; hit: boolean }

export interface Happening {
  id: number
  turn: number
  segment: number
  /** Whose doing it was; null for the passing of time. */
  side: Figure['side'] | null
  text: string
  steps: Step[]
}

export type Pace = 'half' | 'full' | 'non-combat'
/** Which pace is best for getting somewhere. */
const PACES: Pace[] = ['half', 'full', 'non-combat']

export interface MoveOption {
  by: MovementPower
  path: Hex[]
  END: number
  /** Half a phase, leaving time to act; a whole one; or a whole one at non-combat speed, with half DCV. */
  pace: Pace
}

export interface AttackOption {
  attack: Attack
  /** What's needed, or less, on 3d6. */
  needs: number
  chance: number
  /** All out, and as hard as is safe. */
  full: Force & Outlook & { END: number }
  careful: Force & Outlook & { END: number }
}

export interface Result {
  title: string
  points: number
  best: number
  lines: { text: string; points: number }[]
}

/** Dice a wall or a car can do to someone knocked into it: its DEF + BODY
 * (5th Edition Revised, p. 420 and 447). */
const SOLID = { building: 8, car: 18 } as const
const INTO = { building: 'a wall', car: 'a parked car' } as const

/** How many times further someone can go at non-combat speed. */
const NON_COMBAT = 2
/** Phases it takes to rob someone. */
const ROBBERY = 3
/** Chance that a mugger beside the victim attacks them once the hero is noticed. */
const PANIC = 0.5
/** The roll at which skill levels go to defense instead. */
const SURE = 14
/** How far a shot that misses is still dangerous, and the roll for it to hit someone. */
const STRAY = 10
const STRAY_ROLL = 8

const NAMES = ['the student', 'the nurse', 'the bus driver', 'the accountant', 'the baker', 'the tourist', 'the librarian', 'the musician']

/** When the hero gets there: a turn before the robbery, as it starts, or as the muggers make off. */
export type Arrival = 'early' | 'on time' | 'late'

/** Rolls for it: the middle of the table in Champions II (Revised), p. 64, where a turn
 * early or late comes up 5 times for every 6 on time. */
export const rollArrival = (): Arrival => {
  const roll = Math.floor(random() * 16)
  return roll < 5 ? 'early' : roll < 10 ? 'late' : 'on time'
}

/** How far from home the victim is, if the hero is early: a turn's walk, at half speed. */
const WALK = 8
/** How far behind the muggers follow. */
const TRAIL = 3

export class Mugging {
  readonly street: Street
  readonly hero: Figure
  readonly victim: Figure
  readonly thugs: Figure[]
  readonly figures: Figure[]
  readonly log: Happening[] = []
  turn = 1
  /** 1-12; it starts, as every fight does, on 12. */
  segment = 12
  readonly arrival: Arrival
  /** The muggers saw the hero before they'd done anything, and gave it up. */
  deterred = false
  /** They know someone's after them, so they run flat out. */
  private panicked = false
  /** The muggers know the hero is there. */
  alarm = false
  over = false
  result: Result | null = null
  /** Halves of the hero's phase left; 0 when it's someone else's. */
  halves = 0
  /** Whoever is still to act this segment. */
  private queue: Figure[] = []
  private robbed = 0
  private steps: Step[] = []
  private narration = new Narration()

  constructor(hero: Hero, street = makeStreet(), gang = 1 + Math.floor(random() * 3), arrival: Arrival = 'on time') {
    this.street = street
    this.arrival = arrival
    this.hero = new Figure(0, 'hero', hero)
    this.victim = makeVictim(1, NAMES[Math.floor(random() * NAMES.length)])
    this.thugs = Array.from({ length: gang }, (_, i) =>
      makeThug(i + 2, gang > 1 ? `Mugger ${i + 1}` : 'the mugger', i === 0, random() < 0.5 ? 'pistol' : 'knife'))
    this.figures = [this.hero, this.victim, ...this.thugs]
    Object.assign(this.hero, street.arrival)
    // In time to cut them off, from the nearer end of the street.
    if (arrival === 'late') this.hero.x = WIDTH - 1 - street.arrival.x
    if (arrival === 'early') this.placeWalkers()
    else this.placeRobbery()
    for (const f of this.figures) f.onKnockBack = (damage) => this.push(f, damage)
    if (arrival === 'late') {
      this.thugs[0].hasPurse = true
      for (const t of this.thugs) t.fleeing = true
    }
    const away = `${apart(this.hero, this.victim)}" away`
    this.note(null, arrival === 'early' ? `${this.premise}, ${away}. They haven’t noticed.`
      : arrival === 'late' ? `“Stop, thief!” ${this.premise}, ${away}.` : `${this.premise}, ${away}.`)
    this.fillQueue()
  }

  /** What the hero comes upon. */
  get premise(): string {
    const { victim, thugs } = this
    switch (this.arrival) {
      case 'early': return `${victim.name} is walking home, followed by ${thugs.length > 1 ? `${thugs.length} armed muggers` : 'an armed mugger'}`
      case 'on time': return `${victim.name} is being mugged`
      case 'late': return `${victim.name} has just been robbed`
    }
  }

  /** Puts the muggers around the victim, the boss closest. */
  private placeRobbery(): void {
    const { scene } = this.street
    Object.assign(this.victim, scene)
    const near = [...this.street.walk(scene, 3)].map(([i, { steps }]) => ({ h: Street.at(i), steps }))
    this.thugs.forEach((t, i) => {
      const spots = near.filter(({ h, steps }) => steps === (i === 0 ? 1 : 2) && !this.at(h))
      Object.assign(t, spots[Math.floor(random() * spots.length)].h)
    })
  }

  /** Puts the victim a turn's walk from home, and the muggers behind, coming from the hero's side
   * of it: farther off, they'd be too near the edge of the map to catch. */
  private placeWalkers(): void {
    const { street, hero } = this
    const toHome = street.walk(street.scene)
    const nearest = (hexes: Iterable<number>, fits: (i: number) => boolean): Hex =>
      [...hexes].filter((i) => !this.at(Street.at(i)) && fits(i)).map(Street.at)
        .reduce((a, b) => (apart(b, hero) < apart(a, hero) ? b : a))
    // Out of the way until they have been placed.
    for (const f of [this.victim, ...this.thugs]) Object.assign(f, { x: hero.x, y: hero.y })
    Object.assign(this.victim, nearest(toHome.keys(), (i) => toHome.get(i)!.steps === WALK))
    const behind = street.walk(this.victim, TRAIL + 1)
    for (const t of this.thugs) {
      Object.assign(t, nearest(behind.keys(), (i) => behind.get(i)!.steps >= TRAIL && toHome.get(i)!.steps > WALK))
    }
  }

  /** Whether the hero can do something now. */
  get yours(): boolean {
    return !this.over && this.halves > 0
  }

  /** Whoever is in a hex, standing or not. */
  at(h: Hex): Figure | undefined {
    return this.figures.find((f) => !f.gone && same(f, h))
  }

  sees(a: Hex, b: Hex): boolean {
    return this.street.clear(a, b)
  }

  // ---- telling what happened ----

  private note(side: Happening['side'], text: string): void {
    this.log.push({ id: this.log.length, turn: this.turn, segment: this.segment, side, text: sentence(text), steps: this.steps })
    this.steps = []
  }

  private pop(f: Figure, text: string, hit = true): void {
    this.steps.push({ kind: 'pop', id: f.id, text, hit })
  }

  // ---- time ----

  private fillQueue(): void {
    this.queue = this.figures.filter((f) => f.up && f.actsOnPhase(this.segment))
      .sort((a, b) => b.DEX.value - a.DEX.value || a.id - b.id)
  }

  /** Runs until someone has acted or it's up to the hero. */
  advance(): void {
    while (!this.over && !this.yours) {
      const next = this.queue.shift()
      if (!next) {
        this.endSegment()
        continue
      }
      if (!next.up) continue
      this.narration = new Narration()
      this.narration.beginAction(this.turn, this.segment, next.name, [])
      for (const f of this.figures) f.commentStream = this.narration
      if (next.stunned) {
        next.stunned = false
        next.stance = { OCV: 0, DCV: 0 }
        next.hurrying = false
        next.recovering = null
        this.pop(next, 'Shakes it off', false)
        this.note(next.side, `${next.name} ${next === this.hero ? 'spends the phase recovering from being stunned' : 'shakes it off'}.`)
        return
      }
      const wasDown = next.prone
      const halves = next.begin()
      if (next === this.hero) {
        if (wasDown) this.note('hero', `${next.name} gets up${halves < 2 ? ', which takes half the phase' : ' in one motion'}.`)
        this.settle()
        if (!this.over) this.halves = halves
      } else {
        const before = this.log.length
        if (next === this.victim) this.victimActs(halves)
        else this.thugActs(next, halves)
        this.settle()
        if (this.log.length === before) continue
      }
      return
    }
  }

  private endSegment(): void {
    // A Recovery comes at the end of the segment, if nothing has spoiled it.
    const { hero } = this
    if (hero.recovering && this.resting) {
      this.resting = false
      const { STUN, BODY } = hero.recovering
      if (hero.STUN.value < STUN || hero.BODY.value < BODY) this.note('hero', `${hero.name}’s recovery is interrupted.`)
      else this.recover(hero)
    }
    if (this.segment < 12) this.segment++
    else {
      for (const f of this.figures) if (f.up) this.recover(f)
      this.segment = 1
      this.turn++
    }
    this.fillQueue()
  }

  private resting = false

  private recover(f: Figure): void {
    const [STUN, END] = [f.STUN.value, f.END.value]
    f.recover()
    const gained = [f.STUN.value > STUN && `${f.STUN.value - STUN} STUN`, f.END.value > END && `${f.END.value - END} END`].filter(Boolean)
    if (f === this.hero && gained.length) this.note('hero', `${f.name} recovers ${gained.join(' and ')}.`)
  }

  /** Sees who is out of it, and whether it's all over. */
  private settle(): void {
    for (const f of this.figures) {
      if (f.out || !f.down) continue
      f.out = f.prone = true
      f.stunned = false
    }
    const { hero, thugs } = this
    if (this.over || (!hero.out && thugs.some((t) => t.up))) return
    this.over = true
    this.halves = 0
    this.result = this.judge()
    this.note(null, this.result.title)
  }

  // ---- moving ----

  /** Everywhere the hero could go now, by index. */
  moves(): Map<number, MoveOption> {
    const out = new Map<number, MoveOption>()
    const { hero, street } = this
    if (!this.yours) return out
    const offer = (i: number, by: MovementPower, inches: number, path: () => Hex[]) => {
      if (this.at(Street.at(i))) return
      const pace: Pace = inches <= halfOf(by) ? 'half' : inches <= by.distance ? 'full' : 'non-combat'
      const END = moving(by, inches).enduranceCost
      const known = out.get(i)
      const better = known && PACES.indexOf(known.pace) - PACES.indexOf(pace)
      if (known && (better! < 0 || (better === 0 && known.END <= END))) return
      out.set(i, { by, path: path(), END, pace })
    }
    for (const by of hero.ways) {
      const limit = this.halves > 1 ? by.distance * NON_COMBAT : halfOf(by)
      if (goesHigh(by)) {
        street.tiles.forEach((_, i) => {
          const h = Street.at(i)
          const inches = apart(hero, h)
          if (inches > 0 && inches <= limit && street.open(h)) offer(i, by, inches, () => [h])
        })
      } else {
        const reached = street.walk(hero, limit, this.blocked(hero))
        for (const [i, { steps }] of reached) if (steps > 0) offer(i, by, steps, () => this.pathTo(reached, i))
      }
    }
    return out
  }

  /** Hexes someone can't walk through. */
  private blocked(f: Figure): Set<number> {
    return new Set(this.figures.filter((o) => o !== f && o.standing).map(Street.index))
  }

  private pathTo(reached: ReturnType<Street['walk']>, i: number): Hex[] {
    const path: Hex[] = []
    for (; reached.get(i)!.steps > 0; i = reached.get(i)!.before) path.unshift(Street.at(i))
    return path
  }

  private travel(f: Figure, by: MovementPower, path: Hex[], inches: number): void {
    this.steps.push({ kind: 'move', id: f.id, path, by: wayName(by) })
    Object.assign(f, { x: path[path.length - 1].x, y: path[path.length - 1].y })
    f.movedBy(by.name!)
    f.hurrying = inches > by.distance
    f.payForUse(moving(by, inches))
  }

  /** The hero moves, which may leave time to act. */
  move(to: Hex): void {
    const option = this.moves().get(Street.index(to))
    if (!option) throw new Error('Can’t move there')
    const { hero } = this
    const inches = goesHigh(option.by) ? apart(hero, to) : option.path.length
    this.travel(hero, option.by, option.path, inches)
    this.note('hero', `${hero.name} moves ${inches}" (${wayName(option.by).toLowerCase()}${hero.hurrying ? ', at non-combat speed' : ''}).`)
    this.halves -= option.pace === 'half' ? 1 : 2
    if (this.halves === 0) this.finishPhase()
    else this.settle()
  }

  /** Walks someone along a path, as far as they can get in a phase or half of one. Returns whether they moved. */
  private follow(f: Figure, path: Hex[], half: boolean, hurry = false): boolean {
    const by = f.ways.filter((w) => !goesHigh(w)).reduce((a, b) => (b.distance > a.distance ? b : a))
    let steps = path.slice(0, half ? halfOf(by) : by.distance * (hurry ? NON_COMBAT : 1))
    while (steps.length && this.at(steps[steps.length - 1])) steps = steps.slice(0, -1)
    if (!steps.length) return false
    this.travel(f, by, steps, steps.length)
    return true
  }

  // ---- fighting ----

  /** The roll someone needs to hit, and the skill levels that takes. */
  private aim(f: Figure, target: Figure, attack: Attack): { needs: number; OCV: number; DCV: number } {
    const levels = f.levelsFor(attack)
    if (attack.target === TARGET_ECV) {
      return { needs: 11 + f.ECV - target.ECV, OCV: 0, DCV: levels.DCVOnly + levels.free }
    }
    const surprised = target.side === 'thug' && !this.alarm
    const base = 11 + f.OCV - f.stance.OCV + attack.OCV + levels.OCVOnly - target.defending(surprised)
    // Just enough to be fairly sure, and the rest to not being hit.
    const used = Math.max(0, Math.min(levels.free, SURE - base))
    return { needs: base + used, OCV: levels.OCVOnly + used, DCV: levels.DCVOnly + levels.free - used }
  }

  /** What the hero could hit someone with from here, hardest first. */
  attacksOn(target: Figure): AttackOption[] {
    const { hero } = this
    const distance = apart(hero, target) - 1
    if (!this.yours || !target.up || !this.sees(hero, target)) return []
    const attacks: Action[] = []
    for (const a of hero.ownActions()) {
      if (!(a instanceof Attack) || a.chargesLeft() === 0 || a.range < distance || a.damageClass <= 0) continue
      a.aim(distance, null)
      addUndominated(attacks, a)
    }
    return (attacks as Attack[]).map((attack) => {
      const { needs } = this.aim(hero, target, attack)
      const describe = (force: Force) => ({ ...force, ...outlook(attack, force, target, needs), END: costOf(attack, force) })
      return {
        attack, needs, chance: hitChance(needs),
        full: describe({ power: attack.damageClass, pull: false }), careful: describe(careful(attack, target, needs)),
      }
    }).sort((a, b) => b.chance * b.careful.out - a.chance * a.careful.out || b.attack.damageClass - a.attack.damageClass)
  }

  /** What's behind someone as the hero faces them, if a good blow could knock them into it. */
  behind(target: Figure): { what: string; away: number } | null {
    const line = beyond(this.hero, target, 6)
    for (let i = 0; i < line.length; i++) {
      const who = this.at(line[i])
      if (who?.standing) return { what: who.name, away: i + 1 }
      if (!Street.inside(line[i])) return null
      const tile = this.street.tile(line[i])
      if (tile === 'building' || tile === 'car') return { what: INTO[tile], away: i + 1 }
    }
    return null
  }

  attack(target: Figure, { attack }: AttackOption, force: Force): void {
    if (!this.yours) throw new Error('It isn’t the hero’s phase')
    this.strike(this.hero, target, attack, force)
    this.finishPhase()
  }

  private strike(f: Figure, target: Figure, attack: Attack, force: Force): void {
    const { needs, OCV, DCV } = this.aim(f, target, attack)
    const surprised = target.side === 'thug' && !this.alarm
    f.stance = { OCV: attack.OCV + OCV, DCV: attack.DCV + DCV }
    const used = scaled(attack, force)
    const roll = attackRoll()
    const hit = (roll <= needs || roll === 3) && roll < 18
    const held = force.pull && (roll < needs || roll === 3)
    const intro = `${f.name} ${surprised ? 'surprises' : 'attacks'} ${target.name} with ${nameOf(attack)}`
      + ` (${Math.max(3, needs)}-, rolls ${roll})`
    this.showBlow(f, target, attack)
    let text: string
    if (hit) {
      const before = f.side === 'thug' && target === this.hero ? { STUN: target.STUN.value, BODY: target.BODY.value } : null
      text = `${intro}: ${force.pull && !held ? 'harder than meant, ' : ''}${this.hurt(target, f, used, held)}`
      if (before && target.BODY.value === before.BODY && before.STUN - target.STUN.value < 5) f.shruggedOff++
    } else {
      this.pop(target, 'Miss', false)
      text = `${intro} and misses.${attack.isRanged ? this.stray(f, target, used) : ''}`
    }
    if (attack.targetFalls && hit) target.fallInManeuver()
    if (attack.selfFalls) f.fallInManeuver()
    f.payForUse(used)
    this.note(f.side, text)
    if (f === this.hero) this.raiseAlarm()
  }

  private showBlow(f: Figure, at: Hex, attack: Attack): void {
    this.steps.push(attack.isRanged
      ? { kind: 'shot', from: { x: f.x, y: f.y }, to: { x: at.x, y: at.y }, projectile: projectileOf(attack) }
      : { kind: 'swing', id: f.id, at: { x: at.x, y: at.y } })
  }

  /** Rolls and applies damage. Returns what it did, for the log. */
  private hurt(target: Figure, from: Hex, attack: Attack, pulled = false): string {
    const damage = attack.damage()
    if (pulled) {
      const spared = damage.BODY - Math.floor(damage.BODY / 2)
      damage.BODY -= spared
      // Knockback goes by the BODY. (If there was none to begin with, there still isn't.)
      if (damage.knockback > 0 || damage.knocksDown) damage.setKnockback(damage.knockback - spared)
    }
    damage.direction = 1
    this.pushedFrom = { x: from.x, y: from.y }
    return this.take(target, damage, 'attack')
  }

  private pushedFrom: Hex = { x: 0, y: 0 }
  /** What the last knockback did, for the log. */
  private flight = ''

  private take(target: Figure, damage: Damage, cause: 'attack' | 'knockback'): string {
    const told = this.narration.current!.steps
    const first = told.length
    this.flight = ''
    target.takeDamage(damage, cause)
    const mine = told.slice(first).filter((s) => s.kind === 'hit' && s.who === target.name) as { STUN: number; BODY: number }[]
    const flight = this.flight
    const amount = ({ STUN, BODY }: { STUN: number; BODY: number }) =>
      [STUN > 0 && `${STUN} STUN`, BODY > 0 && `${BODY} BODY`].filter(Boolean).join(', ') || 'no effect'
    const [blow, landing] = mine
    this.pop(target, blow.STUN > 0 ? `${blow.STUN}${blow.BODY > 0 ? ` / ${blow.BODY}` : ''}` : 'No effect', blow.STUN > 0)
    let text = amount(blow)
    if (flight) text += `; ${flight}${landing ? ` for ${amount(landing)}` : ''}`
    const status = target.status()
    const end = status === 'unconscious' ? 'out cold' : status === '' ? target.prone ? 'on the ground' : '' : status
    if (end) {
      text += `. ${target.name} is ${end}`
      this.pop(target, end[0].toUpperCase() + end.slice(1))
    }
    return `${text}.`
  }

  /** Knocks someone back, away from the blow, until they hit something. */
  private push(f: Figure, damage: Damage): number {
    const inches = damage.knockback
    const path: Hex[] = []
    let dice = Math.floor(inches / 2)
    let into = ''
    let struck: Figure | null = null
    for (const h of beyond(this.pushedFrom, f, inches)) {
      if (!Street.inside(h)) break
      const tile = this.street.tile(h)
      if (tile === 'building' || tile === 'car') {
        dice = Math.min(inches, SOLID[tile])
        into = ` into ${INTO[tile]}`
        break
      }
      const who = this.at(h)
      // Someone in the way may be missed.
      if (who?.standing && attackRoll() <= 11 + Math.round(f.DEX.value / 3) - who.defending(false)) {
        dice = inches
        into = ` into ${who.name}`
        struck = who
        break
      }
      path.push(h)
    }
    while (path.length && this.at(path[path.length - 1])) path.pop()
    if (path.length) {
      this.steps.push({ kind: 'push', id: f.id, path })
      Object.assign(f, { x: path[path.length - 1].x, y: path[path.length - 1].y })
    }
    let flight = `knocked back ${path.length || !into ? `${path.length}"` : ''}${into}`.replace('back  ', 'back ')
    if (struck) {
      const crash = new Damage(inches)
      crash.setKnockback(-1)
      flight += ` (${struck.name}: ${this.take(struck, crash, 'knockback').replace(/\.$/, '')})`
      struck.prone = true
    }
    this.flight = flight
    return dice
  }

  /** A shot that missed may hit someone else on its way. */
  private stray(f: Figure, target: Figure, attack: Attack): string {
    for (const h of [...between(f, target), ...beyond(f, target, STRAY)]) {
      if (this.street.tile(h) === 'building') break
      const who = this.at(h)
      if (!who?.standing || who === f || who === target || attackRoll() > STRAY_ROLL) continue
      this.steps.push({ kind: 'shot', from: { x: target.x, y: target.y }, to: h, projectile: projectileOf(attack) })
      return ` It hits ${who.name} instead: ${this.hurt(who, f, attack)}`
    }
    return ''
  }

  // ---- the hero's other choices ----

  get dodgeAction(): Action {
    return this.hero.ownActions().filter((a) => !(a instanceof Attack)).reduce((a, b) => (b.DCV > a.DCV ? b : a))
  }

  dodge(): void {
    if (!this.yours) return
    const { hero, dodgeAction: a } = this
    const levels = hero.levelsFor(a)
    hero.stance = { OCV: 0, DCV: a.DCV + levels.free + levels.DCVOnly }
    hero.payForUse(a)
    this.note('hero', `${hero.name} dodges: DCV ${hero.defending(false)} until the next phase.`)
    this.finishPhase()
  }

  get canRecover(): boolean {
    return this.yours && this.halves === 2
  }

  rest(): void {
    if (!this.canRecover) return
    const { hero } = this
    hero.recovering = { STUN: hero.STUN.value, BODY: hero.BODY.value }
    this.resting = true
    this.note('hero', `${hero.name} stops to recover, at half DCV.`)
    this.finishPhase()
  }

  /** Ends the hero's phase, doing nothing more. */
  wait(): void {
    if (this.yours) this.finishPhase()
  }

  private finishPhase(): void {
    this.halves = 0
    this.settle()
  }

  // ---- everyone else ----

  private raiseAlarm(): void {
    this.panicked = true
    if (this.alarm) return
    this.alarm = true
    // Whoever was just knocked out hasn't been counted out yet.
    const awake = this.thugs.filter((t) => t.up && !t.down)
    for (const t of awake) this.pop(t, '!', false)
    if (awake.length) this.note('thug', `${awake.length > 1 ? 'The muggers know' : `${awake[0].name} knows`} ${this.hero.name} is here.`)
  }

  private thugActs(t: Figure, halves: number): void {
    const { hero, victim } = this
    if (!this.alarm) {
      const seen = this.sees(t, hero) ? look(t, hero).distance : UNNOTICED
      if (seen < apart(t, hero) - 1) {
        if (t.fleeing) this.flee(t, halves < 2)
        else if (this.arrival === 'early' && this.robbed === 0) this.stalk(t, halves < 2)
        else if (t === this.thugs[0]) this.rob(t)
        return
      }
      if (this.arrival === 'early' && this.robbed === 0) this.deter(t)
      else this.raiseAlarm()
    }

    // Anyone near the victim may lash out in panic, unless the hero is right there.
    if (!t.fleeing && victim.up && t.weapon!.attack.chargesLeft() !== 0 && apart(t, victim) <= 2 && apart(t, hero) > 1 && random() < PANIC) {
      const { attack } = t.weapon!
      if (apart(t, victim) - 1 <= attack.range) {
        attack.aim(apart(t, victim) - 1, null)
        this.strike(t, victim, attack, { power: attack.damageClass, pull: false })
        return
      }
    }
    // The boss grabs the money and runs, if it's within reach.
    if (t === this.thugs[0] && !this.thugs.some((o) => o.hasPurse) && victim.up && apart(t, victim) === 1 && apart(t, hero) > 1) {
      this.snatch(t, 'snatches')
      t.fleeing = true
      this.flee(t, true)
      return
    }
    // Their nerve goes as friends fall and nothing they do hurts.
    const shaken = this.thugs.filter((o) => o.out || o.surrendered).length + t.shruggedOff
    if (!t.fleeing && shaken > 0 && attackRoll() > 13 - 2 * shaken) t.fleeing = true
    if (t.fleeing) {
      if (apart(t, hero) <= 3 && this.sees(t, hero) && random() < 0.5) {
        t.surrendered = true
        this.pop(t, 'Gives up', false)
        this.note('thug', `${t.name} drops the ${t.weapon!.name} and gives up.`)
      } else this.flee(t, halves < 2)
      return
    }

    const { attack } = t.weapon!
    const inReach = () => this.sees(t, hero) && attack.range >= apart(t, hero) - 1
    if (attack.chargesLeft() === 0) {
      t.fleeing = true
      this.flee(t, halves < 2)
      return
    }
    if (!inReach()) {
      const path = this.pathBeside(t, hero)
      if (!path) return
      // Half a move, if that's enough to attack; otherwise everything they have.
      const enough = halves > 1 && (attack.range > 0 || path.length <= 3)
      this.follow(t, path, enough || halves < 2)
      if (!enough || !inReach()) {
        this.note('thug', `${t.name} ${attack.range > 0 ? 'looks for a clear shot' : `goes for ${hero.name}`}.`)
        return
      }
    }
    attack.aim(apart(t, hero) - 1, null)
    this.strike(t, hero, attack, { power: attack.damageClass, pull: false })
  }

  /** Follows the victim, and closes in once they're home. */
  private stalk(t: Figure, half: boolean): void {
    const { victim } = this
    const home = same(victim, this.street.scene)
    const path = apart(t, victim) > 1 ? this.pathBeside(t, victim) : null
    const steps = path?.slice(0, home ? undefined : Math.max(0, path.length + 1 - TRAIL)) ?? []
    const moved = this.follow(t, steps, half)
    if (home && t === this.thugs[0] && apart(t, victim) === 1) this.rob(t)
    else if (moved) this.note('thug', `${t.name} ${home ? 'closes in' : 'follows'}.`)
  }

  /** The hero has been seen in time: nobody will be robbed. */
  private deter(t: Figure): void {
    this.alarm = this.deterred = true
    for (const o of this.thugs) o.fleeing = true
    this.pop(t, '!', false)
    this.note('thug', `${t.name} sees ${this.hero.name}, and ${this.thugs.length > 1 ? 'they think' : 'thinks'} better of it.`)
  }

  private rob(t: Figure): void {
    if (++this.robbed < ROBBERY) {
      this.note('thug', `${t.name} ${this.robbed === 1 ? `waves a ${t.weapon!.name}` : 'grabs'}${this.robbed === 1 ? ' and demands money' : ` ${this.victim.name} by the collar`}.`)
      return
    }
    this.snatch(t, 'takes')
    for (const o of this.thugs) o.fleeing = true
    this.alarm = this.panicked = true
  }

  private snatch(t: Figure, how: string): void {
    t.hasPurse = true
    this.pop(t, 'Money!', false)
    this.note('thug', `${t.name} ${how} ${this.victim.name}’s money and runs.`)
  }

  private victimActs(halves: number): void {
    const { victim } = this
    if (this.alarm && !this.deterred) this.flee(victim, halves < 2)
    else if (this.arrival === 'early' && this.robbed === 0) this.walkHome()
    // Otherwise, nobody moves with a gun in their face until there's a distraction.
  }

  private walkHome(): void {
    const { victim, street } = this
    const home = Street.index(street.scene)
    if (!same(victim, street.scene)) {
      const reached = street.walk(victim, Infinity, this.blocked(victim))
      if (reached.has(home) && this.follow(victim, this.pathTo(reached, home), true)) {
        this.note('victim', `${victim.name} ${same(victim, street.scene) ? 'stops at a door, looking for the key' : 'walks on'}.`)
      }
    } else if (this.deterred) {
      victim.gone = true
      this.note('victim', `${victim.name} gets home, and never knows.`)
    }
  }

  /** Makes for a way off the map that's near, and away from trouble. */
  private flee(f: Figure, half: boolean): void {
    const danger = f.side === 'thug' ? (this.alarm ? [this.hero] : []) : this.thugs.filter((t) => t.up && !t.fleeing)
    const reached = this.street.walk(f, Infinity, this.blocked(f))
    let best = -1
    let least = Infinity
    for (const [i, { steps }] of reached) {
      const h = Street.at(i)
      if (!this.street.isExit(h) || (steps > 0 && this.at(h))) continue
      const cost = steps - Math.min(...danger.map((d) => apart(d, h)), 20) / 2
      if (cost < least) [best, least] = [i, cost]
    }
    if (best < 0) return
    const moved = this.follow(f, this.pathTo(reached, best), half, f.side === 'victim' || this.panicked)
    if (this.street.isExit(f)) {
      f.gone = true
      this.note(f.side, f.side === 'victim' ? `${f.name} gets away safely.` : `${f.name} gets away${f.hasPurse ? ' with the money' : ''}.`)
    } else if (moved) this.note(f.side, `${f.name} ${f.side === 'victim' || this.panicked ? 'runs' : 'makes off'}.`)
  }

  /** The way to the nearest free hex beside someone. */
  private pathBeside(f: Figure, goal: Hex): Hex[] | null {
    const reached = this.street.walk(f, Infinity, this.blocked(f))
    const spots = neighbors(goal).filter((h) => Street.inside(h) && !this.at(h)).map(Street.index).filter((i) => reached.has(i))
    if (!spots.length) return null
    return this.pathTo(reached, spots.reduce((a, b) => (reached.get(b)!.steps < reached.get(a)!.steps ? b : a)))
  }

  // ---- how it went ----

  private judge(): Result {
    const { hero, victim, thugs } = this
    const lines: Result['lines'] = []
    const add = (points: number, text: string) => lines.push({ points, text: sentence(text) })

    if (victim.status() === 'dead') add(-8, `${victim.name} is dead.`)
    else if (victim.dying) add(-3, `${victim.name} is rushed to the hospital.`)
    else if (victim.hurt > 0 || victim.out) add(1, `${victim.name} is hurt, but will be fine.`)
    else add(3, `${victim.name} is unharmed.`)

    for (const t of thugs) {
      if (t.status() === 'dead') add(-5, `${t.name} is dead.`)
      else if (t.dying) add(-1, `${t.name} is caught, but badly hurt.`)
      else if (t.out || t.surrendered) add(2, `${t.name} is caught.`)
      else if (this.deterred) add(1, `${t.name} was scared off.`)
      else add(0, `${t.name} got away.`)
    }
    const thief = thugs.find((t) => t.hasPurse)
    const lost = hero.out || thief?.gone
    add(lost ? -1 : 1, lost ? 'The money is gone.' : thief ? 'The money is returned.' : 'Nothing was stolen.')
    if (hero.out) add(-3, `${hero.name} was ${hero.dying ? 'badly wounded' : 'knocked out'}.`)

    const points = lines.reduce((sum, l) => sum + l.points, 0)
    const best = 4 + 2 * thugs.length
    const title = hero.out ? `${hero.name} is down!`
      : points === best ? 'A perfect rescue!'
        : points >= best * 0.6 ? 'Well done!'
          : points > 0 ? 'It could have been worse.' : 'The papers will not be kind.'
    return { title, points, best, lines }
  }
}

/** "Swinging", from 'Swinging: "Bat Line"'. */
export const wayName = (by: MovementPower): string => by.name!.replace(/:.*/, '')

/** Capitalizes "the mugger" wherever a sentence starts with it. */
export const sentence = (text: string): string => text.replace(/(^|[.!?]”? )the /g, '$1The ')

const halfOf = (by: MovementPower): number => Math.floor((by.distance + 1) / 2)

/** A move of some inches, which at non-combat speed takes only as much END as the same share of a full move. */
const moving = (by: MovementPower, inches: number): Action =>
  by.getMove(inches > by.distance ? Math.ceil(inches / NON_COMBAT) : inches, 1)

/** An attack's name in a sentence. */
export const nameOf = (a: Attack): string => a.name.replaceAll('"', '').replace(/^s(?=trike$)/, 'S')

const costOf = (a: Attack, { power }: Force): number => Math.ceil((a.enduranceCost * power) / a.damageClass)

/** An attack with only some of its power. */
function scaled(a: Attack, force: Force): Attack {
  return Object.assign(Object.create(Object.getPrototypeOf(a)) as Attack, a, { damageClass: force.power, enduranceCost: costOf(a, force) })
}


