/** The end of the night: a supervillain in the street, and someone in the way. */
import { hitChance } from '../engine/combat/optimal'
import type { Hero } from '../engine/hero'
import { judgeVictim, someone, sumUp } from './crimes'
import { Encounter, type MoveOption, type Result, sentence } from './encounter'
import { Figure, goesHigh } from './figure'
import { type Hex, apart } from './hex'
import { outlook } from './odds'
import { Street, makeStreet } from './street'

/** Turns before the villain has had enough, and leaves. */
export const PATIENCE = 8
/** What it's worth to have to move first, and attack only in the next phase. */
const LATER = 0.5

export class Showdown extends Encounter {
  protected readonly gang = 'villains'
  readonly villain: Figure

  constructor(hero: Hero, villain: Hero, street = makeStreet()) {
    const foe = new Figure(2, 'thug', villain)
    super(hero, street, [someone()], [foe])
    this.villain = foe
    // In the open, in the middle of the street, with someone caught a little way off.
    const open = street.walk(street.arrival)
    const nearest = (to: Hex): Hex => [...open.keys()].map(Street.at).filter((h) => !this.at(h))
      .reduce((a, b) => (apart(b, to) < apart(a, to) ? b : a))
    Object.assign(foe, nearest({ x: 20, y: street.arrival.y }))
    Object.assign(this.victim!, nearest({ x: street.arrival.x === 0 ? 17 : 23, y: street.arrival.y - 2 }))
    this.alarm = true
    this.begin(`${this.premise}, ${apart(this.hero, foe)}" away. ${this.victim!.name} is caught in the open.`)
  }

  get premise(): string {
    return `${this.villain.name} is tearing up the street`
  }

  protected victimActs(victim: Figure, halves: number): void {
    this.flee(victim, halves < 2)
  }

  /** How much good each attack does on average against the hero, from so far away, best first. */
  private best(f: Figure, distance: number): { attack: ReturnType<Encounter['attacksFrom']>[number]; worth: number } | null {
    const all = this.attacksFrom(f, distance).map((attack) => {
      const { needs } = this.aim(f, this.hero, attack)
      const spent = attack.enduranceCost > f.END.value ? 0.5 : 1
      return { attack, worth: spent * hitChance(needs) * outlook(attack, { power: attack.damageClass, pull: false }, this.hero, needs).harm }
    })
    return all.length ? all.reduce((a, b) => (b.worth > a.worth ? b : a)) : null
  }

  protected foeActs(f: Figure, halves: number): void {
    const { hero } = this
    if (this.turn > PATIENCE) {
      f.gone = true
      this.note('thug', `“This is getting us nowhere,” says ${f.name}, and is gone.`)
      return
    }
    const gap = apart(f, hero) - 1
    const now = this.sees(f, hero) ? this.best(f, gap) : null
    const close = this.best(f, 0)
    const moves = this.movesOf(f, halves)
    // Too tired to hit as hard as they'd like: a breather, if it can be had.
    const cost = close?.attack.enduranceCost ?? 0
    if (halves > 1 && cost > f.END.value && !f.recovering) {
      this.stopToRecover(f)
      return
    }
    // Close in for something better, if half a move will do it and there's time to follow up.
    const near = this.nearest(f, moves, halves > 1)
    if (near) {
      const there = this.sees(near.h, hero) ? this.best(f, apart(near.h, hero) - 1) : null
      const follow = near.option.pace === 'half' && halves > 1
      if ((there?.worth ?? 0) * (follow ? 1 : LATER) > (now?.worth ?? 0) + 0.01 || !now) {
        this.go(f, near.h, near.option)
        if (!follow) return
        const next = this.sees(f, hero) ? this.best(f, apart(f, hero) - 1) : null
        if (next) this.hit(f, next.attack)
        return
      }
    }
    if (now) this.hit(f, now.attack)
    else this.note('thug', `${f.name} waits.`)
  }

  private hit(f: Figure, attack: ReturnType<Encounter['attacksFrom']>[number]): void {
    this.strike(f, this.hero, attack, { power: attack.damageClass, pull: false })
  }

  /** The move that ends nearest the hero: with time left to attack, if one gets beside them; never at non-combat speed. */
  private nearest(f: Figure, moves: Map<number, MoveOption>, half: boolean): { h: Hex; option: MoveOption } | null {
    const steps = this.street.walk(this.hero)
    const cost = (h: Hex) => (f.ways.some(goesHigh) ? apart(h, this.hero) : steps.get(Street.index(h))?.steps ?? Infinity)
    let best: { h: Hex; option: MoveOption } | null = null
    let least = cost(f)
    for (const [i, option] of moves) {
      if (option.pace === 'non-combat') continue
      const h = Street.at(i)
      const c = cost(h) - (half && option.pace === 'half' ? 0.5 : 0)
      if (c < least) [best, least] = [{ h, option }, c]
    }
    return best
  }

  protected judge(): Result {
    const { hero, villain } = this
    const lines: Result['lines'] = []
    const add = (points: number, text: string) => lines.push({ points, text: sentence(text) })
    judgeVictim(this.victim!, add)
    if (!villain.out) add(0, `${villain.name} got away.`)
    else if (villain.status() === 'dead') add(-2, `${villain.name} is dead.`)
    else if (villain.dying) add(4, `${villain.name} is beaten, but badly hurt.`)
    else add(7, `${villain.name} is beaten.`)
    return sumUp(hero, lines, 10)
  }
}
