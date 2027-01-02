/** People in danger and nobody to blame: a burning car, a house on fire, and
 * someone about to fall. Time does the harm here, segment by segment, and the
 * hero has to free people, pick them up and get them out. */
import { Attack, Damage } from '../engine/combat/actions'
import { ENERGY_DEFENSE, NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, RESISTANT_ENERGY_DEFENSE } from '../engine/combat/defense'
import { KEY, hitChance, rolled } from '../engine/combat/optimal'
import { noticedAt, perceptionOf, sensesOf } from '../engine/combat/perception'
import { AttackPower, type MovementPower } from '../engine/combat/powers'
import type { Hero } from '../engine/hero'
import { attackRoll, dieRoll, random } from '../engine/rng'
import { type Arrival, people, sumUp } from './crimes'
import { Encounter, type MoveOption, NON_COMBAT, type Result, type Task, halfOf, moving, nameOf, sentence, wayName } from './encounter'
import { Figure, PERSON, type Solid, goesHigh } from './figure'
import { type Hex, apart, neighbors, same } from './hex'
import { type Room, Street, WIDTH, makeHouse, makeStreet, roomAt } from './street'

export type RescueKind = 'wreck' | 'fire' | 'fall'

/** STR to lift one person, and two (5th Edition Revised, p. 34: 100 kg, and 200). */
const ONE = 10
const TWO = 15
/** What it takes off a STR Roll to work someone free by hand. */
const WEDGED = 2

const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]
const twoDice = (): number => dieRoll() + dieRoll()
const bestWay = (f: Figure, indoors = false): number =>
  Math.max(1, ...f.ways.filter((w) => !indoors || !/swing/i.test(w.name!)).map((w) => w.distance))

/** Segments the hero takes to go this far as fast as possible, some of it indoors, and then to act so many times. */
function segmentsFor(hero: Figure, inches: number, phases: number, indoors = 0): number {
  const moves = (inches / bestWay(hero) + indoors / bestWay(hero, true)) / NON_COMBAT
  return Math.ceil((Math.ceil(moves) + phases) * (12 / hero.SPD.value))
}

/** Chance that one blow breaks something. */
function chanceToBreak(a: Attack, { DEF, BODY }: Solid): number {
  let p = 0
  for (const [key, chance] of rolled(a.damageClass, a.isKilling, a.isStunOnly)) if ((key % KEY) - DEF >= BODY) p += chance
  return p
}

export abstract class Rescue extends Encounter {
  readonly arrival: Arrival
  protected readonly gang = ''
  /** The BODY everyone had when the hero got there, by id. */
  private readonly found = new Map<number, number>()
  /** Tries at working someone free by hand: each makes the next easier. */
  private tries = 0

  constructor(hero: Hero, street: Street, victims: Figure[], arrival: Arrival) {
    super(hero, street, victims, [])
    this.arrival = arrival
  }

  protected override begin(text: string): void {
    for (const v of this.victims) this.found.set(v.id, v.BODY.value)
    super.begin(text)
  }

  /** Whether someone there is out of danger. */
  abstract safe(h: Hex): boolean

  /** Out of danger, or past help. */
  saved(v: Figure): boolean {
    return v.gone || v.status() === 'dead' || (v.height === 0 && !v.trap && this.safe(v))
  }

  protected override get settled(): boolean {
    return this.victims.every((v) => this.saved(v))
  }

  /** How someone is, for a list. */
  stateOf(v: Figure): string {
    return this.hidden(v) ? this.whereabouts(v)
      : v.status() === 'dead' ? 'dead'
      : v.height > 0 ? `${v.height}" up`
        : v.heldBy ? `carried by ${v.heldBy.name}${v.heldBy.slowed ? `, who is ${v.heldBy.slowed}" slower` : ''}`
          : this.saved(v) ? 'out of danger'
            : [v.trap && `stuck (${v.trap.what})`, v.status(), `${apart(v, this.hero)}" away`].filter(Boolean).join(', ')
  }

  /** What's known of where someone is who hasn't been found. */
  protected whereabouts(_v: Figure): string {
    return ''
  }

  /** Whoever to see to next. */
  get neediest(): Figure | undefined {
    return this.victims.filter((v) => !this.saved(v) && !this.hidden(v)).sort((a, b) => apart(a, this.hero) - apart(b, this.hero))[0]
  }

  get held(): Figure[] {
    return this.victims.filter((v) => v.heldBy)
  }

  // ---- freeing and carrying ----

