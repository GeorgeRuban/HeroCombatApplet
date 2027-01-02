import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { Combat } from './combat/combat'
import { BIGGEST_ATTACK, CombatHero, OPTIMAL_ATTACK } from './combat/combatHero'
import { look, noticedAt, senseDanger, sensesOf, UNNOTICED } from './combat/perception'
import { SamBellParser } from './parser/samBell'
import { mulberry32, setRandomSource } from './rng'

const text = readFileSync(join(__dirname, '../../public/data/characters2.txt'), 'latin1')
const { heroes } = new SamBellParser().readAll(text)
const hero = (name: string) => new CombatHero(heroes.find((h) => h.name === name)!)
afterEach(() => setRandomSource(Math.random))

it('notices someone 4" away if the roll is just made, and twice as far per 2 points', () => {
  expect([-1, 0, 1, 2, 5, 6, 20].map((madeBy) => noticedAt(madeBy))).toEqual([UNNOTICED, 4, 4, 8, 16, 32, 64])
})

it('reads Stealth from the skill list', () => {
  expect(sensesOf(hero('Judomaster')).stealth).toBe(15)
  expect(sensesOf(hero('Thor')).stealth).toBe(0)
  expect(sensesOf(hero('Wolverine')).stealth).toBe(19) // 16-, +3 w/Shadowing, Stealth, Tracking
})

it('reads Perception bonuses, telescopic senses and Danger Sense, however they are written', () => {
  const none = { sight: 0, hearing: 0, farSight: 0, farHearing: 0, stealth: 0, dangerSense: 0 }
  expect(sensesOf(hero('Black Panther'))).toMatchObject({ sight: 6, hearing: 3 })
  expect(sensesOf(hero('Wolverine'))).toMatchObject({ sight: 4, hearing: 8 })
  expect(sensesOf(hero('Golden Age Superman'))).toMatchObject({ farSight: 20, farHearing: 14 })
  expect(sensesOf(hero('Iron Man'))).toMatchObject({ farSight: 20 }) // "x1000"
  expect(sensesOf(hero('Dr Doom'))).toMatchObject({ farSight: 6 })
  expect(sensesOf(hero('Dream Girl')).dangerSense).toBe(17)
  // only underwater, only against darkness, only for detecting magic
  for (const name of ['Attuma', 'Crimson Dynamo', 'Dr Fate']) expect(sensesOf(hero(name))).toMatchObject({ ...none, stealth: expect.any(Number) as number })
})

it('knows which senses reach through walls', () => {
  const through = (name: string) => sensesOf(hero(name)).throughWalls
  expect(through('Daredevil')).toBe('Spatial Awareness')
  expect(through('Superman')).toBe('N-Ray Vision')
  expect(through('Dawnstar')).toBe('Detect Life')
  expect(through('Shadow Lass')).toBe('') // "can't see through anything solid"
  expect(through('Batman')).toBe('')
})

it('telescopic senses reach farther, but only if the roll succeeds', () => {
  expect(noticedAt(0, 4)).toBe(16)
  expect(noticedAt(-1, 20)).toBe(UNNOTICED)
  setRandomSource(() => 0.5) // every die is 4
  expect(look(hero('Dr Doom'), hero('Thor')).rolls).toContain('telescopic sight +6')
})

it('Danger Sense can fail, and Stealth hampers it', () => {
  setRandomSource(() => 0.5) // rolls 12
  expect(senseDanger(hero('Dream Girl'), 0)!.success).toBe(true)
  expect(senseDanger(hero('Dream Girl'), 6)!.success).toBe(false)
  expect(senseDanger(hero('Thor'), 0)).toBeNull()
})

it('someone attacked before they notice is at half DCV, but not from closer', () => {
  const [a, b] = [hero('Hawkeye'), hero('Captain America')]
  new Combat(a, b)
  b.x = a.x + 21 * a.direction
  b.noticesWithin = 8
  const full = b.DCVIf(false)
  expect(b.DCV).toBe(Math.floor((full + 1) / 2))
  expect(b.DCVFrom(8)).toBe(full)
})

it('whoever notices first acts first, once', () => {
  let openings = 0
  for (let seed = 1; seed <= 30; seed++) {
    setRandomSource(mulberry32(seed))
    const c = new Combat(hero('Hawkeye'), hero('Captain America'))
    c.meet()
    const first = c.opening
    if (!first) continue
    openings++
    c.nextAction()
    expect(c.narration.lastAction()!.actor).toBe(first.name)
    expect(c.opening).toBeNull()
    expect(first.unaware).toBe(false)
    c.run()
    expect(c.finished()).toBe(true)
  }
  expect(openings).toBeGreaterThan(15)
})

it('heroes with nothing in reach close in', () => {
  for (const strategy of [BIGGEST_ATTACK, OPTIMAL_ATTACK]) {
    const [a, b] = [hero('She-Hulk'), hero('Hercules')]
    const c = new Combat(a, b)
    b.x = a.x + 65 * a.direction
    a.actionChoice = b.actionChoice = strategy
    c.nextAction()
    expect(Math.abs(a.x - b.x)).toBeLessThan(65)
  }
})

/** Hawkeye, 6" from a Hercules who hasn't noticed him. */
function ambush() {
  const [archer, brick] = [hero('Hawkeye'), hero('Hercules')]
  const c = new Combat(archer, brick)
  c.hero2.x = 7
  brick.noticesWithin = UNNOTICED
  archer.actionChoice = BIGGEST_ATTACK
  return { archer, brick, text: () => c.narration.text }
}
const allDice = (face: number) => setRandomSource(() => (face - 0.5) / 6)

it('a hero who has not noticed the opponent does nothing', () => {
  const { brick, text } = ambush()
  const x = brick.x
  brick.act()
  expect(brick.x).toBe(x)
  expect(text()).toContain('Hercules, unaware of Hawkeye, does nothing.')
})

it('being hit shows them the opponent', () => {
  const { archer, brick, text } = ambush()
  allDice(1) // hits
  archer.act()
  expect(brick.unaware).toBe(false)
  expect(text()).toContain('Hercules now knows Hawkeye is there.')
})

it('a shot that misses gives them another Perception roll, easier each time', () => {
  const { archer, brick, text } = ambush()
  allDice(6) // misses; and the Perception roll fails
  archer.act()
  archer.act()
  expect(brick.unaware).toBe(true)
  expect(text()).toContain('with +2 for the shots that missed, rolls 18')
  expect(text()).toContain("still hasn't noticed Hawkeye.")
  expect(text()).toContain('with +4 for the shots that missed')
})

it('looking again can find the opponent', () => {
  const { brick } = ambush()
  // Hercules rolls 3 for Perception; Hawkeye 18 for Stealth
  let dice = 0
  setRandomSource(() => (dice++ < 3 ? 0.5 : 5.5) / 6)
  expect(brick.lookAgain()).toContain('notices Hawkeye, 6" away.')
  expect(brick.unaware).toBe(false)
})

it('they notice an opponent who comes close enough', () => {
  const c = new Combat(hero('Hawkeye'), hero('Hercules'))
  c.hero2.x = 5
  c.hero1.noticesWithin = 8
  c.nextAction() // hero1 does nothing, and then sees who is 4" away
  expect(c.hero1.unaware).toBe(false)
  expect(c.narration.text).toContain(`${c.hero1.name} notices ${c.hero2.name}, now 4" away.`)
})
