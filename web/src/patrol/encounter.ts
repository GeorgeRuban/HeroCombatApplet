/** Trouble on the street, and a hero in the middle of it: whose phase it is,
 * moving, and fighting. Everyone acts in the segments their Speed gives them,
 * as in the duel, but on a map (street.ts). What the trouble is, and what
 * those behind it do, is up to each kind: see crimes.ts and showdown.ts. */
import { Action, Attack, Damage, TARGET_ECV } from '../engine/combat/actions'
import { addUndominated, projectileOf } from '../engine/combat/combatHero'
import { Narration } from '../engine/combat/narration'
import { hitChance } from '../engine/combat/optimal'
import type { MovementPower } from '../engine/combat/powers'
import type { Hero } from '../engine/hero'
import { attackRoll } from '../engine/rng'
import { Figure, goesHigh } from './figure'
import { type Hex, apart, between, beyond, neighbors, same } from './hex'
import { type Force, type Outlook, careful, outlook } from './odds'
import { Street } from './street'

/** What to draw and play for something that happened. */
export type Step =
  /** `carrying` are those who go along, over their shoulder. */
  | { kind: 'move'; id: number; path: Hex[]; by: string; carrying?: number[] }
  | { kind: 'push'; id: number; path: Hex[] }
  | { kind: 'shot'; from: Hex; to: Hex; projectile: 'ray' | 'missile' }
  | { kind: 'swing'; id: number; at: Hex }
  | { kind: 'blast'; at: Hex; radius: number }
  | { kind: 'pop'; id: number; text: string; hit: boolean }
  /** Someone nobody knew the whereabouts of. */
  | { kind: 'found'; id: number; at: Hex }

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
  /** Burning hexes on the way. */
  burns: number
}

/** Something to do other than move, attack or wait. */
export interface Task {
  name: string
  note: string
  /** Halves of a phase it takes: 2 is whatever is left. */
  halves: 1 | 2
  /** How likely it is to work, if that's in doubt. */
  chance?: number
  act: () => void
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
export const NON_COMBAT = 2
/** When they scatter: how near two ways out are to count as the same, and how much further they'll go for another. */
const CLOSE = 5
const DETOUR = 12
/** How far a swing goes under a ceiling, which is no more than 4 m up. */
const INDOOR_SWING = 2
/** The roll at which skill levels go to defense instead. */
const SURE = 14
/** How far a shot that misses is still dangerous, and the roll for it to hit someone. */
const STRAY = 10
const STRAY_ROLL = 8

export abstract class Encounter {
  readonly street: Street
  readonly hero: Figure
  /** Those to be kept safe. */
  readonly victims: Figure[]
  /** The first of them, if anyone is there. */
  readonly victim: Figure | null
  /** Those to be stopped. */
  readonly thugs: Figure[]
  readonly figures: Figure[]
  readonly log: Happening[] = []
  turn = 1
  /** 1-12; it starts, as every fight does, on 12. */
  segment = 12
  /** They make off in different directions. */
  protected scatter = false
  /** They know someone's after them, so they run flat out. */
  protected panicked = false
  /** They know the hero is there. */
  alarm = false
  over = false
  /** Burning hexes, by index, and how fiercely: 1 to 3. */
  readonly fires = new Map<number, number>()
  result: Result | null = null
  /** Halves of the hero's phase left; 0 when it's someone else's. */
  halves = 0
  /** Whoever is still to act this segment. */
  private queue: Figure[] = []
  private steps: Step[] = []
  private narration = new Narration()

  constructor(hero: Hero, street: Street, victims: Figure[], thugs: Figure[]) {
    this.street = street
    this.hero = hero instanceof Figure ? hero : new Figure(0, 'hero', hero)
    this.victims = victims
    this.victim = victims[0] ?? null
    this.thugs = thugs
    this.figures = [this.hero, ...victims, ...thugs]
    Object.assign(this.hero, street.arrival)
    for (const f of this.figures) f.onKnockBack = (damage) => this.push(f, damage)
  }

  /** Starts the clock, once everyone is in place. */
  protected begin(text: string): void {
    this.note(null, text)
    this.fillQueue()
  }

