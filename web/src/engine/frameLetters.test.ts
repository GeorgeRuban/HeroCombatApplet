/** Each hero is marked in the action frames by one letter of their name. */
import { describe, expect, it } from 'vitest'
import { Combat } from './combat/combat'
import { CombatHero } from './combat/combatHero'
import { Hero } from './hero'
import { mulberry32, setRandomSource } from './rng'

function named(name: string): CombatHero {
  const h = new Hero()
  h.name = name
  return new CombatHero(h)
}

/** The frame letter of each hero, in the order given. */
function letters(a: string, b: string): [string, string] {
  const x = named(a)
  const y = named(b)
  void new Combat(x, y)
  return [x.name[x.idOffset], y.name[y.idOffset]]
}

describe('frame letters', () => {
  it('use the first letter where the names differ', () => {
    expect(letters('Spider-Man', 'Spider-Woman')).toEqual(['M', 'W'])
    expect(letters('Thor', 'Hulk')).toEqual(['T', 'H'])
  })

  it('handle a name that starts the other (the original threw)', () => {
    expect(letters('Flash', 'Flash II')).toEqual(['h', 'I'])
    expect(letters('Flash II', 'Flash')).toEqual(['I', 'h'])
    expect(letters('Iron', 'Iron Man')).toEqual(['n', 'M'])
  })

  it('tell identical names apart by their 1/2 suffix', () => {
    const c = new Combat(named('Thor'), named('Thor'))
    expect([c.hero1.name, c.hero2.name].sort()).toEqual(['Thor1', 'Thor2'])
    expect(c.hero1.idOffset).toBe(4)
  })

  it('let a prefix-named pair fight', () => {
    setRandomSource(mulberry32(7))
    try {
      const c = new Combat(named('Flash'), named('Flash II'))
      expect(() => c.run(200)).not.toThrow()
      expect(c.narration.text).toContain('Flash II')
    } finally {
      setRandomSource(Math.random)
    }
  })
})
