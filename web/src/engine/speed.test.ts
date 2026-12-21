/** actsOnPhase follows the HERO System Speed Chart (5th Edition Revised,
 * p. 357). The original applet spaced phases 12/SPD apart from Segment 12
 * instead, which differed for SPD 1, 5, 7, 9, 10 and 11 (e.g. SPD 5 acted on
 * 2, 5, 7, 10, 12); that was replaced in both the port and the golden build. */
import { describe, expect, it } from 'vitest'
import { CombatHero } from './combat/combatHero'
import { Hero } from './hero'

/** Typed in from the rulebook's table, independently of speedChart.ts. */
const rulebookChart: Record<number, number[]> = {
  1: [7],
  2: [6, 12],
  3: [4, 8, 12],
  4: [3, 6, 9, 12],
  5: [3, 5, 8, 10, 12],
  6: [2, 4, 6, 8, 10, 12],
  7: [2, 4, 6, 7, 9, 11, 12],
  8: [2, 3, 5, 6, 8, 9, 11, 12],
  9: [2, 3, 4, 6, 7, 8, 10, 11, 12],
  10: [2, 3, 4, 5, 6, 8, 9, 10, 11, 12],
  11: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  12: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
}

const hero = new CombatHero(new Hero())
function phasesAt(spd: number): number[] {
  hero.SPD.value = spd
  return Array.from({ length: 12 }, (_, i) => i + 1).filter((p) => hero.actsOnPhase(p))
}

describe('actsOnPhase (HERO System Speed Chart)', () => {
  for (let spd = 1; spd <= 12; spd++) {
    it(`SPD ${spd}`, () => expect(phasesAt(spd)).toEqual(rulebookChart[spd]))
  }

  it('treats SPD below 1 as SPD 1, so everyone acts', () => {
    expect(phasesAt(0)).toEqual(rulebookChart[1])
    expect(phasesAt(-3)).toEqual(rulebookChart[1])
  })

  it('treats SPD above 12 as SPD 12', () => {
    expect(phasesAt(15)).toEqual(rulebookChart[12])
  })

  it('rejects segments outside 1-12', () => {
    expect(() => hero.actsOnPhase(0)).toThrow()
    expect(() => hero.actsOnPhase(13)).toThrow()
  })
})
