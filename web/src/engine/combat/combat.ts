/** One-on-one HERO System combat. Port of hero/combat/Combat.java. */
import { isSpace } from '../java'
import { CombatHero, LEARNED_ATTACK } from './combatHero'
import { type HexPosition, Narration } from './narration'
import { look, senseDanger, UNNOTICED } from './perception'

/** Picks the letter of each name that marks the hero in the action frames
 * (CombatHero.idOffset): the first letter where the names differ. If one name
 * starts the other ("Flash", "Flash II"), the shorter uses its last letter and
 * the longer its first non-space letter past the shared part ("h", "I").
 * (The original ran off the end of the shorter name and threw.) */
function setFrameLetters(a: CombatHero, b: CombatHero): void {
  const shared = Math.min(a.name.length, b.name.length)
  let i = 0
  while (i < shared && a.name[i] === b.name[i]) ++i
  if (i < shared) {
    a.idOffset = b.idOffset = i
    return
  }
  const [short, long] = a.name.length < b.name.length ? [a, b] : [b, a]
  short.idOffset = Math.max(short.name.length - 1, 0)
  while (i < long.name.length - 1 && isSpace(long.name[i])) ++i
  long.idOffset = i
}

export class Combat {
  /** Higher DEX; acts first in a segment on ties. */
  hero1: CombatHero
  hero2: CombatHero
  victor: CombatHero | null = null
  vanquished: CombatHero | null = null
  /** Both heroes went down in the same action, so nobody won. */
  draw = false
  narration: Narration
  /** Segment 1-12; combat starts on 12. */
  phase = 12
  round = 1
  /** Heroes still to act this segment; null before the first action. */
  private heroesThisSegment: CombatHero[] | null = null
  /** Whoever noticed the other first, until they have taken their free action. */
  opening: CombatHero | null = null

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
    setFrameLetters(hero1, hero2)
  }

  /** Starts the fight apart, instead of side by side: as far away as the
   * first of the two to notice the other does so. They get a free action
   * before the usual order begins, and surprise the other if they attack from
   * farther off than the other would notice them, and no Danger Sense warns
   * them. Until the other notices them, the other does nothing. They do if
   * hit, or attacked hand to hand, or once the opponent comes that close; or
   * on another Perception roll, made each turn and whenever a shot misses
   * them (easier each time). The rules give Perception rolls but no such
   * timetable. */
  meet(): void {
    const { hero1, hero2 } = this
    const [see1, see2] = [look(hero1, hero2), look(hero2, hero1)]
    const [first, second, sees, seen] = see1.distance >= see2.distance
      ? [hero1, hero2, see1, see2] : [hero2, hero1, see2, see1]
    const gap = Math.max(0, sees.distance)
    const [left, right] = hero1.direction > 0 ? [hero1, hero2] : [hero2, hero1]
    right.x = left.x + gap + 1
    if (sees.distance === seen.distance) {
      this.narration.println(sees.distance === UNNOTICED
        ? `${first.name} (${sees.rolls}) and ${second.name} (${seen.rolls}) run into each other.`
        : `${first.name} (${sees.rolls}) and ${second.name} (${seen.rolls}) notice each other ${gap}" apart.`)
      return
    }
    this.opening = first
    const danger = senseDanger(second, seen.hidden)
    if (!danger?.success) second.noticesWithin = seen.distance
    this.narration.println(`${first.name} (${sees.rolls}) notices ${second.name} from ${gap}" away, and gets a free action. `
      + `${second.name} (${seen.rolls}) ${seen.distance === UNNOTICED ? 'has no idea' : `would notice ${first.name} within ${seen.distance}"`}.`
      + (danger ? ` ${second.name}'s Danger Sense (${danger.rolls}) ${danger.success ? 'warns them, so they can\'t be surprised' : 'fails'}.` : ''))
  }

  includes(h: CombatHero): boolean {
    return h === this.hero1 || h === this.hero2
  }

  /** True once someone is down (announces the result the first time). An
   * attacker can knock themselves out overspending END on the blow that fells
   * the opponent: that is a draw. (The original declared both the winner.) */
  finished(): boolean {
    if (this.victor != null || this.draw) return true
    const down2 = !this.hero2.isActive()
    const down1 = !this.hero1.isActive()
    if (down1 && down2) {
      this.draw = true
      this.narration.println("It's a draw!")
    } else if (down1 || down2) {
      this.victor = down2 ? this.hero1 : this.hero2
      this.vanquished = down2 ? this.hero2 : this.hero1
      this.narration.println(`${this.victor.name} wins!`)
    }
    return down1 || down2
  }

  /** Runs the next single character action. */
  nextAction(): void {
    if (this.finished()) return
    if (this.opening) {
      this.perform(this.opening)
      this.opening = null
      this.heroesThisSegment = [this.hero1, this.hero2]
      return
    }
    if (this.heroesThisSegment == null) this.heroesThisSegment = [this.hero1, this.hero2]
    while (this.heroesThisSegment.length === 0) {
      if (++this.phase > 12) {
        this.hero1.recover()
        this.hero2.recover()
        // once a turn, those who haven't noticed the opponent look again
        for (const h of [this.hero1, this.hero2]) if (h.unaware) this.narration.println(h.lookAgain())
        // after a full turn of watching the opponent (the first is only
        // segment 12), those using Learned Attack may see how often they act
        for (const [h, other] of [[this.hero1, this.hero2], [this.hero2, this.hero1]]) {
          if (this.round === 1 || h.actionChoice !== LEARNED_ATTACK || h.unaware || !h.isActive() || !other.isActive()) continue
          const line = h.knowledge.afterTurn(h, other)
          if (line) this.narration.println(line)
        }
        this.phase = 1
        ++this.round
      }
      if (this.hero1.actsOnPhase(this.phase)) this.heroesThisSegment.push(this.hero1)
      if (this.hero2.actsOnPhase(this.phase)) this.heroesThisSegment.push(this.hero2)
    }
    this.perform(this.heroesThisSegment.shift()!)
  }

  private perform(actor: CombatHero): void {
    this.narration.header(this.round, this.phase)
    this.narration.beginAction(this.round, this.phase, actor.name, this.positions())
    actor.act()
    if (this.heroesThisSegment?.length === 0) for (const h of [this.hero1, this.hero2]) h.finishRecovery()
    this.narration.endAction(this.positions())
    // anyone unaware notices an opponent who has come close enough
    const gap = Math.abs(this.hero1.x - this.hero2.x) - 1
    for (const [h, other] of [[this.hero1, this.hero2], [this.hero2, this.hero1]]) {
      if (!h.unaware || gap > h.noticesWithin || !h.isActive()) continue
      h.noticesWithin = Infinity
      this.narration.println(`${h.name} notices ${other.name}, now ${gap}" away.`)
    }
  }

  /** Whether a hero is still to act in the current segment. */
  actsLaterThisSegment(h: CombatHero): boolean {
    return this.heroesThisSegment?.includes(h) ?? false
  }

  /** Both heroes' current hexes. */
  positions(): HexPosition[] {
    return [this.hero1, this.hero2].map((h) => ({
      name: h.name,
      x: h.x,
      status: h.status(),
      STUN: h.STUN.value,
      BODY: h.BODY.value,
      END: h.END.value,
      shielded: h.shielded,
      prone: h.prone,
      hovering: h.hovering,
      swinging: h.swinging,
    }))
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
