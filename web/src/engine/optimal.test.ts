/** Optimal Attack: the damage odds, the defense arithmetic, and whether the
 * strategy actually fights better. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { type Action, Attack, Damage } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero, OPTIMAL_ATTACK, RANDOM_ACTION } from './combat/combatHero'
import { DEFENSES, ENERGY_DEFENSE, PHYSICAL_DEFENSE, perDefense } from './combat/defense'
import { afterDefenses, blowOdds, hitChance, optimalAttack, rolled } from './combat/optimal'
import { ActionPower, AttackPower, MovementPower, SkillLevels } from './combat/powers'
import { SamBellParser } from './parser/samBell'
import { mulberry32, setRandomSource } from './rng'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)

function mean(d: Map<number, number>, of: (stun: number, body: number) => number): number {
  let m = 0
  for (const [key, p] of d) m += p * of(Math.floor(key / 4096), key % 4096)
  return m
}

describe('damage odds', () => {
  it('match the averages for normal dice', () => {
    const d = rolled(6, false, false)
    expect(mean(d, () => 1)).toBeCloseTo(1, 12)
    expect(mean(d, (s) => s)).toBeCloseTo(21, 9) // 3.5 a die
    expect(mean(d, (_, b) => b)).toBeCloseTo(6, 9) // 1 BODY a die
  })

  it('match the averages for killing dice', () => {
    // 2d6K: BODY 7 on average, STUN multiplier (1d6-1, at least 1) 16/6 on average
    const d = rolled(6, true, false)
    expect(mean(d, (_, b) => b)).toBeCloseTo(7, 9)
    expect(mean(d, (s) => s)).toBeCloseTo(7 * 16 / 6, 9)
  })

  it('give 3d6 hit chances', () => {
    expect(hitChance(10)).toBeCloseTo(0.5, 12)
    expect(hitChance(-5)).toBeCloseTo(1 / 216, 12) // 3 always hits
    expect(hitChance(25)).toBeCloseTo(215 / 216, 12) // 18 always misses
  })
})

describe('defense arithmetic', () => {
  it('matches what takeDamage does, damage reduction included', () => {
    setRandomSource(mulberry32(7))
    // heroes with damage reduction, and some without
    const targets = heroes.filter((h) => /Damage Reduction/.test(h.powers.map((p) => p.text).join())).slice(0, 2)
      .concat(heroes.slice(0, 3)).map((h) => new CombatHero(h))
    expect(targets.length).toBe(5)
    for (const target of targets) {
      for (let i = 0; i < 300; i++) {
        const defense = DEFENSES[i % DEFENSES.length]
        const killing = i % 3 === 0
        const damage = new Damage(2 + (i % 15), defense, killing)
        damage.setKnockback(-1)
        const expected = afterDefenses(target, damage.STUN, damage.BODY, defense, killing)
        const stun = target.STUN.value
        const body = target.BODY.value
        target.takeDamage(damage)
        expect([stun - target.STUN.value, body - target.BODY.value]).toEqual(expected)
        target.STUN.value = stun
        target.BODY.value = body
        target.stunned = false
      }
    }
    setRandomSource(Math.random)
  })
})

/** A hero with no defenses or damage reduction, to keep the sums easy. */
function undefended(index: number): CombatHero {
  const h = new CombatHero(heroes[index])
  h.defenses = perDefense()
  h.stunReductions = perDefense()
  h.bodyReductions = perDefense()
  return h
}

describe('stun and knockout odds', () => {
  it('match a case worked by hand', () => {
    // 1d6 against CON 3, STUN 6, BODY 10: a 6 knocks out, a 4 or 5 stuns
    const target = undefended(0)
    target.CON.value = 3
    target.STUN.value = 6
    target.BODY.value = 10
    const blow = blowOdds(new Attack('jab', 1, 0), 1, target)
    expect(blow.down).toBeCloseTo(1 / 6, 12)
    expect(blow.stun).toBeCloseTo(2 / 6, 12)
    expect(blow.harm).toBeCloseTo((1 + 2 + 3 + 4 + 5 + 6) / 36, 12) // the roll over 6 STUN
  })

  it('match what takeDamage does to a real character', () => {
    setRandomSource(mulberry32(11))
    const target = new CombatHero(heroes[0])
    const attack = new Attack('blast', 12, 0)
    target.STUN.value = 30 // already hurt, so a knockout is possible
    const blow = blowOdds(attack, 12, target)
    const [stun, body] = [target.STUN.value, target.BODY.value]
    const trials = 20000
    let down = 0
    let stunned = 0
    for (let i = 0; i < trials; i++) {
      const damage = attack.damage()
      damage.setKnockback(-1)
      target.takeDamage(damage)
      if (!target.isActive()) down++
      else if (target.stunned) stunned++
      target.STUN.value = stun
      target.BODY.value = body
      target.stunned = false
    }
    setRandomSource(Math.random)
    expect(blow.down).toBeGreaterThan(0.05)
    expect(blow.stun).toBeGreaterThan(0.05)
    expect(Math.abs(down / trials - blow.down)).toBeLessThan(0.01)
    expect(Math.abs(stunned / trials - blow.stun)).toBeLessThan(0.01)
  })
})

