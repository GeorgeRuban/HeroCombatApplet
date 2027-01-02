/** Minor crimes: a mugging, a beating, a burglary and a drug deal. One to four
 * ordinary people are up to no good in an alley. They don't notice the hero at
 * once, and then they fight, run or give up. What sets each crime apart is
 * what they're doing, who is hurt by it, and what they make off with. */
import { UNNOTICED, look } from '../engine/combat/perception'
import type { Hero } from '../engine/hero'
import { attackRoll, random } from '../engine/rng'
import { Encounter, type Result, sentence } from './encounter'
import { Figure, type Weapon, makeThug, makeVictim } from './figure'
import { type Hex, apart, same } from './hex'
import { Street, WIDTH, makeStreet } from './street'

/** When the hero gets there: a turn before the crime, as it happens, or as those behind it make off. */
export type Arrival = 'early' | 'on time' | 'late'
export type CrimeKind = 'mugging' | 'assault' | 'burglary' | 'deal'

/** Phases it takes to rob someone. */
const ROBBERY = 3
/** Phases of threats before a beating, and blows once the victim is out of it before they've had enough. */
const THREATS = 2
const GRUDGE = 2
/** Phases to pick a lock, and then to fill the bags. */
const LOCK = 3
const LOADING = 3
/** Phases a drug deal takes. */
const HAGGLING = 5
/** Chance that someone beside the victim attacks them once the hero is noticed. */
const PANIC = 0.5
/** How far from home a mugger's victim is, if the hero is early: a turn's walk, at half speed. */
const WALK = 8
/** How far behind the muggers follow. */
const TRAIL = 3

const NAMES = ['the student', 'the nurse', 'the bus driver', 'the accountant', 'the baker', 'the tourist', 'the librarian', 'the musician']
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]
export const shuffled = <T>(from: readonly T[]): T[] => {
  const all = [...from]
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[all[i], all[j]] = [all[j], all[i]]
  }
  return all
}

export const someone = (): Figure => makeVictim(1, pick(NAMES))
/** So many different people. */
export const people = (n: number): Figure[] => {
  const names = shuffled(NAMES)
  return Array.from({ length: n }, (_, i) => makeVictim(i + 1, names[i]))
}
export const randomGang = (): number => 1 + Math.floor(random() * 3)

/** So many of them, armed from a list. The first is the boss. */
function makeGang(one: string, size: number, weapons: readonly Weapon[]): Figure[] {
  const title = one[0].toUpperCase() + one.slice(1)
  return Array.from({ length: size }, (_, i) => makeThug(i + 2, size > 1 ? `${title} ${i + 1}` : `the ${one}`, i === 0, pick(weapons)))
}

abstract class Crime extends Encounter {
  readonly arrival: Arrival
  /** They saw the hero before they'd done anything, and gave it up. */
  deterred = false
  /** How many things there are to steal, and the most that seeing to the victim can score. */
  protected abstract readonly goods: number
  protected readonly victimBest: number = 3

  constructor(hero: Hero, street: Street, victims: Figure[], thugs: Figure[], arrival: Arrival) {
    super(hero, street, victims, thugs)
    this.arrival = arrival
    // In time to cut them off, from the nearer end of the street.
    if (arrival === 'late') {
      this.hero.x = WIDTH - 1 - street.arrival.x
      for (const t of thugs) t.fleeing = true
    }
  }

  /** Whether they have yet to do anything. */
  protected abstract get innocent(): boolean
  /** What one of them does until they know of the hero. */
  protected abstract work(t: Figure, half: boolean): void
  /** Something one of them does first of all once they know. Returns whether that was their phase. */
  protected react(_t: Figure, _halves: number): boolean {
    return false
  }

  /** Puts people near the scene of the crime, the boss closest. */
  protected gather(people: Figure[]): void {
    const { scene } = this.street
    const near = [...this.street.walk(scene, 4)].map(([i, { steps }]) => ({ h: Street.at(i), steps }))
    people.forEach((f, i) => {
      const free = near.filter(({ h, steps }) => steps > 0 && !this.at(h))
      const spots = free.filter(({ steps }) => steps === (i === 0 ? 1 : 2))
      Object.assign(f, pick(spots.length ? spots : free).h)
    })
  }

