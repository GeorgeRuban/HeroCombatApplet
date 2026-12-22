/** Optimal Attack: the damage odds, the defense arithmetic, and whether the
 * strategy actually fights better. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { type Action, Damage } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero, OPTIMAL_ATTACK, RANDOM_ACTION } from './combat/combatHero'
import { DEFENSES, ENERGY_DEFENSE, PHYSICAL_DEFENSE } from './combat/defense'
import { afterDefenses, hitChance, optimalAttack, rolled } from './combat/optimal'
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
    expect(hitChance(3)).toBeCloseTo(1 / 216, 12)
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
        damage.knockback = 0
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

describe('Optimal Attack', () => {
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
    expect(optimal).toBeGreaterThan(random + 0.1)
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
