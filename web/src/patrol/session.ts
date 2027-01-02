/** What the page shows: the mugging being played, and who the hero is looking at. */
import type { Hero } from '../engine/hero'
import type { Figure } from './figure'
import { type Hex, apart } from './hex'
import { type AttackOption, type Happening, Mugging, type Step, rollArrival } from './mugging'
import type { Force } from './odds'
import { Street } from './street'

/** How long a step is on screen, in milliseconds. (What pops up fades while the rest goes on.) */
export function stepTime(s: Step): number {
  switch (s.kind) {
    case 'move': return Math.min(700, 180 + 40 * s.path.length)
    case 'push': return 260
    case 'shot': return 260
    case 'swing': return 220
    case 'pop': return 0
  }
}

export const happeningTime = (h: Happening): number => h.steps.reduce((t, s) => t + stepTime(s), 0)

/** A moment to take in what someone did before the next does something. */
const PAUSE = 450

export class Session {
  mugging: Mugging | null = null
  sound = true
  private targetId = -1
  /** When everything that has happened will have been shown. */
  private shownBy = 0
  /** The last of it has been shown, so the result can be. */
  ended = false
  private version = 0
  private listeners = new Set<() => void>()

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getVersion = (): number => this.version

  private changed(): void {
    this.version++
    for (const listener of this.listeners) listener()
  }

  start(hero: Hero): void {
    this.mugging = new Mugging(hero, undefined, undefined, rollArrival())
    this.targetId = -1
    this.shownBy = 0
    this.ended = false
    this.changed()
  }

  leave(): void {
    this.mugging = null
    this.changed()
  }

  toggleSound(): void {
    this.sound = !this.sound
    this.changed()
  }

  /** Muggers still in play, nearest first. */
  get foes(): Figure[] {
    const { thugs, hero } = this.mugging!
    return thugs.filter((t) => t.up).sort((a, b) => apart(a, hero) - apart(b, hero))
  }

  /** Whoever was picked, or else the nearest the hero can see. */
  get target(): Figure | null {
    const { foes, mugging } = this
    return foes.find((t) => t.id === this.targetId) ?? foes.find((t) => mugging!.sees(mugging!.hero, t)) ?? foes[0] ?? null
  }

  aim(id: number): void {
    this.targetId = id
    this.changed()
  }

  nextTarget(): void {
    const { foes, target } = this
    if (foes.length) this.aim(foes[(foes.indexOf(target!) + 1) % foes.length].id)
  }

  /** Changes the mugging, and allows time to show what happened. */
  private act(change: (m: Mugging) => void): void {
    const m = this.mugging!
    const before = m.log.length
    change(m)
    const time = m.log.slice(before).reduce((t, h) => t + happeningTime(h), 0)
    if (m.log.length > before) this.shownBy = Math.max(performance.now(), this.shownBy) + time + PAUSE
    this.changed()
  }

  attack(option: AttackOption, force: Force): void {
    const { target } = this
    if (target && this.mugging!.yours) this.act((m) => m.attack(target, option, force))
  }

  click(h: Hex): void {
    const m = this.mugging!
    const who = m.at(h)
    if (who?.side === 'thug' && who.up) this.aim(who.id)
    else if (m.moves().has(Street.index(h))) this.act(() => m.move(h))
  }

  dodge(): void {
    this.act((m) => m.dodge())
  }

  rest(): void {
    this.act((m) => m.rest())
  }

  wait(): void {
    this.act((m) => m.wait())
  }

  /** How long until something happens by itself, or null if it's up to the player. */
  get delay(): number | null {
    const m = this.mugging
    return !m || this.ended || m.yours ? null : Math.max(0, this.shownBy - performance.now())
  }

  tick(): void {
    const m = this.mugging
    if (!m || m.yours) return
    if (!m.over) return this.act(() => m.advance())
    this.ended = true
    this.changed()
  }
}