  protected foeActs(t: Figure, halves: number): void {
    const { hero, victim } = this
    if (!this.alarm) {
      const seen = this.sees(t, hero) ? look(t, hero).distance : UNNOTICED
      if (seen < apart(t, hero) - 1) {
        if (t.fleeing) this.flee(t, halves < 2)
        else this.work(t, halves < 2)
        return
      }
      if (this.innocent) this.deter(t)
      else this.raiseAlarm()
    }

    // Anyone near the victim may lash out in panic, unless the hero is right there.
    if (!t.fleeing && victim?.up && t.weapon!.attack.chargesLeft() !== 0 && apart(t, victim) <= 2 && apart(t, hero) > 1 && random() < PANIC) {
      const { attack } = t.weapon!
      if (apart(t, victim) - 1 <= attack.range) {
        this.useWeapon(t, victim)
        return
      }
    }
    if (this.react(t, halves)) return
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
    this.useWeapon(t, hero)
  }

  protected useWeapon(t: Figure, target: Figure): void {
    const { attack } = t.weapon!
    attack.aim(apart(t, target) - 1, null)
    this.strike(t, target, attack, { power: attack.damageClass, pull: false })
  }

  /** The hero has been seen in time: nothing will come of it. */
  private deter(t: Figure): void {
    this.alarm = this.deterred = true
    for (const o of this.thugs) o.fleeing = true
    this.pop(t, '!', false)
    this.note('thug', `${t.name} sees ${this.hero.name}, and ${this.thugs.length > 1 ? 'they think' : 'thinks'} better of it.`)
  }

  protected victimActs(victim: Figure, halves: number): void {
    // Nobody moves with a gun in their face until there's a distraction.
    if (this.alarm && !this.deterred) this.flee(victim, halves < 2)
  }

  // ---- how it went ----

  protected judge(): Result {
    const { hero, victim, thugs } = this
    const lines: Result['lines'] = []
    const add = (points: number, text: string) => lines.push({ points, text: sentence(text) })

    if (victim) judgeVictim(victim, add)
    for (const t of thugs) {
      if (t.status() === 'dead') add(-5, `${t.name} is dead.`)
      else if (t.dying) add(-1, `${t.name} is caught, but badly hurt.`)
      else if (t.out || t.surrendered) add(2, `${t.name} is caught.`)
      else if (this.deterred) add(1, `${t.name} was scared off.`)
      else add(0, `${t.name} got away.`)
    }
    const carriers = thugs.filter((t) => t.carries)
    for (const t of carriers) {
      const lost = hero.out || t.gone
      add(lost ? -1 : 1, `${lost ? 'Lost' : 'Recovered'}: ${t.carries}.`)
    }
    if (this.goods > 0 && !carriers.length) add(hero.out ? -this.goods : this.goods, hero.out ? 'They took what they wanted.' : 'Nothing was stolen.')
    return sumUp(hero, lines, this.victimBest * Number(victim !== null) + this.goods + 2 * thugs.length)
  }
}

type Add = (points: number, text: string) => void

export function judgeVictim(victim: Figure, add: Add): void {
  if (victim.status() === 'dead') add(-8, `${victim.name} is dead.`)
  else if (victim.dying) add(-3, `${victim.name} is rushed to the hospital.`)
  else if (victim.hurt > 0 || victim.out) add(1, `${victim.name} is hurt, but will be fine.`)
  else add(3, `${victim.name} is unharmed.`)
}

export function sumUp(hero: Figure, lines: Result['lines'], best: number): Result {
  if (hero.out) lines.push({ points: -3, text: `${hero.name} was ${hero.dying ? 'badly wounded' : 'knocked out'}.` })
  const points = lines.reduce((sum, l) => sum + l.points, 0)
  const title = hero.out ? `${hero.name} is down!`
    : points === best ? 'A perfect rescue!'
      : points >= best * 0.6 ? 'Well done!'
        : points > 0 ? 'It could have been worse.' : 'The papers will not be kind.'
  return { title, points, best, lines }
}

