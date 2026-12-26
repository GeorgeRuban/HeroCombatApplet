import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { Attack } from '../engine/combat/actions'
import { BIGGEST_ATTACK, LEARNED_ATTACK, SPECIAL_ACTIONS } from '../engine/combat/combatHero'
import { hitChance } from '../engine/combat/optimal'
import { Arena } from './arena'

const roster = readFileSync(new URL('../../public/data/characters.txt', import.meta.url), 'latin1')

test('the odds shown match the fight', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.startApart = false
  const pick = (side: number, name: string) => arena.selectHero(side, arena.roster.find((h) => h.name === name)!)
  pick(0, 'Captain America') // the higher DEX, so acts first
  pick(1, 'Hawkeye')
  const actions = arena.currentActions(0)
  arena.chooseStrategy(0, actions.findIndex((a) => a.name === 'Martial Strike'))
  arena.assignLevels(0, 1, 7, 0)
  const shown = arena.odds(0, actions[arena.sides[0].strategyIndex] as Attack)!
  arena.fight('phase')
  const needs = arena.combat!.narration.text.match(/Captain America needs (\d+)- to hit/)!
  expect(shown.hit).toBe(hitChance(Number(needs[1])))
})

test('taking over from a strategy starts with the action it had planned', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.startApart = false
  arena.selectHero(0, arena.roster[0])
  const planned = arena.sides[0].hero!.action
  arena.takeOver(0)
  expect(arena.strategy(0)).toBeNull()
  expect(arena.sides[0].hero!.action).toBe(planned)
  arena.chooseStrategy(0, 2)
  expect(arena.strategy(0)).toBe(SPECIAL_ACTIONS[2])
})

test('average damage matches actual hits, damage levels included', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.startApart = false
  const pick = (side: number, name: string) => arena.selectHero(side, arena.roster.find((h) => h.name === name)!)
  pick(0, 'Captain America')
  pick(1, 'Hawkeye')
  const actions = arena.currentActions(0)
  arena.chooseStrategy(0, actions.findIndex((a) => a.name === 'Martial Strike'))
  arena.assignLevels(0, 0, 0, 4)
  const attack = actions[arena.sides[0].strategyIndex] as Attack
  const shown = arena.odds(0, attack)!

  const target = arena.sides[1].hero!
  const hits = 20000
  target.STUN.value = target.BODY.value = 0
  for (let i = 0; i < hits; i++) {
    const damage = attack.damage(4)
    damage.setKnockback(-1)
    target.takeDamage(damage)
  }
  expect(-target.STUN.value / hits).toBeCloseTo(shown.STUN, 0)
  expect(-target.BODY.value / hits).toBeCloseTo(shown.BODY, 0)
})

test('the first side starts on the left, even against a higher DEX', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.startApart = false
  const pick = (side: number, name: string) => arena.selectHero(side, arena.roster.find((h) => h.name === name)!)
  pick(0, 'Captain America')
  pick(1, 'Spiderman')
  arena.fight('phase')
  const action = arena.combat!.narration.lastAction()!
  expect(action.actor).toBe('Spiderman') // the higher DEX still acts first
  expect(action.start.find((p) => p.name === 'Captain America')!.x).toBe(0)
  expect(action.start.find((p) => p.name === 'Spiderman')!.x).toBe(1)
})

test('changing one hero after a fight readies the other for the next', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.startApart = false
  const pick = (side: number, name: string) => arena.selectHero(side, arena.roster.find((h) => h.name === name)!)
  pick(0, 'Captain America')
  pick(1, 'Thor')
  arena.fight('turn')
  pick(1, 'Hawkeye')
  const hero = arena.sides[0].hero!
  expect([hero.STUN.value, hero.END.value, hero.x, hero.target]).toEqual([40, 46, 0, null])
})

test('starting by perception, the first step only shows where they stand', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.selectHero(0, arena.roster[0])
  arena.selectHero(1, arena.roster[1])
  arena.fight('phase')
  expect(arena.combat!.narration.lastAction()).toBeNull()
  arena.fight('phase')
  expect(arena.combat!.narration.lastAction()).not.toBeNull()
})

test('the computer plays a new hero, with Learned Attack or as it last played that side', () => {
  const arena = new Arena()
  arena.loadRoster(roster)
  arena.selectHero(0, arena.roster[0])
  expect(arena.strategy(0)).toBe(LEARNED_ATTACK)
  arena.chooseStrategy(0, SPECIAL_ACTIONS.indexOf(BIGGEST_ATTACK))
  arena.takeOver(0)
  expect(arena.strategy(0)).toBeNull()
  arena.playComputer(0)
  expect(arena.strategy(0)).toBe(BIGGEST_ATTACK)
  arena.selectHero(0, arena.roster[1])
  expect(arena.strategy(0)).toBe(BIGGEST_ATTACK)
})
