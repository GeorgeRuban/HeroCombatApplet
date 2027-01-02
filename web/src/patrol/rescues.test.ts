import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { Hero } from '../engine/hero'
import { SamBellParser } from '../engine/parser/samBell'
import { mulberry32, setRandomSource } from '../engine/rng'
import { play } from './bot'
import type { Arrival } from './crimes'
import { Figure } from './figure'
import { apart } from './hex'
import { Falling, HouseFire, RESCUES, Rescue, type RescueKind, Wreck, suits } from './rescues'
import { Street } from './street'

const { heroes } = new SamBellParser().readAll(readFileSync('public/data/characters2.txt', 'latin1'))
const named = (name: string): Hero => heroes.find((h) => h.name === name)!

beforeEach(() => setRandomSource(mulberry32(1)))
afterEach(() => setRandomSource(Math.random))

/** Lets things run their course, with nobody helping. */
function watch(m: Rescue): string {
  while (!m.over) {
    if (m.yours) m.wait()
    else m.advance()
  }
  return m.log.map((l) => l.text).join(' ')
}

test('every kind of rescue plays to its end, whenever the hero arrives', () => {
  for (const kind of Object.keys(RESCUES) as RescueKind[]) {
    for (const arrival of ['early', 'on time', 'late'] as Arrival[]) {
      for (const count of [1, 3]) {
        const m = new RESCUES[kind](named('Spiderman'), undefined, count, arrival)
        play(m)
        expect(m.result!.best).toBe(3 * count)
        expect(m.result!.points).toBeLessThanOrEqual(m.result!.best)
      }
    }
  }
}, 30_000)

test('left alone, a burning car blows up', () => {
  const m = new Wreck(named('Batman'))
  expect(watch(m)).toMatch(/blows up/)
  expect(m.victim!.hurt).toBeGreaterThan(4)
})

test('left alone, a burning house comes down', () => {
  const m = new HouseFire(named('Batman'))
  m.victim!.trap = { what: 'a beam', DEF: 4, BODY: 5, STR: 20 }
  expect(watch(m)).toMatch(/roof comes down/)
})

test('someone falling picks up speed, and a long fall is as bad as it is fast', () => {
  const m = new Falling(named('Batman'))
  m.victim!.height = 20
  expect(watch(m)).toMatch(/falls: 15" to go.*falling: 5" to go.*hits the ground/)
})

test('the strong can wrench a car door open, and the rest have to break it or work it loose', () => {
  const ways = (name: string) => {
    const m = new Wreck(named(name))
    Object.assign(m.hero, { x: m.victim!.x, y: m.victim!.y - 1 })
    m.advance()
    return m.tasks().map((t) => t.note.split(' ')[0])
  }
  expect(ways('Thing')).toEqual(['wrench'])
  expect(ways('Cyclops')).toContain('work')
})

test('whoever is picked up goes where the hero goes, until they are safe', () => {
  const m = new Wreck(named('Thing'))
  const { hero } = m
  const victim = m.victim!
  victim.STUN.value = -5
  victim.out = true
  Object.assign(hero, { x: victim.x, y: victim.y - 1 })
  m.advance()
  m.perform(m.tasks()[0])
  m.perform(m.tasks()[0])
  expect(victim.heldBy).toBe(hero)
  while (!m.yours) m.advance()
  const [to] = [...m.moves()].filter(([, o]) => o.pace === 'half').reduce((a, b) => (apart(Street.at(b[0]), m.engine) > apart(Street.at(a[0]), m.engine) ? b : a))
  m.move(Street.at(to))
  expect([victim.x, victim.y]).toEqual([hero.x, hero.y])
})