  /** What the hero comes upon. */
  abstract get premise(): string
  /** What to call them all. */
  protected abstract readonly gang: string
  protected abstract foeActs(f: Figure, halves: number): void
  protected abstract victimActs(victim: Figure, halves: number): void
  protected abstract judge(): Result

  /** Whether there's nothing more the hero can do. */
  protected get settled(): boolean {
    return !this.thugs.some((t) => t.up)
  }

  /** What happens by itself at the end of each segment. */
  protected passTime(): void {}

  /** How long there is, in words. */
  get urgency(): string | null {
    return null
  }

  /** Other things the hero could do now. */
  tasks(): Task[] {
    return []
  }

  /** Other things the hero could do to a hex beside them, by index. */
  spots(): Map<number, Task> {
    return new Map()
  }

  perform(t: Task): void {
    if (!this.yours) throw new Error('It isn’t the hero’s phase')
    t.act()
    this.halves = Math.max(0, this.halves - t.halves)
    if (this.halves === 0) this.finishPhase()
    else this.settle()
  }

  /** Whether a hex is on fire. */
  burning(h: Hex): boolean {
    return this.fires.has(Street.index(h)) && Street.inside(h)
  }

  /** Whether the hero can do something now. */
  get yours(): boolean {
    return !this.over && this.halves > 0
  }

  /** Whoever is in a hex, standing or not. */
  at(h: Hex): Figure | undefined {
    return this.figures.find((f) => !f.gone && f.onGround && same(f, h))
  }

  /** Whether the player doesn't know yet where someone is. */
  hidden(_f: Figure): boolean {
    return false
  }

  /** Whoever is known to be in a hex. */
  knownAt(h: Hex): Figure | undefined {
    const who = this.at(h)
    return who && !this.hidden(who) ? who : undefined
  }

  sees(a: Hex, b: Hex): boolean {
    return this.street.clear(a, b)
  }

  // ---- telling what happened ----

  protected note(side: Happening['side'], text: string): void {
    this.log.push({ id: this.log.length, turn: this.turn, segment: this.segment, side, text: sentence(text), steps: this.steps })
    this.steps = []
  }

  protected step(s: Step): void {
    this.steps.push(s)
  }

  /** Keeps quiet about what has just happened. */
  protected hush(): void {
    this.steps = []
  }

