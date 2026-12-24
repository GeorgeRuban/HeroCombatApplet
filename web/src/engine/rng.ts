/**
 * All randomness in the engine goes through random(). By default it is
 * Math.random; tests (and replayable fights) install a seeded source.
 * The seeded generator is mulberry32, bit-identical to
 * tools/golden/Rng.java so fights can be compared with the original.
 */

export type RandomSource = () => number

let source: RandomSource = Math.random

export function random(): number {
  return source()
}

export function setRandomSource(fn: RandomSource): void {
  source = fn
}

export function mulberry32(seed: number): RandomSource {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Roll 1d6. */
export function dieRoll(): number {
  return Math.trunc(random() * 6) + 1
}

/** 3d6. */
export function attackRoll(): number {
  return dieRoll() + dieRoll() + dieRoll()
}