  protected get telekinesis(): AttackPower | undefined {
    return this.hero.parsedPowers.filter((p): p is AttackPower => p instanceof AttackPower && /^telekinesis/i.test(p.name!) && p.charges !== 0)
      .sort((a, b) => b.damageClass - a.damageClass)[0]
  }

  /** The STR the hero can bring to bear on someone from here, and whether that's from a distance; null for none. */
  protected gripOn(v: Figure): { STR: number; afar: boolean } | null {
    const { hero, telekinesis: tk } = this
    if (apart(hero, v) + v.height <= 1) return { STR: hero.STR.value, afar: false }
    return tk && apart(hero, v) + v.height <= tk.range && this.sees(hero, v) ? { STR: Math.round(tk.damageClass * 5), afar: true } : null
  }

  override tasks(): Task[] {
    if (!this.yours) return []
    return this.victims.filter((v) => !v.heldBy && v.height === 0 && !this.saved(v)).flatMap((v): Task[] => {
      const grip = this.gripOn(v)
      if (!grip) return []
      if (v.trap) return this.waysToFree(v, grip)
      const room = this.held.length < (this.hero.STR.value >= TWO ? 2 : 1)
      return room && (!grip.afar || grip.STR >= ONE) ? [{
        name: `Pick up ${v.name}`, note: grip.afar ? 'with Telekinesis' : '', halves: 1,
        act: () => {
          if (grip.afar) this.hero.payForUse(this.telekinesis!.getAction())
          this.pickUp(v)
        },
      }] : []
    })
  }

  private pickUp(v: Figure): void {
    const { hero } = this
    this.step({ kind: 'move', id: v.id, path: [{ x: hero.x, y: hero.y }], by: '' })
    v.heldBy = hero
    hero.load += PERSON
    Object.assign(v, { x: hero.x, y: hero.y })
    this.note('hero', `${hero.name} picks up ${v.name}${hero.slowed ? `, and is ${hero.slowed}" slower for the weight` : ''}.`)
  }

  private waysToFree(v: Figure, { STR, afar }: { STR: number; afar: boolean }): Task[] {
    const { hero } = this
    const trap = v.trap!
    const name = `Free ${v.name}`
    const free = (how: string) => {
      v.trap = null
      this.pop(v, 'Free!', false)
      this.note('hero', `${hero.name} ${how} ${trap.what}. ${v.name} is free.`)
    }
    if (STR >= trap.STR) {
      return [{
        name, note: `wrench ${trap.what} out of the way`, halves: 1,
        act: () => {
          hero.payForUse((afar ? this.telekinesis! : hero.strength).getAction())
          free('wrenches aside')
        },
      }]
    }
    if (afar) return []
    const needs = 9 + Math.round(hero.STR.value / 5) - WEDGED + this.tries
    const byHand: Task = {
      name, note: `work at ${trap.what}`, halves: 2, chance: hitChance(needs),
      act: () => {
        const roll = attackRoll()
        hero.payForUse(hero.strength.getAction())
        if (roll <= needs) return free('works loose')
        this.tries++
        this.note('hero', `${hero.name} works at ${trap.what} (${needs}-, rolls ${roll}). It gives a little.`)
      },
    }
    const blow = this.bestBlow(trap)
    return blow ? [{
      name, note: `break ${trap.what} with ${nameOf(blow.attack)}`, halves: 2, chance: blow.chance,
      act: () => {
        if (this.smash(blow.attack, trap, v)) free('breaks')
        else this.note('hero', `${hero.name} hits ${trap.what}, but it holds.`)
      },
    }, byHand] : [byHand]
  }

  /** The attack most likely to break something beside the hero, or null if none could. */
  protected bestBlow(thing: Solid): { attack: Attack; chance: number } | null {
    return this.attacksFrom(this.hero, 0).map((attack) => ({ attack, chance: chanceToBreak(attack, thing) }))
      .filter((b) => b.chance >= 0.01)
      .sort((a, b) => b.chance - a.chance || a.attack.enduranceCost - b.attack.enduranceCost)[0] ?? null
  }

  /** Hits something that can't get out of the way. Returns whether it broke. */
  protected smash(attack: Attack, thing: Solid, at: Hex): boolean {
    this.step({ kind: 'swing', id: this.hero.id, at: { x: at.x, y: at.y } })
    thing.BODY -= Math.max(0, attack.damage().BODY - thing.DEF)
    this.hero.payForUse(attack)
    return thing.BODY <= 0
  }

  protected override moved(_option: MoveOption): void {
    if (this.held.length && this.safe(this.hero)) this.setDown()
  }

  /** Puts down whoever the hero is carrying, nearby. */
  protected setDown(): void {
    const { hero, held } = this
    const spots = [...this.street.walk(hero, 4).keys()].map(Street.at).filter((h) => !same(h, hero) && !this.at(h) && this.safe(h))
    held.forEach((v, i) => {
      const spot = spots[i] ?? hero
      v.heldBy = null
      hero.load -= PERSON
      this.step({ kind: 'move', id: v.id, path: [spot], by: '' })
      Object.assign(v, { x: spot.x, y: spot.y })
    })
    this.note('hero', `${hero.name} sets down ${held.map((v) => v.name).join(' and ')}, out of danger.`)
  }

  // ---- harm ----

  /** Does damage with nobody behind it, and returns what it came to. */
  protected harm(f: Figure, damage: Damage): string {
    damage.setKnockback(-1)
    return this.take(f, damage, 'attack')
  }

  protected foeActs(): void {}

  protected victimActs(v: Figure, halves: number): void {
    this.flee(v, halves < 2)
  }

  protected judge(): Result {
    const lines: Result['lines'] = []
    for (const v of this.victims) {
      const worse = this.found.get(v.id)! > v.BODY.value
      const [points, how] = v.status() === 'dead' ? [-8, 'is dead'] as const
        : v.dying ? [-3, 'is rushed to the hospital'] as const
          : !this.saved(v) ? [0, 'has to wait for the fire brigade'] as const
            : worse ? [1, 'is hurt, but will be fine'] as const : [3, 'is safe'] as const
      lines.push({ points, text: sentence(`${v.name} ${how}.`) })
    }
    return sumUp(this.hero, lines, 3 * this.victims.length)
  }
}

// ---- a burning car ----

/** Dice of an exploding car, one fewer for each inch away. */
const BLAST = 12
const DOOR = { what: 'the jammed door', DEF: 3, BODY: 4, STR: 25 }

/** A crash, with someone stuck in the car and maybe others lying beside it. It blows up in 2d6
 * segments (Champions II, p. 68), and however long it takes the hero to get there and do something. */
export class Wreck extends Rescue {
  /** The burning end of the car. */
  readonly engine: Hex
  private fuse: number
  private blown = false

