/** A "1/2 END STR"-style power modifies the hero's own STR strike (parseStrength
 * returns it), so the strike is also a parsed power. It must still be offered once. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CombatHero } from './combat/combatHero'
import { SamBellParser } from './parser/samBell'

const text = readFileSync(join(__dirname, '../../public/data/characters.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)
const combatHeroes = heroes.map((h) => new CombatHero(h))

describe('STR strike', () => {
  const modified = combatHeroes.filter((h) => h.parsedPowers.includes(h.strength))

  it('is a parsed power for heroes with a modified STR (e.g. She-Hulk, Thor)', () => {
    expect(modified.map((h) => h.name)).toEqual(expect.arrayContaining(['She-Hulk', 'Thor']))
  })

  it('appears once in every hero\'s action list', () => {
    for (const h of combatHeroes) {
      const strikes = h.actionsVector.filter((a) => a?.original === h.strength)
      expect(strikes, h.name).toHaveLength(1)
    }
  })
})