  protected pop(f: Figure, text: string, hit = true): void {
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
      if (!next.up || next.stuck) continue
      this.narrate(next.name)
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
        this.look()
        this.settle()
        if (!this.over) this.halves = halves
      } else {
        const before = this.log.length
        if (next.side === 'victim') this.victimActs(next, halves)
        else this.foeActs(next, halves)
        this.settle()
        if (this.log.length === before) continue
      }
      return
    }
  }

  private narrate(who: string): void {
    this.narration = new Narration()
    this.narration.beginAction(this.turn, this.segment, who, [])
    for (const f of this.figures) f.commentStream = this.narration
  }

  private endSegment(): void {
    this.narrate('')
    this.passTime()
    this.settle()
    if (this.over) return
    // A Recovery comes at the end of the segment, if nothing has spoiled it.
    for (const f of this.figures) {
      if (!f.recovering?.due || !f.up) continue
      f.recovering.due = false
      if (f.STUN.value < f.recovering.STUN || f.BODY.value < f.recovering.BODY) this.note(f.side, `${f.name}’s recovery is interrupted.`)
      else this.recover(f, true)
    }
    if (this.segment < 12) this.segment++
    else {
      for (const f of this.figures) if (f.up) this.recover(f)
      this.segment = 1
      this.turn++
    }
    this.fillQueue()
  }

  private recover(f: Figure, told = f === this.hero): void {
    const [STUN, END] = [f.STUN.value, f.END.value]
    f.recover()
    const gained = [f.STUN.value > STUN && `${f.STUN.value - STUN} STUN`, f.END.value > END && `${f.END.value - END} END`].filter(Boolean)
    if (told && gained.length) this.note(f.side, `${f.name} recovers ${gained.join(' and ')}.`)
  }

  /** The hero looks and listens, at the start of their phase. */
  protected look(): void {}

  /** Sees who is out of it, and whether it's all over. */
  protected settle(): void {
    for (const f of this.figures) {
      if (f.out || !f.down) continue
      f.out = f.prone = true
      f.stunned = false
    }
    if (this.over || (!this.hero.out && !this.settled)) return
    this.over = true
    this.halves = 0
    this.result = this.judge()
    this.note(null, this.result.title)
  }

  // ---- moving ----

  /** Everywhere the hero could go now, by index. */
  moves(): Map<number, MoveOption> {
    return this.yours ? this.movesOf(this.hero, this.halves) : new Map()
  }

  /** Everywhere someone could go, with this many halves of a phase. */
  protected movesOf(f: Figure, halves: number): Map<number, MoveOption> {
    const out = new Map<number, MoveOption>()
    const { street } = this
    const offer = (i: number, by: MovementPower, inches: number, path: () => Hex[]) => {
      const who = f === this.hero ? this.knownAt(Street.at(i)) : this.at(Street.at(i))
      if (who && who !== f) return
      const pace: Pace = inches <= halfOf(by) ? 'half' : inches <= by.distance ? 'full' : 'non-combat'
      const END = moving(by, inches).enduranceCost
      const known = out.get(i)
      const way = known && fires.size > 0 ? path() : undefined
      const burns = way ? this.burns(way) : 0
      // Staying out of the fire matters more than getting there sooner.
      if (known && burns > known.burns) return
      const better = known && burns === known.burns && PACES.indexOf(known.pace) - PACES.indexOf(pace)
      if (known && better !== false && (better! < 0 || (better === 0 && known.END <= END))) return
      const route = way ?? path()
      out.set(i, { by, path: route, END, pace, burns: way ? burns : this.burns(route) })
    }
    const fires = this.fires
    const walk = (by: MovementPower, limit: number) => {
      const blocked = this.blocked(f)
      for (const closed of fires.size ? [new Set([...blocked, ...fires.keys()]), blocked] : [blocked]) {
        const reached = street.walk(f, limit, closed)
        for (const [i, { steps }] of reached) if (steps > 0) offer(i, by, steps, () => this.pathTo(reached, i))
      }
    }
    for (const by of f.ways) {
      const limit = halves > 1 ? by.distance * NON_COMBAT : halfOf(by)
      if (goesHigh(by)) {
        street.tiles.forEach((_, i) => {
          const h = Street.at(i)
          const inches = apart(f, h)
          // Under a roof, or getting out from under one, there's only the way everyone else goes.
          const over = /teleport/i.test(by.name!) || (!street.indoors(f) && !street.indoors(h))
          if (over && inches > 0 && inches <= limit && street.open(h)) offer(i, by, inches, () => [h])
        })
        if (street.indoors(f) || street.tiles.includes('floor')) walk(by, /swing/i.test(by.name!) ? Math.min(limit, INDOOR_SWING) : limit)
      } else walk(by, limit)
    }
    return out
  }

  private burns(path: Hex[]): number {
    return path.filter((h) => this.burning(h)).length
  }

  /** Hexes someone can't walk through. */
  protected blocked(f: Figure): Set<number> {
    return new Set(this.figures.filter((o) => o !== f && o.standing && !(f === this.hero && this.hidden(o))).map(Street.index))
  }

  protected pathTo(reached: ReturnType<Street['walk']>, i: number): Hex[] {
    const path: Hex[] = []
    for (; reached.get(i)!.steps > 0; i = reached.get(i)!.before) path.unshift(Street.at(i))
    return path
  }

  protected travel(f: Figure, by: MovementPower, path: Hex[], inches: number): void {
    const carried = this.figures.filter((o) => o.heldBy === f)
    this.steps.push({ kind: 'move', id: f.id, path, by: wayName(by), carrying: carried.map((o) => o.id) })
    const { x, y } = path[path.length - 1]
    for (const o of [f, ...carried]) Object.assign(o, { x, y })
    f.movedBy(by.name!)
    f.hurrying = inches > by.distance
    f.payForUse(moving(by, inches))
  }

  /** The hero moves, which may leave time to act. */
  move(to: Hex): void {
    const option = this.moves().get(Street.index(to))
    if (!option) throw new Error('Can’t move there')
    const { hero } = this
    // Someone may turn out to be there already.
    const free = option.path.findLastIndex((h) => !this.at(h) || this.at(h) === hero) + 1
    if (free > 0) option.path.length = free
    this.go(hero, option.path[option.path.length - 1], option)
    this.moved(option)
    if (hero.stunned || hero.down) this.halves = 0
    this.halves = Math.max(0, this.halves - (option.pace === 'half' ? 1 : 2))
    if (this.halves === 0) this.finishPhase()
    else this.settle()
  }

  /** What comes of the hero's moving. */
  protected moved(_option: MoveOption): void {}

  /** Makes one of someone's possible moves. */
  protected go(f: Figure, to: Hex, { by, path }: MoveOption): void {
    const inches = path.length > 1 ? path.length : apart(f, to)
    this.travel(f, by, path, inches)
    this.note(f.side, `${f.name} moves ${inches}" (${wayName(by).toLowerCase()}${f.hurrying ? ', at non-combat speed' : ''}).`)
  }

  /** Walks someone along a path, as far as they can get in a phase or half of one. Returns whether they moved. */
  protected follow(f: Figure, path: Hex[], half: boolean, hurry = false): boolean {
    const by = f.ways.filter((w) => !goesHigh(w)).reduce((a, b) => (b.distance > a.distance ? b : a))
    let steps = path.slice(0, half ? halfOf(by) : by.distance * (hurry ? NON_COMBAT : 1))
    while (steps.length && this.at(steps[steps.length - 1])) steps = steps.slice(0, -1)
    if (!steps.length) return false
    this.travel(f, by, steps, steps.length)
    return true
  }

  // ---- fighting ----

  /** The roll someone needs to hit, and the skill levels that takes. */
  protected aim(f: Figure, target: Figure, attack: Attack): { needs: number; OCV: number; DCV: number } {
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

  /** What the hero could hit someone with from here, most effective first. */
  attacksOn(target: Figure): AttackOption[] {
    const { hero } = this
    if (!this.yours || !target.up || !this.sees(hero, target)) return []
    return this.attacksFrom(hero, apart(hero, target) - 1).map((attack) => {
      const { needs } = this.aim(hero, target, attack)
      const describe = (force: Force) => ({ ...force, ...outlook(attack, force, target, needs), END: costOf(attack, force) })
      return {
        attack, needs, chance: hitChance(needs),
        full: describe({ power: attack.damageClass, pull: false }), careful: describe(careful(attack, target, needs)),
      }
    }).sort((a, b) => b.chance * worth(b.careful) - a.chance * worth(a.careful) || b.attack.damageClass - a.attack.damageClass)
  }

  /** Someone's attacks that reach this far, less any that others beat, aimed. */
  protected attacksFrom(f: Figure, distance: number): Attack[] {
    const attacks: Action[] = []
    for (const a of f.ownActions()) {
      if (!(a instanceof Attack) || a.chargesLeft() === 0 || a.range < distance || a.damageClass <= 0) continue
      a.aim(distance, null)
      addUndominated(attacks, a)
    }
    return attacks as Attack[]
  }

  /** What's behind someone as the hero faces them, if a good blow could knock them into it. */
  behind(target: Figure): { what: string; away: number } | null {
    const line = beyond(this.hero, target, 6)
    for (let i = 0; i < line.length; i++) {
      const who = this.at(line[i])
      if (who?.standing) return { what: who.name, away: i + 1 }
      if (!Street.inside(line[i])) return null
      const tile = this.street.tile(line[i])
      if (tile !== 'building' && tile !== 'car') continue
      return { what: INTO[tile], away: i + 1 }
    }
    return null
  }

  attack(target: Figure, { attack }: AttackOption, force: Force): void {
    if (!this.yours) throw new Error('It isn’t the hero’s phase')
    this.strike(this.hero, target, attack, force)
    this.finishPhase()
  }

  protected strike(f: Figure, target: Figure, attack: Attack, force: Force): void {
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

  protected take(target: Figure, damage: Damage, cause: 'attack' | 'knockback'): string {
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
    this.stopToRecover(this.hero)
    this.finishPhase()
  }

  protected stopToRecover(f: Figure): void {
    f.recovering = { STUN: f.STUN.value, BODY: f.BODY.value, due: true }
    f.letFieldDrop()
    this.note(f.side, `${f.name} stops to recover, at half DCV.`)
  }

  /** Ends the hero's phase, doing nothing more. */
  wait(): void {
    if (this.yours) this.finishPhase()
  }

  protected finishPhase(): void {
    this.halves = 0
    this.settle()
  }

  // ---- everyone else ----

  protected raiseAlarm(): void {
    this.panicked = true
    if (this.alarm) return
    this.alarm = true
    // Whoever was just knocked out hasn't been counted out yet.
    const awake = this.thugs.filter((t) => t.up && !t.down)
    for (const t of awake) this.pop(t, '!', false)
    if (awake.length) this.note('thug', `${awake.length > 1 ? `The ${this.gang} know` : `${awake[0].name} knows`} ${this.hero.name} is here.`)
  }

  /** Makes for a way off the map that's near, and away from trouble. */
  protected flee(f: Figure, half: boolean): void {
    const danger = f.side === 'thug' ? (this.alarm ? [this.hero] : []) : this.thugs.filter((t) => t.up && !t.fleeing)
    const reached = this.street.walk(f, Infinity, this.blocked(f))
    let best = -1
    let least = Infinity
    for (const [i, { steps }] of reached) {
      const h = Street.at(i)
      if (!this.street.isExit(h) || (steps > 0 && this.at(h))) continue
      const taken = this.scatter && this.thugs.some((o) => o !== f && o.up && o.heading && apart(o.heading, h) < CLOSE)
      const cost = steps - Math.min(...danger.map((d) => apart(d, h)), 20) / 2 + (taken ? DETOUR : 0)
      if (cost < least) [best, least] = [i, cost]
    }
    if (best < 0) return
    f.heading = Street.at(best)
    const moved = this.follow(f, this.pathTo(reached, best), half, f.side === 'victim' || this.panicked)
    if (this.street.isExit(f)) {
      f.gone = true
      this.note(f.side, f.side === 'victim' ? `${f.name} gets away safely.` : `${f.name} gets away${f.carries ? ` with ${f.carries}` : ''}.`)
    } else if (moved) this.note(f.side, `${f.name} ${f.side === 'victim' || this.panicked ? 'runs' : 'makes off'}.`)
  }

  /** The way to the nearest free hex beside someone. */
  protected pathBeside(f: Figure, goal: Hex): Hex[] | null {
    const reached = this.street.walk(f, Infinity, this.blocked(f))
    const spots = neighbors(goal).filter((h) => Street.inside(h) && !this.at(h)).map(Street.index).filter((i) => reached.has(i))
    if (!spots.length) return null
    return this.pathTo(reached, spots.reduce((a, b) => (reached.get(b)!.steps < reached.get(a)!.steps ? b : a)))
  }
}

/** "Swinging", from 'Swinging: "Bat Line"'. */
export const wayName = (by: MovementPower): string => by.name!.replace(/:.*/, '')

/** Capitalizes "the mugger" or "a bag" wherever a sentence starts with it. */
export const sentence = (text: string): string => (text[0].toUpperCase() + text.slice(1)).replace(/(^|[.!?]”? )(the|a) /g, (_, before: string, word: string) => `${before}${word[0].toUpperCase()}${word.slice(1)} `)

export const halfOf = (by: MovementPower): number => Math.floor((by.distance + 1) / 2)

/** A move of some inches, which at non-combat speed takes only as much END as the same share of a full move. */
export const moving = (by: MovementPower, inches: number): Action =>
  by.getMove(inches > by.distance ? Math.ceil(inches / NON_COMBAT) : inches, 1)

/** Taking someone out is best; wearing them down is something. */
const worth = ({ out, harm }: Outlook): number => out + harm / 4

/** An attack's name in a sentence. */
export const nameOf = (a: Attack): string => a.name.replaceAll('"', '').replace(/^s(?=trike$)/, 'S')

const costOf = (a: Attack, { power }: Force): number => Math.ceil((a.enduranceCost * power) / a.damageClass)

/** An attack with only some of its power. */
function scaled(a: Attack, force: Force): Attack {
  return Object.assign(Object.create(Object.getPrototypeOf(a)) as Attack, a, { damageClass: force.power, enduranceCost: costOf(a, force) })
}
