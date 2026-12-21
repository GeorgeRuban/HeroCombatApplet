/** Defense type indices, shared by attacks, defenses and damage reduction.
 * Port of the constants in hero/combat/DefensePower.java. */
import { IllegalArgumentError } from '../java'

export const PHYSICAL_DEFENSE = 0
export const ENERGY_DEFENSE = 1
export const MENTAL_DEFENSE = 2
export const FLASH_DEFENSE = 3
export const POWER_DEFENSE = 4
export const NO_NORMAL_DEFENSE = 5
/** Add to a defense index to get its resistant version. */
export const RESISTANT_DEFENSE = 6
export const RESISTANT_PHYSICAL_DEFENSE = PHYSICAL_DEFENSE + RESISTANT_DEFENSE
export const RESISTANT_ENERGY_DEFENSE = ENERGY_DEFENSE + RESISTANT_DEFENSE
export const TOTAL_DEFENSES = 8

/** Validates a defense index. Like the original, this accepts 8 (one past
 * the end) — a known off-by-one kept for fidelity. */
export function checkDefense(defense: number): void {
  if (defense > TOTAL_DEFENSES || defense < 0) throw new IllegalArgumentError(`Unknown defense number: ${defense}`)
}

const DEFENSE_NAMES = [
  'Physical Defense', 'Energy Defense', 'Mental Defense', 'Flash Defense', 'Power Defense',
  'No Normal Defense', 'Resistant Physical Defense', 'Resistant Energy Defense',
]

export function defenseName(defense: number): string {
  const n = DEFENSE_NAMES[defense]
  if (n === undefined) throw new IllegalArgumentError(`Unknown defense number: ${defense}`)
  return n
}

export function reductionName(defense: number): string {
  const n = DEFENSE_NAMES[defense]
  if (n === undefined) throw new IllegalArgumentError(`Unknown Damage Reduction number: ${defense}`)
  return n.replace('Defense', 'Damage Reduction')
}