  constructor(hero: Hero, street = makeStreet(), count = 1, arrival: Arrival = 'on time') {
    super(hero, street, people(count), arrival)
    const { victims } = this
    const { x, y } = street.arrival
    const away = 18 + Math.floor(random() * 5)
    const near = { x: x === 0 ? away : WIDTH - 1 - away, y }
    this.engine = { x: near.x + (x === 0 ? 1 : -1), y }
    this.fires.set(Street.index(this.engine), 3)
    for (const h of [near, this.engine]) street.tiles[Street.index(h)] = 'car'
    victims.forEach((v, i) => {
      v.BODY.value -= 2
      if (i === 0) {
        Object.assign(v, near)
        v.trap = { ...DOOR }
      } else {
        const spots = [...street.walk(near, 3)].filter(([j, { steps }]) => steps > 1 && !this.at(Street.at(j)))
        Object.assign(v, Street.at(pick(spots)[0]))
        v.prone = true
      }
      // Some are out cold, and have to be carried.
      if (i > 0 || random() < 0.5) v.STUN.value = -5
      else v.STUN.value -= 8
      v.out = v.prone = v.down
    })
    this.fuse = twoDice() + segmentsFor(this.hero, away, 1) + { early: 6, 'on time': 2, late: 0 }[arrival]
    this.begin(`${this.premise}, ${apart(this.hero, near)}" away. ${victims[0].name} is stuck behind a jammed door${count > 1 ? `, and ${count > 2 ? `${count - 1} people are` : 'someone is'} lying in the road` : ''}.`)
  }

  get premise(): string {
    switch (this.arrival) {
      case 'early': return 'a car has crashed, and smoke is coming from under the hood'
      case 'on time': return 'a crashed car is on fire'
      case 'late': return 'a crashed car is in flames'
    }
  }

  get radius(): number {
    return BLAST
  }

  safe(h: Hex): boolean {
    return apart(h, this.engine) >= BLAST
  }

  override get urgency(): string {
    return this.fuse > 9 ? 'The fire is in the engine' : this.fuse > 4 ? 'The fire is spreading to the tank' : 'It’s about to blow up!'
  }

