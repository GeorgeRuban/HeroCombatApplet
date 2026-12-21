/** Defense types, shared by attacks, defenses and damage reduction.
 * Port of the constants in hero/combat/DefensePower.java.
 *
 * The defense types are the indexes of DEFENSE_NAMES, and the Defense type
 * below is exactly those indexes, so the compiler rejects any other value.
 * That replaces the original's runtime checkDefense (which also let one
 * past the end through) and its separate TOTAL_DEFENSES count. */

import type { IndexOf } from '../indexOf'

const DEFENSE_NAMES = [
  'Physical Defense', 'Energy Defense', 'Mental Defense', 'Flash Defense', 'Power Defense',
  'No Normal Defense', 'Resistant Physical Defense', 'Resistant Energy Defense',
] as const

/** A defense type: 0 through 7. */
export type Defense = IndexOf<typeof DEFENSE_NAMES>

export const PHYSICAL_DEFENSE = 0
export const ENERGY_DEFENSE = 1
export const MENTAL_DEFENSE = 2
export const FLASH_DEFENSE = 3
export const POWER_DEFENSE = 4
export const NO_NORMAL_DEFENSE = 5
export const RESISTANT_PHYSICAL_DEFENSE = 6
export const RESISTANT_ENERGY_DEFENSE = 7

/** Every defense type, in order. */
export const DEFENSES: readonly Defense[] = DEFENSE_NAMES.map((_, i) => i as Defense)

/** A zeroed value per defense type, indexed by Defense. */
export function perDefense(): number[] {
  return DEFENSES.map(() => 0)
}

/** The resistant version of Physical or Energy Defense; other types are returned unchanged. */
export function resistant(d: Defense): Defense {
  return d === PHYSICAL_DEFENSE ? RESISTANT_PHYSICAL_DEFENSE : d === ENERGY_DEFENSE ? RESISTANT_ENERGY_DEFENSE : d
}

/** True for Resistant Physical and Resistant Energy Defense. */
export function isResistant(d: Defense): boolean {
  return d === RESISTANT_PHYSICAL_DEFENSE || d === RESISTANT_ENERGY_DEFENSE
}

/** The non-resistant version of a resistant defense; other types are returned unchanged. */
export function nonResistant(d: Defense): Defense {
  return d === RESISTANT_PHYSICAL_DEFENSE ? PHYSICAL_DEFENSE : d === RESISTANT_ENERGY_DEFENSE ? ENERGY_DEFENSE : d
}

export function defenseName(d: Defense): string {
  return DEFENSE_NAMES[d]
}

export function reductionName(d: Defense): string {
  return DEFENSE_NAMES[d].replace('Defense', 'Damage Reduction')
}