/** Someone is robbed in an alley, or followed home first. */
export class Mugging extends Crime {
  protected readonly gang = 'muggers'
  protected readonly goods = 1
  private robbed = 0

  constructor(hero: Hero, street = makeStreet(), gang = randomGang(), arrival: Arrival = 'on time') {
    super(hero, street, [someone()], makeGang('mugger', gang, ['pistol', 'knife']), arrival)
    if (arrival === 'early') this.placeWalkers()
    else {
      Object.assign(this.victim!, street.scene)
      this.gather(this.thugs)
    }
    if (arrival === 'late') this.thugs[0].carries = 'the money'
    const away = `${apart(this.hero, this.victim!)}" away`
    this.begin(arrival === 'early' ? `${this.premise}, ${away}. They haven’t noticed.`
      : arrival === 'late' ? `“Stop, thief!” ${this.premise}, ${away}.` : `${this.premise}, ${away}.`)
  }

  get premise(): string {
    const { victim, thugs } = this
    switch (this.arrival) {
      case 'early': return `${victim!.name} is walking home, followed by ${thugs.length > 1 ? `${thugs.length} armed muggers` : 'an armed mugger'}`
      case 'on time': return `${victim!.name} is being mugged`
      case 'late': return `${victim!.name} has just been robbed`
    }
  }

  /** Puts the victim a turn's walk from home, and the muggers behind, coming from the hero's side
   * of it: farther off, they'd be too near the edge of the map to catch. */
  private placeWalkers(): void {
    const { street, hero } = this
    const victim = this.victim!
    const toHome = street.walk(street.scene)
    const nearest = (hexes: Iterable<number>, fits: (i: number) => boolean): Hex =>
      [...hexes].filter((i) => !this.at(Street.at(i)) && fits(i)).map(Street.at)
        .reduce((a, b) => (apart(b, hero) < apart(a, hero) ? b : a))
    // Out of the way until they have been placed.
    for (const f of [victim, ...this.thugs]) Object.assign(f, { x: hero.x, y: hero.y })
    Object.assign(victim, nearest(toHome.keys(), (i) => toHome.get(i)!.steps === WALK))
    const behind = street.walk(victim, TRAIL + 1)
    for (const t of this.thugs) {
      Object.assign(t, nearest(behind.keys(), (i) => behind.get(i)!.steps >= TRAIL && toHome.get(i)!.steps > WALK))
    }
  }

  protected get innocent(): boolean {
    return this.arrival === 'early' && this.robbed === 0
  }

  protected work(t: Figure, half: boolean): void {
    if (this.innocent) this.stalk(t, half)
    else if (t === this.thugs[0]) this.rob(t)
  }

  /** The boss grabs the money and runs, if it's within reach. */
  protected override react(t: Figure): boolean {
    const victim = this.victim!
    if (t !== this.thugs[0] || this.thugs.some((o) => o.carries) || !victim.up || apart(t, victim) !== 1 || apart(t, this.hero) === 1 || this.deterred) return false
    this.snatch(t, 'snatches')
    t.fleeing = true
    this.flee(t, true)
    return true
  }

  /** Follows the victim, and closes in once they're home. */
  private stalk(t: Figure, half: boolean): void {
    const victim = this.victim!
    const home = same(victim, this.street.scene)
    const path = apart(t, victim) > 1 ? this.pathBeside(t, victim) : null
    const steps = path?.slice(0, home ? undefined : Math.max(0, path.length + 1 - TRAIL)) ?? []
    const moved = this.follow(t, steps, half)
    if (home && t === this.thugs[0] && apart(t, victim) === 1) this.rob(t)
    else if (moved) this.note('thug', `${t.name} ${home ? 'closes in' : 'follows'}.`)
  }

  private rob(t: Figure): void {
    if (++this.robbed < ROBBERY) {
      this.note('thug', `${t.name} ${this.robbed === 1 ? `waves a ${t.weapon!.name} and demands money` : `grabs ${this.victim!.name} by the collar`}.`)
      return
    }
    this.snatch(t, 'takes')
    for (const o of this.thugs) o.fleeing = true
    this.alarm = this.panicked = true
  }