  protected override passTime(): void {
    const before = this.urgency
    if (--this.fuse > 0) {
      if (this.urgency !== before) this.note(null, `${this.urgency.replace(/!$/, '')}.`)
      return
    }
    this.blown = true
    this.fires.clear()
    this.step({ kind: 'blast', at: this.engine, radius: BLAST })
    const told = this.figures.filter((f) => !f.gone && !this.safe(f) && (this.sees(this.engine, f) || apart(f, this.engine) <= 1))
      .map((f) => `${f.name}: ${this.harm(f, new Damage(BLAST - apart(f, this.engine), ENERGY_DEFENSE))}`)
    this.note(null, `The car blows up! ${told.join(' ')}`)
  }

  protected override get settled(): boolean {
    return this.blown || super.settled
  }

  override saved(v: Figure): boolean {
    return this.blown || super.saved(v)
  }
}

// ---- a house on fire ----

/** How a fire grows, by level: damage classes of killing damage, and dice of smoke, which
 * only Life Support helps against (5th Edition Revised, p. 445: 1 pip to 2d6 K, and up to 2d6 NND). */
const HEAT = [0, 1, 3, 6]
const SMOKE = [0, 0, 1, 2]
/** Chance each segment that burning hexes burn hotter, and that they set light to one beside them. */
const HOTTER = 0.06
const SPREADS = 0.08
/** Dice from a roof coming down. */
const ROOF = 8
const BEAM = { what: 'a fallen beam', DEF: 4, BODY: 5, STR: 20 }
const OUTSIDE = { DEF: 4, BODY: 3 }
const PARTITION = { DEF: 3, BODY: 3 }

/** What each wall in the way takes off a roll to hear someone. */
const MUFFLED = 2

/** Inches it takes to look for people, on top of getting to them. */
const SEARCH = 10

/** Who it is, and what's keeping them. */
const plight = (v: Figure): string => `${v.name}${v.trap ? ', pinned under a beam' : v.out ? ', out cold' : ''}`

/** People caught in a burning house. The fire spreads, and in the end the roof comes down. */
export class HouseFire extends Rescue {
  private readonly walls = new Map<number, Solid>()
  private roof: number
  private fallen = false
  private readonly breathes: boolean
  /** Those whose whereabouts are known, by id. */
  private readonly known = new Set<number>()
  /** The rooms that those not found yet have been heard in, by id. */
  readonly heard = new Map<number, Room>()
  /** Everywhere the hero has looked, by index. */
  readonly searched = new Set<number>()

