/** A stretch of street, seen from above: where people can stand, walk and see. */
import { random } from '../engine/rng'
import { type Hex, between, neighbors } from './hex'

export const WIDTH = 40
export const HEIGHT = 25

export type Tile = 'road' | 'walk' | 'alley' | 'building' | 'car'

const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]
const upTo = (n: number): number => Math.floor(random() * n)

export class Street {
  readonly tiles: Tile[]
  /** Where the mugging happens: in a dead-end alley. */
  readonly scene: Hex
  /** Where the hero turns up: at one end of the street. */
  readonly arrival: Hex

  constructor(tiles: Tile[], scene: Hex, arrival: Hex) {
    this.tiles = tiles
    this.scene = scene
    this.arrival = arrival
  }

  static inside({ x, y }: Hex): boolean {
    return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT
  }

  static index({ x, y }: Hex): number {
    return y * WIDTH + x
  }

  static at(index: number): Hex {
    return { x: index % WIDTH, y: Math.floor(index / WIDTH) }
  }

  /** What's there; a building, if it's off the map. */
  tile(h: Hex): Tile {
    return Street.inside(h) ? this.tiles[Street.index(h)] : 'building'
  }

  /** Whether anyone can stand there. */
  open(h: Hex): boolean {
    const t = this.tile(h)
    return t !== 'building' && t !== 'car'
  }

  /** Whether it's a way off the map. */
  isExit(h: Hex): boolean {
    return this.open(h) && (h.x === 0 || h.y === 0 || h.x === WIDTH - 1 || h.y === HEIGHT - 1)
  }

  /** Whether nothing but cars and people is between two hexes. Works the same both ways. */
  clear(a: Hex, b: Hex): boolean {
    const free = (lean: number) => between(a, b, lean).every((h) => this.tile(h) !== 'building')
    return free(1) || free(-1)
  }

  /** On foot from a hex: for everywhere within `limit` steps, how many steps
   * it takes and the hex before it, by index. `blocked` hexes can't be entered. */
  walk(from: Hex, limit = Infinity, blocked: ReadonlySet<number> = new Set()): Map<number, { steps: number; before: number }> {
    const start = Street.index(from)
    const reached = new Map([[start, { steps: 0, before: start }]])
    const queue = [start]
    for (const i of queue) {
      const { steps } = reached.get(i)!
      if (steps >= limit) break
      for (const h of neighbors(Street.at(i))) {
        const j = Street.index(h)
        if (!this.open(h) || reached.has(j) || blocked.has(j)) continue
        reached.set(j, { steps: steps + 1, before: i })
        queue.push(j)
      }
    }
    return reached
  }
}

const NORTH = 8 // the first row of the sidewalk below the northern buildings
const SOUTH = 16 // the last row of the southern sidewalk

/** A street from left to right, with buildings and alleys on both sides and cars at the curbs. */
export function makeStreet(): Street {
  const tiles: Tile[] = Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
    const { y } = Street.at(i)
    return y < NORTH || y > SOUTH ? 'building' : y < NORTH + 2 || y > SOUTH - 2 ? 'walk' : 'road'
  })
  const set = (x: number, y: number, t: Tile) => {
    tiles[Street.index({ x, y })] = t
  }

  // Two alleys on each side, clear of each other and of the ends of the street.
  const alleys = [true, false].flatMap((north) => [5 + upTo(9), 23 + upTo(10)].map((x) => ({ north, x, width: 3 + upTo(2) })))
  for (const { north, x, width } of alleys) {
    for (let y = north ? 0 : SOUTH + 1; y < (north ? NORTH : HEIGHT); y++) for (let i = 0; i < width; i++) set(x + i, y, 'alley')
  }
  for (const y of [NORTH + 2, SOUTH - 2]) {
    for (let x = 2 + upTo(4); x < WIDTH - 4; x += 3 + upTo(6)) {
      // Nobody parks across an alley.
      if (alleys.some((a) => a.north === (y < 12) && x + 1 >= a.x && x < a.x + a.width)) continue
      set(x, y, 'car')
      set(x + 1, y, 'car')
    }
  }

  // The mugging is in a dead end, so the only way out is past the hero.
  const { north, x, width } = pick(alleys)
  for (let i = 0; i < width; i++) for (const y of north ? [0, 1] : [HEIGHT - 2, HEIGHT - 1]) set(x + i, y, 'building')
  const scene = { x: x + Math.floor(width / 2), y: north ? NORTH - 2 - upTo(2) : SOUTH + 2 + upTo(2) }
  // From whichever end is farther, so there's some way to go.
  const arrival = { x: scene.x < WIDTH / 2 ? WIDTH - 1 : 0, y: NORTH + 4 }
  return new Street(tiles, scene, arrival)
}
