/** A night's patrol: four crimes and accidents, each chosen from two that are reported,
 * and then a villain. STUN and END come back between them. Wounds and spent
 * charges don't. */
import type { Hero } from '../engine/hero'
import { random } from '../engine/rng'
import { play } from './bot'
import { type Arrival, CRIMES, type CrimeKind, randomGang, shuffled } from './crimes'
import type { Encounter } from './encounter'
import { Figure } from './figure'
import { RESCUES, type RescueKind, suits } from './rescues'
import { Showdown } from './showdown'

/** Encounters in a night, the villain included. */
export const LENGTH = 5

export type TroubleKind = CrimeKind | RescueKind
const TROUBLE = { ...CRIMES, ...RESCUES }
const isRescue = (k: TroubleKind): k is RescueKind => k in RESCUES

export interface Call {
  kind: TroubleKind
  /** How far off, in city blocks. */
  blocks: number
  /** How many are behind it, or need rescuing. */
  gang: number
}

export interface Done {
  kind: TroubleKind | 'villain'
  title: string
  points: number
  best: number
}

/** Why the night is over. */
export type End = 'finished' | 'wounded' | 'went home'

// ---- getting there ----

/** An average hero, in inches a turn, gets somewhere this many blocks away just in time. */
const USUAL_SPEED = 45
const USUAL_BLOCKS = 5

/** How a d16 falls: early up to one number, and late from another. Unmodified,
 * that's the middle of the table in Champions II (Revised), p. 64, where a
 * turn early or late comes up 5 times for every 6 on time. Each doubling of
 * the time it takes to get there, or halving, shifts it by 2, up to 4. */
function shift(hero: Figure, blocks: number): number {
  const speed = Math.max(1, ...hero.ways.map((w) => w.distance)) * hero.SPD.value
  const delay = Math.log2((blocks / USUAL_BLOCKS) * (USUAL_SPEED / speed))
  return Math.max(-4, Math.min(4, Math.round(2 * delay)))
}

export function arrivalOdds(hero: Figure, blocks: number): Record<Arrival, number> {
  const s = shift(hero, blocks)
  return { early: (5 - s) / 16, 'on time': 6 / 16, late: (5 + s) / 16 }
}

export function rollArrival(hero: Figure, blocks: number): Arrival {
  const odds = arrivalOdds(hero, blocks)
  const roll = random()
  return roll < odds.early ? 'early' : roll < odds.early + odds.late ? 'late' : 'on time'
}

// ---- the villain ----

/** Teams in the big roster who are up to no good, and others in it who are too. */
const VILLAIN_TEAMS = new Set([
  'Frightful Four/Fearsome Five', 'Hammer\'s Mercenaries', 'Legion of Super Villains', 'Masters of Evil',
  'Serpent Society', 'Spiderfoes', 'X-Foes', 'Magneto and the Metal Men',
])
const VILLAINS = new Set([
  'Abomination', 'Annihilus', 'Ares', 'Arkon', 'Armadillo', 'Attuma', 'Batroc', 'Blaastar', 'Crimson Dynamo', 'Darkoth',
  'Dr Doom', 'Dragon Man', 'Dreadknight', 'Dreadnought', 'Elektra', 'Flag Smasher', 'Karnilla', 'Machete', 'Man Ape', 'Mandarin',
  'Mandroid Armor', 'Mole Man', 'Count Luchino Nefaria', 'Rhino', 'Ronan the Accuser', 'Ulik', 'Unicorn', 'Maximilian Zaran',
])

export const isVillain = (h: Hero): boolean => VILLAIN_TEAMS.has(h.group) || VILLAINS.has(h.name)

const TRIALS = 8
const CANDIDATES = 20
const CLOSE_ENOUGH = 0.13
/** How much chance has to do with who is tried first: 1 is as much as having twice the points. */
const VARIETY = 0.5

/** The share of fights the hero wins, playing simply; null if any goes on until the villain gets bored. */
function share(hero: Hero, villain: Hero): number | null {
  let won = 0
  for (let i = 0; i < TRIALS; i++) {
    // Much the same every time: no need to see it all.
    if (i === 4 && (won === 0 || won === 4)) return won / 4
    const fight = new Showdown(hero, villain)
    play(fight)
    if (fight.villain.gone) return null
    if (fight.villain.out) won++
  }
  return won / TRIALS
}

/** Looks for a villain the hero beats about half the time, giving the best so far
 * after each one tried, since each can take a while. */
