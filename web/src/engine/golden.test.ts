/** Compares the TypeScript port with output captured from the original Java
 * applet (tools/golden/build.sh). Every parse and every seeded fight must
 * match character for character. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Combat } from './combat/combat'
import { CombatHero, LEARNED_ATTACK, OPTIMAL_ATTACK } from './combat/combatHero'
import type { Hero } from './hero'
import { SamBellParser, toSamBell } from './parser/samBell'
import { mulberry32, setRandomSource } from './rng'

interface GoldenHero {
  file: string
  index: number
  name: string
  group: string
  text: string
  heroText: string
  samBellText: string
  combatText?: string
  parsedPowers?: string[]
  actions?: string[]
  combatError?: string
}
interface GoldenCombat {
  file: string
  a: number
  b: number
  seed: number
  actions: number
  winner: string | null
  error: string | null
  log: string
}

const dir = join(__dirname, '__golden__')
const goldenHeroes: GoldenHero[] = JSON.parse(readFileSync(join(dir, 'heroes.json'), 'utf8'))
const goldenCombats: GoldenCombat[] = JSON.parse(readFileSync(join(dir, 'combats.json'), 'utf8'))

const files = ['characters.txt', 'characters2.txt']
const parsed: Record<string, Hero[]> = {}
for (const f of files) {
  const text = readFileSync(join(__dirname, '../../public/data', f), 'latin1')
  const { heroes, error } = new SamBellParser().readAll(text)
  if (error) throw error
  parsed[f] = heroes
}

describe('Sam Bell parsing matches the Java applet', () => {
  for (const f of files) {
    it(`${f}: same number of heroes`, () => {
      expect(parsed[f].length).toBe(goldenHeroes.filter((g) => g.file === f).length)
    })
  }

  it.each(goldenHeroes.map((g) => [`${g.file} #${g.index} ${g.name}`, g] as const))('%s', (_, g) => {
    const h = parsed[g.file][g.index]
    expect(h.name).toBe(g.name)
    expect(h.group).toBe(g.group)
    expect(h.text).toBe(g.text)
    expect(h.toString()).toBe(g.heroText)
    expect(toSamBell(h)).toBe(g.samBellText)

    const ch = new CombatHero(h)
    expect(ch.parsedPowers.map((p) => p.toString())).toEqual(g.parsedPowers)
    expect(ch.toString()).toBe(g.combatText)
    // Optimal and Learned Attack are new: the original had only the other strategies
    expect(ch.findActions().filter((a) => a !== OPTIMAL_ATTACK && a !== LEARNED_ATTACK).map((a) => a.toString())).toEqual(g.actions)
  })
})

describe('Seeded combats match the Java applet', () => {
  it.each(goldenCombats.map((g) => [`${g.file} ${g.a} v ${g.b} seed ${g.seed}`, g] as const))('%s', (_, g) => {
    setRandomSource(mulberry32(g.seed))
    const heroes = parsed[g.file]
    const combat = new Combat(new CombatHero(heroes[g.a]), new CombatHero(heroes[g.b]))
    let actions = 0
    while (!combat.finished() && actions < 2000) {
      combat.nextAction()
      ++actions
    }
    expect(combat.narration.text).toBe(g.log)
    expect(actions).toBe(g.actions)
    expect(combat.victor?.name ?? null).toBe(g.winner)
  })
})
