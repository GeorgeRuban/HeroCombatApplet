/** Hexes, 1" (2 m) across, in rows with every other row half a hex to the right. */

export interface Hex {
  x: number
  y: number
}

/** Distance between the centers of two rows, when hexes are 1 wide. */
export const ROW = Math.sqrt(3) / 2

export const same = (a: Hex, b: Hex): boolean => a.x === b.x && a.y === b.y

/** Along the row, and along one of the diagonals: straight lines are straight in these. */
const axial = ({ x, y }: Hex): [number, number] => [x - (y - (y & 1)) / 2, y]
const fromAxial = (q: number, r: number): Hex => ({ x: q + (r - (r & 1)) / 2, y: r })

/** Distance in hexes: 1 for neighbors. */
export function apart(a: Hex, b: Hex): number {
  const [aq, ar] = axial(a)
  const [bq, br] = axial(b)
  return Math.max(Math.abs(aq - bq), Math.abs(ar - br), Math.abs(aq + ar - bq - br))
}

export function neighbors({ x, y }: Hex): Hex[] {
  const s = y & 1
  return [
    { x: x + 1, y }, { x: x - 1, y },
    { x: x + s, y: y - 1 }, { x: x + s - 1, y: y - 1 },
    { x: x + s, y: y + 1 }, { x: x + s - 1, y: y + 1 },
  ]
}

/** The hex `t` of the way from a to b, or beyond b if t is over 1. A line
 * along the edge between two hexes takes the one on the side of `lean`. */
function along(a: Hex, b: Hex, t: number, lean = 1): Hex {
  const [aq, ar] = axial(a)
  const [bq, br] = axial(b)
  const q = aq + (bq - aq) * t + lean * 1e-6
  const r = ar + (br - ar) * t + lean * 2e-6
  let [rq, rr] = [Math.round(q), Math.round(r)]
  const rs = Math.round(-q - r)
  const [dq, dr, ds] = [Math.abs(rq - q), Math.abs(rr - r), Math.abs(rs + q + r)]
  if (dq > dr && dq > ds) rq = -rr - rs
  else if (dr > ds) rr = -rq - rs
  return fromAxial(rq, rr)
}

/** The hexes between two others, in a straight line. */
export function between(a: Hex, b: Hex, lean = 1): Hex[] {
  const n = apart(a, b)
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => along(a, b, (i + 1) / n, lean))
}

/** The next `count` hexes past b, on a straight line from a. */
export function beyond(a: Hex, b: Hex, count: number): Hex[] {
  const n = apart(a, b)
  return n === 0 ? [] : Array.from({ length: count }, (_, i) => along(a, b, (n + i + 1) / n))
}

/** The middle of a hex, when hexes are 1 wide. */
export const middleOf = ({ x, y }: Hex): Hex => ({ x: x + (y & 1) / 2 + 0.5, y: y * ROW + 1 / Math.sqrt(3) })

/** The hex a point is in. */
export function hexAt(p: Hex): Hex {
  const y = Math.round((p.y - 1 / Math.sqrt(3)) / ROW)
  const x = Math.round(p.x - (y & 1) / 2 - 0.5)
  const off = (h: Hex) => {
    const m = middleOf(h)
    return (m.x - p.x) ** 2 + (m.y - p.y) ** 2
  }
  return [{ x, y }, ...neighbors({ x, y })].reduce((a, b) => (off(b) < off(a) ? b : a))
}
