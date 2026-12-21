/** Documents the original applet's SPD chart, which differs from the
 * HERO System Speed Chart (5th ed. Revised, p. 357) for SPD 1, 5, 7, 9, 10 and 11
 * (it spaces phases by 12/SPD from segment 12 downwards). Kept as-is in the
 * Phase 1 port; switching to the official chart is a Phase 2 decision. */
import { describe, expect, it } from 'vitest'
import { CombatHero } from './combat/combatHero'
import { Hero } from './hero'

const appletChart: Record<number, number[]> = {
  1: [12],
  2: [6, 12],
  3: [4, 8, 12],
  4: [3, 6, 9, 12],
  5: [2, 5, 7, 10, 12],
  6: [2, 4, 6, 8, 10, 12],
  7: [2, 3, 5, 7, 9, 10, 12],
  8: [2, 3, 5, 6, 8, 9, 11, 12],
  9: [1, 3, 4, 5, 7, 8, 9, 11, 12],
  10: [1, 2, 4, 5, 6, 7, 8, 10, 11, 12],
  11: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12],
  12: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
}

describe('actsOnPhase (original applet SPD chart)', () => {
  const hero = new CombatHero(new Hero())
  for (let spd = 1; spd <= 12; spd++) {
    it(`SPD ${spd}`, () => {
      hero.SPD.value = spd
      const phases = Array.from({ length: 12 }, (_, i) => i + 1).filter((p) => hero.actsOnPhase(p))
      expect(phases).toEqual(appletChart[spd])
    })
  }
})
