/**
 * How long each action takes on screen, shared by the combat strip (which
 * animates it) and auto mode (which waits for it before the next action).
 * Every action plays at its natural length, divided by the chosen speed.
 */
import type { ActionEvent, ActionStep } from '../engine/combat/narration'

/** The speeds offered, slowest first; SPEEDS[DEFAULT_SPEED] is 1×. */
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4] as const
export const DEFAULT_SPEED = 3

/** Milliseconds per unit of step weight at 1×. */
const UNIT_MS = 450
/** A beat after the animation, at 1×, before the next action. */
const REST_MS = 250
/** The least time an action gets at 1×, so one with nothing to animate
 * (recovering, spending END) still stays long enough to read. */
const MIN_ACTION_MS = 700

/** Relative length of each kind of step. */
function weight(s: ActionStep): number {
  switch (s.kind) {
    case 'move':
    case 'knockback':
      return 1
    case 'attack':
      return s.ranged ? (s.hit ? 1 : 1.3) : 0.6
    case 'hit':
      return 0.8
    case 'knockdown':
    case 'fall':
    case 'breakfall':
      return 0.6
    case 'dodge':
    case 'unstun':
    case 'recover':
    case 'stand':
      return 0.5
  }
}

/** How long a step animates, in milliseconds, at the given speed. */
export function stepMs(s: ActionStep, speed: number): number {
  return (weight(s) * UNIT_MS) / speed
}

/** How long the whole action holds the screen, animation plus a beat. */
export function actionMs(event: ActionEvent | null, speed: number): number {
  const animation = event ? event.steps.reduce((t, s) => t + weight(s) * UNIT_MS, 0) : 0
  return Math.max(animation + REST_MS, MIN_ACTION_MS) / speed
}
