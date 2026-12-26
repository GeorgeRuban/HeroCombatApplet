/** Learned Attack: what a hero assumes about an opponent, and how they learn better. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Attack } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero, LEARNED_ATTACK } from './combat/combatHero'
import { NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, RESISTANT_PHYSICAL_DEFENSE } from './combat/defense'
import { tacticsOf } from './combat/knowledge'
import { SamBellParser } from './parser/samBell'
import { setRandomSource } from './rng'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)
const named = (name: string) => heroes.find((h) => h.name.startsWith(name))!

/** Makes every die come up the same. */
const allDice = (face: number) => setRandomSource(() => (face - 0.5) / 6)
afterEach(() => setRandomSource(Math.random))

/** Wolverine, using Learned Attack, next to Hercules (or another). */
function fight(opponent = 'Hercules') {
  const hero = new CombatHero(named('Wolverine'))
  const foe = new CombatHero(named(opponent))
  const { narration } = new Combat(hero, foe)
  hero.x = 0
  foe.x = 1
  hero.actionChoice = LEARNED_ATTACK
  const punch = (h: CombatHero) => h.actionsVector.find((a): a is Attack => a instanceof Attack && a.defense === PHYSICAL_DEFENSE)!
  return { hero, foe, narration, punch }
}

describe('Learned Attack', () => {
  it('rolls Tactics if the hero has it, otherwise an INT Roll', () => {
    expect(tacticsOf(named('Captain America'))).toEqual({ roll: 14, skill: 'Tactics' })
    const hercules = named('Hercules')
    expect(tacticsOf(hercules)).toEqual({ roll: 9 + Math.round(hercules.INT.value / 5), skill: 'INT Roll' })
  })

  it('assumes at first that the opponent is like the hero', () => {
    const { hero, foe } = fight()
    const seen = hero.knowledge.view(hero, foe)
    expect(seen.defenses).toEqual(hero.defenses)
    expect(seen.DEX.value).toBe(hero.DEX.value)
    expect(seen.STUN.value).toBe(foe.STUN.value) // but can see how much fight they have left
    expect(hero.knowledge.expected(hero, foe).map((e) => e.attack)).toEqual(hero.actionsVector.filter((a) => a instanceof Attack))
  })

  it('learns from a hit how hard the opponent is to hit and to hurt, if the roll succeeds', () => {
    const { hero, foe, narration } = fight()
    allDice(1) // hits, and makes the roll
    hero.act()
    const seen = hero.knowledge.view(hero, foe)
    const { defense } = hero.action as Attack
    expect(seen.DEX.value).toBe(foe.DEX.value)
    expect(seen.defenses[defense]).toBe(foe.defenses[defense])
    expect(narration.text).toContain('Wolverine sizes up Hercules')
  })

  it('learns nothing if the roll fails', () => {
    const { hero, foe, narration } = fight()
    allDice(6) // misses, and fails the roll
    hero.act()
    expect(hero.knowledge.view(hero, foe).DEX.value).toBe(hero.DEX.value)
    expect(narration.text).toContain('learns nothing')
  })

  it('knows an attack once it has been used on the hero', () => {
    const { hero, foe, punch } = fight()
    allDice(6)
    foe.actionChoice = punch(foe)
    foe.act()
    expect(hero.knowledge.expected(hero, foe).map((e) => e.attack)).toEqual([punch(foe)])
  })

  it('leaves heroes who use other strategies alone', () => {
    const { foe, narration, punch } = fight()
    allDice(1)
    foe.actionChoice = punch(foe)
    foe.act()
    expect(foe.knowledge.agility).toBe(false)
    expect(narration.text).not.toContain('Hercules sizes up')
  })

  it('tries an untested kind of attack when the tested ones are getting nowhere', () => {
    // Wolverine, with 75% damage reduction, expects little of any attack;
    // and has found that his claws can't cut the Vision's armour
    const { hero } = fight('Vision')
    hero.knowledge.agility = hero.knowledge.grit = true
    hero.knowledge.defenses[PHYSICAL_DEFENSE] = hero.knowledge.defenses[RESISTANT_PHYSICAL_DEFENSE] = true
    allDice(3)
    hero.act()
    expect((hero.action as Attack).defense).toBe(NO_NORMAL_DEFENSE)
  })

  it('learns nothing from the blow that knocks the hero out', () => {
    const { hero, foe, narration, punch } = fight()
    hero.STUN.value = 1
    allDice(1) // hits; and would make the roll
    foe.actionChoice = punch(foe)
    foe.act()
    expect(hero.status()).toBe('unconscious')
    expect(hero.knowledge.attacks.size).toBe(0)
    expect(narration.text).not.toContain('sizes up')
  })

  it('expects the opponent to move as the hero does, until it sees them move', () => {
    const { hero, foe } = fight('Vision')
    const run = hero.getMove(-hero.direction)!.distance
    expect(hero.knowledge.movement(hero, foe).full).toBe(run)
    const flight = foe.getMove(-foe.direction)!
    expect(hero.knowledge.sawMove(hero, foe, flight)).toBe('Wolverine sees Vision\'s 13" Flight.')
    expect(hero.knowledge.movement(hero, foe).full).toBe(13)
    expect(hero.knowledge.sawMove(hero, foe, flight)).toBeNull() // no news the second time
  })

  it('expects the opponent to act as often as the hero, until a roll after a full turn', () => {
    const { hero, foe } = fight()
    expect(hero.knowledge.speedOf(hero, foe)).toBe(hero.SPD.value)
    allDice(6)
    expect(hero.knowledge.afterTurn(hero, foe)).toContain('learns nothing')
    allDice(1)
    expect(hero.knowledge.afterTurn(hero, foe)).toContain('learns how often they act')
    expect(hero.knowledge.speedOf(hero, foe)).toBe(foe.SPD.value)
  })
})