  constructor(hero: Hero, street = makeHouse(), count = 1, arrival: Arrival = 'on time') {
    super(hero, street, people(count), arrival)
    // Written up as "Life Support" alone, or as not needing to breathe.
    this.breathes = this.hero.written.powers.some((p) => /life support(?!\s*[:(])|self[- ]contained/i.test(p.text ?? ''))
    const inside = street.tiles.flatMap((t, i) => (t === 'floor' ? [i] : []))
    const far = street.walk(street.scene)
    // It starts at the back or in the corridor, never by the front door.
    this.fires.set(pick(inside.filter((i) => far.get(i)!.steps > 8)), 2)
    for (let i = { early: 35, 'on time': 50, late: 62 }[arrival]; i > 0; i--) this.spread()
    this.victims.forEach((v, i) => {
      const clear = inside.filter((j) => far.get(j)!.steps > 7 && !this.at(Street.at(j)))
      const spots = clear.filter((j) => this.smokeAt(Street.at(j)) === 0 && !this.fires.has(j))
      Object.assign(v, Street.at(pick(spots.length ? spots : clear)))
      const luck = random()
      if (i === 0 && luck < 0.5) v.trap = { ...BEAM }
      else if (luck < 0.6) {
        v.STUN.value = -5
        v.out = v.prone = true
      }
    })
    this.roof = segmentsFor(this.hero, 15, 2 + count, 15 + SEARCH) + { early: 12, 'on time': 6, late: 0 }[arrival] + twoDice()
    const { throughWalls } = sensesOf(this.hero)
    if (throughWalls) {
      for (const v of this.victims) this.known.add(v.id)
      inside.forEach((i) => this.searched.add(i))
    } else this.search([this.hero])
    this.begin(`${this.premise}, ${apart(this.hero, street.scene)}" away. ${count > 1 ? `${count} people are` : 'Someone is'} still inside: ${
      this.victims.map((v) => this.hidden(v) ? v.name : plight(v)).join('; ')}.${
      throughWalls ? ` ${this.hero.name} can tell where through the walls (${throughWalls}).` : ''}`)
  }

  override hidden(f: Figure): boolean {
    return !this.over && !this.fallen && f.side === 'victim' && !this.known.has(f.id)
  }

  /** Looks around from each of these hexes. */
  private search(from: readonly Hex[]): void {
    this.street.tiles.forEach((t, i) => {
      if (t === 'floor' && !this.searched.has(i) && from.some((h) => this.sees(h, Street.at(i)))) this.searched.add(i)
    })
    for (const v of this.victims) if (this.hidden(v) && from.some((h) => this.sees(h, v))) this.find(v, 'finds')
    // They may have left the room since they were heard.
    for (const [id, { name }] of this.heard) {
      if (!this.street.tiles.some((t, i) => t === 'floor' && !this.searched.has(i) && roomAt(Street.at(i)).name === name)) this.heard.delete(id)
    }
  }

  protected override whereabouts(v: Figure): string {
    const room = this.heard.get(v.id)
    return room ? `heard in ${room.name}` : 'somewhere inside'
  }

  private reveal(v: Figure): void {
    this.known.add(v.id)
    this.heard.delete(v.id)
    this.step({ kind: 'found', id: v.id, at: { x: v.x, y: v.y } })
  }

  private find(v: Figure, how: string): void {
    // Before it begins, there's nobody to tell.
    if (this.log.length === 0) {
      this.known.add(v.id)
      return
    }
    this.reveal(v)
    this.note('hero', `${this.hero.name} ${how} ${plight(v)}.`)
  }

  /** Those who are awake call for help, which may be heard through the walls, and tells which room they're in. */
  protected override look(): void {
    this.search([this.hero])
    const { hearing, farHearing } = sensesOf(this.hero)
    for (const v of this.victims) {
      if (!this.hidden(v) || v.out) continue
      const needs = perceptionOf(this.hero) + hearing - MUFFLED * this.street.walls(this.hero, v)
      if (noticedAt(needs - attackRoll(), farHearing) < apart(this.hero, v)) continue
      const room = roomAt(v)
      if (this.heard.get(v.id)?.name === room.name) continue
      this.heard.set(v.id, room)
      this.note('hero', `${this.hero.name} hears ${v.name} calling for help from ${room.name}.`)
    }
  }

  protected override settle(): void {
    super.settle()
    // Someone may have come into view.
    if (!this.over) for (const v of this.victims) if (this.hidden(v) && this.sees(this.hero, v)) this.find(v, 'sees')
  }

  get premise(): string {
    switch (this.arrival) {
      case 'early': return 'a fire has started in a house'
      case 'on time': return 'a house is on fire'
      case 'late': return 'a house is going up in flames'
    }
  }

  safe(h: Hex): boolean {
    return !this.street.indoors(h)
  }

  override get urgency(): string {
    return this.roof > 14 ? 'The roof is holding' : this.roof > 6 ? 'The roof is creaking' : 'The roof is coming down!'
  }

  private smokeAt(h: Hex): number {
    const level = (o: Hex) => (Street.inside(o) ? this.fires.get(Street.index(o)) ?? 0 : 0)
    return Math.max(SMOKE[level(h)], ...neighbors(h).map((o) => SMOKE[Math.max(0, level(o) - 1)]))
  }

  private spread(): void {
    for (const [i, level] of [...this.fires]) {
      if (level < 3 && random() < HOTTER) this.fires.set(i, level + 1)
      if (random() >= SPREADS) continue
      const next = neighbors(Street.at(i)).filter((h) => this.street.indoors(h) && !this.burning(h))
      if (next.length) this.fires.set(Street.index(pick(next)), 1)
    }
  }

  /** Burns someone, and returns what it came to. Being carried gives some cover. */
  private burn(f: Figure, hexes: Hex[], smoke: number): string {
    const [STUN, BODY] = [f.STUN.value, f.BODY.value]
    for (const h of hexes) {
      const level = (this.fires.get(Street.index(h)) ?? 0) - Number(f.heldBy !== null)
      if (level <= 0) continue
      const damage = new Damage(HEAT[level], RESISTANT_ENERGY_DEFENSE, true)
      damage.setKnockback(-1)
      f.takeDamage(damage)
    }
    if (smoke > 0) {
      const damage = new Damage(smoke, NO_NORMAL_DEFENSE)
      // Once they're unconscious, it does them lasting harm, as fast as drowning: 1 BODY a phase (p. 424).
      damage.BODY = f.out && f.actsOnPhase(this.segment) ? 1 : 0
      damage.setKnockback(-1)
      f.takeDamage(damage)
    }
    const [stun, body] = [STUN - f.STUN.value, BODY - f.BODY.value]
    if ((stun <= 0 && body <= 0) || this.hidden(f)) return ''
    this.pop(f, `${stun}${body > 0 ? ` / ${body}` : ''}`)
    const state = f.status()
    return `${f.name} takes ${stun} STUN${body > 0 ? `, ${body} BODY` : ''}${state && !f.out ? ` and is ${state === 'unconscious' ? 'out cold' : state}` : ''}.`
  }

  protected override moved(option: MoveOption): void {
    this.search(option.path)
    if (option.burns > 0) {
      const told = [this.hero, ...this.held].map((f) => this.burn(f, option.path, 0)).filter(Boolean)
      this.note('hero', `${this.hero.name} goes through the flames${told.length ? `: ${told.join(' ')}` : ', unharmed.'}`)
    }
    if (!this.hero.down) super.moved(option)
  }

  protected override passTime(): void {
    const before = this.urgency
    this.spread()
    const told: string[] = []
    for (const f of this.figures) {
      if (f.gone || this.safe(f) || f.status() === 'dead') continue
      const what = this.burn(f, [f], f === this.hero && this.breathes ? 0 : this.smokeAt(f))
      if (what) told.push(what)
    }
    if (told.length) this.note(null, `Fire and smoke: ${told.join(' ')}`)
    if (--this.roof <= 0) {
      for (const v of this.victims) if (this.hidden(v)) this.reveal(v)
      this.fallen = true
      const under = this.figures.filter((f) => !f.gone && !this.safe(f)).map((f) => `${f.name}: ${this.harm(f, new Damage(ROOF))}`)
      this.note(null, `The roof comes down! ${under.join(' ')}`)
    } else if (this.urgency !== before) this.note(null, `${this.urgency.replace(/!$/, '')}.`)
  }

  protected override get settled(): boolean {
    return this.fallen || super.settled
  }

  override saved(v: Figure): boolean {
    return this.fallen || super.saved(v)
  }

  /** Nobody but the hero walks into a fire. */
  protected override blocked(f: Figure): Set<number> {
    const blocked = super.blocked(f)
    if (f.side === 'victim') for (const i of this.fires.keys()) blocked.add(i)
    return blocked
  }

  /** Gets out if there's a way that isn't burning, or at least away from the flames. */
  protected override victimActs(v: Figure, halves: number): void {
    if (this.safe(v)) return
    const reached = this.street.walk(v, Infinity, this.blocked(v))
    const free = [...reached.keys()].filter((i) => !this.at(Street.at(i)))
    const nearest = (fits: (h: Hex) => boolean) => free.filter((i) => fits(Street.at(i)))
      .reduce((a, b) => (a < 0 || reached.get(b)!.steps < reached.get(a)!.steps ? b : a), -1)
    const out = nearest((h) => this.safe(h))
    const away = out < 0 && this.smokeAt(v) + Number(this.burning(v)) > 0 ? nearest((h) => this.smokeAt(h) === 0) : out
    if (away < 0 || !this.follow(v, this.pathTo(reached, away), halves < 2)) return
    if (this.hidden(v)) {
      this.hush()
      if (!this.safe(v)) return
      this.reveal(v)
    }
    this.note('victim', `${v.name} ${this.safe(v) ? 'gets out' : out < 0 ? 'backs away from the flames' : 'makes for the way out'}.`)
  }

  /** Walls beside the hero can be broken through. */
  override spots(): Map<number, Task> {
    const spots = new Map<number, Task>()
    if (!this.yours) return spots
    for (const h of neighbors(this.hero)) {
      if (!Street.inside(h) || this.street.tile(h) !== 'wall') continue
      const i = Street.index(h)
      const outer = neighbors(h).some((o) => this.street.tile(o) === 'alley' || this.street.tile(o) === 'walk')
      const wall = this.walls.get(i) ?? { ...(outer ? OUTSIDE : PARTITION) }
      const blow = this.bestBlow(wall)
      if (!blow) continue
      spots.set(i, {
        name: 'Break through the wall', note: `with ${nameOf(blow.attack)}`, halves: 2, chance: blow.chance,
        act: () => {
          this.walls.set(i, wall)
          const broke = this.smash(blow.attack, wall, h)
          if (broke) this.street.tiles[i] = 'door'
          this.note('hero', `${this.hero.name} hits the wall with ${nameOf(blow.attack)}${broke ? ' and breaks through' : ', but it holds'}.`)
        },
      })
    }
    return spots
  }
}

// ---- someone falling ----

/** How much faster anything falls each segment, and the fastest (5th Edition Revised, p. 434). */
const GRAVITY = 5
const TERMINAL = 30
/** A fall no longer than this does a die an inch; a longer one, a die for each inch a segment. */
const SHORT = 10
/** DCV of someone falling. */
const HELPLESS = 3

/** How far up a way of moving goes: half as far, for a leap. */
const upward = (w: MovementPower): number => (/leap/i.test(w.name!) ? Math.floor(w.distance / 2) : w.distance)
const reachUp = (f: Figure): number => Math.max(0, ...f.ways.filter(goesHigh).filter((w) => !/glid/i.test(w.name!)).map(upward))
const STRONG = 40

/** People hanging from a building, whose grip won't last. Caught in the air, or on the ground by someone strong. */
export class Falling extends Rescue {
  /** Segments until each lets go, by id, and how fast and how far they've fallen since. */
  private readonly grip = new Map<number, number>()
  private readonly speed = new Map<number, number>()
  private readonly from = new Map<number, number>()

