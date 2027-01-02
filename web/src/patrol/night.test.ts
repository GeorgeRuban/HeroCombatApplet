import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { Hero } from '../engine/hero'
import { SamBellParser } from '../engine/parser/samBell'
import { mulberry32, setRandomSource } from '../engine/rng'
import { play } from './bot'
import { type Arrival, Assault, Burglary, CRIMES, type CrimeKind, Deal } from './crimes'
import type { Encounter } from './encounter'
import { LENGTH, Night, arrivalOdds, isVillain, seekVillain } from './night'
import { PATIENCE, Showdown } from './showdown'
import { Figure } from './figure'

const { heroes } = new SamBellParser().readAll(readFileSync('public/data/characters2.txt', 'latin1'))
const named = (name: string): Hero => heroes.find((h) => h.name === name)!

beforeEach(() => setRandomSource(mulberry32(1)))
afterEach(() => setRandomSource(Math.random))

/** Lets things run their course, with the hero looking on from too far off to be noticed. */
function watch(m: Encounter): string {
  Object.assign(m.hero, { x: -99, y: -99 })
  while (!m.over) {
    if (m.yours) m.wait()
    else m.advance()
  }
  return m.log.map((l) => l.text).join(' ')
}

test('every kind of crime plays to its end, whenever the hero arrives', () => {
  const arrivals: Arrival[] = ['early', 'on time', 'late']
  for (const kind of Object.keys(CRIMES) as CrimeKind[]) {
    for (const arrival of arrivals) {
      for (let gang = 1; gang <= 4; gang++) {
        const m = new CRIMES[kind](named('Daredevil'), undefined, gang, arrival)
        play(m)
        expect(m.result!.points).toBeLessThanOrEqual(m.result!.best)
      }
    }
  }
}, 30_000)

test('left alone, a beating puts the victim out', () => {
  const m = new Assault(named('Batman'), undefined, 2, 'early')
  expect(watch(m)).toMatch(/against a wall.*attacks.*That’ll do/)
  expect(m.victim!.out).toBe(true)
})

test('left alone, burglars get in and get away', () => {
  const m = new Burglary(named('Batman'), undefined, 2, 'early')
  expect(watch(m)).toMatch(/works at the lock.*door open.*fills a bag.*gets away with a bag of loot/)
})

test('left alone, a deal goes through', () => {
  const m = new Deal(named('Batman'), undefined, 2, 'early')
  expect(watch(m)).toMatch(/haggles.*hands over the drugs/)
  expect(m.thugs.map((t) => t.carries)).toEqual(['the cash', 'the drugs'])
})

test('a villain who gets nowhere leaves', () => {
  const m = new Showdown(named('Superman'), named('Batroc'))
  while (!m.over) {
    if (m.yours) m.wait()
    else m.advance()
  }
  expect(m.villain.gone).toBe(true)
  expect(m.turn).toBe(PATIENCE + 1)
})

test('the nearer and the faster, the earlier', () => {
  const early = (name: string, blocks: number) => arrivalOdds(new Figure(0, 'hero', named(name)), blocks).early
  expect(early('Thing', 1)).toBeGreaterThan(early('Thing', 10))
  expect(early('Storm', 8)).toBeGreaterThan(early('Thing', 8))
})

test('the villain is one', () => {
  const [villain] = [...seekVillain(named('Batman'), heroes)].slice(-1)
  expect(isVillain(villain)).toBe(true)
}, 30_000)

test('wounds and spent charges last all night, but STUN and END come back', () => {
  const armed = heroes.find((h) => new Figure(0, 'hero', h).parsedPowers.some((p) => p.charges > 1))!
  const night = new Night(armed, named('Batroc'))
  const e = night.answer(night.calls[0])
  const { hero } = e
  const i = hero.parsedPowers.findIndex((p) => p.charges > 1)
  play(e)
  hero.BODY.value = hero.original.BODY.value - 3
  hero.parsedPowers[i].charges = 1
  night.finish(e, 'mugging')
  const next = night.figure()
  expect([next.hurt, next.parsedPowers[i].charges]).toEqual([3, 1])
  expect([next.STUN.value, next.END.value]).toEqual([next.original.STUN.value, next.original.END.value])
})

test('a night is four calls and a villain, and can be saved after any of them', () => {
  let night = new Night(named('Captain America'), named('Batroc'))
  for (let i = 0; i < LENGTH && !night.end; i++) {
    expect(night.villainNext).toBe(i === LENGTH - 1)
    const [call] = night.calls
    const e = call ? night.answer(call) : night.face()
    play(e)
    night.finish(e, call?.kind ?? 'villain')
    const again = Night.load(night.save(), heroes)!
    expect(again.save()).toBe(night.save())
    night = again
  }
  expect(night.end).toBe('finished')
}, 30_000)

test('a saved night that makes no sense is ignored', () => {
  expect(Night.load('{"version":1}', heroes)).toBeNull()
  expect(Night.load('nonsense', heroes)).toBeNull()
})
