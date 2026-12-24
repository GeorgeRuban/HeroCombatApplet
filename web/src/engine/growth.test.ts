import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Attack, Damage } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { ENERGY_DEFENSE, PHYSICAL_DEFENSE } from './combat/defense'
import { SamBellParser } from './parser/samBell'

const text = readFileSync(join(__dirname, '../../public/data/characters2.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)
const hero = (name: string) => new CombatHero(heroes.find((h) => h.name === name)!)

it('a hero who can grow fights at full size', () => {
  const h = hero('Colossal Boy') // 15 levels: STR 30, BODY 18, STUN 47, PD and ED 20 as written
  expect([h.STR.value, h.BODY.value, h.STUN.value]).toEqual([105, 33, 62])
  expect([h.defenses[PHYSICAL_DEFENSE], h.defenses[ENERGY_DEFENSE]]).toEqual([35, 35])
  expect(h.DCV).toBe(0) // 7 - 10, but never below 0
  expect(h.written.STR.value).toBe(30)
  h.STUN.value = 1
  h.reinitialize()
  expect(h.STUN.value).toBe(62)
})

it('Growth that is always on is added only if the writeup left it out', () => {
  expect(hero('She-Hulk').STR.value).toBe(80)
  expect(hero('Mandroid Armor').STR.value).toBe(25)
  // one level always on, already counted, and three more at will
  const nuklon = hero('Nuklon')
  expect([nuklon.STR.value, nuklon.growth]).toEqual([55, 4])
})

it('maneuvers written for normal size use the grown STR', () => {
  const dice = (name: string, maneuver: string) =>
    (hero(name).actionsVector.find((a) => a.name === maneuver) as Attack).damageClass
  expect(dice('Obsidian', 'Punch')).toBe(10) // "+2d6 = 7d6" at STR 25, now 40
  expect(dice('Nuklon', 'Jab')).toBe(13) // "8d6 / 13d6" already allows for it
})

it('only as much STR as was paid for has its END reduced', () => {
  expect(hero('Goliath').strength.enduranceCost).toBe(5) // "0 End on 50 Str", now 100
})

it('a giant reaches further, hand to hand, and is knocked back less', () => {
  const giant = hero('Colossal Boy')
  const foe = hero('Thor')
  new Combat(giant, foe)
  foe.x = giant.x + 10
  const strike = giant.findActions().find((a) => a.name === 'Martial Strike') as Attack
  expect([strike.range, strike.isRanged, strike.halfMove]).toEqual([16, false, null])
  expect(giant.levelsFor(strike)).toEqual({ free: 3, OCVOnly: 7, DCVOnly: 0 })

  const blow = Object.assign(new Damage(1), { knockback: 14 })
  giant.takeDamage(blow)
  expect(blow.knockback).toBe(0)
})
