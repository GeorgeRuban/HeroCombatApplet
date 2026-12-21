import { describe, expect, it } from 'vitest'
import { Damage } from './combat/actions'
import {
  DEFENSES, ENERGY_DEFENSE, MENTAL_DEFENSE, PHYSICAL_DEFENSE, RESISTANT_ENERGY_DEFENSE, RESISTANT_PHYSICAL_DEFENSE,
  defenseName, isResistant, nonResistant, perDefense, resistant,
} from './combat/defense'

describe('defense types', () => {
  it('has one entry per name', () => {
    expect(DEFENSES).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(perDefense()).toHaveLength(DEFENSES.length)
    expect(defenseName(RESISTANT_ENERGY_DEFENSE)).toBe('Resistant Energy Defense')
  })

  it('rejects an out-of-range defense at compile time', () => {
    // The original's checkDefense let 8 through; now tsc refuses it.
    // @ts-expect-error 8 is not a Defense
    expect(() => new Damage(1, 8)).not.toThrow()
  })

  it('maps physical and energy to and from their resistant versions', () => {
    expect(resistant(PHYSICAL_DEFENSE)).toBe(RESISTANT_PHYSICAL_DEFENSE)
    expect(resistant(ENERGY_DEFENSE)).toBe(RESISTANT_ENERGY_DEFENSE)
    expect(resistant(MENTAL_DEFENSE)).toBe(MENTAL_DEFENSE)
    expect(nonResistant(RESISTANT_PHYSICAL_DEFENSE)).toBe(PHYSICAL_DEFENSE)
    expect(nonResistant(RESISTANT_ENERGY_DEFENSE)).toBe(ENERGY_DEFENSE)
    expect(DEFENSES.filter(isResistant)).toEqual([RESISTANT_PHYSICAL_DEFENSE, RESISTANT_ENERGY_DEFENSE])
  })
})