test('carrying people slows down those who are not strong enough for it', () => {
  const slowed = (name: string, people: number) => {
    const f = new Figure(0, 'hero', named(name))
    const before = f.ways[0].distance
    f.load = people * 100
    return before - f.ways[0].distance
  }
  expect([slowed('Daredevil', 1), slowed('Daredevil', 2), slowed('Thing', 2)]).toEqual([0, 1, 0])
  const weak = new Figure(0, 'hero', named('Storm'))
  weak.STR.value = 10
  weak.load = 100
  expect(weak.slowed).toBe(8)
  for (const w of weak.ways) expect(w.distance).toBeGreaterThan(0)
})

test('there is no room to swing in a house', () => {
  const m = new HouseFire(named('Daredevil'))
  const farthest = () => Math.max(0, ...[...m.moves().values()].filter((o) => /swing/i.test(o.by.name!)).map((o) => o.path.length))
  const swings = () => [...m.moves()].filter(([i, o]) => /swing/i.test(o.by.name!) && m.street.indoors(Street.at(i)))
  m.advance()
  expect(swings()).toEqual([])
  Object.assign(m.hero, m.street.scene)
  expect(farthest()).toBeLessThanOrEqual(2)
})

test('people in a burning house have to be found, except by those whose senses reach through walls', () => {
  const unknown = (name: string) => {
    const m = new HouseFire(named(name), undefined, 3)
    return m.victims.filter((v) => m.hidden(v)).length
  }
  expect([unknown('Daredevil'), unknown('Superman'), unknown('Batman')]).toEqual([0, 0, 3])

  const m = new HouseFire(named('Batman'))
  const victim = m.victim!
  m.fires.clear()
  victim.out = true // so as not to call for help
  m.advance()
  expect(m.stateOf(victim)).toBe('somewhere inside')
  expect(m.knownAt(victim)).toBeUndefined()
  // From the next hex, nobody can be missed.
  const [beside] = [...m.street.walk(victim, 1).keys()].slice(1)
  Object.assign(m.hero, Street.at(beside))
  m.wait()
  while (!m.yours) m.advance()
  expect(m.hidden(victim)).toBe(false)
  expect(m.log.some((l) => /finds|sees/.test(l.text))).toBe(true)
})

test('smoke costs someone unconscious 1 BODY a phase, as drowning does', () => {
  const m = new HouseFire(named('Superman'))
  const victim = m.victim!
  victim.STUN.value = -5
  victim.out = victim.prone = true
  // Beside a fierce fire that can't spread to them, for a turn.
  setRandomSource(() => 0.99)
  m.fires.clear()
  m.fires.set(Street.index([...m.street.walk(victim, 1).keys()].slice(1).map(Street.at)[0]), 3)
  const before = victim.BODY.value
  while (m.turn < 2 || m.segment < 12) {
    if (m.yours) m.wait()
    else m.advance()
  }
  expect(before - victim.BODY.value).toBe(2)
})

test('hearing someone tells only which room they are in', () => {
  const m = new HouseFire(named('Batman'))
  const victim = m.victim!
  m.fires.clear()
  victim.out = false
  Object.assign(victim, { x: 12, y: 4 })
  victim.trap = { what: 'a beam', DEF: 4, BODY: 5, STR: 20 }
  Object.assign(m.hero, { x: 7, y: 4 }) // just outside the wall
  setRandomSource(() => 0) // every die is 1
  m.advance()
  expect(m.hidden(victim)).toBe(true)
  expect(m.stateOf(victim)).toBe('heard in the back left room')
  expect(m.log.at(-1)!.text).not.toMatch(/beam/)
})

test('walls are counted once each, however thick', () => {
  const { street } = new HouseFire(named('Batman'))
  expect(street.walls({ x: 7, y: 4 }, { x: 12, y: 4 })).toBe(1)
  expect(street.walls({ x: 12, y: 4 }, { x: 20, y: 4 })).toBe(1)
  expect(street.walls({ x: 12, y: 4 }, { x: 14, y: 4 })).toBe(0)
})

test('only those who can do something are sent to catch people', () => {
  const can = (name: string) => suits('fall', new Figure(0, 'hero', named(name)))
  expect([can('Storm'), can('Thing'), can('Hawkeye')]).toEqual([true, true, false])
})
