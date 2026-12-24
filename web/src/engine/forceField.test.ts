import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Damage } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { ENERGY_DEFENSE, PHYSICAL_DEFENSE } from './combat/defense'
import { parseForceField } from './combat/powersParser'
import { Power } from './hero'
import { SamBellParser } from './parser/samBell'

const text = readFileSync(join(__dirname, '../../public/data/characters2.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)

/** [PD, ED, END] of a Force Field, or null if it isn't counted. */
function field(text: string): number[] | null {
  const f = parseForceField(Object.assign(new Power(), { text }))
  return f && [f.defenses[PHYSICAL_DEFENSE], f.defenses[ENERGY_DEFENSE], f.enduranceCost]
}

it('Force Field is read, counting only what works against any attack', () => {
  expect(field('20/25 Force Field, 0 End')).toEqual([20, 25, 0])
  expect(field('45/45 Forcefield, 1/2 End [4]')).toEqual([45, 45, 4])
  expect(field('30/30 Force Field 0 End, +15/15 [3], +15/15 [30]')).toEqual([30, 30, 0])
  expect(field('60/60 Force Field, 1/2 End [4] 30/30 Only vs Metallic Attacks (-1)')).toEqual([30, 30, 4])
  expect(field('40/40 Forcefield, 0 End, 30pts of the Pd is only vs meltable weapons (+1/2)')).toEqual([10, 40, 0])
  expect(field('43/42 Force Field, 1/2 End [4] Only vs Electric/Magnetic Attacks (-1)')).toBeNull()
  expect(field('+35/35 Forcefield, 0 End')).toBeNull()
})

it('Force Field costs END each phase, and drops while stunned', () => {
  const hero = new CombatHero(heroes.find((h) => h.name === 'Amazing Man')!)
  new Combat(hero, new CombatHero(heroes.find((h) => h.name === 'Thor')!))
  const PD = () => hero.defenses[PHYSICAL_DEFENSE]
  const up = PD()
  hero.actionChoice = hero.currentActionsVector.find((a) => a.name === 'Dodge')!
  const END = hero.END.value
  hero.act()
  expect(hero.END.value).toBe(END - 4 - hero.action!.enduranceCost)

  hero.STUN.value = 1000
  hero.takeDamageAfterDefenses(Object.assign(new Damage(1), { STUN: 900, BODY: 0, knockback: 0 }))
  expect(PD()).toBe(up - 45)
  hero.act() // recovers from being stunned
  expect(PD()).toBe(up - 45)
  hero.act()
  expect(PD()).toBe(up)

  hero.END.value = 3 // can't pay for it
  hero.act()
  expect(PD()).toBe(up - 45)
})
