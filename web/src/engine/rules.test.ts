/** Rules the original got wrong, as in HERO System 5th Edition Revised. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Attack, Damage, Move } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero, SPECIAL_ACTIONS } from './combat/combatHero'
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

  it('everyone can Dodge: +3 DCV for 1 END, or better with martial arts (p. 386, 425)', () => {
    for (const h of heroes) {
      const dodges = new CombatHero(h).actionsVector.slice(SPECIAL_ACTIONS.length)
        .filter((a) => !(a instanceof Attack) && !(a instanceof Move))
      // one Dodge of at least +3; the ordinary one only for those without a better
      expect(dodges.some((a) => a.DCV >= 3)).toBe(true)
      expect(dodges.filter((a) => a.name === 'Dodge' && a.DCV === 3 && a.enduranceCost === 1).length)
        .toBe(dodges.some((a) => a.DCV > 3) ? 0 : 1)
    }
  })

  it('a Dodge raises DCV until the next action', () => {
    const hero = new CombatHero(heroes.find((h) => !/Dodge/.test(h.powers.map((p) => p.text).join()))!)
    const { narration } = new Combat(hero, new CombatHero(heroes[1]))
    const [DCV, END] = [hero.DCV, hero.END.value]
    hero.actionChoice = hero.currentActionsVector.find((a) => a.name === 'Dodge')!
    hero.act()
    expect(hero.DCV).toBe(DCV + 3)
    expect(hero.END.value).toBe(END - 1)
    expect(narration.text).toContain('Dodge')
  })
})
