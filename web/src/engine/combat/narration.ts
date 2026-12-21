/** Collects combat commentary. `text` is byte-for-byte what the original
 * applet printed; `entries` carries the same content in structured form
 * for the UI (headers, prose, and "comic frame" hex strips), plus an
 * 'action' entry per hero action that the combat strip animates. */

export interface FrameMarker {
  /** Letter used for the hero in the ASCII frame. */
  letter: string
  name: string
}

/** A hero's position on the hex line, and how they stand. */
export interface HexPosition {
  name: string
  x: number
  /** CombatHero.status(): '', 'stunned', 'unconscious', ... */
  status: string
  STUN: number
  BODY: number
  END: number
}

/** One animatable thing that happened during an action, in order. */
export type ActionStep =
  /** Moved under its own power, or was knocked back. */
  | { kind: 'move' | 'knockback'; who: string; from: number; to: number }
  /** An attack from one hex at another. A ranged miss flies `overshoot` hexes past. */
  | {
    kind: 'attack'; who: string; target: string; from: number; to: number
    ranged: boolean; hit: boolean; projectile: 'ray' | 'missile'; overshoot: number
  }
  /** Took damage (from an attack or from knockback / knockdown). */
  | { kind: 'hit'; who: string; stunned: boolean }
  /** Knocked down where they stand. */
  | { kind: 'knockdown'; who: string }
  /** Spent the phase recovering from being stunned. */
  | { kind: 'unstun'; who: string }

/** Everything one hero's action did, for the combat strip. */
export interface ActionEvent {
  kind: 'action'
  round: number
  phase: number
  actor: string
  start: HexPosition[]
  steps: ActionStep[]
  /** Positions afterwards; set when the action ends. */
  end: HexPosition[]
}

export type NarrationEntry =
  | { kind: 'header'; round: number; phase: number }
  | { kind: 'text'; text: string }
  | { kind: 'frame'; frame: string; markers: FrameMarker[] }
  | ActionEvent

export class Narration {
  text = ''
  entries: NarrationEntry[] = []

  print(s: string): void {
    this.text += s
    const last = this.entries[this.entries.length - 1]
    if (last && last.kind === 'text') last.text += s
    else this.entries.push({ kind: 'text', text: s })
  }

  println(s: string): void {
    this.print(s + '\n')
  }

  header(round: number, phase: number): void {
    this.text += `Round ${round}, phase ${phase}:\n`
    this.entries.push({ kind: 'header', round, phase })
  }

  /** The action in progress, if any. */
  private current: ActionEvent | null = null

  /** Starts recording a hero's action (adds no text). */
  beginAction(round: number, phase: number, actor: string, positions: HexPosition[]): void {
    this.current = { kind: 'action', round, phase, actor, start: positions, steps: [], end: positions }
    this.entries.push(this.current)
  }

  /** Records a step of the current action (adds no text). */
  step(step: ActionStep): void {
    this.current?.steps.push(step)
  }

  /** Finishes the current action with the heroes' new positions. */
  endAction(positions: HexPosition[]): void {
    if (this.current) this.current.end = positions
    this.current = null
  }

  /** The most recent action, if any. */
  lastAction(): ActionEvent | null {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i]
      if (e.kind === 'action') return e
    }
    return null
  }

  frame(frame: string, markers: FrameMarker[]): void {
    this.text += frame + '\n'
    this.entries.push({ kind: 'frame', frame, markers })
  }
}
