/** What a hero has worked out about their opponent, for Learned Attack: the
 * same choice as Optimal Attack, but made from what the hero believes rather
 * than from the opponent's character sheet.
 *
 * A hero starts by assuming the opponent is like themselves: as hard to hit,
 * as tough, and armed as they are. What the fight shows corrects that:
 *
 * - Attacking, hit or miss, shows how hard the opponent is to hit; a hit also
 *   shows how well they stand up to that kind of attack. The hero takes it in
 *   on a successful roll.
 * - Being attacked shows that attack for what it is, with no roll, and on a
 *   successful roll how agile (or strong-willed) the attacker is.
 *
 * The roll is Tactics for those who have it, otherwise an INT Roll, 9 + INT/5
 * (5th Edition Revised, p. 72 and 37). The rules leave what a character can
 * tell about an opponent to the GM; the closest they come is Analyze (p. 49),
 * a roll to learn how good an opponent is, which nobody in the rosters has.
 *
 * Assuming the opponent is like oneself has a trap: a tough hero expects
 * their attacks to bounce off, and an attack never tried is never found to
 * work. So a hero whose best attack is getting nowhere tries one against a
 * defense they haven't yet seen tested, if it could do better (see
 * optimalAttack).
 *
 * - Seeing the opponent move shows that way of moving, with no roll. Until
 *   the first, the hero expects them to move as the hero can.
 * - Watching the opponent through a full turn shows how often they act (their
 *   Speed), on a successful roll at the end of it. Until then the hero
 *   expects them to act as often as the hero does.
 *
 * Always in plain sight: where the opponent is, how much STUN and BODY they
 * have left, and whether they are stunned or down. */
import type { Hero } from '../hero'
import { attackRoll } from '../rng'
import { Attack, type Move, TARGET_ECV } from './actions'
import type { CombatHero } from './combatHero'
import { type Defense, defenseName, isResistant, nonResistant, perDefense } from './defense'
import { perceptionOf } from './perception'
import { MovementPower } from './powers'

/** The roll to take in what the fight shows: Tactics if the hero has it, else an INT Roll. */
export function tacticsOf(hero: Hero): { roll: number; skill: 'Tactics' | 'INT Roll' } {
  for (const p of hero.powers) {
    // "Paramedic, Security Systems, Tactics 14-"
    const m = /\btactics\b.*?(\d+)-/i.exec(p.text)
    if (m) return { roll: Number(m[1]), skill: 'Tactics' }
  }
  return { roll: perceptionOf(hero), skill: 'INT Roll' }
}

/** One opponent's attack as the hero expects it, with the skill levels usable with it. */
export interface KnownAttack {
  attack: Attack
  levels: { free: number; OCVOnly: number; DCVOnly: number }
}

export class Knowledge {
  /** How agile the opponent is: their DEX, and so their OCV and DCV. */
  agility = false
  /** How strong-willed: their EGO, and so their ECV. */
  will = false
  /** How much it takes to stun them: their CON. */
  grit = false
  /** Which kinds of defense (and damage reduction) the hero has seen tested. */
  defenses: boolean[] = perDefense().map(() => false)
  /** The opponent's attacks seen so far, by name. */
  attacks = new Set<string>()
  /** The opponent's ways of moving seen so far. */
  moves = new Set<MovementPower>()
  /** How often the opponent acts: their Speed. */
  speed = false

  /** How far the hero expects the opponent can go in a full and a half move:
   * by the ways of moving seen so far, or until the first, as far as the hero can. */
  movement(hero: CombatHero, foe: CombatHero): { full: number; half: number } {
    const from = this.moves.size > 0 ? foe : hero
    let full = 0
    for (const p of from.parsedPowers) {
      if (p instanceof MovementPower && p.charges !== 0 && (from === hero || this.moves.has(p))) full = Math.max(full, p.distance)
    }
    return { full, half: Math.floor((full + 1) / 2) }
  }

  /** The opponent's Speed as the hero expects it: their own, until learned. */
  speedOf(hero: CombatHero, foe: CombatHero): number {
    return this.speed ? foe.SPD.value : hero.SPD.value
  }

