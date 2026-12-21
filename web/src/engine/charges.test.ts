/** Spent charges come back for a new fight, and show as "used/total" meanwhile.
 * (The original shared one set of power objects, so neither happened.) */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CombatHero } from './combat/combatHero'
import { ActionPower, MovementPower } from './combat/powers'
import { SamBellParser } from './parser/samBell'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)

/** The first hero with a charged attack-type power, and that power. */
function chargedHero() {
  for (const h of heroes) {
    const hero = new CombatHero(h)
    const power = hero.parsedPowers.find(
      (p): p is ActionPower => p instanceof ActionPower && !(p instanceof MovementPower) && p.charges > 1,
    )
    if (power) return { hero, power }
  }
  throw new Error('no hero in characters.txt has a charged power')
}

describe('charges', () => {
  it('are restored by reinitialize, and shown as used/total until then', () => {
    const { hero, power } = chargedHero()
    const full = power.charges
    const action = hero.actionsVector.find((a) => a?.original === power)!
    expect(action).toBeDefined()

    action.spendCharge()
    expect(power.charges).toBe(full - 1)
    expect(hero.toString()).toContain(`${full - 1}/${full} charges`)

    hero.reinitialize()
    expect(power.charges).toBe(full)
    expect(hero.toString()).not.toContain(`/${full} charges`)
    // the rebuilt action list still points at the same, refilled power
    expect(hero.actionsVector.find((a) => a?.original === power)?.chargesLeft()).toBe(full)
  })
})
