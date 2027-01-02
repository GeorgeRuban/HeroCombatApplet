/** Collects combat commentary. `text` is byte-for-byte what the original
 * applet printed. `entries` is what the UI shows: headers, "comic frame" hex
 * strips, prose, and an 'action' entry per hero action. An action's facts are
 * recorded in its entry, which the log sums up and the combat strip animates,
 * so its prose is only in `text`. */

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
  /** Protected by a Force Field. */
  shielded: boolean
  /** Lying on the ground. */
  prone: boolean
  /** Up in the air. */
  hovering: boolean
  /** Hanging from a line. */
  swinging: boolean
}

/** One animatable thing that happened during an action, in order. */
export type ActionStep =
  /** Moved under its own power, `by` Run, Flight, Superleap... */
  | { kind: 'move'; who: string; from: number; to: number; by: string }
  | { kind: 'knockback'; who: string; from: number; to: number }
  /** An attack from one hex at another. A ranged miss flies `overshoot` hexes past. */
  | {
    kind: 'attack'; who: string; target: string; from: number; to: number
    ranged: boolean; hit: boolean; projectile: 'ray' | 'missile'; overshoot: number
    /** What was needed, or less, on 3d6, and what was rolled. */
    needs: number; roll: number
    /** The target hadn't noticed the attacker: half DCV. */
    surprise: boolean
    /** Damage rolled, before defenses, if it hit. */
    rolled: { STUN: number; BODY: number } | null
  }
  /** Took this much damage, after defenses: from an attack, from being knocked
   * back or down, or from overspending END. */
  | {
    kind: 'hit'; who: string; cause: 'attack' | 'knockback' | 'END'; STUN: number; BODY: number
    /** This blow did enough to stun. */
    stuns: boolean
    /** They are stunned now, by this blow or an earlier one. */
    stunned: boolean
    /** Being stunned made their Force Field drop. */
    dropsField: boolean
  }
  /** Knocked down where they stand. */
  | { kind: 'knockdown'; who: string }
  /** Fell where they stand: to a knockback roll of 0, or in a maneuver. */
  | { kind: 'fall'; who: string; cause: 'knockback' | 'maneuver' }
  /** Tried to land on their feet when knocked back or down. */
  | { kind: 'breakfall'; who: string; needs: number; roll: number; success: boolean }
  /** Got up, which takes half a phase unless a Breakfall roll (if they can
   * try one) succeeds. */
  | { kind: 'stand'; who: string; breakfall: { needs: number; roll: number; success: boolean } | null }
  /** Took up a Dodge, harder to hit until their next phase. */
  | { kind: 'dodge'; who: string }
  /** Spent the phase recovering from being stunned. */
  | { kind: 'unstun'; who: string }
  /** Regained this much as a Recovery they took came through, perhaps after
   * the opponent's action in the same segment. */
  | { kind: 'recover'; who: string; STUN: number; END: number }

/** Everything one hero's action did, for the combat strip. */
export interface ActionEvent {
  kind: 'action'
  round: number
  phase: number
  actor: string
  /** What was done; null if the phase went on unstunning. */
  action: {
    name: string
    /** A full move, rather than something done after an optional half move. */
    isMove: boolean
    /** Damage dice, for an attack. */
    dice: string | null
    /** Skill levels used. */
    levels: { OCV: number; DCV: number; damage: number }
  } | null
  /** END spent, how much of it the hero didn't have, and whether this used up the last of it. */
  END: { spent: number; over: number; exhausted: boolean }
  /** Charges left after using one, if it uses charges. */
  charges: number | null
  /** The actor did nothing, not having noticed the opponent. */
  unaware: boolean
  /** What either hero noticed, or took in using Learned Attack (see knowledge.ts), from this action. */
  insights: string[]
  start: HexPosition[]
  steps: ActionStep[]
  /** Positions afterwards; set when the action ends. */
  end: HexPosition[]
}

/** Whether a status means out of the fight. */
export const isDown = (status: string) => status !== '' && status !== 'stunned'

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
    if (this.current) return
    const last = this.entries[this.entries.length - 1]
    if (last && last.kind === 'text') last.text += s
    else this.entries.push({ kind: 'text', text: s })
  }

  /** Adds a line to `text` only: the log sums it up from the action itself. */
  printlnTextOnly(s: string): void {
    this.text += s + '\n'
  }

  println(s: string): void {
    this.print(s + '\n')
  }

  header(round: number, phase: number): void {
    this.text += `Round ${round}, phase ${phase}:\n`
    this.entries.push({ kind: 'header', round, phase })
  }

  /** The action in progress, if any, for the engine to fill in. */
  current: ActionEvent | null = null

  /** Starts recording a hero's action (adds no text). */
  beginAction(round: number, phase: number, actor: string, positions: HexPosition[]): void {
    this.current = {
      kind: 'action', round, phase, actor, action: null, END: { spent: 0, over: 0, exhausted: false }, charges: null,
      unaware: false, insights: [], start: positions, steps: [], end: positions,
    }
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
