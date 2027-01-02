/** Taking a Recovery as an action (5th Edition Revised, p. 424). */
import { beforeEach, expect, test } from 'vitest'
import { RECOVER } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero, OPTIMAL_ATTACK } from './combat/combatHero'
import { Hero } from './hero'
import { mulberry32, setRandomSource } from './rng'

function hero(name: string, values: Partial<Record<'STR' | 'DEX' | 'PD' | 'SPD' | 'REC' | 'END' | 'STUN', number>>): CombatHero {
  const h = new Hero()
  h.name = name
  for (const [c, value] of Object.entries(values)) h[c as keyof typeof values].value = value
  return new CombatHero(h)
}

let tired: CombatHero
let foe: CombatHero
let combat: Combat
beforeEach(() => {
  setRandomSource(mulberry32(1))
  tired = hero('Tired', { STR: 30, DEX: 20, SPD: 4, REC: 8, END: 40, STUN: 40 })
  foe = hero('Foe', { STR: 10, DEX: 10, SPD: 2 })
  combat = new Combat(tired, foe)
  tired.actionChoice = RECOVER
})

test('is offered only below full STUN or END', () => {
  expect(tired.findActions()).not.toContain(RECOVER)
  tired.END.value--
  expect(tired.findActions()).toContain(RECOVER)
  tired.END.value++
  tired.STUN.value--
  expect(tired.findActions()).toContain(RECOVER)
})

test('comes at the end of the segment, at half DCV', () => {
  tired.STUN.value = tired.END.value = 10
  foe.PD.value = 0
  foe.actionChoice = foe.findActions().find((a) => a.name === 'Dodge')!
  combat.nextAction()
  expect(tired.DCV).toBe(4)
  expect([tired.STUN.value, tired.END.value]).toEqual([10, 10])
  combat.nextAction()
  expect([tired.STUN.value, tired.END.value]).toEqual([18, 18])
  expect(combat.narration.lastAction()!.steps.at(-1)).toEqual({ kind: 'recover', who: 'Tired', STUN: 8, END: 8 })
})

test('is spoiled by damage', () => {
  tired.STUN.value = tired.END.value = 10
  combat.nextAction()
  tired.STUN.value -= 1
  combat.nextAction()
  expect(tired.END.value).toBe(10)
  expect(combat.narration.text).toContain("Tired's Recovery is spoiled.")
})

test('Optimal Attack recovers rather than knock itself out', () => {
  tired.actionChoice = OPTIMAL_ATTACK
  tired.END.value = 0
  tired.STUN.value = 4
  foe.actionChoice = foe.findActions().find((a) => a.name === 'Dodge')!
  combat.nextAction()
  expect(tired.action).toBe(RECOVER)
})
