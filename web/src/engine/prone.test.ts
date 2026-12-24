import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { Attack, Damage } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { parseBreakfall } from './combat/powersParser'
import { Power } from './hero'
import { SamBellParser } from './parser/samBell'
import { setRandomSource } from './rng'

const text = readFileSync(join(__dirname, '../../public/data/characters2.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)
const hero = (name: string) => new CombatHero(heroes.find((h) => h.name === name)!)

/** Every die comes up this number. */
const allDice = (n: number) => setRandomSource(() => (n - 0.5) / 6)
afterEach(() => setRandomSource(Math.random))

/** Two heroes set to fight, and a harmless blow that knocks the first back (or down) this far. */
function knock(name: string, knockback: number) {
  const h = hero(name)
  new Combat(h, hero('Hercules'))
  h.actionBuf.chars = new Array(60).fill('_')
  h.actionBuf0 = 30
  const blow = new Damage(0)
  blow.setKnockback(knockback)
  h.takeDamage(blow)
  return h
}

it('knockback, even of exactly 0, leaves a hero prone at half DCV', () => {
  for (const knockback of [4, 0]) {
    const standing = hero('She-Hulk') // no Breakfall
    const h = knock('She-Hulk', knockback + 1) // his Growth takes off 1
    expect(h.prone).toBe(true)
    expect(h.DCV).toBe(Math.floor((standing.DCV + 1) / 2))
  }
  expect(knock('She-Hulk', -1).prone).toBe(false)
})

it('Breakfall is read from the skill list, with its roll', () => {
  const roll = (text: string) => parseBreakfall(Object.assign(new Power(), { text }), hero('Thor'))?.roll
  expect(roll('Acrobatics, Breakfall, Combat Driving (Motorcycle), Stealth 15-')).toBe(15)
  expect(roll('+3/Breakfall, Climbing, Survival')).toBe(9 + Math.round(hero('Thor').DEX.value / 5))
  expect(roll('Climbing, Stealth 14-')).toBeUndefined()
})

it('a Breakfall roll avoids the fall and its damage, at -1 per 2" of knockback', () => {
  const { breakfall } = hero('Spiderman')
  expect(breakfall).toBeGreaterThan(9)
  allDice(3) // 9 on 3d6
  expect(knock('Spiderman', 2 * (breakfall - 9)).prone).toBe(false)
  expect(knock('Spiderman', 2 * (breakfall - 9) + 2).prone).toBe(true)
})

it('getting up takes the half move, unless a Breakfall roll succeeds', () => {
  const ready = (name: string, die: number) => {
    const h = knock(name, 0)
    h.prone = true
    h.target!.x = h.x + h.direction * 5
    allDice(die)
    h.act()
    return h
  }
  for (const [name, die, halfMoves] of [['Juggernaut', 1, false], ['Hercules', 6, false], ['Hercules', 1, true]] as const) {
    const h = ready(name, die)
    expect(h.prone).toBe(false)
    expect(h.combat!.narration.text.includes('taking a half phase')).toBe(!halfMoves)
  }
})

it('maneuvers can put the target, or the attacker, on the ground', () => {
  const falls = (name: string, maneuver: string) => {
    const a = hero(name).actionsVector.find((a) => a.name === maneuver) as Attack
    return [a.targetFalls, a.selfFalls]
  }
  expect(falls('Hercules', 'Take Down')).toEqual([true, true])
  expect(falls('Hercules', 'Slam')).toEqual([true, false])
  expect(falls('Hercules', 'Jab')).toEqual([false, false])
})