export function* seekVillain(hero: Hero, roster: readonly Hero[]): Generator<Hero> {
  // Those nearest in points first, give or take, so it isn't always the same one.
  const unlike = (v: Hero) => Math.abs(Math.log2(v.cost / hero.cost)) + VARIETY * random()
  const villains = roster.filter((h) => isVillain(h) && h !== hero).map((v) => ({ v, by: unlike(v) }))
    .sort((a, b) => a.by - b.by).map(({ v }) => v)
  let best = villains[0] ?? hero
  let least = Infinity
  for (const v of villains.slice(0, CANDIDATES)) {
    const won = share(hero, v)
    const off = won === null ? Infinity : Math.abs(won - 0.5)
    if (off < least) [best, least] = [v, off]
    yield best
    if (least <= CLOSE_ENOUGH) return
  }
}

// ---- the night ----

const CHARGELESS = -1

export class Night {
  readonly hero: Hero
  readonly villain: Hero
  /** BODY lost so far. */
  wounds = 0
  /** Charges left in each of the hero's powers, in order; -1 for those without. */
  charges: number[]
  done: Done[] = []
  /** What's reported now: none when it's time for the villain. */
  calls: Call[] = []
  end: End | null = null

  constructor(hero: Hero, villain: Hero) {
    this.hero = hero
    this.villain = villain
    this.charges = new Figure(0, 'hero', hero).parsedPowers.map((p) => p.charges)
    this.listen()
  }

  /** The hero as they are by now. */
  figure(): Figure {
    const f = new Figure(0, 'hero', this.hero)
    f.BODY.value -= this.wounds
    f.parsedPowers.forEach((p, i) => {
      if (p.charges !== CHARGELESS) p.charges = this.charges[i] ?? p.charges
    })
    return f
  }

  get points(): number {
    return this.done.reduce((sum, d) => sum + d.points, 0)
  }

  get best(): number {
    return this.done.reduce((sum, d) => sum + d.best, 0)
  }

  get villainNext(): boolean {
    return this.done.length === LENGTH - 1
  }

  /** Two different kinds of trouble, neither the same as the last and both within the hero's powers, and bigger later on. */
  private listen(): void {
    const last = this.done.at(-1)?.kind
    const more = this.done.length >= 2 ? 1 : 0
    this.calls = this.villainNext || this.end ? [] : shuffled((Object.keys(TROUBLE) as TroubleKind[]).filter((k) => k !== last && (!isRescue(k) || suits(k, this.figure())))).slice(0, 2)
      .map((kind) => ({ kind, blocks: 1 + Math.floor(random() * 10), gang: (isRescue(kind) ? (kind === 'fall' ? 2 : 1) + Math.floor(random() * 2) : randomGang()) + more }))
  }

  answer(call: Call): Encounter {
    const hero = this.figure()
    return new TROUBLE[call.kind](hero, undefined, call.gang, rollArrival(hero, call.blocks))
  }

  face(): Encounter {
    return new Showdown(this.figure(), this.villain)
  }

  /** Takes in how an encounter went. */
  finish(e: Encounter, kind: Done['kind']): void {
    const { title, points, best } = e.result!
    this.done.push({ kind, title, points, best })
    this.wounds = Math.max(0, e.hero.hurt)
    this.charges = e.hero.parsedPowers.map((p) => p.charges)
    this.end = e.hero.dying ? 'wounded' : this.done.length === LENGTH ? 'finished' : null
    this.listen()
  }

  goHome(): void {
    this.end = 'went home'
    this.calls = []
  }

  // ---- saving ----

  save(): string {
    const id = ({ name, group }: Hero) => ({ name, group })
    const { wounds, charges, done, calls, end } = this
    return JSON.stringify({ version: 1, hero: id(this.hero), villain: id(this.villain), wounds, charges, done, calls, end })
  }

  /** The night that was saved, or null if it can't be made out. */
  static load(text: string | null, roster: readonly Hero[]): Night | null {
    if (!text) return null
    try {
      const s = JSON.parse(text)
      const find = ({ name, group }: { name: string; group: string }) => roster.find((h) => h.name === name && h.group === group)
      const [hero, villain] = [find(s.hero), find(s.villain)]
      if (s.version !== 1 || !hero || !villain || !Array.isArray(s.charges) || !Array.isArray(s.done) || !Array.isArray(s.calls)) return null
      if (s.calls.some((c: Call) => !(c.kind in TROUBLE))) return null
      const { wounds, charges, done, calls, end } = s
      return Object.assign(new Night(hero, villain), { wounds, charges, done, calls, end })
    } catch {
      return null
    }
  }
}