  private snatch(t: Figure, how: string): void {
    t.carries = 'the money'
    this.pop(t, 'Money!', false)
    this.note('thug', `${t.name} ${how} ${this.victim!.name}’s money and runs.`)
  }

  protected override victimActs(victim: Figure, halves: number): void {
    if (this.innocent) this.walkHome(victim)
    else super.victimActs(victim, halves)
  }

  private walkHome(victim: Figure): void {
    const { street } = this
    const home = Street.index(street.scene)
    // Shooting breaks out before anything is done: no time to look for the key.
    if (this.alarm && !this.deterred) this.flee(victim, false)
    else if (!same(victim, street.scene)) {
      const reached = street.walk(victim, Infinity, this.blocked(victim))
      if (reached.has(home) && this.follow(victim, this.pathTo(reached, home), true)) {
        this.note('victim', `${victim.name} ${same(victim, street.scene) ? 'stops at a door, looking for the key' : 'walks on'}.`)
      }
    } else if (this.deterred) {
      victim.gone = true
      this.note('victim', `${victim.name} gets home, and never knows.`)
    }
  }
}

/** Someone is beaten up, and the longer it lasts the worse it gets. */
export class Assault extends Crime {
  protected readonly gang = 'attackers'
  protected readonly goods = 0
  protected override readonly victimBest: number
  private threats = 0
  private blows = 0
  private extra = 0

  constructor(hero: Hero, street = makeStreet(), gang = randomGang(), arrival: Arrival = 'on time') {
    super(hero, street, [someone()], makeGang('attacker', gang, ['bat', 'chain']), arrival)
    const victim = this.victim!
    Object.assign(victim, street.scene)
    this.gather(this.thugs)
    this.victimBest = arrival === 'late' ? 1 : 3
    if (arrival === 'late') {
      victim.STUN.value = 6
      victim.BODY.value -= 5
      victim.prone = true
    }
    this.begin(`${this.premise}, ${apart(this.hero, victim)}" away.`)
  }

  get premise(): string {
    const who = this.victim!.name
    const they = this.thugs.length > 1 ? `${this.thugs.length} people` : 'someone'
    switch (this.arrival) {
      case 'early': return `${who} is cornered by ${they} with a grudge`
      case 'on time': return `${who} is being beaten up`
      case 'late': return `${who} has been beaten up, and is lying in an alley`
    }
  }

  protected get innocent(): boolean {
    return this.arrival === 'early' && this.blows === 0
  }

  protected work(t: Figure, half: boolean): void {
    const victim = this.victim!
    const boss = t === this.thugs[0]
    if (this.arrival === 'early' && this.threats < THREATS) {
      if (boss) this.note('thug', `${t.name} ${++this.threats === 1 ? `backs ${victim.name} against a wall` : `swings a ${t.weapon!.name}`}.`)
      return
    }
    if (victim.out && (victim.dying || ++this.extra > GRUDGE)) {
      for (const o of this.thugs) o.fleeing = true
      this.note('thug', `“That’ll do,” says ${t.name}.`)
      return
    }
    if (apart(t, victim) > 1) {
      const path = this.pathBeside(t, victim)
      if (!path || !this.follow(t, path, true) || half || apart(t, victim) > 1) return
    }
    this.blows++
    this.useWeapon(t, victim)
  }
}

/** A shop's back door, somebody at the lock, and somebody keeping watch. Nobody is in danger but the hero and the burglars. */
export class Burglary extends Crime {
  protected readonly gang = 'burglars'
  protected readonly goods: number
  protected override scatter = true
  private readonly lookout: Figure | null
  private done: number