  constructor(hero: Hero, street = makeStreet(), count = 1, arrival: Arrival = 'on time') {
    super(hero, street, people(count), arrival)
    const f = this.hero
    const away = (h: Hex) => Math.abs(h.x - street.arrival.x)
    const walls = street.tiles.flatMap((t, i) => {
      const h = Street.at(i)
      return t === 'walk' && street.tile({ x: h.x, y: h.y - 1 }) === 'building' && away(h) >= 12 && away(h) <= 24 ? [h] : []
    })
    const up = Math.max(reachUp(f), this.telekinesis ? TERMINAL : 0)
    const most = Math.min(TERMINAL, up >= 8 ? up : Math.floor(f.STR.value / 5) + 2)
    const height = Math.max(6, Math.round(most * (0.6 + 0.4 * random())))
    const first = pick(walls)
    const along = walls.filter((h) => h.y === first.y && (h.x - first.x) % 2 === 0).sort((a, b) => apart(a, first) - apart(b, first))
    // Those who can fly are there at once, so it's the others who need the time.
    const needed = segmentsFor(f, away(first), 0) - Math.floor(12 / f.SPD.value)
    let holds = Math.max(1, needed) + { early: 2 + twoDice(), 'on time': dieRoll(), late: 0 }[arrival]
    this.victims.forEach((v, i) => {
      // Not so near that one hides another.
      Object.assign(v, along[Math.min(along.length - 1, i)])
      v.height = height
      this.from.set(v.id, height)
      this.grip.set(v.id, holds)
      holds += Math.ceil(dieRoll() / 2)
    })
    this.begin(`${this.premise}, ${height}" up and ${apart(f, first)}" away.`)
  }

