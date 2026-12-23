/** Rules the original got wrong, as in HERO System 5th Edition Revised. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Attack, Damage } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { NO_NORMAL_DEFENSE } from './combat/defense'
import { SamBellParser } from './parser/samBell'
import { setRandomSource } from './rng'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)

/** Makes every die come up the same. */
const allDice = (face: number) => setRandomSource(() => (face - 0.5) / 6)
afterEach(() => setRandomSource(Math.random))

describe('rules', () => {
  it('a blow stuns only if its STUN exceeds CON (p. 410)', () => {
    const hero = new CombatHero(heroes[0])
    const take = (STUN: number) => {
      const damage = new Damage(0, NO_NORMAL_DEFENSE)
      damage.STUN = STUN
      hero.takeDamageAfterDefenses(damage)
      return hero.stunned
    }
    expect(take(hero.CON.value)).toBe(false)
    expect(take(hero.CON.value + 1)).toBe(true)
  })

  it('a half die does 1 BODY on 4, 5 or 6 (p. 404)', () => {
    const body = [1, 2, 3, 4, 5, 6].map((face) => {
      allDice(face)
      return new Damage(0.5).BODY
    })
    expect(body).toEqual([0, 0, 0, 1, 1, 1])
  })

  it('a roll of 3 always hits (p. 372)', () => {
    const { hero1, hero2, narration } = new Combat(new CombatHero(heroes[0]), new CombatHero(heroes[1]))
    hero2.stance.DCV = 100
    allDice(1)
    hero1.actionChoice = hero1.currentActionsVector.find((a) => a instanceof Attack)!
    hero1.act()
    expect(narration.text).toContain('rolls 3; hits!')
  })

  it('skill levels are off after recovering from a stun (p. 410)', () => {
    const { hero1 } = new Combat(new CombatHero(heroes[0]), new CombatHero(heroes[1]))
    const base = hero1.DCV
    hero1.stance.DCV = 4
    hero1.stunned = true
    hero1.act()
    expect(hero1.stunned).toBe(false)
    expect(hero1.DCV).toBe(base)
  })
})
