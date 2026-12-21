/** One-on-one HERO System combat. Port of hero/combat/Combat.java. */
import { charAt } from '../java'
import { CombatHero } from './combatHero'
import { Narration } from './narration'

export class Combat {
  /** Higher DEX; acts first in a segment on ties. */
  hero1: CombatHero
  hero2: CombatHero
  victor: CombatHero | null = null
  vanquished: CombatHero | null = null
  narration: Narration
  /** Segment 1-12; combat starts on 12. */
  phase = 12
  round = 1
  /** Heroes still to act this segment; null before the first action. */
  private heroesThisSegment: CombatHero[] | null = null

  constructor(a: CombatHero, b: CombatHero, narration = new Narration()) {
    this.narration = narration
    if (a.name === b.name) {
      a.name += '1'
      b.name += '2'
    }
    // order by DEX, first hero wins ties
    if (a.DEX.value >= b.DEX.value) {
      this.hero1 = a
      this.hero2 = b
    } else {
      this.hero1 = b
      this.hero2 = a
    }
    const { hero1, hero2 } = this
    hero1.target = hero2
    hero2.target = hero1
    hero1.commentStream = hero2.commentStream = narration
    hero1.combat = hero2.combat = this
    hero2.x = 1
    hero1.direction = 1
    hero2.direction = -1
    // first letter that tells the two names apart
    let letter = 0
    while (charAt(hero1.name, letter) === charAt(hero2.name, letter)) ++letter
    hero1.idOffset = hero2.idOffset = letter
  }

  includes(h: CombatHero): boolean {
    return h === this.hero1 || h === this.hero2
  }

  /** True once someone is down (announces the winner the first time). */
  finished(): boolean {
    if (this.victor != null && this.vanquished != null) return true
    if (!this.hero2.isActive()) {
      this.victor = this.hero1
      this.vanquished = this.hero2
      this.narration.println(`${this.victor.name} wins!`)
    }
    if (!this.hero1.isActive()) {
      this.victor = this.hero2
      this.vanquished = this.hero1
      this.narration.println(`${this.victor.name} wins!`)
    }
    return this.victor != null && this.vanquished != null
  }

  /** Runs the next single character action. */
  nextAction(): void {
    if (this.finished()) return
    if (this.heroesThisSegment == null) this.heroesThisSegment = [this.hero1, this.hero2]
    while (this.heroesThisSegment.length === 0) {
      if (++this.phase > 12) {
        this.hero1.recover()
        this.hero2.recover()
        this.phase = 1
        ++this.round
      }
      if (this.hero1.actsOnPhase(this.phase)) this.heroesThisSegment.push(this.hero1)
      if (this.hero2.actsOnPhase(this.phase)) this.heroesThisSegment.push(this.hero2)
    }
    this.narration.header(this.round, this.phase)
    this.heroesThisSegment.shift()!.act()
  }

  /** Runs through the end of segment 12. */
  nextRound(): void {
    do this.nextAction()
    while ((this.phase < 12 || this.heroesThisSegment!.length > 0) && !this.finished())
  }

  /** Runs through the end of a round divisible by 5 ("Fight Turn"). */
  nextTurn(): void {
    do this.nextRound()
    while (this.round % 5 !== 0 && !this.finished())
  }

  /** Runs to the end (with a safety cap). */
  run(maxActions = 5000): void {
    for (let i = 0; i < maxActions && !this.finished(); i++) this.nextAction()
  }
}
