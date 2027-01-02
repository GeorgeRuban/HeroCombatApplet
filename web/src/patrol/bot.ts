/** Plays the hero, for tests and for finding a fair villain: goes for the nearest foe and hits them. */
import { type Hex, apart, neighbors } from './hex'
import type { Encounter } from './encounter'
import { HouseFire, Rescue } from './rescues'
import { Showdown } from './showdown'
import { Street, roomAt } from './street'

export function botPhase(m: Encounter, allOut = false): void {
  if (m instanceof Rescue) return rescuePhase(m)
  const { hero } = m
  const foes = m.thugs.filter((t) => t.up).sort((a, b) => apart(a, hero) - apart(b, hero))
  for (const foe of foes) {
    const best = m.attacksOn(foe)[0]
    if (best && best.careful.END > hero.END.value && m.canRecover) return m.rest()
    if (best && best.chance > 0.3) return m.attack(foe, best, allOut ? best.full : best.careful)
  }
  if (hero.STUN.value < hero.original.STUN.value / 3 && m.canRecover) return m.rest()
  // As near as possible, with time left to act if it can be done.
  const goal = foes[0]
  const steps = m.street.walk(goal)
  let to = -1
  let least = steps.get(Street.index(hero))?.steps ?? Infinity
  for (const [i, { pace }] of m.moves()) {
    // Half DCV doesn't matter much against a mugger, but it does against a villain.
    if (pace === 'non-combat' && m instanceof Showdown) continue
    const cost = (steps.get(i)?.steps ?? Infinity) - (pace === 'half' ? 0.5 : 0)
    if (cost < least) [to, least] = [i, cost]
  }
  if (to < 0) m.wait()
  else m.move(Street.at(to))
}

/** Does whatever is likeliest to help from here, or else heads for whoever needs it, and then for safety. */
function rescuePhase(m: Rescue): void {
  const { hero, held } = m
  const task = m.tasks().sort((a, b) => (b.chance ?? 1) - (a.chance ?? 1))[0]
  if (task && (task.chance ?? 1) > 0.05) return m.perform(task)
  const costs = toGo(m, held.length ? m.street.arrival : m.neediest ?? unsearched(m))
  const cost = (i: number) => (held.length && m.safe(Street.at(i)) ? -99 : costs.get(i) ?? Infinity)
  let best: () => void = () => m.wait()
  let least = cost(Street.index(hero))
  const consider = (c: number, act: () => void) => {
    if (c < least) [best, least] = [act, c]
  }
  for (const [i, { pace, burns }] of m.moves()) consider(cost(i) + burns * FLAMES - (pace === 'half' ? 0.5 : 0), () => m.move(Street.at(i)))
  for (const [i, spot] of m.spots()) if (spot.chance! > 0.3) consider(cost(i) + WALL, () => m.perform(spot))
  best()
}

/** The nearest place nobody has looked, in a room where someone was heard if there is one. */
function unsearched(m: Rescue): Hex {
  if (!(m instanceof HouseFire)) return m.street.arrival
  const places = [...m.street.walk(m.hero).keys()].filter((i) => m.street.tiles[i] === 'floor' && !m.searched.has(i)).map(Street.at)
  const rooms = [...m.heard.values()].map((r) => r.name)
  return places.find((h) => rooms.includes(roomAt(h).name)) ?? places[0] ?? m.street.arrival
}

/** How many inches out of the way it's worth going to avoid a burning hex, or breaking through a wall. */
const FLAMES = 4
const WALL = 6

/** How far everywhere is from somewhere, with that much added for what's in the way. */
function toGo(m: Rescue, goal: Hex): Map<number, number> {
  const costs = new Map([[Street.index(goal), 0]])
  const queue = [...costs.keys()]
  const strong = m.hero.STR.value >= 25
  for (const i of queue) {
    const here = Street.at(i)
    const c = costs.get(i)! + 1 + (m.burning(here) ? FLAMES : 0) + (m.street.tile(here) === 'wall' ? WALL : 0)
    for (const h of neighbors(here)) {
      if (!Street.inside(h) || !(m.street.open(h) || (strong && m.street.tile(h) === 'wall'))) continue
      const j = Street.index(h)
      if (c >= (costs.get(j) ?? Infinity)) continue
      costs.set(j, c)
      queue.push(j)
    }
  }
  return costs
}

/** Plays to the end. */
export function play(m: Encounter, allOut = false): void {
  for (let i = 0; i < 2000 && !m.over; i++) {
    if (m.yours) botPhase(m, allOut)
    else m.advance()
  }
  if (!m.over) throw new Error('Never ends')
}