  /** The hero sees the opponent move. Returns the line for the log, if it is news. */
  sawMove(hero: CombatHero, foe: CombatHero, move: Move): string | null {
    const power = move.original
    if (!(power instanceof MovementPower) || this.moves.has(power)) return null
    this.moves.add(power)
    return `${hero.name} sees ${foe.name}'s ${power.distance}" ${power.name}.`
  }

  /** At the end of a full turn spent watching the opponent: a roll to take
   * in how often they act. */
  afterTurn(hero: CombatHero, foe: CombatHero): string | null {
    if (this.speed) return null
    return this.roll(hero, foe, ['how often they act'], () => (this.speed = true))
  }

  /** The opponent as the hero believes them to be: the real one, with
   * whatever is still unknown replaced by the hero's own. With `hopeful`,
   * defenses not yet tested are taken to be none at all. */
  view(hero: CombatHero, foe: CombatHero, hopeful = false): CombatHero {
    const seen = Object.create(foe) as CombatHero
    const set = (key: string, value: unknown) => Object.defineProperty(seen, key, { value })
    if (!this.agility) set('DEX', hero.DEX)
    if (!this.will) set('EGO', hero.EGO)
    if (!this.grit) set('CON', hero.CON)
    for (const key of ['defenses', 'stunReductions', 'bodyReductions'] as const) {
      set(key, foe[key].map((value, d) => (this.defenses[d] ? value : hopeful ? 0 : hero[key][d])))
    }
    return seen
  }

  /** The attacks the hero expects from the opponent: those seen so far, or
   * until the first, the hero's own. */
  expected(hero: CombatHero, foe: CombatHero): KnownAttack[] {
    const from = this.attacks.size > 0 ? foe : hero
    return from.actionsVector
      .filter((a): a is Attack => a instanceof Attack && a.chargesLeft() !== 0 && (from === hero || this.attacks.has(a.name)))
      .map((attack) => ({ attack, levels: from.levelsFor(attack) }))
  }

  /** What the hero can learn from attacking the opponent like this. */
  private fromAttacking(attack: Attack, hit: boolean): { learn: () => void; what: string[] } {
    const what: string[] = []
    const learn: (() => void)[] = []
    const mental = attack.target === TARGET_ECV
    if (mental ? !this.will : !this.agility) {
      what.push(mental ? 'how strong-willed they are' : 'how hard they are to hit')
      learn.push(() => (mental ? (this.will = true) : (this.agility = true)))
    }
    if (hit) {
      // a Killing Attack's STUN is also reduced by the ordinary defense
      const kinds: Defense[] = attack.isKilling && isResistant(attack.defense)
        ? [attack.defense, nonResistant(attack.defense)] : [attack.defense]
      if (kinds.some((d) => !this.defenses[d]) || !this.grit) {
        what.push(`how they stand up to attacks against ${defenseName(attack.defense)}`)
        learn.push(() => {
          for (const d of kinds) this.defenses[d] = true
          this.grit = true
        })
      }
    }
    return { learn: () => learn.forEach((l) => l()), what }
  }

  /** After the hero attacks: a roll to take in what it showed. Returns the
   * line for the log, or null if there was nothing new to learn. */
  afterAttacking(hero: CombatHero, foe: CombatHero, attack: Attack, hit: boolean): string | null {
    const { learn, what } = this.fromAttacking(attack, hit)
    if (what.length === 0) return null
    return this.roll(hero, foe, what, learn)
  }

  /** After the hero is attacked: they now know that attack, and on a roll
   * how agile or strong-willed the attacker is. */
  afterBeingAttacked(hero: CombatHero, foe: CombatHero, attack: Attack): string | null {
    this.attacks.add(attack.name)
    const mental = attack.target === TARGET_ECV
    if (mental ? this.will : this.agility) return null
    return this.roll(hero, foe, [mental ? 'how strong-willed they are' : 'how agile they are'],
      () => (mental ? (this.will = true) : (this.agility = true)))
  }

  private roll(hero: CombatHero, foe: CombatHero, what: string[], learn: () => void): string {
    const { roll: needs, skill } = tacticsOf(hero.written)
    const roll = attackRoll()
    const success = roll <= needs
    if (success) learn()
    return `${hero.name} sizes up ${foe.name} (${skill} ${needs}-, rolls ${roll}): `
      + (success ? `learns ${what.join(', and ')}.` : 'learns nothing.')
  }
}