  get premise(): string {
    const [who, are] = this.victims.length > 1 ? [`${this.victims.length} people`, 'are'] : [this.victim!.name, 'is']
    switch (this.arrival) {
      case 'early': return `a window washer’s platform has given way, and ${who} ${are} hanging on`
      case 'on time': return `${who} ${are} hanging from a ledge`
      case 'late': return `${who} ${are} slipping from a ledge`
    }
  }

  safe(): boolean {
    return true
  }

  override stateOf(v: Figure): string {
    return `${super.stateOf(v)}${v.height > 0 && !this.canReach ? ', to be caught from right underneath' : ''}`
  }

  private get canReach(): boolean {
    return reachUp(this.hero) >= 8 || this.telekinesis !== undefined
  }

  /** Whoever will fall first, or hit the ground first. */
  override get neediest(): Figure | undefined {
    const left = (v: Figure) => (this.falling(v) ? v.height - 99 : this.grip.get(v.id)!)
    return this.victims.filter((v) => v.height > 0).sort((a, b) => left(a) - left(b))[0]
  }

  falling(v: Figure): boolean {
    return this.speed.has(v.id)
  }

  override get urgency(): string | null {
    const up = this.victims.filter((v) => v.height > 0)
    if (!up.length) return null
    const faller = up.find((v) => this.falling(v))
    if (faller) return sentence(`${faller.name} is falling!`)
    return Math.min(...up.map((v) => this.grip.get(v.id)!)) > 5 ? 'Hanging on' : 'Losing their grip!'
  }

  /** The roll to catch someone falling; nobody holding still has to be rolled for. */
  private catchRoll(hurried: boolean): number {
    return 11 + (hurried ? 0 : this.hero.OCV) - HELPLESS
  }