  constructor(hero: Hero, street = makeStreet(), gang = randomGang(), arrival: Arrival = 'on time') {
    super(hero, street, [], makeGang('burglar', gang, ['pistol', 'knife']), arrival)
    this.gather(this.thugs)
    this.lookout = gang > 1 ? this.thugs[gang - 1] : null
    this.goods = gang - Number(gang > 1)
    this.done = arrival === 'early' ? 0 : LOCK
    if (this.lookout) Object.assign(this.lookout, this.mouthOfAlley())
    if (arrival !== 'early') this.fillBags()
    this.begin(`${this.premise}, ${apart(this.hero, street.scene)}" away.${this.lookout && arrival !== 'late' ? ` ${this.lookout.name} is keeping watch.` : ''}`)
  }

  get premise(): string {
    const { length } = this.thugs
    const [who, are] = length > 1 ? [`${length} burglars`, 'are'] : ['a burglar', 'is']
    switch (this.arrival) {
      case 'early': return `${who} ${are} at the back door of a shop`
      case 'on time': return `${who} ${are} emptying a shop`
      case 'late': return `${who} ${are} leaving a shop with bags of loot`
    }
  }

  private mouthOfAlley(): Hex {
    const reached = [...this.street.walk(this.street.scene, 8)].filter(([i]) => this.street.tile(Street.at(i)) === 'alley' && !this.at(Street.at(i)))
    return reached.length ? Street.at(reached.reduce((a, b) => (b[1].steps > a[1].steps ? b : a))[0]) : this.lookout!
  }

  private fillBags(): void {
    for (const t of this.thugs) if (t !== this.lookout) t.carries = 'a bag of loot'
  }

  protected get innocent(): boolean {
    return this.done < LOCK
  }

  protected work(t: Figure): void {
    if (t !== this.thugs[0]) return
    this.done++
    if (this.done < LOCK) this.note('thug', `${t.name} works at the lock.`)
    else if (this.done === LOCK) {
      this.fillBags()
      this.note('thug', `${t.name} gets the door open.`)
    } else if (this.done < LOCK + LOADING) this.note('thug', `${t.name} fills a bag.`)
    else {
      for (const o of this.thugs) o.fleeing = true
      this.note('thug', `“Let’s go,” says ${t.name}.`)
    }
  }
}

/** Drugs for cash. Once disturbed the buyer runs, and the dealers shoot. */
export class Deal extends Crime {
  protected readonly gang = 'dealers'
  protected readonly goods = 2
  protected override scatter = true
  private readonly buyer: Figure
  private done: number

  constructor(hero: Hero, street = makeStreet(), gang = randomGang(), arrival: Arrival = 'on time') {
    const dealers = makeGang('dealer', Math.max(1, gang - 1), ['pistol'])
    const buyer = makeThug(dealers.length + 2, 'the buyer', false, 'knife')
    super(hero, street, [], [...dealers, buyer], arrival)
    this.buyer = buyer
    this.gather(this.thugs)
    dealers[0].carries = 'the drugs'
    buyer.carries = 'the cash'
    this.done = arrival === 'early' ? 0 : HAGGLING - 2
    this.begin(`${this.premise}, ${apart(this.hero, street.scene)}" away.`)
  }

  get premise(): string {
    switch (this.arrival) {
      case 'early': return 'a drug deal is about to go down'
      case 'on time': return 'drugs are changing hands'
      case 'late': return 'a drug deal is breaking up'
    }
  }

  protected readonly innocent = false

  protected work(t: Figure): void {
    if (t !== this.thugs[0]) return
    this.done++
    const { buyer } = this
    if (this.done < HAGGLING - 1) this.note('thug', `${t.name} haggles over the price.`)
    else if (this.done < HAGGLING) this.note('thug', `${buyer.name} counts out the cash.`)
    else {
      ;[t.carries, buyer.carries] = [buyer.carries, t.carries]
      for (const o of this.thugs) o.fleeing = true
      this.note('thug', `${t.name} takes the cash and hands over the drugs. They go their own ways.`)
    }
  }

  protected override react(t: Figure): boolean {
    if (t === this.buyer) t.fleeing = true
    return false
  }
}

export const CRIMES: Record<CrimeKind, new (hero: Hero, street?: Street, gang?: number, arrival?: Arrival) => Encounter> = {
  mugging: Mugging, assault: Assault, burglary: Burglary, deal: Deal,
}
