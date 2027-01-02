import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { Hero } from '../engine/hero'
import { SamBellParser } from '../engine/parser/samBell'
import { mulberry32, setRandomSource } from '../engine/rng'
import { play } from './bot'
import { type Hex, apart, beyond, hexAt, middleOf, neighbors } from './hex'
import { type Arrival, Mugging } from './crimes'
import type { Pace } from './encounter'
import { careful, outlook } from './odds'
import { HEIGHT, Street, type Tile, WIDTH, makeStreet } from './street'

const { heroes } = new SamBellParser().readAll(readFileSync('public/data/characters2.txt', 'latin1'))
const named = (name: string): Hero => heroes.find((h) => h.name === name)!

beforeEach(() => setRandomSource(mulberry32(1)))
afterEach(() => setRandomSource(Math.random))

/** An empty lot, with a wall down column 20. The mugging is at (10, 12), and the hero arrives beside it. */
function lot(arrival: Hex): Street {
  const tiles = Array.from({ length: WIDTH * HEIGHT }, (_, i): Tile => (Street.at(i).x === 20 ? 'building' : 'road'))
  return new Street(tiles, { x: 10, y: 12 }, arrival)
}

/** Has the hero hit a mugger placed at a hex, with 6s for damage, and as much knockback as can be. */
function clobber(m: Mugging, at: Hex): void {
  Object.assign(m.thugs[0], at)
  const [option] = m.attacksOn(m.thugs[0])
  let rolls = 0
  setRandomSource(() => (rolls++ < 3 ? 0.35 : rolls <= 3 + option.full.power ? 0.99 : 0))
  m.attack(m.thugs[0], option, option.full)
}

test('hexes: six neighbors, straight lines, and back from the middle', () => {
  for (const h of [{ x: 5, y: 4 }, { x: 5, y: 5 }]) {
    for (const n of neighbors(h)) {
      expect(apart(h, n)).toBe(1)
      expect(apart(h, beyond(h, n, 3)[2])).toBe(4)
      expect(hexAt(middleOf(n))).toEqual(n)
    }
  }
})

test('every street has a way from the hero to the mugging', () => {
  for (let i = 0; i < 200; i++) {
    const s = makeStreet()
    expect(s.walk(s.arrival).has(Street.index(s.scene))).toBe(true)
  }
})

test('a wall blocks sight, and stops knockback', () => {
  const m = new Mugging(named('Thing'), lot({ x: 17, y: 5 }), 1)
  expect(m.sees({ x: 18, y: 5 }, { x: 22, y: 5 })).toBe(false)
  m.advance()
  clobber(m, { x: 18, y: 5 })
  expect(m.thugs[0]).toMatchObject({ x: 19, y: 5, out: true })
  expect(m.log.some((l) => l.text.includes('into a wall'))).toBe(true)
  expect(m.log.some((l) => l.text.includes('is here'))).toBe(false) // nobody's awake to notice
})

test('knockback into a bystander hurts them too', () => {
  const m = new Mugging(named('Thing'), lot({ x: 11, y: 5 }), 1)
  Object.assign(m.victim!, { x: 14, y: 5 })
  m.advance()
  clobber(m, { x: 12, y: 5 })
  expect(m.thugs[0]).toMatchObject({ x: 13, y: 5 })
  expect(m.victim!.STUN.value).toBeLessThan(m.victim!.original.STUN.value)
})

test('a half move leaves time to attack, and a full move doesn’t', () => {
  const m = new Mugging(named('Colossus'), lot({ x: 2, y: 12 }), 1)
  m.advance()
  const moves = [...m.moves()]
  const go = (pace: Pace) => Street.at(moves.find(([, o]) => o.pace === pace)![0])
  const other = new Mugging(named('Colossus'), lot({ x: 2, y: 12 }), 1)
  other.advance()
  m.move(go('half'))
  other.move(go('full'))
  expect([m.yours, other.yours]).toEqual([true, false])
})

test('non-combat speed goes twice as far, at half DCV', () => {
  const m = new Mugging(named('Colossus'), lot({ x: 2, y: 12 }), 1)
  m.advance()
  const DCV = m.hero.defending(false)
  const [far, option] = [...m.moves()].reduce((a, b) => (b[1].path.length > a[1].path.length ? b : a))
  expect([option.pace, option.path.length]).toEqual(['non-combat', 14]) // he runs 7"
  m.move(Street.at(far))
  expect([m.yours, m.hero.defending(false)]).toEqual([false, Math.floor((DCV + 1) / 2)])
})

test('a flyer hovers after flying, until they fall', () => {
  const m = new Mugging(named('Storm'), lot({ x: 2, y: 12 }), 1)
  m.advance()
  expect(m.hero.hovering).toBe(false)
  m.move({ x: 5, y: 5 })
  expect(m.hero.hovering).toBe(true)
  m.hero.fall()
  expect(m.hero.hovering).toBe(false)
  m.hero.getUp()
  expect(m.hero.hovering).toBe(false)
})

test('a swinger hangs from the line after swinging, and not after running', () => {
  const m = new Mugging(named('Daredevil'), lot({ x: 2, y: 12 }), 1)
  m.hero.movedBy('Swinging')
  expect([m.hero.swinging, m.hero.hovering]).toEqual([true, false])
  m.hero.movedBy('Run')
  expect(m.hero.swinging).toBe(false)
})

/** Lets a mugging run its course, with the hero too far off to be noticed. */
function watch(arrival: Arrival): Mugging {
  const m = new Mugging(named('Black Panther'), lot({ x: 39, y: 24 }), 2, arrival)
  while (!m.over) {
    if (m.yours) m.wait()
    else m.advance()
  }
  return m
}

test('early, the victim is followed home and then robbed', () => {
  const m = watch('early')
  const told = m.log.map((l) => l.text).join(' ')
  expect(told).toMatch(/walking home.*follows.*looking for the key.*demands money.*gets away with the money/)
})

test('muggers who see the hero in time rob nobody', () => {
  const m = new Mugging(named('Colossus'), lot({ x: 39, y: 24 }), 2, 'early')
  const [lead] = m.thugs
  Object.assign(m.hero, { x: lead.x + 1, y: lead.y })
  while (!m.over) {
    if (m.yours) m.wait()
    else m.advance()
  }
  expect(m.deterred).toBe(true)
  expect(m.thugs.some((t) => t.carries !== null)).toBe(false)
})

test('late, they already have the money', () => {
  const m = new Mugging(named('Thing'), makeStreet(), 2, 'late')
  expect(m.thugs[0].carries !== null).toBe(true)
  expect(apart(m.hero, m.victim!)).toBeLessThan(20)
})

test('careful blows take muggers out without leaving them dying', () => {
  const m = new Mugging(named('She-Hulk'), lot({ x: 2, y: 12 }), 1)
  const [thug] = m.thugs
  const strike = m.hero.strength.getAction() as Parameters<typeof careful>[0]
  expect(outlook(strike, { power: strike.damageClass, pull: false }, thug, 14).grave).toBeGreaterThan(0.5)
  const o = outlook(strike, careful(strike, thug, 14), thug, 14)
  expect(o.out).toBeGreaterThan(0.95)
  expect(o.grave).toBeLessThanOrEqual(0.01)
})

test('any hero can play a mugging to its end', () => {
  heroes.forEach((h, i) => {
    setRandomSource(mulberry32(i))
    const arrivals: Arrival[] = ['early', 'on time', 'late']
    const m = new Mugging(h, undefined, undefined, arrivals[i % 3])
    play(m)
    expect(m.result!.points).toBeLessThanOrEqual(m.result!.best)
  })
}, 30_000)