  override tasks(): Task[] {
    if (!this.yours) return []
    const { hero, halves, telekinesis: tk } = this
    return this.victims.filter((v) => v.height > 0).flatMap((v): Task[] => {
      const inches = Math.ceil(Math.hypot(apart(hero, v), v.height))
      const ways = hero.ways.filter((w) => goesHigh(w) && !/glid/i.test(w.name!) && v.height <= upward(w) * NON_COMBAT
        && inches <= (halves > 1 ? w.distance * NON_COMBAT : halfOf(w)))
      const name = `Catch ${v.name}`
      if (ways.length) {
        // The least hurried way, and then the least tiring.
        const pace = (w: MovementPower) => (inches <= halfOf(w) ? 0 : inches <= w.distance ? 1 : 2)
        const by = ways.reduce((a, b) => (pace(b) - pace(a) || moving(b, inches).enduranceCost - moving(a, inches).enduranceCost) < 0 ? b : a)
        const needs = this.catchRoll(inches > by.distance)
        return [{
          name, note: `${wayName(by).toLowerCase()} ${inches}"${inches > by.distance ? ', at non-combat speed' : ''}`,
          halves: pace(by) === 0 ? 1 : 2, chance: this.falling(v) ? hitChance(needs) : undefined,
          act: () => {
            const roll = this.falling(v) ? attackRoll() : 0
            this.travel(hero, by, [{ x: v.x, y: v.y }], inches)
            if (roll <= needs) this.bringDown(v, `${hero.name} catches ${v.name} and brings them down`)
            else this.note('hero', `${hero.name} reaches for ${v.name} (${needs}-, rolls ${roll}) and misses.`)
          },
        }]
      }
      const grip = this.gripOn(v)
      return tk && grip?.afar && grip.STR >= ONE ? [{
        name, note: 'with Telekinesis', halves: 2,
        act: () => {
          hero.payForUse(tk.getAction())
          this.bringDown(v, `${hero.name} lowers ${v.name} gently to the ground`)
        },
      }] : []
    })
  }

  private bringDown(v: Figure, how: string): void {
    v.height = 0
    this.speed.delete(v.id)
    // Side by side, not on top of each other.
    if (same(v, this.hero)) Object.assign(v, [...this.street.walk(v, 3).keys()].map(Street.at).find((h) => !same(h, v) && !this.at(h)) ?? v)
    this.step({ kind: 'move', id: v.id, path: [{ x: v.x, y: v.y }], by: '' })
    this.pop(v, 'Safe!', false)
    this.note('hero', `${how}.`)
  }

  protected override passTime(): void {
    for (const v of this.victims) {
      if (v.height <= 0) continue
      if (!this.falling(v)) {
        const left = this.grip.get(v.id)! - 1
        this.grip.set(v.id, left)
        if (left > 0) continue
        this.pop(v, 'Falls!')
      }
      const speed = Math.min(TERMINAL, (this.speed.get(v.id) ?? 0) + GRAVITY)
      this.speed.set(v.id, speed)
      v.height = Math.max(0, v.height - speed)
      if (v.height > 0) this.note(null, `${v.name} ${speed === GRAVITY ? 'loses hold and falls' : 'is falling'}: ${v.height}" to go.`)
      else this.land(v, speed)
    }
  }

  /** Hits the ground, unless the hero is there to take the force out of it: a die for each 5 STR. */
  private land(v: Figure, speed: number): void {
    const { hero } = this
    const from = this.from.get(v.id)!
    let dice = from <= SHORT ? from : speed
    this.speed.delete(v.id)
    const ready = hero.up && !hero.down && !hero.stunned && apart(hero, v) <= 1
    const caught = ready && attackRoll() <= this.catchRoll(hero.hurrying)
    if (caught) dice = Math.max(0, dice - Math.floor(hero.STR.value / 5))
    if (caught && dice === 0) {
      this.pop(v, 'Safe!', false)
      this.note('hero', `${hero.name} catches ${v.name}, safe and sound.`)
      return
    }
    const text = this.harm(v, new Damage(dice, PHYSICAL_DEFENSE))
    v.prone = true
    this.note(null, caught
      ? `${hero.name} breaks ${v.name}’s fall. ${v.name}: ${text} ${hero.name}: ${this.harm(hero, new Damage(dice, PHYSICAL_DEFENSE))}`
      : `${v.name} hits the ground${ready ? ', just out of reach' : ''}: ${text}`)
  }

  protected override victimActs(): void {}
}

// ---- which to send a hero to ----

/** Whether a hero has any hope of helping. */
export function suits(kind: RescueKind, hero: Figure): boolean {
  if (kind !== 'fall') return hero.STR.value >= ONE
  return reachUp(hero) >= 8 || hero.STR.value >= STRONG
    || hero.parsedPowers.some((p) => p instanceof AttackPower && /^telekinesis/i.test(p.name!) && p.damageClass * 5 >= ONE)
}

export const RESCUES: Record<RescueKind, new (hero: Hero, street?: Street, count?: number, arrival?: Arrival) => Rescue> = {
  wreck: Wreck, fire: HouseFire, fall: Falling,
}
