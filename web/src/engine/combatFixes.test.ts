/** Bugs in the original's fights that the port fixes (see COMBAT-REVIEW.md). */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Attack, Move } from './combat/actions'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { MovementPower } from './combat/powers'
import { SamBellParser } from './parser/samBell'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)

/** Two heroes ready to fight; the first has only the given attacks. */
function duel(...attacks: Attack[]) {
  const combat = new Combat(new CombatHero(heroes[0]), new CombatHero(heroes[1]))
  const hero = combat.hero1
  hero.actionsVector.push(...attacks)
  return { combat, hero, foe: combat.hero2 }
}

function blast(name: string, damageClass: number): Attack {
  const a = new Attack(name, damageClass, 1)
  a.range = 100
  return a
}

describe('the end of a fight', () => {
  it('is a draw when both heroes are down', () => {
    const { combat, hero, foe } = duel()
    hero.STUN.value = foe.STUN.value = 0
    expect(combat.finished()).toBe(true)
    expect(combat.finished()).toBe(true) // announced only once
    expect(combat.victor).toBeNull()
    expect(combat.narration.text).not.toContain('wins!')
    expect(combat.narration.text.match(/draw/g)).toHaveLength(1)
  })
})

describe('a rematch', () => {
  it("starts without the last fight's levels in OCV and DCV, but keeps them planned", () => {
    const { hero } = duel()
    const { OCV, DCV } = hero
    hero.hasActed = true
    hero.assignSkillLevels(0, 0, 0)
    hero.OCVLevels = 2
    hero.DCVLevels = 3
    expect([hero.calculateOCV(), hero.calculateDCV()]).toEqual([OCV + 2, DCV + 3])
    hero.reinitialize()
    expect([hero.OCV, hero.DCV]).toEqual([OCV, DCV])
    expect([hero.OCVLevels, hero.DCVLevels]).toEqual([2, 3])
  })
})

describe('an attack the player picked', () => {
  it('is used even when another attack beats it', () => {
    const weak = blast('weak blast', 5)
    const { hero } = duel(weak, blast('strong blast', 50))
    hero.findActions()
    expect(hero.currentActionsVector).not.toContain(weak)
    hero.actionChoice = weak
    hero.findActions()
    expect(hero.selectAction(weak)).toBe(weak)
  })

  it('is matched to the current one after a rematch', () => {
    const { hero, foe } = duel()
    hero.selectAction(hero.currentActionsVector.find((a) => a instanceof Attack)!)
    const old = hero.action!
    hero.reinitialize()
    foe.reinitialize()
    new Combat(hero, foe)
    hero.findActions()
    const now = hero.selectAction(hero.actionChoice)
    expect(now.equals(old)).toBe(true)
    expect(hero.currentActionsVector).toContain(now)
  })

  it('keeps its range penalty after a half move', () => {
    for (let distance = 10; distance <= 40; distance++) {
      const shot = blast('blast', 50)
      shot.range = distance - 1 // just out of range without a half move
      const { hero, foe } = duel(shot)
      foe.x = hero.x + hero.direction * (distance + 1)
      hero.findActions()
      expect(shot.halfMove).not.toBeNull()
      const penalty = shot.OCV
      expect(hero.selectAction(shot)).toBe(shot)
      expect(shot.OCV).toBe(penalty)
    }
  })
})

describe('movement', () => {
  it('falls back on a slower power when the fastest is out of charges', () => {
    const { hero, foe } = duel()
    const run = new MovementPower('Run', 6)
    const jets = new MovementPower('Jets', 20)
    jets.charges = 1
    hero.parsedPowers = [jets, run]
    foe.x = hero.x + hero.direction * 500 // too far for anything but a move
    hero.actionsVector = hero.actionsVector.map((a) => (a instanceof Move ? hero.getMove(a.direction) : a))
    const move = () => hero.findActions().find((a) => a instanceof Move)?.name
    expect(move()).toBe('Jets')
    jets.charges = 0
    expect(move()).toBe('Run')
  })
})
