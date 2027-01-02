/** What the page shows: the night, the encounter being played, and who the hero is looking at. */
import type { Hero } from '../engine/hero'
import type { Figure } from './figure'
import { type Hex, apart } from './hex'
import type { AttackOption, Encounter, Happening, Step, Task } from './encounter'
import { type Call, type Done, Night, seekVillain } from './night'
import type { Force } from './odds'
import { Street } from './street'

/** How long a step is on screen, in milliseconds. (What pops up fades while the rest goes on.) */
export function stepTime(s: Step): number {
  switch (s.kind) {
    case 'move': return Math.min(700, 180 + 40 * s.path.length)
    case 'push': return 260
    case 'shot': return 260
    case 'swing': return 220
    case 'blast': return 700
    case 'pop': case 'found': return 0
  }
}

export const happeningTime = (h: Happening): number => h.steps.reduce((t, s) => t + stepTime(s), 0)

/** A moment to take in what someone did before the next does something. */
const PAUSE = 450

/** The longest to spend looking for a fair villain, in milliseconds. */
const SEARCH = 4000

/** Where the night is saved between encounters. */
const SAVED = 'on-patrol-night'

export class Session {
  night: Night | null = null
  encounter: Encounter | null = null
  private kind: Done['kind'] = 'villain'
  sound = true
  private targetId = -1
  /** When everything that has happened will have been shown. */
  private shownBy = 0
  /** Finding a villain for the night. */
  seeking = false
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

  async start(hero: Hero, roster: readonly Hero[]): Promise<void> {
    if (this.seeking) return
    this.seeking = true
    this.night = this.encounter = null
    this.changed()
    const since = performance.now()
    let villain = hero
    for (const found of seekVillain(hero, roster)) {
      villain = found
      // Let the page breathe between one and the next.
      await new Promise((done) => setTimeout(done))
      if (performance.now() - since > SEARCH) break
    }
    this.seeking = false
    this.night = new Night(hero, villain)
    this.save()
    this.changed()
  }

  resume(night: Night): void {
    this.night = night
    this.encounter = null
    this.changed()
  }

  /** Heads for a crime, or without one for the villain. */
  answer(call: Call | null): void {
    this.encounter = call ? this.night!.answer(call) : this.night!.face()
    this.kind = call?.kind ?? 'villain'
    this.targetId = -1
    this.shownBy = 0
    this.ended = false
    this.changed()
  }

  /** From an encounter that's over, back to the city. */
  moveOn(): void {
    this.encounter = null
    this.changed()
  }

  goHome(): void {
    this.night!.goHome()
    this.save()
    this.changed()
  }

  /** Back to choosing a hero. The night is kept, unless it's over. */
  leave(): void {
    this.night = this.encounter = null
    this.changed()
  }

  private save(): void {
    try {
      if (this.night!.end) localStorage.removeItem(SAVED)
      else localStorage.setItem(SAVED, this.night!.save())
    } catch { /* No storage: it just won't be kept. */ }
  }

  saved(roster: readonly Hero[]): Night | null {
    try {
      return Night.load(localStorage.getItem(SAVED), roster)
    } catch {
      return null
    }
  }

  toggleSound(): void {
    this.sound = !this.sound
    this.changed()
  }

  /** Those still in play, nearest first. */
  get foes(): Figure[] {
    const { thugs, hero } = this.encounter!
    return thugs.filter((t) => t.up).sort((a, b) => apart(a, hero) - apart(b, hero))
  }

  /** Whoever was picked, or else the nearest the hero can see. */
  get target(): Figure | null {
    const { foes, encounter } = this
    return foes.find((t) => t.id === this.targetId) ?? foes.find((t) => encounter!.sees(encounter!.hero, t)) ?? foes[0] ?? null
  }

  aim(id: number): void {
    this.targetId = id
    this.changed()
  }

  nextTarget(): void {
    const { foes, target } = this
    if (foes.length) this.aim(foes[(foes.indexOf(target!) + 1) % foes.length].id)
  }

  /** Changes the encounter, and allows time to show what happened. */
  private act(change: (m: Encounter) => void): void {
    const m = this.encounter!
    const before = m.log.length
    change(m)
    const time = m.log.slice(before).reduce((t, h) => t + happeningTime(h), 0)
    if (m.log.length > before) this.shownBy = Math.max(performance.now(), this.shownBy) + time + PAUSE
    this.changed()
  }

  attack(option: AttackOption, force: Force): void {
    const { target } = this
    if (target && this.encounter!.yours) this.act((m) => m.attack(target, option, force))
  }

  click(h: Hex): void {
    const m = this.encounter!
    const who = m.at(h)
    if (who?.side === 'thug' && who.up) this.aim(who.id)
    else if (m.spots().has(Street.index(h))) this.perform(m.spots().get(Street.index(h))!)
    else if (m.moves().has(Street.index(h))) this.act(() => m.move(h))
  }

  perform(task: Task): void {
    if (this.encounter!.yours) this.act((m) => m.perform(task))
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
    const m = this.encounter
    return !m || this.ended || m.yours ? null : Math.max(0, this.shownBy - performance.now())
  }

  tick(): void {
    const m = this.encounter
    if (!m || m.yours) return
    if (!m.over) return this.act(() => m.advance())
    this.ended = true
    this.night!.finish(m, this.kind)
    this.save()
    this.changed()
  }
}