describe('Optimal Attack', () => {
  it('spends levels on damage rather than DCV when that may stop the return attack', () => {
    // The hero punches for 2d6 and has 4 levels: each adds 1/2d6, or 1 DCV.
    // The opponent gets one 6d6 punch back, enough to flatten the hero.
    function levelsAgainst(foeSTUN: number, foeCON: number) {
      const hero = undefended(0)
      const foe = undefended(1)
      const punch = (h: CombatHero) => h.actionsVector.find((a): a is Attack => a instanceof Attack && a.original === h.strength)!
      hero.DEX.value = foe.DEX.value = 18
      hero.SPD.value = 2 // acts on 6 and 12; the opponent on 4, 8 and 12
      foe.SPD.value = 3
      new Combat(hero, foe)
      const levels = new SkillLevels()
      levels.value = 4
      hero.parsedPowers = [levels]
      foe.parsedPowers = []
      foe.actionsVector = [punch(foe)]
      punch(hero).damageClass = 2
      punch(foe).damageClass = 6
      hero.STUN.value = 10
      foe.stance.DCV = -16 // DCV -10: the hero can hardly miss, so OCV is no use
      foe.BODY.value = 100
      foe.STUN.value = foeSTUN
      foe.CON.value = foeCON
      const best = optimalAttack(hero, [punch(hero)])!
      return { DCV: best.DCVLevels, damage: best.damageLevels }
    }
    // no blow can stun or knock out: better to be hard to hit
    expect(levelsAgainst(1000, 100)).toEqual({ DCV: 4, damage: 0 })
    // 4d6 knocks out a STUN 14 opponent more often than not
    expect(levelsAgainst(14, 100)).toEqual({ DCV: 0, damage: 4 })
    // 4d6 nearly always stuns a CON 10 opponent, costing them that punch
    expect(levelsAgainst(1000, 10)).toEqual({ DCV: 0, damage: 4 })
  })

  describe('against an opponent who can only punch', () => {
    /** A hero with a 6d6 blast who flies, next to (or `gap` hexes from) one who runs and punches for 6d6. */
    function duel(flight: number, run: number, gap = 0) {
      const hero = undefended(0)
      const foe = undefended(1)
      hero.DEX.value = foe.DEX.value = 18
      hero.SPD.value = 2 // acts on 6 and 12; the opponent on 4, 8 and 12
      foe.SPD.value = 3
      const combat = new Combat(hero, foe) // the hero at hex 0, facing right
      foe.x = gap + 1
      const blast = Object.assign(new AttackPower('blast'), { damageClass: 6, range: 30, defense: ENERGY_DEFENSE })
      hero.parsedPowers = [new MovementPower('Flight', flight)]
      hero.actionsVector = [...hero.actionsVector.filter((a) => !(a instanceof Attack)), blast.getAction()]
      hero.calculateRange()
      foe.parsedPowers = [new MovementPower('Run', run)]
      foe.actionsVector = foe.actionsVector.filter((a) => !(a instanceof Attack) || a.original === foe.strength)
      foe.actionsVector.forEach((a) => a instanceof Attack && (a.damageClass = 6))
      hero.actionChoice = OPTIMAL_ATTACK
      hero.act()
      return { hero, combat }
    }

    it('backs just out of reach before shooting, if faster', () => {
      // the opponent half-moves 3 hexes, so 4 is far enough, and costs no range penalty
      const { hero, combat } = duel(20, 6)
      expect(hero.x).toBe(-4)
      expect(combat.narration.text).toContain('blast')
    })

    it('holds its ground if the opponent is as fast', () => {
      const { hero, combat } = duel(20, 20)
      expect(hero.x).toBe(0)
      expect(combat.narration.text).toContain('needs')
    })

    it('comes in from long range, but not within reach', () => {
      // from 12 hexes to 4: no range penalty from there, and the opponent half-moves only 3
      const { hero, combat } = duel(20, 6, 12)
      expect(hero.x).toBe(8)
      expect(combat.narration.text).not.toContain('needs')
    })
  })

  it('dodges an attack, then strikes when the opponent cannot answer', () => {
    // The hero (SPD 5) acts on 3, 5, 8, 10 and 12; the opponent (SPD 2) on 6 and 12,
    // with an 8d6 punch that would flatten the hero. The hero punches for 2d6.
    function choiceOn(phase: number): string {
      const hero = undefended(0)
      const foe = undefended(1)
      const punch = (h: CombatHero) => h.actionsVector.find((a): a is Attack => a instanceof Attack && a.original === h.strength)!
      hero.DEX.value = foe.DEX.value = 18
      hero.SPD.value = 5
      foe.SPD.value = 2
      new Combat(hero, foe).phase = phase
      const dodge = Object.assign(new ActionPower(), { name: 'Dodge', DCV: 5 }).getAction()
      hero.parsedPowers = foe.parsedPowers = []
      hero.actionsVector = [punch(hero), dodge]
      foe.actionsVector = [punch(foe)]
      punch(hero).damageClass = 2
      punch(foe).damageClass = 8
      hero.STUN.value = 20
      const best = optimalAttack(hero, hero.actionsVector)!
      return best.dodge ? 'dodge' : 'attack'
    }
    expect(choiceOn(3)).toBe('attack') // the opponent can't act before the hero's next phase, on 5
    expect(choiceOn(5)).toBe('dodge') // the opponent acts on 6; then the hero has 8 and 10 free
    expect(choiceOn(8)).toBe('attack')
  })

  /** Share of fights won by side 0, over many matchups and both sides. */
  function winShare(choice0: Action, choice1: Action): number {
    let wins = 0
    let fights = 0
    for (let i = 0; i < 40; i++) {
      for (const flip of [false, true]) {
        setRandomSource(mulberry32(1000 + i))
        const a = new CombatHero(heroes[(i * 7) % heroes.length])
        const b = new CombatHero(heroes[(i * 11 + 5) % heroes.length])
        if (a.name === b.name) continue
        const [mine, theirs] = flip ? [b, a] : [a, b]
        const c = new Combat(a, b)
        mine.actionChoice = choice0
        theirs.actionChoice = choice1
        c.run(2000)
        if (c.victor) {
          fights++
          if (c.victor === mine) wins++
        }
      }
    }
    setRandomSource(Math.random)
    return wins / fights
  }

  it('wins more often than random actions do', { timeout: 120_000 }, () => {
    const optimal = winShare(OPTIMAL_ATTACK, RANDOM_ACTION)
    const random = winShare(RANDOM_ACTION, RANDOM_ACTION)
    expect(random).toBeGreaterThan(0.35)
    expect(random).toBeLessThan(0.65)
    // most of these random pairs are too lopsided for strategy to matter:
    // `npm run benchmark` is the real measure
    expect(optimal).toBeGreaterThan(random + 0.05)
  })

  it('puts no levels into DCV when the opponent cannot act before the next phase', () => {
    // a SPD 12 hero acts every segment; a SPD 2 one only on 6 and 12
    const fast = new CombatHero(heroes.find((h) => h.SPD.value >= 4)!)
    const slow = new CombatHero(heroes.find((h) => h.name !== fast.name)!)
    fast.SPD.value = 12
    slow.SPD.value = 2
    const c = new Combat(fast, slow)
    c.phase = 1 // the slow hero's next phase is 6; the fast hero acts again on 2
    fast.findActions()
    const best = optimalAttack(fast, fast.currentActionsVector)!
    expect(best.DCVLevels).toBe(0)
    expect(c.actsLaterThisSegment(slow)).toBe(false)
  })

  it('weighs only damage that gets through the defenses', () => {
    // against a target immune to energy, an energy attack is worth nothing
    const hero = new CombatHero(heroes[0])
    const target = new CombatHero(heroes[1])
    new Combat(hero, target)
    target.defenses[ENERGY_DEFENSE] = 1000
    target.defenses[PHYSICAL_DEFENSE] = 0
    const energy = afterDefenses(target, 60, 20, ENERGY_DEFENSE, false)
    expect(energy).toEqual([0, 0])
  })
})
